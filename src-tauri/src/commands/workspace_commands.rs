use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use tauri::{AppHandle, Emitter, State};

use crate::models::workspace::{
    WorkspaceApplyPagesRequest, WorkspaceBackendPageInfo, WorkspaceBulkExportRequest,
    WorkspaceCrossDocCopyMoveRequest, WorkspaceCrossDocResult, WorkspaceDocumentInfoResponse,
    WorkspaceExportPagesRequest, WorkspaceExportSummary, WorkspaceOperationValidationRequest,
    WorkspaceOperationValidationResult,
};
use crate::services::page_operation_service::validate_workspace_operation_request;
use crate::services::page_reference::{
    extract_workspace_page_references, inspect_workspace_document,
};
use crate::services::workspace_export::{
    execute_bulk_workspace_export, execute_export_workspace_pages,
    validate_workspace_export_request,
};
use crate::services::workspace_service::{
    execute_apply_workspace_pages, execute_copy_pages_between_pdfs,
    execute_move_pages_between_pdfs,
};

#[derive(Default)]
pub struct WorkspaceCancelState {
    cancelled: Arc<AtomicBool>,
}

impl WorkspaceCancelState {
    pub fn reset(&self) -> Arc<AtomicBool> {
        self.cancelled.store(false, Ordering::SeqCst);
        Arc::clone(&self.cancelled)
    }

    pub fn cancel(&self) {
        self.cancelled.store(true, Ordering::SeqCst);
    }
}

#[tauri::command]
pub async fn get_workspace_document_info(
    path: String,
    password: Option<String>,
) -> Result<WorkspaceDocumentInfoResponse, String> {
    tauri::async_runtime::spawn_blocking(move || {
        inspect_workspace_document(&PathBuf::from(path), password.as_deref())
    })
    .await
    .map_err(|err| format!("Failed to inspect workspace document: {err}"))?
}

#[tauri::command]
pub async fn get_workspace_page_references(
    path: String,
    password: Option<String>,
) -> Result<Vec<WorkspaceBackendPageInfo>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        extract_workspace_page_references(&PathBuf::from(path), password.as_deref())
    })
    .await
    .map_err(|err| format!("Failed to inspect page references: {err}"))?
}

#[tauri::command]
pub async fn validate_workspace_operation(
    request: WorkspaceOperationValidationRequest,
) -> Result<WorkspaceOperationValidationResult, String> {
    tauri::async_runtime::spawn_blocking(move || validate_workspace_operation_request(&request))
        .await
        .map_err(|err| format!("Workspace validation worker failed: {err}"))
}

#[tauri::command]
pub async fn apply_workspace_page_operations(
    app: AppHandle,
    cancel_state: State<'_, WorkspaceCancelState>,
    request: WorkspaceApplyPagesRequest,
) -> Result<WorkspaceExportSummary, String> {
    let cancel_flag = cancel_state.reset();
    let app_handle = app.clone();

    tauri::async_runtime::spawn_blocking(move || {
        execute_apply_workspace_pages(request, cancel_flag, |payload| {
            let _ = app_handle.emit("workspace-progress", payload);
        })
    })
    .await
    .map_err(|err| format!("Workspace processing worker failed: {err}"))?
}

#[tauri::command]
pub async fn copy_pages_between_pdfs(
    app: AppHandle,
    cancel_state: State<'_, WorkspaceCancelState>,
    request: WorkspaceCrossDocCopyMoveRequest,
) -> Result<WorkspaceCrossDocResult, String> {
    let cancel_flag = cancel_state.reset();
    let app_handle = app.clone();

    tauri::async_runtime::spawn_blocking(move || {
        execute_copy_pages_between_pdfs(request, cancel_flag, |payload| {
            let _ = app_handle.emit("workspace-progress", payload);
        })
    })
    .await
    .map_err(|err| format!("Cross-document copy worker failed: {err}"))?
}

#[tauri::command]
pub async fn move_pages_between_pdfs(
    app: AppHandle,
    cancel_state: State<'_, WorkspaceCancelState>,
    request: WorkspaceCrossDocCopyMoveRequest,
) -> Result<WorkspaceCrossDocResult, String> {
    let cancel_flag = cancel_state.reset();
    let app_handle = app.clone();

    tauri::async_runtime::spawn_blocking(move || {
        execute_move_pages_between_pdfs(request, cancel_flag, |payload| {
            let _ = app_handle.emit("workspace-progress", payload);
        })
    })
    .await
    .map_err(|err| format!("Cross-document move worker failed: {err}"))?
}

#[tauri::command]
pub async fn export_workspace_pages(
    app: AppHandle,
    cancel_state: State<'_, WorkspaceCancelState>,
    request: WorkspaceExportPagesRequest,
) -> Result<WorkspaceExportSummary, String> {
    let cancel_flag = cancel_state.reset();
    let app_handle = app.clone();

    tauri::async_runtime::spawn_blocking(move || {
        execute_export_workspace_pages(request, cancel_flag, |payload| {
            let _ = app_handle.emit("workspace-progress", payload);
        })
    })
    .await
    .map_err(|err| format!("Workspace export worker failed: {err}"))?
}

#[tauri::command]
pub async fn export_workspace_document(
    app: AppHandle,
    cancel_state: State<'_, WorkspaceCancelState>,
    request: WorkspaceBulkExportRequest,
) -> Result<WorkspaceExportSummary, String> {
    let cancel_flag = cancel_state.reset();
    let app_handle = app.clone();

    tauri::async_runtime::spawn_blocking(move || {
        execute_bulk_workspace_export(request, cancel_flag, |payload| {
            let _ = app_handle.emit("workspace-progress", payload);
        })
    })
    .await
    .map_err(|err| format!("Bulk workspace export worker failed: {err}"))?
}

#[tauri::command]
pub async fn validate_workspace_export(
    request: WorkspaceOperationValidationRequest,
) -> Result<WorkspaceOperationValidationResult, String> {
    tauri::async_runtime::spawn_blocking(move || validate_workspace_export_request(request))
        .await
        .map_err(|err| format!("Export validation worker failed: {err}"))
}

#[tauri::command]
pub fn cancel_workspace_operation(cancel_state: State<'_, WorkspaceCancelState>) -> bool {
    cancel_state.cancel();
    true
}
