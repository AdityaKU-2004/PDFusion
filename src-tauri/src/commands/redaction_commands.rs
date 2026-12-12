use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use tauri::{AppHandle, Emitter, State};

use crate::models::redaction::{
    ApplyPdfRedactionsRequest, GetPdfTextPositionsRequest, PdfTextPositionItem,
    PrepareRedactionRequest, RedactionPrepInfo, RedactionPreviewInfo, RedactionResultSummary,
    RedactionValidationResult, RedactionVerificationReport, SearchPdfMatchItem,
    SearchPdfTextRequest, ValidateRedactionRegionsRequest, VerifyRedactedPdfRequest,
};
use crate::services::pdf::redaction::redaction_service;

pub struct RedactionCancelState {
    pub cancel_flag: Arc<AtomicBool>,
}

impl Default for RedactionCancelState {
    fn default() -> Self {
        Self {
            cancel_flag: Arc::new(AtomicBool::new(false)),
        }
    }
}

#[tauri::command]
pub async fn get_pdf_text_positions(
    request: GetPdfTextPositionsRequest,
) -> Result<Vec<PdfTextPositionItem>, String> {
    tauri::async_runtime::spawn_blocking(move || redaction_service::get_pdf_text_positions(&request))
        .await
        .map_err(|e| format!("Text position extraction worker failed: {e}"))?
}

#[tauri::command]
pub async fn search_pdf_text(
    request: SearchPdfTextRequest,
) -> Result<Vec<SearchPdfMatchItem>, String> {
    tauri::async_runtime::spawn_blocking(move || redaction_service::search_pdf_text(&request))
        .await
        .map_err(|e| format!("PDF search worker failed: {e}"))?
}

#[tauri::command]
pub async fn prepare_redaction(
    request: PrepareRedactionRequest,
) -> Result<RedactionPrepInfo, String> {
    tauri::async_runtime::spawn_blocking(move || redaction_service::prepare_redaction(&request))
        .await
        .map_err(|e| format!("Redaction preparation worker failed: {e}"))?
}

#[tauri::command]
pub async fn validate_redaction_regions(
    request: ValidateRedactionRegionsRequest,
) -> Result<RedactionValidationResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        redaction_service::validate_redaction_regions(&request)
    })
    .await
    .map_err(|e| format!("Redaction validation worker failed: {e}"))
}

#[tauri::command]
pub async fn apply_pdf_redactions(
    app: AppHandle,
    state: State<'_, RedactionCancelState>,
    request: ApplyPdfRedactionsRequest,
) -> Result<RedactionResultSummary, String> {
    let cancel_flag = Arc::clone(&state.cancel_flag);
    cancel_flag.store(false, Ordering::SeqCst);

    tauri::async_runtime::spawn_blocking(move || {
        redaction_service::apply_pdf_redactions_with_progress(&request, cancel_flag, |progress| {
            let _ = app.emit("redaction-progress", &progress);
        })
    })
    .await
    .map_err(|e| format!("Redaction worker failed: {e}"))?
}

#[tauri::command]
pub async fn verify_redacted_pdf(
    request: VerifyRedactedPdfRequest,
) -> Result<RedactionVerificationReport, String> {
    tauri::async_runtime::spawn_blocking(move || redaction_service::verify_redacted_pdf(&request))
        .await
        .map_err(|e| format!("Redaction verification worker failed: {e}"))?
}

#[tauri::command]
pub async fn get_redaction_preview_info(
    request: PrepareRedactionRequest,
) -> Result<RedactionPreviewInfo, String> {
    tauri::async_runtime::spawn_blocking(move || {
        redaction_service::get_redaction_preview_info(&request)
    })
    .await
    .map_err(|e| format!("Redaction preview worker failed: {e}"))?
}

#[tauri::command]
pub fn cancel_redaction_operation(state: State<'_, RedactionCancelState>) -> bool {
    state.cancel_flag.store(true, Ordering::SeqCst);
    true
}
