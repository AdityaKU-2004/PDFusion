use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use tauri::{AppHandle, State};

use crate::models::metadata::{
    AttachmentsInspectionReport, EncryptionInspectionReport, InspectMetadataRequest,
    MetadataExportResult, MetadataRemovalPreview, MetadataRemovalPreviewRequest,
    PdfMetadataInspection, PermissionsInspectionReport, RemoveMetadataRequest,
    SanitizePdfRequest, SanitizedOutputValidation, SecurityInspectionReport,
    SignaturesInspectionReport, UpdateMetadataRequest, ValidateSanitizedPdfRequest,
    XmpPropertyEntry,
};
use crate::services::attachment_inspection::inspect_pdf_attachments as svc_inspect_pdf_attachments;
use crate::services::encryption_inspection::{
    inspect_pdf_encryption as svc_inspect_pdf_encryption,
    inspect_pdf_permissions as svc_inspect_pdf_permissions, load_document_maybe_encrypted,
};
use crate::services::metadata_removal::build_removal_preview;
use crate::services::metadata_service::{
    get_pdf_metadata as svc_get_pdf_metadata, get_pdf_xmp_metadata as svc_get_pdf_xmp_metadata,
};
use crate::services::metadata_validation::validate_sanitized_pdf_output;
use crate::services::pdf_sanitization::{
    remove_pdf_metadata as svc_remove_pdf_metadata, sanitize_pdf as svc_sanitize_pdf,
    update_pdf_metadata as svc_update_pdf_metadata,
};
use crate::services::signature_inspection::inspect_pdf_signatures as svc_inspect_pdf_signatures;

pub struct MetadataCancelState {
    pub cancel_flag: Arc<AtomicBool>,
}

impl Default for MetadataCancelState {
    fn default() -> Self {
        Self {
            cancel_flag: Arc::new(AtomicBool::new(false)),
        }
    }
}

#[tauri::command]
pub async fn get_pdf_metadata(
    request: InspectMetadataRequest,
) -> Result<PdfMetadataInspection, String> {
    tauri::async_runtime::spawn_blocking(move || {
        svc_get_pdf_metadata(Path::new(&request.source_path), request.password.as_deref())
    })
    .await
    .map_err(|e| format!("Metadata inspection worker failed: {e}"))?
}

#[tauri::command]
pub async fn get_pdf_xmp_metadata(
    request: InspectMetadataRequest,
) -> Result<Vec<XmpPropertyEntry>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        svc_get_pdf_xmp_metadata(Path::new(&request.source_path), request.password.as_deref())
    })
    .await
    .map_err(|e| format!("XMP metadata worker failed: {e}"))?
}

#[tauri::command]
pub async fn update_pdf_metadata(
    app: AppHandle,
    state: State<'_, MetadataCancelState>,
    request: UpdateMetadataRequest,
) -> Result<MetadataExportResult, String> {
    let cancel_flag = Arc::clone(&state.cancel_flag);
    cancel_flag.store(false, Ordering::SeqCst);

    tauri::async_runtime::spawn_blocking(move || {
        svc_update_pdf_metadata(Some(&app), Some(&cancel_flag), &request)
    })
    .await
    .map_err(|e| format!("Metadata update worker failed: {e}"))?
}

#[tauri::command]
pub async fn remove_pdf_metadata(
    app: AppHandle,
    state: State<'_, MetadataCancelState>,
    request: RemoveMetadataRequest,
) -> Result<MetadataExportResult, String> {
    let cancel_flag = Arc::clone(&state.cancel_flag);
    cancel_flag.store(false, Ordering::SeqCst);

    tauri::async_runtime::spawn_blocking(move || {
        svc_remove_pdf_metadata(Some(&app), Some(&cancel_flag), &request)
    })
    .await
    .map_err(|e| format!("Metadata removal worker failed: {e}"))?
}

#[tauri::command]
pub async fn get_metadata_removal_preview(
    request: MetadataRemovalPreviewRequest,
) -> Result<MetadataRemovalPreview, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let path = Path::new(&request.source_path);
        let size = std::fs::metadata(path).map(|m| m.len()).unwrap_or(0);
        let (doc, encrypted, unlocked, _) =
            load_document_maybe_encrypted(path, request.password.as_deref())?;
        if encrypted && !unlocked {
            return Err(
                "PDF is password-protected. Unlock it to preview metadata removal."
                    .to_string(),
            );
        }
        Ok(build_removal_preview(&doc, size, &request.options))
    })
    .await
    .map_err(|e| format!("Metadata preview worker failed: {e}"))?
}

#[tauri::command]
pub async fn inspect_pdf_security(
    request: InspectMetadataRequest,
) -> Result<SecurityInspectionReport, String> {
    tauri::async_runtime::spawn_blocking(move || {
        crate::services::security_inspection::inspect_pdf_security(
            Path::new(&request.source_path),
            request.password.as_deref(),
        )
    })
    .await
    .map_err(|e| format!("Security inspection worker failed: {e}"))?
}

#[tauri::command]
pub async fn inspect_pdf_encryption(
    request: InspectMetadataRequest,
) -> Result<EncryptionInspectionReport, String> {
    tauri::async_runtime::spawn_blocking(move || {
        svc_inspect_pdf_encryption(Path::new(&request.source_path), request.password.as_deref())
    })
    .await
    .map_err(|e| format!("Encryption inspection worker failed: {e}"))?
}

#[tauri::command]
pub async fn inspect_pdf_permissions(
    request: InspectMetadataRequest,
) -> Result<PermissionsInspectionReport, String> {
    tauri::async_runtime::spawn_blocking(move || {
        svc_inspect_pdf_permissions(Path::new(&request.source_path), request.password.as_deref())
    })
    .await
    .map_err(|e| format!("Permissions inspection worker failed: {e}"))?
}

#[tauri::command]
pub async fn inspect_pdf_signatures(
    request: InspectMetadataRequest,
) -> Result<SignaturesInspectionReport, String> {
    tauri::async_runtime::spawn_blocking(move || {
        svc_inspect_pdf_signatures(Path::new(&request.source_path), request.password.as_deref())
    })
    .await
    .map_err(|e| format!("Signature inspection worker failed: {e}"))?
}

#[tauri::command]
pub async fn inspect_pdf_attachments(
    request: InspectMetadataRequest,
) -> Result<AttachmentsInspectionReport, String> {
    tauri::async_runtime::spawn_blocking(move || {
        svc_inspect_pdf_attachments(Path::new(&request.source_path), request.password.as_deref())
    })
    .await
    .map_err(|e| format!("Attachment inspection worker failed: {e}"))?
}

#[tauri::command]
pub async fn sanitize_pdf(
    app: AppHandle,
    state: State<'_, MetadataCancelState>,
    request: SanitizePdfRequest,
) -> Result<MetadataExportResult, String> {
    let cancel_flag = Arc::clone(&state.cancel_flag);
    cancel_flag.store(false, Ordering::SeqCst);

    tauri::async_runtime::spawn_blocking(move || {
        svc_sanitize_pdf(Some(&app), Some(&cancel_flag), &request)
    })
    .await
    .map_err(|e| format!("Sanitization worker failed: {e}"))?
}

#[tauri::command]
pub async fn validate_sanitized_pdf(
    request: ValidateSanitizedPdfRequest,
) -> Result<SanitizedOutputValidation, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let (src_doc, encrypted, unlocked, _) = load_document_maybe_encrypted(
            Path::new(&request.source_path),
            request.password.as_deref(),
        )?;
        if encrypted && !unlocked {
            return Err("Source PDF must be unlocked to validate sanitized output.".to_string());
        }
        Ok(validate_sanitized_pdf_output(
            &src_doc,
            Path::new(&request.sanitized_path),
            &request.expected_cleared_keys,
            &request.expected_present_fields,
            request.expect_xmp_removed,
            request.expect_attachments_removed,
        ))
    })
    .await
    .map_err(|e| format!("Sanitized output validation worker failed: {e}"))?
}

#[tauri::command]
pub fn cancel_sanitization(state: State<'_, MetadataCancelState>) -> bool {
    state.cancel_flag.store(true, Ordering::SeqCst);
    true
}
