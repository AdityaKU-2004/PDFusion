use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use tauri::{AppHandle, State};

use crate::models::flatten::{FlattenInspectionReport, FlattenPdfRequest, FlattenPdfResult};
use crate::services::pdf::flatten_service;

pub struct FlattenCancelState {
    pub cancel_flag: Arc<AtomicBool>,
}

impl Default for FlattenCancelState {
    fn default() -> Self {
        Self {
            cancel_flag: Arc::new(AtomicBool::new(false)),
        }
    }
}

#[tauri::command]
pub async fn inspect_flatten_targets(
    path: String,
    password: Option<String>,
) -> Result<FlattenInspectionReport, String> {
    tauri::async_runtime::spawn_blocking(move || {
        flatten_service::inspect_flatten_targets(Path::new(&path), password.as_deref())
    })
    .await
    .map_err(|e| format!("Flatten inspection worker failed: {e}"))?
}

#[tauri::command]
pub async fn flatten_pdf(
    app: AppHandle,
    state: State<'_, FlattenCancelState>,
    request: FlattenPdfRequest,
) -> Result<FlattenPdfResult, String> {
    let cancel_flag = Arc::clone(&state.cancel_flag);
    cancel_flag.store(false, Ordering::SeqCst);

    tauri::async_runtime::spawn_blocking(move || {
        flatten_service::flatten_pdf(Some(&app), Some(cancel_flag), &request)
    })
    .await
    .map_err(|e| format!("Flatten worker failed: {e}"))?
}

#[tauri::command]
pub fn cancel_flatten_operation(state: State<'_, FlattenCancelState>) -> bool {
    state.cancel_flag.store(true, Ordering::SeqCst);
    true
}
