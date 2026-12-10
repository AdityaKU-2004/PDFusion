use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MergeSourceInput {
    pub document_id: String,
    pub file_path: String,
    /// 1-based page numbers in the desired output order (repeated numbers allowed).
    pub pages: Vec<u32>,
    /// Optional password if the source PDF is encrypted. Never logged or persisted.
    pub password: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MergePdfsRequest {
    pub output_path: String,
    pub overwrite: bool,
    pub sources: Vec<MergeSourceInput>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MergeSourceValidationError {
    pub document_id: String,
    pub file_path: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MergeValidationResult {
    pub valid: bool,
    pub total_input_pages: u32,
    pub errors: Vec<MergeSourceValidationError>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MergePreviewSourceSummary {
    pub document_id: String,
    pub file_name: String,
    pub source_page_count: u32,
    pub selected_page_count: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MergePreviewInfo {
    pub total_output_pages: u32,
    pub source_summaries: Vec<MergePreviewSourceSummary>,
    pub estimated_output_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MergeProgressPayload {
    pub stage: String,
    pub percent: u8,
    pub message: String,
    pub current_page: Option<u32>,
    pub total_pages: Option<u32>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MergeResultSummary {
    pub output_path: String,
    pub output_file_name: String,
    pub output_size_bytes: u64,
    pub total_pages: u32,
    pub source_document_count: u32,
    pub validated: bool,
    pub completed_at: String,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OutputValidationReport {
    pub valid: bool,
    pub page_count: u32,
    pub file_size_bytes: u64,
    pub message: String,
}
