use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::Serialize;
use tauri::AppHandle;

use crate::errors::sanitize_error_text;
use crate::models::phase9::{DiagnosticReportRequest, DiagnosticReportResult};
use crate::services::compression_service::check_ghostscript_status;
use crate::services::history_service::{count_completed_history_in_path, history_db_path};
use crate::services::page_operation_service::check_workspace_path_safety;
use crate::services::temp_file_manager::TempFileManager;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct SanitizedDiagnosticPayload {
    app_name: &'static str,
    app_version: &'static str,
    os: &'static str,
    arch: &'static str,
    generated_at: String,
    ghostscript_available: bool,
    ghostscript_version: Option<String>,
    temp_file_count: usize,
    temp_storage_bytes: u64,
    history_completed_count: usize,
    history_db_bytes: u64,
    sanitized_errors: Vec<String>,
    user_notes: Option<String>,
}

fn current_utc_stamp() -> String {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();
    format!("unix-{secs}")
}

pub fn generate_diagnostic_report_file(
    app: Option<&AppHandle>,
    request: &DiagnosticReportRequest,
) -> Result<DiagnosticReportResult, String> {
    check_workspace_path_safety(&request.output_path)?;
    let out_path = Path::new(&request.output_path);
    let parent = out_path
        .parent()
        .ok_or_else(|| "Invalid diagnostic report destination folder.".to_string())?;
    if !parent.exists() {
        return Err("Diagnostic report destination folder does not exist.".to_string());
    }

    let ext = out_path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();
    if ext != "json" && ext != "txt" {
        return Err("Diagnostic report output must use .json or .txt extension.".to_string());
    }

    let gs = check_ghostscript_status();
    let temp_files = TempFileManager::list_app_temp_files(None).unwrap_or_default();
    let temp_storage_bytes: u64 = temp_files.iter().map(|f| f.size_bytes).sum();

    let (history_completed_count, history_db_bytes) = app
        .and_then(|handle| history_db_path(handle).ok())
        .map(|p| count_completed_history_in_path(&p))
        .unwrap_or((0, 0));

    let generated_at = current_utc_stamp();
    let sanitized_errors: Vec<String> = request
        .recent_errors
        .iter()
        .take(50)
        .map(|entry| sanitize_error_text(entry))
        .collect();

    let payload = SanitizedDiagnosticPayload {
        app_name: "PDFusion",
        app_version: env!("CARGO_PKG_VERSION"),
        os: std::env::consts::OS,
        arch: std::env::consts::ARCH,
        generated_at: generated_at.clone(),
        ghostscript_available: gs.installed,
        ghostscript_version: gs.version,
        temp_file_count: temp_files.len(),
        temp_storage_bytes,
        history_completed_count,
        history_db_bytes,
        sanitized_errors,
        user_notes: request.notes.as_deref().map(sanitize_error_text),
    };

    let serialized = serde_json::to_string_pretty(&payload)
        .map_err(|e| format!("Failed to encode diagnostic report: {e}"))?;

    let tmp = parent.join(format!(".diagnostic_report_{}.tmp", std::process::id()));
    std::fs::write(&tmp, serialized.as_bytes())
        .map_err(|e| format!("Failed to write diagnostic report: {e}"))?;
    let size_bytes = std::fs::metadata(&tmp).map(|m| m.len()).unwrap_or(0);
    if size_bytes == 0 {
        let _ = std::fs::remove_file(&tmp);
        return Err("Diagnostic report write produced an empty file.".to_string());
    }
    std::fs::rename(&tmp, out_path)
        .map_err(|e| format!("Failed to finalize diagnostic report: {e}"))?;

    Ok(DiagnosticReportResult {
        output_path: request.output_path.clone(),
        size_bytes,
        generated_at,
    })
}
