use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RedactionRegionInput {
    pub page_number: u32,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    #[serde(default = "default_fill_color")]
    pub fill_color: String,
    pub border_color: Option<String>,
    pub border_width: Option<f64>,
    pub label: Option<String>,
    pub selected_text: Option<String>,
    pub source_type: Option<String>,
}

fn default_fill_color() -> String {
    "#000000".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RasterizedPageInput {
    pub page_number: u32,
    pub pixel_width: u32,
    pub pixel_height: u32,
    pub rgb_base64: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GetPdfTextPositionsRequest {
    pub source_path: String,
    pub page_number: u32,
    pub password: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfTextPositionItem {
    pub page_number: u32,
    pub text: String,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchPdfTextRequest {
    pub source_path: String,
    pub query: String,
    pub case_sensitive: bool,
    pub password: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchPdfBoxFragment {
    pub page_number: u32,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchPdfMatchItem {
    pub id: String,
    pub page_number: u32,
    pub matched_text: String,
    pub snippet: String,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub boxes: Vec<SearchPdfBoxFragment>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PrepareRedactionRequest {
    pub source_path: String,
    pub regions: Vec<RedactionRegionInput>,
    pub password: Option<String>,
    pub raster_preference: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RedactionPagePlan {
    pub page_number: u32,
    pub region_count: u32,
    pub requires_rasterization: bool,
    pub reasons: Vec<String>,
    pub has_text_targets: bool,
    pub has_image_targets: bool,
    pub has_vector_targets: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RedactionPrepInfo {
    pub total_pages: u32,
    pub affected_pages: Vec<u32>,
    pub rasterization_pages: Vec<u32>,
    pub page_plans: Vec<RedactionPagePlan>,
    pub warnings: Vec<String>,
    pub can_proceed_native_only: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ValidateRedactionRegionsRequest {
    pub source_path: String,
    pub regions: Vec<RedactionRegionInput>,
    pub password: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RedactionValidationResult {
    pub valid: bool,
    pub region_count: u32,
    pub affected_pages: Vec<u32>,
    pub errors: Vec<String>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApplyPdfRedactionsRequest {
    pub source_path: String,
    pub output_path: String,
    pub overwrite: bool,
    pub password: Option<String>,
    pub regions: Vec<RedactionRegionInput>,
    pub raster_preference: Option<String>,
    pub rasterized_pages: Option<Vec<RasterizedPageInput>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VerifyRedactedPdfRequest {
    pub output_path: String,
    pub regions: Vec<RedactionRegionInput>,
    pub expected_pages: Option<u32>,
    pub rasterized_pages: Option<Vec<u32>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RedactionVerificationReport {
    pub passed: bool,
    pub text_verified: bool,
    pub image_verified: bool,
    pub structure_verified: bool,
    pub render_verified: bool,
    pub remaining_sensitive_matches: u32,
    pub orphaned_object_count: u32,
    pub incremental_updates_removed: bool,
    pub attachments_removed: bool,
    pub affected_pages_checked: Vec<u32>,
    pub diagnostics: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RedactionResultSummary {
    pub output_path: String,
    pub output_file_name: String,
    pub output_directory: String,
    pub output_size_bytes: u64,
    pub processed_page_count: u32,
    pub total_pages: u32,
    pub redacted_region_count: u32,
    pub rasterized_pages: Vec<u32>,
    pub rasterized_used: bool,
    pub verification: RedactionVerificationReport,
    pub completed_at: String,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RedactionPreviewPageInfo {
    pub page_number: u32,
    pub visual_width: f64,
    pub visual_height: f64,
    pub rotation: i64,
    pub region_count: u32,
    pub requires_rasterization: bool,
    pub reasons: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RedactionPreviewInfo {
    pub total_pages: u32,
    pub total_regions: u32,
    pub affected_pages: Vec<u32>,
    pub rasterized_pages: Vec<u32>,
    pub pages: Vec<RedactionPreviewPageInfo>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RedactionProgressPayload {
    pub stage: String,
    pub percent: u8,
    pub message: String,
    pub current_page: Option<u32>,
    pub total_pages: Option<u32>,
}
