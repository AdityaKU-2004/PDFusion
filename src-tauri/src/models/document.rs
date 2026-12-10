use serde::{Deserialize, Serialize};

use crate::models::metadata::PdfDocumentMetadata;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfValidationResult {
    pub valid: bool,
    pub code: Option<String>,
    pub reason: Option<String>,
    pub file_name: String,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfFileInfo {
    pub file_name: String,
    pub file_path: String,
    pub size_bytes: u64,
    pub modified_timestamp_ms: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentDocumentEntry {
    pub id: String,
    pub name: String,
    pub file_type: String,
    pub file_path: String,
    pub size_bytes: u64,
    pub page_count: u32,
    pub import_date: String,
    pub last_accessed_date: String,
    pub metadata: PdfDocumentMetadata,
    pub loading_status: String,
    pub validation_status: String,
    pub thumbnail_data_url: Option<String>,
    pub source_kind: String,
    pub starred: Option<bool>,
}
