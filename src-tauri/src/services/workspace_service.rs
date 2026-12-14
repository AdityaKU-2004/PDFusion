use std::path::Path;
use std::sync::atomic::AtomicBool;
use std::sync::Arc;

use crate::models::merge::current_iso_timestamp;
use crate::models::workspace::{
    WorkspaceApplyPagesRequest, WorkspaceCrossDocCopyMoveRequest, WorkspaceCrossDocResult,
    WorkspaceExportResultItem, WorkspaceExportSummary, WorkspacePageReferenceInput,
    WorkspaceProgressPayload,
};
use crate::services::page_operation_service::{
    build_document_from_page_references, check_workspace_path_safety,
    ensure_not_overwriting_sources, normalize_workspace_path,
};
use crate::services::page_reference::inspect_workspace_document;
use crate::services::pdf::page_extraction::write_and_validate_pdf_atomic;

fn build_single_output_summary(
    output_path: &Path,
    size_bytes: u64,
    page_count: u32,
    source_document_count: u32,
    warnings: Vec<String>,
) -> WorkspaceExportSummary {
    let normalized_out = normalize_workspace_path(output_path);
    let output_file_name = output_path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("Workspace_Output.pdf")
        .to_string();
    let output_directory = output_path
        .parent()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default();

    WorkspaceExportSummary {
        output_paths: vec![normalized_out.clone()],
        output_directory,
        outputs: vec![WorkspaceExportResultItem {
            output_path: normalized_out,
            output_file_name,
            page_count,
            size_bytes,
            verified: true,
        }],
        total_pages: page_count,
        total_size_bytes: size_bytes,
        source_document_count,
        verified: true,
        completed_at: current_iso_timestamp(),
        warnings,
    }
}

pub fn execute_apply_workspace_pages<F>(
    request: WorkspaceApplyPagesRequest,
    cancel_flag: Arc<AtomicBool>,
    mut on_progress: F,
) -> Result<WorkspaceExportSummary, String>
where
    F: FnMut(WorkspaceProgressPayload),
{
    check_workspace_path_safety(&request.output_path)?;
    if request.pages.is_empty() {
        return Err("Cannot apply operations with 0 output pages.".to_string());
    }

    let out_path = Path::new(&request.output_path);
    let source_refs: Vec<&str> = request
        .pages
        .iter()
        .map(|p| p.source_path.as_str())
        .collect();
    ensure_not_overwriting_sources(out_path, &source_refs)?;

    let (mut doc, source_count, warnings) =
        build_document_from_page_references(&request.pages, &cancel_flag, |evt| on_progress(evt))?;

    on_progress(WorkspaceProgressPayload {
        stage: "writing".to_string(),
        percent: 85,
        message: "Writing and verifying PDF output...".to_string(),
        current_page: Some(request.pages.len() as u32),
        total_pages: Some(request.pages.len() as u32),
        current_group: None,
        total_groups: None,
    });

    let (size_bytes, verified_pages) = write_and_validate_pdf_atomic(
        &mut doc,
        out_path,
        request.pages.len() as u32,
        request.overwrite,
    )?;

    let summary = build_single_output_summary(
        out_path,
        size_bytes,
        verified_pages,
        source_count,
        warnings,
    );

    on_progress(WorkspaceProgressPayload {
        stage: "completed".to_string(),
        percent: 100,
        message: "Completed".to_string(),
        current_page: Some(verified_pages),
        total_pages: Some(verified_pages),
        current_group: None,
        total_groups: None,
    });

    Ok(summary)
}

fn assemble_target_pages(
    base_info_pages: u32,
    target_base_path: &str,
    target_password: &Option<String>,
    source_pages: &[WorkspacePageReferenceInput],
    insert_index: Option<usize>,
) -> Vec<WorkspacePageReferenceInput> {
    let mut base_refs: Vec<WorkspacePageReferenceInput> = (1..=base_info_pages)
        .map(|page_num| WorkspacePageReferenceInput {
            source_path: target_base_path.to_string(),
            source_page_number: page_num,
            rotation_delta: 0,
            password: target_password.clone(),
        })
        .collect();

    let idx = insert_index
        .unwrap_or(base_refs.len())
        .min(base_refs.len());
    let mut result = Vec::with_capacity(base_refs.len() + source_pages.len());
    result.extend(base_refs.drain(..idx));
    result.extend(source_pages.iter().cloned());
    result.extend(base_refs);
    result
}

pub fn execute_copy_pages_between_pdfs<F>(
    request: WorkspaceCrossDocCopyMoveRequest,
    cancel_flag: Arc<AtomicBool>,
    mut on_progress: F,
) -> Result<WorkspaceCrossDocResult, String>
where
    F: FnMut(WorkspaceProgressPayload),
{
    check_workspace_path_safety(&request.target_base_path)?;
    check_workspace_path_safety(&request.target_output_path)?;
    if request.source_pages.is_empty() {
        return Err("Select at least one page to copy.".to_string());
    }

    let base_info = inspect_workspace_document(
        Path::new(&request.target_base_path),
        request.target_password.as_deref(),
    )?;

    let combined_pages = assemble_target_pages(
        base_info.page_count,
        &request.target_base_path,
        &request.target_password,
        &request.source_pages,
        request.insert_index,
    );

    let mut protected_sources: Vec<&str> = request
        .source_pages
        .iter()
        .map(|p| p.source_path.as_str())
        .collect();
    protected_sources.push(request.target_base_path.as_str());
    ensure_not_overwriting_sources(Path::new(&request.target_output_path), &protected_sources)?;

    let target_summary = execute_apply_workspace_pages(
        WorkspaceApplyPagesRequest {
            pages: combined_pages,
            output_path: request.target_output_path,
            overwrite: request.overwrite,
        },
        cancel_flag,
        |evt| on_progress(evt),
    )?;

    Ok(WorkspaceCrossDocResult {
        target_summary,
        source_summary: None,
    })
}

pub fn execute_move_pages_between_pdfs<F>(
    request: WorkspaceCrossDocCopyMoveRequest,
    cancel_flag: Arc<AtomicBool>,
    mut on_progress: F,
) -> Result<WorkspaceCrossDocResult, String>
where
    F: FnMut(WorkspaceProgressPayload),
{
    let copy_res = execute_copy_pages_between_pdfs(
        WorkspaceCrossDocCopyMoveRequest {
            remaining_source_pages: None,
            source_output_path: None,
            ..request.clone()
        },
        Arc::clone(&cancel_flag),
        |evt| on_progress(evt),
    )?;

    let source_summary = match (&request.source_output_path, &request.remaining_source_pages) {
        (Some(src_out), Some(remaining)) if !remaining.is_empty() => {
            Some(execute_apply_workspace_pages(
                WorkspaceApplyPagesRequest {
                    pages: remaining.clone(),
                    output_path: src_out.clone(),
                    overwrite: request.overwrite,
                },
                cancel_flag,
                |evt| on_progress(evt),
            )?)
        }
        _ => None,
    };

    Ok(WorkspaceCrossDocResult {
        target_summary: copy_res.target_summary,
        source_summary,
    })
}
