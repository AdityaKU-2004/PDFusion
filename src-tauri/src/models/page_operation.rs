use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OrganizedPageSpec {
    /// 1-based page number from the source document.
    pub original_page_number: u32,
    /// Rotation delta to apply clockwise in degrees (normalized mod 360: 0, 90, 180, 270).
    pub rotation_delta: i32,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OrganizePdfRequest {
    pub source_path: String,
    pub output_path: String,
    pub overwrite: bool,
    pub password: Option<String>,
    pub pages: Vec<OrganizedPageSpec>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PageRotationInstruction {
    /// 1-based page number in the source document.
    pub page_number: u32,
    pub rotation_delta: i32,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RotatePdfPagesRequest {
    pub source_path: String,
    pub output_path: String,
    pub overwrite: bool,
    pub password: Option<String>,
    pub rotations: Vec<PageRotationInstruction>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeletePdfPagesRequest {
    pub source_path: String,
    pub output_path: String,
    pub overwrite: bool,
    pub password: Option<String>,
    /// 1-based page numbers to remove from the source document.
    pub delete_pages: Vec<u32>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DuplicatePdfPagesRequest {
    pub source_path: String,
    pub output_path: String,
    pub overwrite: bool,
    pub password: Option<String>,
    /// 1-based page numbers to duplicate immediately after each matched page.
    pub duplicate_pages: Vec<u32>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OrganizeProgressPayload {
    pub stage: String,
    pub percent: u8,
    pub message: String,
    pub current_page: Option<u32>,
    pub total_pages: Option<u32>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OrganizeResultSummary {
    pub output_path: String,
    pub output_file_name: String,
    pub output_directory: String,
    pub output_size_bytes: u64,
    pub total_pages: u32,
    pub rotated_page_count: u32,
    pub deleted_page_count: u32,
    pub duplicated_page_count: u32,
    pub validated: bool,
    pub completed_at: String,
    pub warnings: Vec<String>,
}
