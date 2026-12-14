use tauri::{AppHandle, State};

use crate::models::phase9::{
    BackendExportJob, DiagnosticReportRequest, DiagnosticReportResult, ExportJobRequest,
    ExportQueueProgressEvent, HistoryExportRequest, HistoryExportResult, HistorySearchQuery,
    HistorySearchResult, OutputValidationReportExtended, PersistedOperationHistoryRecord,
    StorageInformation, TempCleanupResult, TemporaryFileEntry, ValidatePdfOutputRequest,
    WorkspaceRecoverySnapshot,
};
use crate::services::diagnostics_service::generate_diagnostic_report_file;
use crate::services::export_manager::execute_backend_export_job;
use crate::services::export_queue::ExportQueueManager;
use crate::services::history_service::{
    clear_history_in_path, delete_entry_in_path, export_history_report_file, history_db_path,
    query_entries_in_path, save_entry_in_path,
};
use crate::services::output_validation::validate_pdf_output as run_validate_pdf_output;
use crate::services::storage_service::{
    cleanup_temporary_files_service, collect_storage_information, list_temporary_files,
};
use crate::services::temp_file_manager::TempFileManager;
use crate::services::workspace_recovery::{
    discard_recovery_in_path, load_recovery_state_from_path, save_snapshot_to_path,
    workspace_recovery_path,
};

#[tauri::command]
pub fn create_export_job(
    queue: State<'_, ExportQueueManager>,
    request: ExportJobRequest,
) -> Result<BackendExportJob, String> {
    queue.create_job(request)
}

#[tauri::command]
pub fn get_export_queue(
    queue: State<'_, ExportQueueManager>,
) -> Result<Vec<BackendExportJob>, String> {
    queue.get_queue()
}

#[tauri::command]
pub async fn start_export_job(
    app: AppHandle,
    queue: State<'_, ExportQueueManager>,
    temp_manager: State<'_, TempFileManager>,
    job_id: String,
) -> Result<BackendExportJob, String> {
    let queue_cloned = queue.inner().clone();
    let temp_cloned = temp_manager.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        execute_backend_export_job(Some(&app), &queue_cloned, &temp_cloned, &job_id)
    })
    .await
    .map_err(|e| format!("Export job worker failed: {e}"))?
}

#[tauri::command]
pub fn cancel_export_job(
    queue: State<'_, ExportQueueManager>,
    job_id: String,
) -> Result<bool, String> {
    queue.cancel_job(&job_id)
}

#[tauri::command]
pub fn retry_export_job(
    queue: State<'_, ExportQueueManager>,
    job_id: String,
) -> Result<BackendExportJob, String> {
    queue.retry_job(&job_id)
}

#[tauri::command]
pub fn remove_export_job(
    queue: State<'_, ExportQueueManager>,
    job_id: String,
) -> Result<bool, String> {
    queue.remove_job(&job_id)
}

#[tauri::command]
pub fn clear_completed_export_jobs(
    queue: State<'_, ExportQueueManager>,
) -> Result<usize, String> {
    queue.clear_completed()
}

#[tauri::command]
pub fn get_export_progress(
    queue: State<'_, ExportQueueManager>,
    job_id: Option<String>,
) -> Option<ExportQueueProgressEvent> {
    queue.get_progress(job_id.as_deref())
}

#[tauri::command]
pub async fn validate_pdf_output(
    queue: State<'_, ExportQueueManager>,
    request: ValidatePdfOutputRequest,
) -> Result<OutputValidationReportExtended, String> {
    let report = tauri::async_runtime::spawn_blocking(move || run_validate_pdf_output(&request))
        .await
        .map_err(|e| format!("Output validation worker failed: {e}"))??;
    queue.store_validation_report(report.clone());
    Ok(report)
}

#[tauri::command]
pub fn get_output_validation_report(
    queue: State<'_, ExportQueueManager>,
    output_path: String,
) -> Result<OutputValidationReportExtended, String> {
    if let Some(cached) = queue.get_validation_report(&output_path) {
        return Ok(cached);
    }
    let req = ValidatePdfOutputRequest {
        output_path,
        operation_type: None,
        expected_page_count: None,
        original_size_bytes: None,
        expected_rotations: None,
        removed_metadata_keys: None,
        disallowed_text_snippets: None,
    };
    let report = run_validate_pdf_output(&req)?;
    queue.store_validation_report(report.clone());
    Ok(report)
}

#[tauri::command]
pub fn get_operation_history(app: AppHandle) -> Result<HistorySearchResult, String> {
    let db_path = history_db_path(&app)?;
    query_entries_in_path(
        &db_path,
        &HistorySearchQuery {
            search_query: None,
            operation_type: None,
            status: None,
            date_from: None,
            date_to: None,
            sort_order: Some("newest".to_string()),
            limit: Some(1000),
            offset: Some(0),
        },
    )
}

#[tauri::command]
pub fn search_operation_history(
    app: AppHandle,
    query: HistorySearchQuery,
) -> Result<HistorySearchResult, String> {
    let db_path = history_db_path(&app)?;
    query_entries_in_path(&db_path, &query)
}

#[tauri::command]
pub fn filter_operation_history(
    app: AppHandle,
    query: HistorySearchQuery,
) -> Result<HistorySearchResult, String> {
    let db_path = history_db_path(&app)?;
    query_entries_in_path(&db_path, &query)
}

#[tauri::command]
pub fn save_operation_history_entry(
    app: AppHandle,
    entry: PersistedOperationHistoryRecord,
) -> Result<(), String> {
    let db_path = history_db_path(&app)?;
    save_entry_in_path(&db_path, entry)
}

#[tauri::command]
pub fn delete_history_entry(app: AppHandle, id: String) -> Result<(), String> {
    let db_path = history_db_path(&app)?;
    delete_entry_in_path(&db_path, &id)
}

#[tauri::command]
pub fn clear_operation_history(app: AppHandle) -> Result<(), String> {
    let db_path = history_db_path(&app)?;
    clear_history_in_path(&db_path)
}

#[tauri::command]
pub async fn export_operation_history(
    app: AppHandle,
    request: HistoryExportRequest,
) -> Result<HistoryExportResult, String> {
    let db_path = history_db_path(&app)?;
    tauri::async_runtime::spawn_blocking(move || export_history_report_file(&db_path, &request))
        .await
        .map_err(|e| format!("History export worker failed: {e}"))?
}

#[tauri::command]
pub fn get_workspace_recovery_state(
    app: AppHandle,
) -> Result<Option<WorkspaceRecoverySnapshot>, String> {
    let path = workspace_recovery_path(&app)?;
    load_recovery_state_from_path(&path)
}

#[tauri::command]
pub fn restore_workspace(
    app: AppHandle,
) -> Result<Option<WorkspaceRecoverySnapshot>, String> {
    let path = workspace_recovery_path(&app)?;
    load_recovery_state_from_path(&path)
}

#[tauri::command]
pub fn discard_workspace_recovery(app: AppHandle) -> Result<(), String> {
    let path = workspace_recovery_path(&app)?;
    discard_recovery_in_path(&path)
}

#[tauri::command]
pub fn save_workspace_snapshot(
    app: AppHandle,
    snapshot: WorkspaceRecoverySnapshot,
) -> Result<(), String> {
    let path = workspace_recovery_path(&app)?;
    save_snapshot_to_path(&path, snapshot)
}

#[tauri::command]
pub fn get_storage_information(
    app: AppHandle,
    thumbnail_cache_count: usize,
    thumbnail_cache_estimated_bytes: u64,
    export_directory: String,
) -> Result<StorageInformation, String> {
    collect_storage_information(
        &app,
        thumbnail_cache_count,
        thumbnail_cache_estimated_bytes,
        export_directory,
    )
}

#[tauri::command]
pub fn clear_thumbnail_cache() -> Result<bool, String> {
    // Thumbnail cache is held in frontend PDF.js memory; backend confirms clean ack
    Ok(true)
}

#[tauri::command]
pub async fn cleanup_temporary_files(
    max_age_hours: Option<u64>,
) -> Result<TempCleanupResult, String> {
    let hours = max_age_hours.unwrap_or(0);
    tauri::async_runtime::spawn_blocking(move || cleanup_temporary_files_service(hours))
        .await
        .map_err(|e| format!("Temp cleanup worker failed: {e}"))?
}

#[tauri::command]
pub fn get_temporary_file_information() -> Result<Vec<TemporaryFileEntry>, String> {
    list_temporary_files()
}

#[tauri::command]
pub async fn generate_diagnostic_report(
    app: AppHandle,
    request: DiagnosticReportRequest,
) -> Result<DiagnosticReportResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        generate_diagnostic_report_file(Some(&app), &request)
    })
    .await
    .map_err(|e| format!("Diagnostic report worker failed: {e}"))?
}
