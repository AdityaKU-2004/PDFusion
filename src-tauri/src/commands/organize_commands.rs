use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use tauri::{AppHandle, Emitter, State};

use crate::models::page_operation::{
    DeletePdfPagesRequest, DuplicatePdfPagesRequest, OrganizePdfRequest, OrganizeResultSummary,
    RotatePdfPagesRequest,
};
use crate::services::pdf::organize_service;

pub struct OrganizeCancelState {
    pub cancel_flag: Arc<AtomicBool>,
}

impl Default for OrganizeCancelState {
    fn default() -> Self {
        Self {
            cancel_flag: Arc::new(AtomicBool::new(false)),
        }
    }
}

#[tauri::command]
pub async fn organize_pdf_pages(
    app: AppHandle,
    state: State<'_, OrganizeCancelState>,
    request: OrganizePdfRequest,
) -> Result<OrganizeResultSummary, String> {
    let cancel_flag = Arc::clone(&state.cancel_flag);
    cancel_flag.store(false, Ordering::SeqCst);

    tauri::async_runtime::spawn_blocking(move || {
        organize_service::organize_pdf_pages_with_progress(&request, cancel_flag, |progress| {
            let _ = app.emit("organize-progress", &progress);
        })
    })
    .await
    .map_err(|e| format!("Organize worker failed: {e}"))?
}

#[tauri::command]
pub async fn rotate_pdf_pages(
    app: AppHandle,
    state: State<'_, OrganizeCancelState>,
    request: RotatePdfPagesRequest,
) -> Result<OrganizeResultSummary, String> {
    let cancel_flag = Arc::clone(&state.cancel_flag);
    cancel_flag.store(false, Ordering::SeqCst);

    tauri::async_runtime::spawn_blocking(move || {
        organize_service::rotate_pdf_pages_with_progress(&request, cancel_flag, |progress| {
            let _ = app.emit("organize-progress", &progress);
        })
    })
    .await
    .map_err(|e| format!("Rotate worker failed: {e}"))?
}

#[tauri::command]
pub async fn delete_pdf_pages(
    app: AppHandle,
    state: State<'_, OrganizeCancelState>,
    request: DeletePdfPagesRequest,
) -> Result<OrganizeResultSummary, String> {
    let cancel_flag = Arc::clone(&state.cancel_flag);
    cancel_flag.store(false, Ordering::SeqCst);

    tauri::async_runtime::spawn_blocking(move || {
        organize_service::delete_pdf_pages_with_progress(&request, cancel_flag, |progress| {
            let _ = app.emit("organize-progress", &progress);
        })
    })
    .await
    .map_err(|e| format!("Delete pages worker failed: {e}"))?
}

#[tauri::command]
pub async fn duplicate_pdf_pages(
    app: AppHandle,
    state: State<'_, OrganizeCancelState>,
    request: DuplicatePdfPagesRequest,
) -> Result<OrganizeResultSummary, String> {
    let cancel_flag = Arc::clone(&state.cancel_flag);
    cancel_flag.store(false, Ordering::SeqCst);

    tauri::async_runtime::spawn_blocking(move || {
        organize_service::duplicate_pdf_pages_with_progress(&request, cancel_flag, |progress| {
            let _ = app.emit("organize-progress", &progress);
        })
    })
    .await
    .map_err(|e| format!("Duplicate pages worker failed: {e}"))?
}

#[tauri::command]
pub async fn get_pdf_page_rotations(
    path: String,
    password: Option<String>,
) -> Result<Vec<(u32, i64)>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        organize_service::get_source_page_rotations(&path, password.as_deref())
    })
    .await
    .map_err(|e| format!("Rotation inspection worker failed: {e}"))?
}

#[tauri::command]
pub fn cancel_organize_operation(state: State<'_, OrganizeCancelState>) -> bool {
    state.cancel_flag.store(true, Ordering::SeqCst);
    true
}
