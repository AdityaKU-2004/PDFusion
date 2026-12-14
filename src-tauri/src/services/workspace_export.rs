use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use crate::models::merge::current_iso_timestamp;
use crate::models::workspace::{
    WorkspaceApplyPagesRequest, WorkspaceBulkExportRequest, WorkspaceExportPagesRequest,
    WorkspaceExportResultItem, WorkspaceExportSummary, WorkspaceOperationValidationRequest,
    WorkspaceOperationValidationResult, WorkspaceProgressPayload,
};
use crate::services::page_operation_service::{
    build_document_from_page_references, check_workspace_path_safety,
    ensure_not_overwriting_sources, normalize_workspace_path,
    validate_workspace_operation_request,
};
use crate::services::pdf::page_extraction::write_and_validate_pdf_atomic;
use crate::services::workspace_service::execute_apply_workspace_pages;
use crate::utils::pdf_validation::{validate_output_destination, validate_output_directory};

fn sanitize_output_filename(name: &str, fallback_index: usize) -> String {
    let base = Path::new(name)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("")
        .trim()
        .replace(['/', '\\', ':', '*', '?', '"', '<', '>', '|', '\0'], "_");
    let non_empty = if base.is_empty() {
        format!("Workspace_Export_{}.pdf", fallback_index + 1)
    } else {
        base
    };
    if non_empty.to_lowercase().ends_with(".pdf") {
        non_empty
    } else {
        format!("{non_empty}.pdf")
    }
}

pub fn execute_export_workspace_pages<F>(
    request: WorkspaceExportPagesRequest,
    cancel_flag: Arc<AtomicBool>,
    on_progress: F,
) -> Result<WorkspaceExportSummary, String>
where
    F: FnMut(WorkspaceProgressPayload),
{
    execute_apply_workspace_pages(
        WorkspaceApplyPagesRequest {
            pages: request.pages,
            output_path: request.output_path,
            overwrite: request.overwrite,
        },
        cancel_flag,
        on_progress,
    )
}

pub fn execute_bulk_workspace_export<F>(
    request: WorkspaceBulkExportRequest,
    cancel_flag: Arc<AtomicBool>,
    mut on_progress: F,
) -> Result<WorkspaceExportSummary, String>
where
    F: FnMut(WorkspaceProgressPayload),
{
    check_workspace_path_safety(&request.output_directory)?;
    if request.groups.is_empty() {
        return Err("At least one export group is required.".to_string());
    }

    let out_dir = Path::new(&request.output_directory);
    validate_output_directory(out_dir)?;

    let total_groups = request.groups.len() as u32;
    let mut outputs: Vec<WorkspaceExportResultItem> = Vec::with_capacity(request.groups.len());
    let mut output_paths: Vec<String> = Vec::with_capacity(request.groups.len());
    let mut seen_target_paths: HashSet<String> = HashSet::new();
    let mut all_source_keys: HashSet<String> = HashSet::new();
    let mut warnings: Vec<String> = Vec::new();
    let mut total_pages: u32 = 0;
    let mut total_size_bytes: u64 = 0;

    for (group_idx, group) in request.groups.iter().enumerate() {
        if cancel_flag.load(Ordering::SeqCst) {
            return Err("Workspace export cancelled by user.".to_string());
        }
        if group.pages.is_empty() {
            return Err(format!(
                "Export group '{}' contains 0 pages.",
                group.output_name
            ));
        }

        let safe_name = sanitize_output_filename(&group.output_name, group_idx);
        let mut target_path: PathBuf = out_dir.join(&safe_name);
        let mut candidate_key = normalize_workspace_path(&target_path);

        if seen_target_paths.contains(&candidate_key) {
            let stem = safe_name.trim_end_matches(".pdf");
            target_path = out_dir.join(format!("{}_{}.pdf", stem, group_idx + 1));
            candidate_key = normalize_workspace_path(&target_path);
        }
        seen_target_paths.insert(candidate_key);

        let src_refs: Vec<&str> = group.pages.iter().map(|p| p.source_path.as_str()).collect();
        ensure_not_overwriting_sources(&target_path, &src_refs)?;
        validate_output_destination(&target_path, request.overwrite)?;

        for p in &group.pages {
            all_source_keys.insert(normalize_workspace_path(Path::new(&p.source_path)));
        }

        let (mut doc, _src_count, group_warnings) =
            build_document_from_page_references(&group.pages, &cancel_flag, |mut evt| {
                evt.current_group = Some((group_idx + 1) as u32);
                evt.total_groups = Some(total_groups);
                on_progress(evt);
            })?;

        for w in group_warnings {
            if !warnings.contains(&w) {
                warnings.push(w);
            }
        }

        let (size_bytes, page_count) = write_and_validate_pdf_atomic(
            &mut doc,
            &target_path,
            group.pages.len() as u32,
            request.overwrite,
        )?;

        let normalized_out = normalize_workspace_path(&target_path);
        output_paths.push(normalized_out.clone());
        total_pages += page_count;
        total_size_bytes += size_bytes;
        outputs.push(WorkspaceExportResultItem {
            output_path: normalized_out,
            output_file_name: safe_name,
            page_count,
            size_bytes,
            verified: true,
        });

        let pct = (((group_idx + 1) as f32 / total_groups as f32) * 95.0) as u8;
        on_progress(WorkspaceProgressPayload {
            stage: "writing".to_string(),
            percent: pct,
            message: format!("Exported group {} of {}...", group_idx + 1, total_groups),
            current_page: Some(total_pages),
            total_pages: None,
            current_group: Some((group_idx + 1) as u32),
            total_groups: Some(total_groups),
        });
    }

    on_progress(WorkspaceProgressPayload {
        stage: "completed".to_string(),
        percent: 100,
        message: "Completed".to_string(),
        current_page: Some(total_pages),
        total_pages: Some(total_pages),
        current_group: Some(total_groups),
        total_groups: Some(total_groups),
    });

    Ok(WorkspaceExportSummary {
        output_paths,
        output_directory: normalize_workspace_path(out_dir),
        outputs,
        total_pages,
        total_size_bytes,
        source_document_count: all_source_keys.len() as u32,
        verified: true,
        completed_at: current_iso_timestamp(),
        warnings,
    })
}

pub fn validate_workspace_export_request(
    request: WorkspaceOperationValidationRequest,
) -> WorkspaceOperationValidationResult {
    validate_workspace_operation_request(&request)
}
