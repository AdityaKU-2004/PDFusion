use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum CompressionPresetId {
    Lossless,
    Low,
    Balanced,
    High,
    Maximum,
    Custom,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum ImageCompressionAlgorithm {
    Auto,
    Jpeg,
    Flate,
    None,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum MonoCompressionAlgorithm {
    Ccitt4,
    Flate,
    Runlength,
    None,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum PdfCompatibilityLevel {
    #[serde(rename = "1.4")]
    V14,
    #[serde(rename = "1.5")]
    V15,
    #[serde(rename = "1.6")]
    V16,
    #[serde(rename = "1.7")]
    V17,
}

impl PdfCompatibilityLevel {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::V14 => "1.4",
            Self::V15 => "1.5",
            Self::V16 => "1.6",
            Self::V17 => "1.7",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompressionSettings {
    pub preset_id: CompressionPresetId,
    pub color_dpi: u32,
    pub gray_dpi: u32,
    pub mono_dpi: u32,
    pub downsample_color: bool,
    pub downsample_gray: bool,
    pub downsample_mono: bool,
    pub color_compression: ImageCompressionAlgorithm,
    pub gray_compression: ImageCompressionAlgorithm,
    pub mono_compression: MonoCompressionAlgorithm,
    pub jpeg_quality: u32,
    pub enable_object_streams: bool,
    pub compress_streams: bool,
    pub detect_duplicate_images: bool,
    pub compatibility_level: PdfCompatibilityLevel,
    pub preserve_color_profiles: bool,
    pub preserve_annotations: bool,
    pub preserve_bookmarks_and_links: bool,
    pub compatibility_mode: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompressionPresetDefinition {
    pub id: CompressionPresetId,
    pub name: String,
    pub tagline: String,
    pub description: String,
    pub warning: Option<String>,
    pub settings: CompressionSettings,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GhostscriptStatus {
    pub installed: bool,
    pub supported: bool,
    pub version: Option<String>,
    pub executable_path: Option<String>,
    pub message: String,
    pub install_instructions: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct PdfCompressionFeatures {
    pub has_signatures: bool,
    pub has_forms: bool,
    pub has_annotations: bool,
    pub has_bookmarks: bool,
    pub has_links: bool,
    pub has_layers: bool,
    pub has_accessibility_tags: bool,
    pub has_embedded_fonts: bool,
    pub is_pdf_a: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompressionSourceInfo {
    pub file_path: string_alias::StringAlias,
    pub file_name: String,
    pub size_bytes: u64,
    pub page_count: u32,
    pub first_page_width_pt: Option<f64>,
    pub first_page_height_pt: Option<f64>,
    pub encrypted: bool,
    pub pdf_version: Option<String>,
    pub stream_bytes_total: u64,
    pub image_bytes_total: u64,
    pub features: PdfCompressionFeatures,
    pub warnings: Vec<String>,
    pub estimated_compressed_min_bytes: Option<u64>,
    pub estimated_compressed_max_bytes: Option<u64>,
    pub estimate_basis: Option<String>,
}

mod string_alias {
    pub type StringAlias = String;
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GetCompressionInfoRequest {
    pub source_path: String,
    pub password: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompressPdfRequest {
    pub job_id: String,
    pub document_id: String,
    pub source_path: String,
    pub output_path: String,
    pub overwrite: bool,
    pub password: Option<String>,
    pub settings: CompressionSettings,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchCompressionItemRequest {
    pub document_id: String,
    pub source_path: String,
    pub output_file_name: String,
    pub password: Option<String>,
    pub settings: CompressionSettings,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompressMultiplePdfsRequest {
    pub job_id: String,
    pub output_directory: String,
    pub overwrite: bool,
    pub items: Vec<BatchCompressionItemRequest>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ValidateCompressedPdfRequest {
    pub source_path: String,
    pub compressed_path: String,
    pub source_password: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompressedOutputValidation {
    pub valid: bool,
    pub file_exists: bool,
    pub non_empty: bool,
    pub valid_header: bool,
    pub structurally_readable: bool,
    pub page_count_matches: bool,
    pub dimensions_preserved: bool,
    pub expected_pages: u32,
    pub actual_pages: u32,
    pub file_size_bytes: u64,
    pub warnings: Vec<String>,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompressionProgressEvent {
    pub job_id: String,
    pub document_id: String,
    pub file_name: String,
    pub stage: String,
    pub stage_label: String,
    pub indeterminate: bool,
    pub percent: Option<f64>,
    pub current_page: Option<u32>,
    pub total_pages: Option<u32>,
    pub completed_docs: u32,
    pub total_docs: u32,
    pub elapsed_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompressionJobResult {
    pub job_id: String,
    pub document_id: String,
    pub original_name: String,
    pub original_path: String,
    pub output_path: String,
    pub output_name: String,
    pub original_size_bytes: u64,
    pub compressed_size_bytes: u64,
    pub space_saved_bytes: i64,
    pub compression_percent: f64,
    pub size_increased: bool,
    pub preset_id: CompressionPresetId,
    pub preset_label: String,
    pub duration_ms: u64,
    pub status: String,
    pub error_message: Option<String>,
    pub validation: Option<CompressedOutputValidation>,
    pub warnings: Vec<String>,
    pub completed_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompressionBatchSummary {
    pub job_id: String,
    pub results: Vec<CompressionJobResult>,
    pub cancelled: bool,
    pub total_duration_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompressionProgressSnapshot {
    pub active: bool,
    pub current_job_id: Option<String>,
    pub current_file_name: Option<String>,
    pub stage: Option<String>,
    pub stage_label: Option<String>,
    pub completed_docs: u32,
    pub total_docs: u32,
    pub elapsed_ms: u64,
}
