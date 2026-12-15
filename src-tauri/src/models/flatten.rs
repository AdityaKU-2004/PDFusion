use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum FlattenEngineMode {
    NativeInteractive,
    GhostscriptPrint,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FlattenInspectionReport {
    pub file_path: String,
    pub page_count: u32,
    pub form_field_count: u32,
    pub annotation_count: u32,
    pub link_annotation_count: u32,
    pub has_acroform: bool,
    pub has_xfa: bool,
    pub has_optional_content_layers: bool,
    pub has_signatures: bool,
    pub encrypted: bool,
    pub unlocked: bool,
    pub ghostscript_available: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FlattenPdfRequest {
    pub source_path: String,
    pub output_path: String,
    pub password: Option<String>,
    pub mode: FlattenEngineMode,
    pub flatten_forms: bool,
    pub flatten_annotations: bool,
    pub preserve_links: bool,
    pub flatten_layers: bool,
    pub overwrite: bool,
    pub confirm_signed_modification: bool,
    pub job_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FlattenProgressEvent {
    pub job_id: String,
    pub stage: String,
    pub percent: u32,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FlattenPdfResult {
    pub job_id: String,
    pub status: String,
    pub engine_used: String,
    pub source_path: String,
    pub output_path: String,
    pub output_name: String,
    pub page_count: u32,
    pub original_size_bytes: u64,
    pub output_size_bytes: u64,
    pub flattened_annotations_count: u32,
    pub flattened_fields_count: u32,
    pub layers_flattened: bool,
    pub verified: bool,
    pub warnings: Vec<String>,
    pub duration_ms: u64,
}
