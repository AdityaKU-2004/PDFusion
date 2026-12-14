use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ValidationCheckItem {
    pub name: String,
    pub passed: bool,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ValidatePdfOutputRequest {
    pub output_path: String,
    pub operation_type: Option<String>,
    pub expected_page_count: Option<u32>,
    pub original_size_bytes: Option<u64>,
    pub expected_rotations: Option<Vec<(u32, i64)>>,
    pub removed_metadata_keys: Option<Vec<String>>,
    pub disallowed_text_snippets: Option<Vec<String>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OutputValidationReportExtended {
    pub valid: bool,
    pub output_path: String,
    pub file_size_bytes: u64,
    pub page_count: u32,
    pub expected_page_count: Option<u32>,
    pub header_valid: bool,
    pub structure_parseable: bool,
    pub readable: bool,
    pub dimensions_preserved: bool,
    pub operation_verified: bool,
    pub warnings: Vec<String>,
    pub checks: Vec<ValidationCheckItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportJobRequest {
    pub id: Option<String>,
    pub operation: String,
    pub source_names: Vec<String>,
    pub source_paths: Vec<String>,
    pub output_file_name: String,
    pub output_directory: String,
    pub output_path: String,
    pub estimated_size_bytes: Option<u64>,
    pub overwrite: bool,
    pub payload: serde_json::Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackendExportJob {
    pub id: String,
    pub operation: String,
    pub source_names: Vec<String>,
    pub source_paths: Vec<String>,
    pub output_file_name: String,
    pub output_directory: String,
    pub output_path: String,
    pub estimated_size_bytes: Option<u64>,
    pub overwrite: bool,
    pub status: String,
    pub progress_percent: u8,
    pub stage: String,
    pub message: String,
    pub created_at: String,
    pub started_at: Option<String>,
    pub completed_at: Option<String>,
    pub error_message: Option<String>,
    pub output_paths: Vec<String>,
    pub validation_report: Option<OutputValidationReportExtended>,
    #[serde(skip_serializing)]
    pub payload: serde_json::Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportQueueProgressEvent {
    pub job_id: String,
    pub operation: String,
    pub current_file_name: String,
    pub stage: String,
    pub percent: Option<u8>,
    pub indeterminate: bool,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PersistedHistorySource {
    pub id: String,
    pub history_id: String,
    pub source_path: String,
    pub source_filename: String,
    pub source_size: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PersistedOperationHistoryRecord {
    pub id: String,
    pub operation_type: String,
    pub status: String,
    pub created_at: String,
    pub started_at: Option<String>,
    pub completed_at: Option<String>,
    pub duration_ms: Option<u64>,
    pub output_path: Option<String>,
    pub output_directory: Option<String>,
    pub output_filename: String,
    pub output_paths: Vec<String>,
    pub output_size: Option<u64>,
    pub original_size: Option<u64>,
    pub output_page_count: Option<u32>,
    pub validation_status: String,
    pub error_message: Option<String>,
    pub sources: Vec<PersistedHistorySource>,
    pub settings_json: Option<String>,
    pub is_demo_data: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistorySearchQuery {
    pub search_query: Option<String>,
    pub operation_type: Option<String>,
    pub status: Option<String>,
    pub date_from: Option<String>,
    pub date_to: Option<String>,
    pub sort_order: Option<String>,
    pub limit: Option<usize>,
    pub offset: Option<usize>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistorySearchResult {
    pub entries: Vec<PersistedOperationHistoryRecord>,
    pub total_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryExportRequest {
    pub format: String,
    pub output_path: String,
    pub entries: Option<Vec<PersistedOperationHistoryRecord>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryExportResult {
    pub output_path: String,
    pub entry_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageInformation {
    pub temp_dir_path: String,
    pub temp_file_count: usize,
    pub temp_storage_bytes: u64,
    pub history_db_path: String,
    pub history_db_bytes: u64,
    pub completed_exports_tracked: usize,
    pub thumbnail_cache_count: usize,
    pub thumbnail_cache_estimated_bytes: u64,
    pub available_disk_bytes: Option<u64>,
    pub export_directory: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TemporaryFileEntry {
    pub file_name: String,
    pub file_path: String,
    pub size_bytes: u64,
    pub age_seconds: u64,
    pub operation_tag: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TempCleanupResult {
    pub removed_count: usize,
    pub freed_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceRecoveryPageRef {
    pub id: String,
    pub source_document_id: String,
    pub source_file_path: String,
    pub source_file_name: String,
    pub source_page_number: u32,
    pub base_rotation: i32,
    pub rotation_delta: i32,
    pub width_pt: f64,
    pub height_pt: f64,
    pub is_duplicate: bool,
    pub is_cross_document: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceRecoveryDocEntry {
    pub id: String,
    pub name: String,
    pub custom_label: Option<String>,
    pub file_path: String,
    pub size_bytes: u64,
    pub original_page_count: u32,
    pub modified: bool,
    #[serde(default)]
    pub exists_on_disk: bool,
    pub pages: Vec<WorkspaceRecoveryPageRef>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceRecoverySnapshot {
    pub version: u32,
    pub saved_at: String,
    pub active_document_id: Option<String>,
    pub view_mode: String,
    pub thumbnail_size: String,
    pub pending_export_warning: Option<String>,
    pub documents: Vec<WorkspaceRecoveryDocEntry>,
    pub selected_page_ids: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiagnosticReportRequest {
    pub output_path: String,
    pub recent_errors: Vec<String>,
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiagnosticReportResult {
    pub output_path: String,
    pub size_bytes: u64,
    pub generated_at: String,
}
