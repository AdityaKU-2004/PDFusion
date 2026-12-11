use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use tauri::{AppHandle, Emitter, State};

use crate::models::split::{
    ExtractPagesRequest, SplitByIntervalRequest, SplitByRangesRequest, SplitEqualGroupsRequest,
    SplitEveryPageRequest, SplitResultSummary, SplitValidationResult, ValidateGeneratedPdfCheck,
    ValidateGeneratedPdfsResult, ValidateSplitConfigurationRequest,
};
use crate::services::pdf::split_service;
use crate::utils::pdf_validation::validate_generated_pdfs_list;

pub struct SplitCancelState {
    pub cancel_flag: Arc<AtomicBool>,
}

impl Default for SplitCancelState {
    fn default() -> Self {
        Self {
            cancel_flag: Arc::new(AtomicBool::new(false)),
        }
    }
}

#[tauri::command]
pub async fn extract_pdf_pages(
    app: AppHandle,
    state: State<'_, SplitCancelState>,
    request: ExtractPagesRequest,
) -> Result<SplitResultSummary, String> {
    let cancel_flag = Arc::clone(&state.cancel_flag);
    cancel_flag.store(false, Ordering::SeqCst);

    tauri::async_runtime::spawn_blocking(move || {
        split_service::extract_pdf_pages_with_progress(&request, cancel_flag, |progress| {
            let _ = app.emit("split-progress", &progress);
        })
    })
    .await
    .map_err(|e| format!("Split extraction worker failed: {e}"))?
}

#[tauri::command]
pub async fn split_pdf_by_ranges(
    app: AppHandle,
    state: State<'_, SplitCancelState>,
    request: SplitByRangesRequest,
) -> Result<SplitResultSummary, String> {
    let cancel_flag = Arc::clone(&state.cancel_flag);
    cancel_flag.store(false, Ordering::SeqCst);

    tauri::async_runtime::spawn_blocking(move || {
        split_service::split_pdf_by_ranges_with_progress(&request, cancel_flag, |progress| {
            let _ = app.emit("split-progress", &progress);
        })
    })
    .await
    .map_err(|e| format!("Range split worker failed: {e}"))?
}

#[tauri::command]
pub async fn split_pdf_every_page(
    app: AppHandle,
    state: State<'_, SplitCancelState>,
    request: SplitEveryPageRequest,
) -> Result<SplitResultSummary, String> {
    let cancel_flag = Arc::clone(&state.cancel_flag);
    cancel_flag.store(false, Ordering::SeqCst);

    tauri::async_runtime::spawn_blocking(move || {
        split_service::split_pdf_every_page_with_progress(&request, cancel_flag, |progress| {
            let _ = app.emit("split-progress", &progress);
        })
    })
    .await
    .map_err(|e| format!("Burst split worker failed: {e}"))?
}

#[tauri::command]
pub async fn split_pdf_by_interval(
    app: AppHandle,
    state: State<'_, SplitCancelState>,
    request: SplitByIntervalRequest,
) -> Result<SplitResultSummary, String> {
    let cancel_flag = Arc::clone(&state.cancel_flag);
    cancel_flag.store(false, Ordering::SeqCst);

    tauri::async_runtime::spawn_blocking(move || {
        split_service::split_pdf_by_interval_with_progress(&request, cancel_flag, |progress| {
            let _ = app.emit("split-progress", &progress);
        })
    })
    .await
    .map_err(|e| format!("Interval split worker failed: {e}"))?
}

#[tauri::command]
pub async fn split_pdf_equal_groups(
    app: AppHandle,
    state: State<'_, SplitCancelState>,
    request: SplitEqualGroupsRequest,
) -> Result<SplitResultSummary, String> {
    let cancel_flag = Arc::clone(&state.cancel_flag);
    cancel_flag.store(false, Ordering::SeqCst);

    tauri::async_runtime::spawn_blocking(move || {
        split_service::split_pdf_equal_groups_with_progress(&request, cancel_flag, |progress| {
            let _ = app.emit("split-progress", &progress);
        })
    })
    .await
    .map_err(|e| format!("Equal-group split worker failed: {e}"))?
}

#[tauri::command]
pub async fn validate_split_configuration(
    request: ValidateSplitConfigurationRequest,
) -> Result<SplitValidationResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        split_service::validate_split_configuration(&request)
    })
    .await
    .map_err(|e| format!("Split validation worker failed: {e}"))
}

#[tauri::command]
pub async fn validate_generated_pdfs(
    checks: Vec<ValidateGeneratedPdfCheck>,
) -> Result<ValidateGeneratedPdfsResult, String> {
    tauri::async_runtime::spawn_blocking(move || validate_generated_pdfs_list(&checks))
        .await
        .map_err(|e| format!("Generated PDF validation worker failed: {e}"))
}

#[tauri::command]
pub fn cancel_split_operation(state: State<'_, SplitCancelState>) -> bool {
    state.cancel_flag.store(true, Ordering::SeqCst);
    true
}
