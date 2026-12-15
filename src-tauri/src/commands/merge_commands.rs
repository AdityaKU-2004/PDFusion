use std::path::PathBuf;
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use tauri::{AppHandle, Emitter, State};

use crate::models::merge::{
    MergePdfsRequest, MergePreviewInfo, MergeResultSummary, MergeValidationResult,
    OutputValidationReport,
};
use crate::services::pdf::{document_service, merge_service};
use crate::utils::pdf_validation::validate_merged_output_file;

pub struct MergeCancelState {
    pub cancel_flag: Arc<AtomicBool>,
}

impl Default for MergeCancelState {
    fn default() -> Self {
        Self {
            cancel_flag: Arc::new(AtomicBool::new(false)),
        }
    }
}

#[tauri::command]
pub async fn merge_pdfs(
    app: AppHandle,
    state: State<'_, MergeCancelState>,
    request: MergePdfsRequest,
) -> Result<MergeResultSummary, String> {
    let cancel_flag = Arc::clone(&state.cancel_flag);
    cancel_flag.store(false, Ordering::SeqCst);

    tauri::async_runtime::spawn_blocking(move || {
        merge_service::merge_pdfs_with_progress(&request, cancel_flag, |progress| {
            let _ = app.emit("merge-progress", &progress);
        })
    })
    .await
    .map_err(|e| format!("Merge worker failed: {e}"))?
}

#[tauri::command]
pub async fn validate_merge_sources(
    request: MergePdfsRequest,
) -> Result<MergeValidationResult, String> {
    tauri::async_runtime::spawn_blocking(move || merge_service::validate_merge_sources(&request))
        .await
        .map_err(|e| format!("Validation worker failed: {e}"))
}

#[tauri::command]
pub async fn get_merge_preview_info(
    request: MergePdfsRequest,
) -> Result<MergePreviewInfo, String> {
    tauri::async_runtime::spawn_blocking(move || merge_service::get_merge_preview_info(&request))
        .await
        .map_err(|e| format!("Preview info worker failed: {e}"))?
}

#[tauri::command]
pub fn cancel_merge_operation(state: State<'_, MergeCancelState>) -> bool {
    state.cancel_flag.store(true, Ordering::SeqCst);
    true
}

#[tauri::command]
pub async fn get_pdf_page_count(
    path: String,
    password: Option<String>,
) -> Result<u32, String> {
    tauri::async_runtime::spawn_blocking(move || {
        document_service::get_pdf_page_count(&path, password.as_deref())
    })
    .await
    .map_err(|e| format!("Page count worker failed: {e}"))?
}

#[tauri::command]
pub async fn validate_output_pdf(
    output_path: String,
    expected_pages: u32,
) -> Result<OutputValidationReport, String> {
    tauri::async_runtime::spawn_blocking(move || {
        validate_merged_output_file(&PathBuf::from(output_path), expected_pages)
    })
    .await
    .map_err(|e| format!("Output validation worker failed: {e}"))?
}

#[tauri::command]
pub fn show_in_folder(path: String) -> Result<(), String> {
    if path.trim().is_empty() || path.contains('\0') {
        return Err("Invalid file path provided.".to_string());
    }

    let raw_target = PathBuf::from(&path);
    let target = std::fs::canonicalize(&raw_target)
        .map_err(|_| "File or directory no longer exists at that location.".to_string())?;

    #[cfg(target_os = "windows")]
    {
        let target_str = target.to_string_lossy().into_owned();
        Command::new("explorer")
            .args(["/select,", &target_str])
            .spawn()
            .map_err(|e| format!("Failed to open Explorer: {e}"))?;
    }

    #[cfg(target_os = "macos")]
    {
        let target_str = target.to_string_lossy().into_owned();
        Command::new("open")
            .args(["-R", &target_str])
            .spawn()
            .map_err(|e| format!("Failed to open Finder: {e}"))?;
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let open_dir = if target.is_dir() {
            target.as_path()
        } else {
            target.parent().unwrap_or(target.as_path())
        };
        Command::new("xdg-open")
            .arg(open_dir)
            .spawn()
            .map_err(|e| format!("Failed to open file manager: {e}"))?;
    }

    Ok(())
}
