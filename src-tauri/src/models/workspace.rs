use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspacePageReferenceInput {
    pub source_path: String,
    pub source_page_number: u32,
    pub rotation_delta: i32,
    pub password: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceBackendPageInfo {
    pub page_number: u32,
    pub width_pt: f64,
    pub height_pt: f64,
    pub rotation: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceDocumentInfoResponse {
    pub file_path: String,
    pub file_name: String,
    pub size_bytes: u64,
    pub page_count: u32,
    pub pages: Vec<WorkspaceBackendPageInfo>,
    pub encrypted: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceOperationValidationRequest {
    pub pages: Vec<WorkspacePageReferenceInput>,
    pub output_path: Option<String>,
    pub overwrite: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceOperationValidationResult {
    pub valid: bool,
    pub reason: Option<String>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceApplyPagesRequest {
    pub pages: Vec<WorkspacePageReferenceInput>,
    pub output_path: String,
    pub overwrite: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceCrossDocCopyMoveRequest {
    pub source_pages: Vec<WorkspacePageReferenceInput>,
    pub target_base_path: String,
    pub target_password: Option<String>,
    pub insert_index: Option<usize>,
    pub target_output_path: String,
    pub remaining_source_pages: Option<Vec<WorkspacePageReferenceInput>>,
    pub source_output_path: Option<String>,
    pub overwrite: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceExportGroupInput {
    pub output_name: String,
    pub pages: Vec<WorkspacePageReferenceInput>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceBulkExportRequest {
    pub output_directory: String,
    pub groups: Vec<WorkspaceExportGroupInput>,
    pub overwrite: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceExportPagesRequest {
    pub output_path: String,
    pub pages: Vec<WorkspacePageReferenceInput>,
    pub overwrite: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceProgressPayload {
    pub stage: String,
    pub percent: u8,
    pub message: String,
    pub current_page: Option<u32>,
    pub total_pages: Option<u32>,
    pub current_group: Option<u32>,
    pub total_groups: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceExportResultItem {
    pub output_path: String,
    pub output_file_name: String,
    pub page_count: u32,
    pub size_bytes: u64,
    pub verified: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceExportSummary {
    pub output_paths: Vec<String>,
    pub output_directory: String,
    pub outputs: Vec<WorkspaceExportResultItem>,
    pub total_pages: u32,
    pub total_size_bytes: u64,
    pub source_document_count: u32,
    pub verified: bool,
    pub completed_at: String,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceCrossDocResult {
    pub target_summary: WorkspaceExportSummary,
    pub source_summary: Option<WorkspaceExportSummary>,
}
