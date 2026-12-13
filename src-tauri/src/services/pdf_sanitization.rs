use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use lopdf::Document;
use tauri::{AppHandle, Emitter};

use crate::models::metadata::{
    CustomPropertyInput, MetadataEditPatch, MetadataExportResult, MetadataOperationKind,
    MetadataProgressEvent, MetadataRemovalOptions, RemoveMetadataRequest, SanitizePdfRequest,
    UpdateMetadataRequest,
};
use crate::services::compression_output::{cleanup_temp_file, commit_validated_temp_file};
use crate::services::compression_validation::{ensure_paths_distinct, validate_path_safety};
use crate::services::encryption_inspection::load_document_maybe_encrypted;
use crate::services::metadata_editor::apply_metadata_edits;
use crate::services::metadata_removal::apply_metadata_removal;
use crate::services::metadata_validation::validate_sanitized_pdf_output;
use crate::services::signature_inspection::inspect_signatures_from_doc;
use crate::utils::pdf_validation::validate_output_destination;

pub fn build_metadata_temp_path(final_output_path: &Path) -> PathBuf {
    let parent = final_output_path.parent().unwrap_or_else(|| Path::new("."));
    let stem = final_output_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("PDFusion_Metadata");
    let nonce = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    parent.join(format!(".{stem}.{nonce}.pdfusion-meta.tmp.pdf"))
}

fn emit_stage(
    app: Option<&AppHandle>,
    job_id: &str,
    document_id: &str,
    stage: &str,
    stage_index: u32,
    percent: u32,
    message: &str,
) {
    if let Some(handle) = app {
        let _ = handle.emit(
            "metadata-progress",
            MetadataProgressEvent {
                job_id: job_id.to_string(),
                document_id: document_id.to_string(),
                stage: stage.to_string(),
                stage_index,
                total_stages: 6,
                percent,
                message: message.to_string(),
                cancellable: stage_index < 6,
            },
        );
    }
}

fn check_cancelled(cancel_flag: Option<&Arc<AtomicBool>>) -> Result<(), String> {
    if let Some(flag) = cancel_flag {
        if flag.load(Ordering::SeqCst) {
            return Err("__CANCELLED__".to_string());
        }
    }
    Ok(())
}

fn collect_expected_present_fields(patch: &MetadataEditPatch) -> Vec<CustomPropertyInput> {
    let mut out: Vec<CustomPropertyInput> = Vec::new();
    let standard = [
        ("Title", &patch.title),
        ("Author", &patch.author),
        ("Subject", &patch.subject),
        ("Keywords", &patch.keywords),
        ("Creator", &patch.creator),
        ("Producer", &patch.producer),
        ("CreationDate", &patch.creation_date),
        ("ModDate", &patch.mod_date),
    ];
    for (k, v) in standard {
        if !v.trim().is_empty() {
            out.push(CustomPropertyInput {
                key: k.to_string(),
                value: v.trim().to_string(),
            });
        }
    }
    for custom in &patch.custom_properties {
        if !custom.key.trim().is_empty() && !custom.value.trim().is_empty() {
            out.push(CustomPropertyInput {
                key: custom.key.trim().to_string(),
                value: custom.value.trim().to_string(),
            });
        }
    }
    out
}

fn collect_expected_cleared_keys_for_edit(patch: &MetadataEditPatch) -> Vec<String> {
    if !patch.clear_empty_fields {
        return Vec::new();
    }
    let mut cleared = Vec::new();
    let standard = [
        ("Title", &patch.title),
        ("Author", &patch.author),
        ("Subject", &patch.subject),
        ("Keywords", &patch.keywords),
        ("Creator", &patch.creator),
        ("Producer", &patch.producer),
        ("CreationDate", &patch.creation_date),
        ("ModDate", &patch.mod_date),
    ];
    for (k, v) in standard {
        if v.trim().is_empty() {
            cleared.push(k.to_string());
        }
    }
    cleared
}

fn save_lopdf_cleanly(doc: &mut Document, target_path: &Path) -> Result<(), String> {
    // Strip trailer /Encrypt when saving unlocked clean document so output is valid and readable
    doc.trailer.remove(b"Encrypt");
    doc.save(target_path)
        .map(|_| ())
        .map_err(|e| format!("Failed to save processed PDF to temporary path: {e}"))
}

pub fn execute_metadata_operation(
    app: Option<&AppHandle>,
    cancel_flag: Option<&Arc<AtomicBool>>,
    operation: MetadataOperationKind,
    source_path: &Path,
    output_path: &Path,
    password: Option<&str>,
    patch: Option<&MetadataEditPatch>,
    removal_options: Option<&MetadataRemovalOptions>,
    confirm_signed_modification: bool,
    overwrite: bool,
    job_id: &str,
    document_id: &str,
) -> Result<MetadataExportResult, String> {
    let start = Instant::now();
    if let Some(flag) = cancel_flag {
        flag.store(false, Ordering::SeqCst);
    }

    validate_path_safety(source_path, "Source PDF")?;
    validate_path_safety(output_path, "Output PDF")?;
    ensure_paths_distinct(source_path, output_path)?;
    validate_output_destination(output_path, overwrite)?;

    let original_size_bytes = std::fs::metadata(source_path)
        .map(|m| m.len())
        .unwrap_or(0);
    let output_name = output_path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("Output.pdf")
        .to_string();

    // Stage 1: Analyzing metadata
    emit_stage(
        app,
        job_id,
        document_id,
        "analyzing_metadata",
        1,
        15,
        "Analyzing PDF structure and existing metadata...",
    );
    check_cancelled(cancel_flag)?;

    let (source_doc, encrypted, unlocked, _) =
        load_document_maybe_encrypted(source_path, password)?;
    if encrypted && !unlocked {
        return Err("PDF is password-protected. Unlock it before saving a modified copy.".to_string());
    }

    // Stage 2: Inspecting security & signature safeguards
    emit_stage(
        app,
        job_id,
        document_id,
        "inspecting_security",
        2,
        30,
        "Checking digital signatures and security properties...",
    );
    check_cancelled(cancel_flag)?;

    let sigs = inspect_signatures_from_doc(&source_doc, original_size_bytes);
    if sigs.has_signatures && !confirm_signed_modification {
        return Err(
            "This PDF contains digital signatures. Confirm that signature invalidation is acceptable before exporting."
                .to_string(),
        );
    }

    let mut working_doc = source_doc.clone();
    let mut fields_modified: Vec<String> = Vec::new();
    let mut removed_summary: Vec<String> = Vec::new();
    let mut expected_present: Vec<CustomPropertyInput> = Vec::new();
    let mut expected_cleared: Vec<String> = Vec::new();
    let mut expect_xmp_removed = false;
    let mut expect_attachments_removed = false;

    // Stage 3: Updating properties
    emit_stage(
        app,
        job_id,
        document_id,
        "updating_properties",
        3,
        50,
        "Applying requested document metadata properties...",
    );
    check_cancelled(cancel_flag)?;

    if let Some(edit_patch) = patch {
        fields_modified = apply_metadata_edits(&mut working_doc, edit_patch)?;
        expected_present = collect_expected_present_fields(edit_patch);
        expected_cleared = collect_expected_cleared_keys_for_edit(edit_patch);
    }

    // Stage 4: Removing hidden data
    emit_stage(
        app,
        job_id,
        document_id,
        "removing_hidden_data",
        4,
        68,
        "Removing selected metadata streams and hidden properties...",
    );
    check_cancelled(cancel_flag)?;

    if let Some(opts) = removal_options {
        removed_summary = apply_metadata_removal(&mut working_doc, opts);
        expected_cleared.extend(opts.selected_standard_keys.clone());
        expect_xmp_removed = opts.remove_xmp_metadata;
        expect_attachments_removed =
            opts.remove_embedded_attachments && opts.selected_attachment_ids.is_empty();
        // If removal cleared any fields, they are no longer expected to be present
        expected_present.retain(|item| !expected_cleared.contains(&item.key));
    }

    // Stage 5: Writing output PDF to temp location
    emit_stage(
        app,
        job_id,
        document_id,
        "writing_pdf",
        5,
        85,
        "Writing sanitized PDF to temporary file...",
    );
    let temp_path = build_metadata_temp_path(output_path);

    let result_flow = (|| -> Result<crate::models::metadata::SanitizedOutputValidation, String> {
        check_cancelled(cancel_flag)?;
        save_lopdf_cleanly(&mut working_doc, &temp_path)?;
        check_cancelled(cancel_flag)?;

        // Stage 6: Verifying output
        emit_stage(
            app,
            job_id,
            document_id,
            "verifying_output",
            6,
            95,
            "Verifying output PDF structure, pages, and metadata rules...",
        );

        let validation = validate_sanitized_pdf_output(
            &source_doc,
            &temp_path,
            &expected_cleared,
            &expected_present,
            expect_xmp_removed,
            expect_attachments_removed,
        );

        if !validation.valid {
            return Err(format!(
                "Output validation failed: {}",
                validation.message
            ));
        }

        check_cancelled(cancel_flag)?;
        commit_validated_temp_file(source_path, &temp_path, output_path, overwrite)?;
        Ok(validation)
    })();

    match result_flow {
        Ok(mut validation) => {
            let output_size_bytes = std::fs::metadata(output_path)
                .map(|m| m.len())
                .unwrap_or(validation.file_size_bytes);
            validation.file_size_bytes = output_size_bytes;

            emit_stage(
                app,
                job_id,
                document_id,
                "verifying_output",
                6,
                100,
                "Completed and verified output PDF.",
            );

            Ok(MetadataExportResult {
                job_id: job_id.to_string(),
                operation,
                status: "completed".to_string(),
                source_path: source_path.to_string_lossy().into_owned(),
                output_path: output_path.to_string_lossy().into_owned(),
                output_name,
                original_size_bytes,
                output_size_bytes,
                fields_modified,
                removed_summary,
                validation: Some(validation),
                duration_ms: start.elapsed().as_millis() as u64,
                error_message: None,
            })
        }
        Err(err) if err == "__CANCELLED__" => {
            cleanup_temp_file(&temp_path);
            Ok(MetadataExportResult {
                job_id: job_id.to_string(),
                operation,
                status: "cancelled".to_string(),
                source_path: source_path.to_string_lossy().into_owned(),
                output_path: output_path.to_string_lossy().into_owned(),
                output_name,
                original_size_bytes,
                output_size_bytes: 0,
                fields_modified: Vec::new(),
                removed_summary: Vec::new(),
                validation: None,
                duration_ms: start.elapsed().as_millis() as u64,
                error_message: Some("Operation cancelled by user.".to_string()),
            })
        }
        Err(err) => {
            cleanup_temp_file(&temp_path);
            Err(err)
        }
    }
}

pub fn update_pdf_metadata(
    app: Option<&AppHandle>,
    cancel_flag: Option<&Arc<AtomicBool>>,
    request: &UpdateMetadataRequest,
) -> Result<MetadataExportResult, String> {
    let job_id = request
        .job_id
        .clone()
        .unwrap_or_else(|| "meta-edit-job".to_string());
    let doc_id = request
        .document_id
        .clone()
        .unwrap_or_else(|| "meta-doc".to_string());

    execute_metadata_operation(
        app,
        cancel_flag,
        MetadataOperationKind::EditMetadata,
        Path::new(&request.source_path),
        Path::new(&request.output_path),
        request.password.as_deref(),
        Some(&request.patch),
        None,
        request.confirm_signed_modification,
        request.overwrite,
        &job_id,
        &doc_id,
    )
}

pub fn remove_pdf_metadata(
    app: Option<&AppHandle>,
    cancel_flag: Option<&Arc<AtomicBool>>,
    request: &RemoveMetadataRequest,
) -> Result<MetadataExportResult, String> {
    let job_id = request
        .job_id
        .clone()
        .unwrap_or_else(|| "meta-remove-job".to_string());
    let doc_id = request
        .document_id
        .clone()
        .unwrap_or_else(|| "meta-doc".to_string());

    execute_metadata_operation(
        app,
        cancel_flag,
        MetadataOperationKind::RemoveMetadata,
        Path::new(&request.source_path),
        Path::new(&request.output_path),
        request.password.as_deref(),
        None,
        Some(&request.options),
        request.options.confirm_signed_modification,
        request.overwrite,
        &job_id,
        &doc_id,
    )
}

pub fn sanitize_pdf(
    app: Option<&AppHandle>,
    cancel_flag: Option<&Arc<AtomicBool>>,
    request: &SanitizePdfRequest,
) -> Result<MetadataExportResult, String> {
    let job_id = request
        .job_id
        .clone()
        .unwrap_or_else(|| "meta-sanitize-job".to_string());
    let doc_id = request
        .document_id
        .clone()
        .unwrap_or_else(|| "meta-doc".to_string());

    execute_metadata_operation(
        app,
        cancel_flag,
        MetadataOperationKind::SanitizePdf,
        Path::new(&request.source_path),
        Path::new(&request.output_path),
        request.password.as_deref(),
        request.patch.as_ref(),
        Some(&request.options),
        request.options.confirm_signed_modification,
        request.overwrite,
        &job_id,
        &doc_id,
    )
}
