use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileMetadataInfo {
    pub file_name: String,
    pub file_path: String,
    pub size_bytes: u64,
    pub is_file: bool,
    pub readonly: bool,
    pub modified_timestamp_ms: Option<u64>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfDocumentMetadata {
    pub title: Option<String>,
    pub author: Option<String>,
    pub subject: Option<String>,
    pub creator: Option<String>,
    pub producer: Option<String>,
    pub creation_date: Option<String>,
    pub modification_date: Option<String>,
    pub pdf_version: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MetadataFieldEntry {
    pub key: String,
    pub label: String,
    pub info_value: Option<String>,
    pub xmp_value: Option<String>,
    pub display_value: Option<String>,
    pub source: String,
    pub editable: bool,
    pub removable: bool,
    pub has_conflict: bool,
    pub conflict_detail: Option<String>,
    pub sensitive_hint: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct XmpPropertyEntry {
    pub namespace: String,
    pub prefix: String,
    pub property: String,
    pub value: String,
    pub source: String,
    pub editable: bool,
    pub removable: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MetadataConflict {
    pub field: String,
    pub info_value: String,
    pub xmp_value: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfMetadataInspection {
    pub file_path: String,
    pub file_name: String,
    pub file_size_bytes: u64,
    pub page_count: u32,
    pub pdf_version: Option<String>,
    pub encrypted: bool,
    pub unlocked: bool,
    pub has_info_dictionary: bool,
    pub has_xmp_metadata: bool,
    pub xmp_bytes_count: u64,
    pub additional_metadata_stream_count: u32,
    pub incremental_updates_detected: bool,
    pub document_id_present: bool,
    pub standard_fields: Vec<MetadataFieldEntry>,
    pub custom_fields: Vec<MetadataFieldEntry>,
    pub xmp_properties: Vec<XmpPropertyEntry>,
    pub conflicts: Vec<MetadataConflict>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomPropertyInput {
    pub key: String,
    pub value: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MetadataEditPatch {
    pub title: String,
    pub author: String,
    pub subject: String,
    pub keywords: String,
    pub creator: String,
    pub producer: String,
    pub creation_date: String,
    pub mod_date: String,
    pub custom_properties: Vec<CustomPropertyInput>,
    pub clear_empty_fields: bool,
    pub sync_xmp_packet: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MetadataRemovalMode {
    Standard,
    Deep,
    Custom,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MetadataRemovalOptions {
    pub mode: MetadataRemovalMode,
    pub selected_standard_keys: Vec<String>,
    pub remove_custom_info_fields: bool,
    pub remove_xmp_metadata: bool,
    pub remove_object_metadata_streams: bool,
    pub remove_embedded_attachments: bool,
    pub selected_attachment_ids: Vec<String>,
    pub remove_annotations: bool,
    pub remove_form_fields: bool,
    pub remove_outlines: bool,
    pub remove_document_ids: bool,
    pub remove_piece_info: bool,
    pub confirm_signed_modification: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MetadataRemovalPreviewItem {
    pub category: String,
    pub label: String,
    pub count: u32,
    pub details: String,
    pub destructive: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MetadataRemovalPreview {
    pub total_items_to_remove: u32,
    pub items: Vec<MetadataRemovalPreviewItem>,
    pub preserved_summary: Vec<String>,
    pub warnings: Vec<String>,
    pub requires_signature_confirmation: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EncryptionInspectionReport {
    pub encrypted: bool,
    pub requires_password_to_open: bool,
    pub unlocked_in_session: bool,
    pub algorithm: String,
    pub version: Option<i64>,
    pub revision: Option<i64>,
    pub key_length_bits: Option<i64>,
    pub filter: Option<String>,
    pub stream_filter: Option<String>,
    pub string_filter: Option<String>,
    pub backend_capability: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PermissionsInspectionReport {
    pub restrictions_active: bool,
    pub p_flag_raw: Option<i64>,
    pub print_allowed: Option<bool>,
    pub print_high_quality_allowed: Option<bool>,
    pub modify_contents_allowed: Option<bool>,
    pub copy_content_allowed: Option<bool>,
    pub modify_annotations_allowed: Option<bool>,
    pub fill_forms_allowed: Option<bool>,
    pub accessibility_extract_allowed: Option<bool>,
    pub assemble_document_allowed: Option<bool>,
    pub note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DigitalSignatureInfo {
    pub field_name: String,
    pub page_number: Option<u32>,
    pub sub_filter: Option<String>,
    pub signer_name: Option<String>,
    pub reason: Option<String>,
    pub location: Option<String>,
    pub signing_time: Option<String>,
    pub byte_range_covers_full_file: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SignaturesInspectionReport {
    pub has_signatures: bool,
    pub signature_count: u32,
    pub signatures: Vec<DigitalSignatureInfo>,
    pub cryptographic_verification_performed: bool,
    pub warning_message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AttachmentInfo {
    pub id: String,
    pub name: String,
    pub size_bytes: Option<u64>,
    pub mime_type: Option<String>,
    pub source_location: String,
    pub page_number: Option<u32>,
    pub description: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AttachmentsInspectionReport {
    pub has_attachments: bool,
    pub attachment_count: u32,
    pub attachments: Vec<AttachmentInfo>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SecurityIndicatorItem {
    pub id: String,
    pub label: String,
    pub severity: String,
    pub detected: bool,
    pub count: u32,
    pub summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SecurityInspectionReport {
    pub file_path: String,
    pub encrypted: bool,
    pub unlocked: bool,
    pub encryption: EncryptionInspectionReport,
    pub permissions: PermissionsInspectionReport,
    pub signatures: SignaturesInspectionReport,
    pub attachments: AttachmentsInspectionReport,
    pub has_java_script: bool,
    pub java_script_count: u32,
    pub has_open_action: bool,
    pub open_action_summary: Option<String>,
    pub has_additional_actions: bool,
    pub additional_actions_count: u32,
    pub has_external_links_or_uri: bool,
    pub external_uri_count: u32,
    pub has_launch_actions: bool,
    pub launch_action_count: u32,
    pub has_hidden_layers_ocg: bool,
    pub ocg_layer_count: u32,
    pub has_acro_form: bool,
    pub form_field_count: u32,
    pub annotation_count: u32,
    pub outline_count: u32,
    pub piece_info_count: u32,
    pub has_xmp_metadata: bool,
    pub active_content_executed: bool,
    pub indicators: Vec<SecurityIndicatorItem>,
    pub overall_note: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MetadataOperationKind {
    EditMetadata,
    RemoveMetadata,
    SanitizePdf,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MetadataProgressEvent {
    pub job_id: String,
    pub document_id: String,
    pub stage: String,
    pub stage_index: u32,
    pub total_stages: u32,
    pub percent: u32,
    pub message: String,
    pub cancellable: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SanitizedOutputValidation {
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
    pub requested_fields_verified: bool,
    pub removed_items_verified: bool,
    pub remaining_metadata_count: u32,
    pub remaining_xmp_present: bool,
    pub remaining_attachment_count: u32,
    pub warnings: Vec<String>,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MetadataExportResult {
    pub job_id: String,
    pub operation: MetadataOperationKind,
    pub status: String,
    pub source_path: String,
    pub output_path: String,
    pub output_name: String,
    pub original_size_bytes: u64,
    pub output_size_bytes: u64,
    pub fields_modified: Vec<String>,
    pub removed_summary: Vec<String>,
    pub validation: Option<SanitizedOutputValidation>,
    pub duration_ms: u64,
    pub error_message: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InspectMetadataRequest {
    pub source_path: String,
    pub password: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateMetadataRequest {
    pub source_path: String,
    pub output_path: String,
    pub password: Option<String>,
    pub patch: MetadataEditPatch,
    pub overwrite: bool,
    pub confirm_signed_modification: bool,
    pub job_id: Option<String>,
    pub document_id: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoveMetadataRequest {
    pub source_path: String,
    pub output_path: String,
    pub password: Option<String>,
    pub options: MetadataRemovalOptions,
    pub overwrite: bool,
    pub job_id: Option<String>,
    pub document_id: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MetadataRemovalPreviewRequest {
    pub source_path: String,
    pub password: Option<String>,
    pub options: MetadataRemovalOptions,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SanitizePdfRequest {
    pub source_path: String,
    pub output_path: String,
    pub password: Option<String>,
    pub patch: Option<MetadataEditPatch>,
    pub options: MetadataRemovalOptions,
    pub overwrite: bool,
    pub job_id: Option<String>,
    pub document_id: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ValidateSanitizedPdfRequest {
    pub source_path: String,
    pub sanitized_path: String,
    pub password: Option<String>,
    pub expected_cleared_keys: Vec<String>,
    pub expected_present_fields: Vec<CustomPropertyInput>,
    pub expect_xmp_removed: bool,
    pub expect_attachments_removed: bool,
}
