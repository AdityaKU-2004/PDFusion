use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SplitPageGroupInput {
    pub id: String,
    pub output_file_name: String,
    /// 1-based page numbers in the requested output sequence.
    pub pages: Vec<u32>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExtractPagesRequest {
    pub source_path: String,
    pub output_path: String,
    pub overwrite: bool,
    pub password: Option<String>,
    /// 1-based page numbers in the desired output sequence.
    pub pages: Vec<u32>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SplitByRangesRequest {
    pub source_path: String,
    pub output_directory: String,
    pub filename_prefix: String,
    pub range_expression: String,
    pub preserve_range_order: bool,
    pub overwrite: bool,
    pub password: Option<String>,
    /// Optional explicit edited/renamed/reordered groups from Split Preview UI.
    pub custom_groups: Option<Vec<SplitPageGroupInput>>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SplitEveryPageRequest {
    pub source_path: String,
    pub output_directory: String,
    pub filename_prefix: String,
    pub overwrite: bool,
    pub password: Option<String>,
    pub custom_groups: Option<Vec<SplitPageGroupInput>>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SplitByIntervalRequest {
    pub source_path: String,
    pub output_directory: String,
    pub filename_prefix: String,
    pub interval: u32,
    pub overwrite: bool,
    pub password: Option<String>,
    pub custom_groups: Option<Vec<SplitPageGroupInput>>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SplitEqualGroupsRequest {
    pub source_path: String,
    pub output_directory: String,
    pub filename_prefix: String,
    pub group_count: u32,
    pub overwrite: bool,
    pub password: Option<String>,
    pub custom_groups: Option<Vec<SplitPageGroupInput>>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ValidateSplitConfigurationRequest {
    pub source_path: String,
    pub password: Option<String>,
    pub mode: String,
    pub selected_pages: Option<Vec<u32>>,
    pub range_expression: Option<String>,
    pub preserve_range_order: Option<bool>,
    pub interval: Option<u32>,
    pub group_count: Option<u32>,
    pub filename_prefix: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SplitValidationErrorItem {
    pub code: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SplitResolvedGroup {
    pub output_file_name: String,
    pub pages: Vec<u32>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SplitValidationResult {
    pub valid: bool,
    pub total_output_files: u32,
    pub total_output_pages: u32,
    pub duplicates: Vec<u32>,
    pub errors: Vec<SplitValidationErrorItem>,
    pub resolved_groups: Vec<SplitResolvedGroup>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SplitProgressPayload {
    pub stage: String,
    pub percent: u8,
    pub message: String,
    pub current_output_name: Option<String>,
    pub current_document_index: Option<u32>,
    pub total_documents: Option<u32>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GeneratedPdfInfo {
    pub file_path: String,
    pub file_name: String,
    pub page_count: u32,
    pub size_bytes: u64,
    pub source_pages: Vec<u32>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SplitResultSummary {
    pub operation_label: String,
    pub output_directory: String,
    pub generated_files: Vec<GeneratedPdfInfo>,
    pub total_output_files: u32,
    pub total_pages_processed: u32,
    pub total_output_bytes: u64,
    pub validated: bool,
    pub completed_at: String,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ValidateGeneratedPdfCheck {
    pub file_path: String,
    pub expected_pages: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ValidateGeneratedPdfsResult {
    pub valid: bool,
    pub checked_count: u32,
    pub errors: Vec<String>,
}
