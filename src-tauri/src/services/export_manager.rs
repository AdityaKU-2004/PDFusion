use std::sync::atomic::Ordering;

use tauri::{AppHandle, Emitter};

use crate::models::compression::CompressPdfRequest;
use crate::models::merge::MergePdfsRequest;
use crate::models::metadata::{RemoveMetadataRequest, SanitizePdfRequest, UpdateMetadataRequest};
use crate::models::page_operation::{
    DeletePdfPagesRequest, DuplicatePdfPagesRequest, OrganizePdfRequest, RotatePdfPagesRequest,
};
use crate::models::redaction::ApplyPdfRedactionsRequest;
use crate::models::split::{
    ExtractPagesRequest, SplitByIntervalRequest, SplitByRangesRequest, SplitEqualGroupsRequest,
    SplitEveryPageRequest,
};
use crate::models::workspace::{WorkspaceBulkExportRequest, WorkspaceExportPagesRequest};
use crate::models::phase9::{BackendExportJob, ValidatePdfOutputRequest};
use crate::services::compression_progress::CompressionProgressTracker;
use crate::services::compression_service;
use crate::services::export_queue::ExportQueueManager;
use crate::services::output_validation::validate_pdf_output;
use crate::services::pdf::{merge_service, organize_service, split_service};
use crate::services::pdf::redaction::redaction_service;
use crate::services::pdf_sanitization;
use crate::services::temp_file_manager::TempFileManager;
use crate::services::workspace_export::{
    execute_bulk_workspace_export, execute_export_workspace_pages,
};

struct DispatchOutcome {
    primary_output_path: String,
    output_paths: Vec<String>,
    expected_page_count: Option<u32>,
    original_size_bytes: Option<u64>,
    removed_metadata_keys: Option<Vec<String>>,
    disallowed_text_snippets: Option<Vec<String>>,
}

fn emit_progress(
    app: Option<&AppHandle>,
    queue: &ExportQueueManager,
    job_id: &str,
    stage: &str,
    percent: Option<u8>,
    indeterminate: bool,
    message: &str,
) {
    queue.update_progress(job_id, stage, percent, indeterminate, message);
    if let Some(handle) = app {
        if let Some(snapshot) = queue.get_progress(Some(job_id)) {
            let _ = handle.emit("export-queue-progress", snapshot);
        }
    }
}

pub fn execute_backend_export_job(
    app: Option<&AppHandle>,
    queue: &ExportQueueManager,
    temp_manager: &TempFileManager,
    job_id: &str,
) -> Result<BackendExportJob, String> {
    let job = queue.get_job(job_id)?;
    let cancel_flag = queue.reset_cancel_flag(job_id);
    queue.set_job_processing(job_id, "Starting export job...")?;

    let outcome_result: Result<DispatchOutcome, String> = match job.operation.as_str() {
        "merge" => {
            let req: MergePdfsRequest = serde_json::from_value(job.payload.clone())
                .map_err(|e| format!("Invalid merge payload: {e}"))?;
            let summary =
                merge_service::merge_pdfs_with_progress(&req, cancel_flag.clone(), |p| {
                    emit_progress(
                        app,
                        queue,
                        job_id,
                        &p.stage,
                        Some(p.percent),
                        false,
                        &p.message,
                    );
                })?;
            Ok(DispatchOutcome {
                primary_output_path: summary.output_path.clone(),
                output_paths: vec![summary.output_path],
                expected_page_count: Some(summary.total_pages),
                original_size_bytes: None,
                removed_metadata_keys: None,
                disallowed_text_snippets: None,
            })
        }
        "extract" => {
            let req: ExtractPagesRequest = serde_json::from_value(job.payload.clone())
                .map_err(|e| format!("Invalid extract payload: {e}"))?;
            let summary =
                split_service::extract_pdf_pages_with_progress(&req, cancel_flag.clone(), |p| {
                    emit_progress(app, queue, job_id, &p.stage, Some(p.percent), false, &p.message);
                })?;
            let first = summary
                .generated_files
                .first()
                .map(|g| g.file_path.clone())
                .unwrap_or_else(|| job.output_path.clone());
            let first_pages = summary.generated_files.first().map(|g| g.page_count);
            Ok(DispatchOutcome {
                primary_output_path: first,
                output_paths: summary
                    .generated_files
                    .into_iter()
                    .map(|g| g.file_path)
                    .collect(),
                expected_page_count: first_pages,
                original_size_bytes: None,
                removed_metadata_keys: None,
                disallowed_text_snippets: None,
            })
        }
        "split" | "split_ranges" => {
            let req: SplitByRangesRequest = serde_json::from_value(job.payload.clone())
                .map_err(|e| format!("Invalid range split payload: {e}"))?;
            let summary =
                split_service::split_pdf_by_ranges_with_progress(&req, cancel_flag.clone(), |p| {
                    emit_progress(app, queue, job_id, &p.stage, Some(p.percent), false, &p.message);
                })?;
            let first = summary
                .generated_files
                .first()
                .map(|g| g.file_path.clone())
                .ok_or_else(|| "Split produced no output files.".to_string())?;
            let first_pages = summary.generated_files.first().map(|g| g.page_count);
            Ok(DispatchOutcome {
                primary_output_path: first,
                output_paths: summary
                    .generated_files
                    .into_iter()
                    .map(|g| g.file_path)
                    .collect(),
                expected_page_count: first_pages,
                original_size_bytes: None,
                removed_metadata_keys: None,
                disallowed_text_snippets: None,
            })
        }
        "split_every_page" => {
            let req: SplitEveryPageRequest = serde_json::from_value(job.payload.clone())
                .map_err(|e| format!("Invalid every-page split payload: {e}"))?;
            let summary = split_service::split_pdf_every_page_with_progress(
                &req,
                cancel_flag.clone(),
                |p| {
                    emit_progress(app, queue, job_id, &p.stage, Some(p.percent), false, &p.message);
                },
            )?;
            let first = summary
                .generated_files
                .first()
                .map(|g| g.file_path.clone())
                .ok_or_else(|| "Split produced no output files.".to_string())?;
            Ok(DispatchOutcome {
                primary_output_path: first,
                output_paths: summary
                    .generated_files
                    .into_iter()
                    .map(|g| g.file_path)
                    .collect(),
                expected_page_count: Some(1),
                original_size_bytes: None,
                removed_metadata_keys: None,
                disallowed_text_snippets: None,
            })
        }
        "split_interval" => {
            let req: SplitByIntervalRequest = serde_json::from_value(job.payload.clone())
                .map_err(|e| format!("Invalid interval split payload: {e}"))?;
            let summary = split_service::split_pdf_by_interval_with_progress(
                &req,
                cancel_flag.clone(),
                |p| {
                    emit_progress(app, queue, job_id, &p.stage, Some(p.percent), false, &p.message);
                },
            )?;
            let first = summary
                .generated_files
                .first()
                .map(|g| g.file_path.clone())
                .ok_or_else(|| "Split produced no output files.".to_string())?;
            let first_pages = summary.generated_files.first().map(|g| g.page_count);
            Ok(DispatchOutcome {
                primary_output_path: first,
                output_paths: summary
                    .generated_files
                    .into_iter()
                    .map(|g| g.file_path)
                    .collect(),
                expected_page_count: first_pages,
                original_size_bytes: None,
                removed_metadata_keys: None,
                disallowed_text_snippets: None,
            })
        }
        "split_equal_groups" => {
            let req: SplitEqualGroupsRequest = serde_json::from_value(job.payload.clone())
                .map_err(|e| format!("Invalid equal-groups split payload: {e}"))?;
            let summary = split_service::split_pdf_equal_groups_with_progress(
                &req,
                cancel_flag.clone(),
                |p| {
                    emit_progress(app, queue, job_id, &p.stage, Some(p.percent), false, &p.message);
                },
            )?;
            let first = summary
                .generated_files
                .first()
                .map(|g| g.file_path.clone())
                .ok_or_else(|| "Split produced no output files.".to_string())?;
            let first_pages = summary.generated_files.first().map(|g| g.page_count);
            Ok(DispatchOutcome {
                primary_output_path: first,
                output_paths: summary
                    .generated_files
                    .into_iter()
                    .map(|g| g.file_path)
                    .collect(),
                expected_page_count: first_pages,
                original_size_bytes: None,
                removed_metadata_keys: None,
                disallowed_text_snippets: None,
            })
        }
        "organize" => {
            let req: OrganizePdfRequest = serde_json::from_value(job.payload.clone())
                .map_err(|e| format!("Invalid organize payload: {e}"))?;
            let summary =
                organize_service::organize_pdf_pages_with_progress(&req, cancel_flag.clone(), |p| {
                    emit_progress(app, queue, job_id, &p.stage, Some(p.percent), false, &p.message);
                })?;
            Ok(DispatchOutcome {
                primary_output_path: summary.output_path.clone(),
                output_paths: vec![summary.output_path],
                expected_page_count: Some(summary.total_pages),
                original_size_bytes: None,
                removed_metadata_keys: None,
                disallowed_text_snippets: None,
            })
        }
        "rotate" => {
            let req: RotatePdfPagesRequest = serde_json::from_value(job.payload.clone())
                .map_err(|e| format!("Invalid rotate payload: {e}"))?;
            let summary =
                organize_service::rotate_pdf_pages_with_progress(&req, cancel_flag.clone(), |p| {
                    emit_progress(app, queue, job_id, &p.stage, Some(p.percent), false, &p.message);
                })?;
            Ok(DispatchOutcome {
                primary_output_path: summary.output_path.clone(),
                output_paths: vec![summary.output_path],
                expected_page_count: Some(summary.total_pages),
                original_size_bytes: None,
                removed_metadata_keys: None,
                disallowed_text_snippets: None,
            })
        }
        "delete_pages" => {
            let req: DeletePdfPagesRequest = serde_json::from_value(job.payload.clone())
                .map_err(|e| format!("Invalid delete pages payload: {e}"))?;
            let summary =
                organize_service::delete_pdf_pages_with_progress(&req, cancel_flag.clone(), |p| {
                    emit_progress(app, queue, job_id, &p.stage, Some(p.percent), false, &p.message);
                })?;
            Ok(DispatchOutcome {
                primary_output_path: summary.output_path.clone(),
                output_paths: vec![summary.output_path],
                expected_page_count: Some(summary.total_pages),
                original_size_bytes: None,
                removed_metadata_keys: None,
                disallowed_text_snippets: None,
            })
        }
        "duplicate_pages" => {
            let req: DuplicatePdfPagesRequest = serde_json::from_value(job.payload.clone())
                .map_err(|e| format!("Invalid duplicate pages payload: {e}"))?;
            let summary = organize_service::duplicate_pdf_pages_with_progress(
                &req,
                cancel_flag.clone(),
                |p| {
                    emit_progress(app, queue, job_id, &p.stage, Some(p.percent), false, &p.message);
                },
            )?;
            Ok(DispatchOutcome {
                primary_output_path: summary.output_path.clone(),
                output_paths: vec![summary.output_path],
                expected_page_count: Some(summary.total_pages),
                original_size_bytes: None,
                removed_metadata_keys: None,
                disallowed_text_snippets: None,
            })
        }
        "redact" => {
            let req: ApplyPdfRedactionsRequest = serde_json::from_value(job.payload.clone())
                .map_err(|e| format!("Invalid redaction payload: {e}"))?;
            let snippets: Vec<String> = req
                .regions
                .iter()
                .filter_map(|r| r.selected_text.clone())
                .filter(|s| !s.trim().is_empty())
                .collect();
            let summary = redaction_service::apply_pdf_redactions_with_progress(
                &req,
                cancel_flag.clone(),
                |p| {
                    emit_progress(app, queue, job_id, &p.stage, Some(p.percent), false, &p.message);
                },
            )?;
            Ok(DispatchOutcome {
                primary_output_path: summary.output_path.clone(),
                output_paths: vec![summary.output_path],
                expected_page_count: Some(summary.total_pages),
                original_size_bytes: None,
                removed_metadata_keys: None,
                disallowed_text_snippets: if snippets.is_empty() { None } else { Some(snippets) },
            })
        }
        "compress" => {
            let req: CompressPdfRequest = serde_json::from_value(job.payload.clone())
                .map_err(|e| format!("Invalid compression payload: {e}"))?;
            let tracker = CompressionProgressTracker::default();
            let summary = compression_service::compress_pdf_with_progress(
                &req,
                cancel_flag.clone(),
                &tracker,
                |p| {
                    let pct = p.percent.map(|v| v.clamp(0.0, 100.0) as u8);
                    emit_progress(app, queue, job_id, &p.stage, pct, p.indeterminate, &p.stage_label);
                },
            )?;
            Ok(DispatchOutcome {
                primary_output_path: summary.output_path.clone(),
                output_paths: vec![summary.output_path],
                expected_page_count: None,
                original_size_bytes: Some(summary.original_size_bytes),
                removed_metadata_keys: None,
                disallowed_text_snippets: None,
            })
        }
        "edit_metadata" => {
            let req: UpdateMetadataRequest = serde_json::from_value(job.payload.clone())
                .map_err(|e| format!("Invalid metadata update payload: {e}"))?;
            let result =
                pdf_sanitization::update_pdf_metadata(app, Some(&cancel_flag), &req)?;
            Ok(DispatchOutcome {
                primary_output_path: result.output_path.clone(),
                output_paths: vec![result.output_path],
                expected_page_count: None,
                original_size_bytes: Some(result.original_size_bytes),
                removed_metadata_keys: None,
                disallowed_text_snippets: None,
            })
        }
        "remove_metadata" => {
            let req: RemoveMetadataRequest = serde_json::from_value(job.payload.clone())
                .map_err(|e| format!("Invalid metadata removal payload: {e}"))?;
            let result =
                pdf_sanitization::remove_pdf_metadata(app, Some(&cancel_flag), &req)?;
            Ok(DispatchOutcome {
                primary_output_path: result.output_path.clone(),
                output_paths: vec![result.output_path],
                expected_page_count: None,
                original_size_bytes: Some(result.original_size_bytes),
                removed_metadata_keys: None,
                disallowed_text_snippets: None,
            })
        }
        "sanitize" => {
            let req: SanitizePdfRequest = serde_json::from_value(job.payload.clone())
                .map_err(|e| format!("Invalid sanitize payload: {e}"))?;
            let result = pdf_sanitization::sanitize_pdf(app, Some(&cancel_flag), &req)?;
            Ok(DispatchOutcome {
                primary_output_path: result.output_path.clone(),
                output_paths: vec![result.output_path],
                expected_page_count: None,
                original_size_bytes: Some(result.original_size_bytes),
                removed_metadata_keys: None,
                disallowed_text_snippets: None,
            })
        }
        "workspace_export" => {
            let req: WorkspaceExportPagesRequest = serde_json::from_value(job.payload.clone())
                .map_err(|e| format!("Invalid workspace export payload: {e}"))?;
            let expected_pages = req.pages.len() as u32;
            let summary =
                execute_export_workspace_pages(req, cancel_flag.clone(), |p| {
                    emit_progress(app, queue, job_id, &p.stage, Some(p.percent), false, &p.message);
                })?;
            let first = summary
                .output_paths
                .first()
                .cloned()
                .unwrap_or_else(|| job.output_path.clone());
            Ok(DispatchOutcome {
                primary_output_path: first,
                output_paths: summary.output_paths,
                expected_page_count: Some(expected_pages),
                original_size_bytes: None,
                removed_metadata_keys: None,
                disallowed_text_snippets: None,
            })
        }
        "workspace_bulk_export" => {
            let req: WorkspaceBulkExportRequest = serde_json::from_value(job.payload.clone())
                .map_err(|e| format!("Invalid bulk workspace export payload: {e}"))?;
            let summary =
                execute_bulk_workspace_export(req, cancel_flag.clone(), |p| {
                    emit_progress(app, queue, job_id, &p.stage, Some(p.percent), false, &p.message);
                })?;
            let first = summary
                .output_paths
                .first()
                .cloned()
                .ok_or_else(|| "Bulk workspace export produced no files.".to_string())?;
            Ok(DispatchOutcome {
                primary_output_path: first,
                output_paths: summary.output_paths,
                expected_page_count: None,
                original_size_bytes: None,
                removed_metadata_keys: None,
                disallowed_text_snippets: None,
            })
        }
        other => Err(format!("Unsupported export operation type: {other}")),
    };

    // Always clean up job-scoped temporary files regardless of outcome
    let _ = temp_manager.cleanup_operation(job_id);

    let outcome = match outcome_result {
        Ok(ok) => ok,
        Err(err) => {
            let was_cancelled =
                cancel_flag.load(Ordering::SeqCst) || err.to_lowercase().contains("cancel");
            return queue.mark_failed_or_cancelled(job_id, was_cancelled, err, None);
        }
    };

    if cancel_flag.load(Ordering::SeqCst) {
        return queue.mark_failed_or_cancelled(
            job_id,
            true,
            "Export job cancelled by user.".to_string(),
            None,
        );
    }

    emit_progress(
        app,
        queue,
        job_id,
        "verifying",
        Some(95),
        false,
        "Validating generated PDF output...",
    );

    let validation_req = ValidatePdfOutputRequest {
        output_path: outcome.primary_output_path.clone(),
        operation_type: Some(job.operation.clone()),
        expected_page_count: outcome.expected_page_count,
        original_size_bytes: outcome.original_size_bytes,
        expected_rotations: None,
        removed_metadata_keys: outcome.removed_metadata_keys,
        disallowed_text_snippets: outcome.disallowed_text_snippets,
    };

    let report = validate_pdf_output(&validation_req)?;
    if !report.valid {
        return queue.mark_failed_or_cancelled(
            job_id,
            false,
            "Output PDF validation failed after export.".to_string(),
            Some(report),
        );
    }

    queue.mark_completed(job_id, outcome.output_paths, report)
}
