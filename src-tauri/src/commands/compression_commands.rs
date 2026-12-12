use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use tauri::{AppHandle, Emitter, State};

use crate::models::compression::{
    CompressMultiplePdfsRequest, CompressPdfRequest, CompressedOutputValidation,
    CompressionBatchSummary, CompressionJobResult, CompressionPresetDefinition,
    CompressionProgressSnapshot, CompressionSourceInfo, GetCompressionInfoRequest,
    GhostscriptStatus, ValidateCompressedPdfRequest,
};
use crate::services::compression_progress::CompressionProgressTracker;
use crate::services::compression_service;

pub struct CompressionCancelState {
    pub cancel_flag: Arc<AtomicBool>,
    pub tracker: CompressionProgressTracker,
}

impl Default for CompressionCancelState {
    fn default() -> Self {
        Self {
            cancel_flag: Arc::new(AtomicBool::new(false)),
            tracker: CompressionProgressTracker::default(),
        }
    }
}

#[tauri::command]
pub async fn check_ghostscript() -> Result<GhostscriptStatus, String> {
    tauri::async_runtime::spawn_blocking(compression_service::check_ghostscript_status)
        .await
        .map_err(|e| format!("Ghostscript check worker failed: {e}"))
}

#[tauri::command]
pub async fn get_compression_info(
    request: GetCompressionInfoRequest,
) -> Result<CompressionSourceInfo, String> {
    tauri::async_runtime::spawn_blocking(move || {
        compression_service::get_compression_info(
            &request.source_path,
            request.password.as_deref(),
        )
    })
    .await
    .map_err(|e| format!("PDF inspection worker failed: {e}"))?
}

#[tauri::command]
pub async fn get_compression_presets() -> Result<Vec<CompressionPresetDefinition>, String> {
    Ok(compression_service::list_compression_presets())
}

#[tauri::command]
pub async fn compress_pdf(
    app: AppHandle,
    state: State<'_, CompressionCancelState>,
    request: CompressPdfRequest,
) -> Result<CompressionJobResult, String> {
    let cancel_flag = Arc::clone(&state.cancel_flag);
    cancel_flag.store(false, Ordering::SeqCst);
    let tracker = state.tracker.clone();

    tauri::async_runtime::spawn_blocking(move || {
        compression_service::compress_pdf_with_progress(
            &request,
            cancel_flag,
            &tracker,
            |progress| {
                let _ = app.emit("compression-progress", &progress);
            },
        )
    })
    .await
    .map_err(|e| format!("PDF compression worker failed: {e}"))?
}

#[tauri::command]
pub async fn compress_multiple_pdfs(
    app: AppHandle,
    state: State<'_, CompressionCancelState>,
    request: CompressMultiplePdfsRequest,
) -> Result<CompressionBatchSummary, String> {
    let cancel_flag = Arc::clone(&state.cancel_flag);
    cancel_flag.store(false, Ordering::SeqCst);
    let tracker = state.tracker.clone();

    tauri::async_runtime::spawn_blocking(move || {
        compression_service::compress_multiple_pdfs_with_progress(
            &request,
            cancel_flag,
            &tracker,
            |progress| {
                let _ = app.emit("compression-progress", &progress);
            },
        )
    })
    .await
    .map_err(|e| format!("Batch compression worker failed: {e}"))?
}

#[tauri::command]
pub fn cancel_compression(state: State<'_, CompressionCancelState>) -> bool {
    state.cancel_flag.store(true, Ordering::SeqCst);
    true
}

#[tauri::command]
pub async fn validate_compressed_pdf(
    request: ValidateCompressedPdfRequest,
) -> Result<CompressedOutputValidation, String> {
    tauri::async_runtime::spawn_blocking(move || {
        compression_service::validate_compressed_pdf(&request)
    })
    .await
    .map_err(|e| format!("Compressed PDF validation worker failed: {e}"))?
}

#[tauri::command]
pub fn get_compression_progress(
    state: State<'_, CompressionCancelState>,
) -> CompressionProgressSnapshot {
    state.tracker.get_snapshot()
}

#[tauri::command]
pub async fn discard_compressed_file(
    source_path: String,
    output_path: String,
) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        compression_service::discard_compressed_file(&source_path, &output_path)
    })
    .await
    .map_err(|e| format!("Discard output worker failed: {e}"))?
}

#[tauri::command]
pub async fn export_compressed_copy(
    compressed_source_path: String,
    original_source_path: String,
    destination_path: String,
    overwrite: bool,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        compression_service::export_compressed_copy(
            &compressed_source_path,
            &original_source_path,
            &destination_path,
            overwrite,
        )
    })
    .await
    .map_err(|e| format!("Export copy worker failed: {e}"))?
}
