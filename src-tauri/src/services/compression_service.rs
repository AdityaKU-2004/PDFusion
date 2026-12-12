use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use lopdf::{Document, Object};

use crate::models::compression::{
    CompressMultiplePdfsRequest, CompressPdfRequest, CompressedOutputValidation,
    CompressionBatchSummary, CompressionJobResult, CompressionPresetDefinition,
    CompressionPresetId, CompressionProgressEvent, CompressionSourceInfo, GhostscriptStatus,
    PdfCompressionFeatures, ValidateCompressedPdfRequest,
};
use crate::services::compression_output::{
    build_temp_output_path, calculate_size_comparison, cleanup_temp_file,
    commit_validated_temp_file, discard_compressed_output,
};
use crate::services::compression_presets::{get_all_compression_presets, preset_display_name};
use crate::services::compression_progress::{
    make_progress_event, CompressionProgressTracker, CompressionStage,
};
use crate::services::compression_validation::{
    ensure_paths_distinct, validate_compressed_output_against_source,
    validate_compression_settings, validate_ghostscript_args, validate_path_safety,
};
use crate::services::ghostscript::{
    build_ghostscript_arguments, check_ghostscript, detect_ghostscript_with_binary,
    execute_ghostscript_process,
};
use crate::utils::pdf_validation::{
    load_validated_lopdf_document, resolve_inherited_attribute, validate_output_destination,
    validate_output_directory,
};
use crate::utils::validation::validate_pdf_path;

fn current_timestamp_label() -> String {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    format!("unix:{secs}")
}

pub fn check_ghostscript_status() -> GhostscriptStatus {
    check_ghostscript()
}

pub fn list_compression_presets() -> Vec<CompressionPresetDefinition> {
    get_all_compression_presets()
}

fn read_first_page_dimensions(doc: &Document) -> (Option<f64>, Option<f64>) {
    let pages = doc.get_pages();
    let Some((_, first_page_id)) = pages.into_iter().next() else {
        return (None, None);
    };
    let Some(media_obj) = resolve_inherited_attribute(doc, first_page_id, b"MediaBox") else {
        return (None, None);
    };
    let Ok(arr) = media_obj.as_array() else {
        return (None, None);
    };
    if arr.len() != 4 {
        return (None, None);
    }
    let vals: Vec<f64> = arr
        .iter()
        .filter_map(|o| match o {
            Object::Integer(v) => Some(*v as f64),
            Object::Real(v) => Some(*v as f64),
            _ => None,
        })
        .collect();
    if vals.len() != 4 {
        return (None, None);
    }
    (
        Some((vals[2] - vals[0]).abs()),
        Some((vals[3] - vals[1]).abs()),
    )
}

fn inspect_pdf_features(doc: &Document) -> (PdfCompressionFeatures, u64, u64) {
    let mut features = PdfCompressionFeatures::default();
    let mut stream_bytes_total: u64 = 0;
    let mut image_bytes_total: u64 = 0;

    if let Ok(catalog_id) = doc.trailer.get(b"Root").and_then(|o| o.as_reference()) {
        if let Ok(catalog) = doc.get_dictionary(catalog_id) {
            if catalog.has(b"AcroForm") {
                features.has_forms = true;
            }
            if catalog.has(b"Outlines") {
                features.has_bookmarks = true;
            }
            if catalog.has(b"OCProperties") {
                features.has_layers = true;
            }
            if catalog.has(b"StructTreeRoot") {
                features.has_accessibility_tags = true;
            }
            if let Ok(meta_id) = catalog.get(b"Metadata").and_then(|o| o.as_reference()) {
                if let Ok(meta_stream) = doc.get_object(meta_id).and_then(|o| o.as_stream()) {
                    let text = String::from_utf8_lossy(&meta_stream.content).to_lowercase();
                    if text.contains("pdfaid:") {
                        features.is_pdf_a = true;
                    }
                }
            }
        }
    }

    for (_, obj) in &doc.objects {
        match obj {
            Object::Dictionary(dict) => {
                if let Ok(ft) = dict.get(b"FT").and_then(|o| o.as_name()) {
                    if ft == b"Sig" {
                        features.has_signatures = true;
                    }
                }
                if dict.has(b"ByteRange") && dict.has(b"Contents") {
                    features.has_signatures = true;
                }
                if let Ok(subtype) = dict.get(b"Subtype").and_then(|o| o.as_name()) {
                    if subtype == b"Link" {
                        features.has_links = true;
                    }
                    if subtype == b"Widget" && dict.has(b"V") {
                        features.has_forms = true;
                    }
                }
                if dict.has(b"FontFile") || dict.has(b"FontFile2") || dict.has(b"FontFile3") {
                    features.has_embedded_fonts = true;
                }
            }
            Object::Stream(stream) => {
                let len = stream.content.len() as u64;
                stream_bytes_total = stream_bytes_total.saturating_add(len);
                if let Ok(subtype) = stream.dict.get(b"Subtype").and_then(|o| o.as_name()) {
                    if subtype == b"Image" {
                        image_bytes_total = image_bytes_total.saturating_add(len);
                    }
                }
            }
            _ => {}
        }
    }

    let pages = doc.get_pages();
    for (_, page_id) in pages {
        if let Ok(page_dict) = doc.get_dictionary(page_id) {
            if let Ok(annots) = page_dict.get(b"Annots") {
                let count = match annots {
                    Object::Array(a) => a.len(),
                    Object::Reference(id) => doc
                        .get_object(*id)
                        .and_then(|o| o.as_array())
                        .map(|a| a.len())
                        .unwrap_or(1),
                    _ => 0,
                };
                if count > 0 {
                    features.has_annotations = true;
                }
            }
        }
    }

    (features, stream_bytes_total, image_bytes_total)
}

fn build_compatibility_warnings(
    encrypted: bool,
    features: &PdfCompressionFeatures,
) -> Vec<String> {
    let mut warnings = Vec::new();
    if encrypted {
        warnings.push(
            "This PDF is password-protected. You will need the document password to compress it."
                .to_string(),
        );
    }
    if features.has_signatures {
        warnings.push(
            "Digital signature detected: compressing or rewriting a signed PDF will invalidate existing digital signatures."
                .to_string(),
        );
    }
    if features.has_forms {
        warnings.push(
            "Interactive form fields detected: Ghostscript re-distillation may flatten or alter interactive AcroForm fields."
                .to_string(),
        );
    }
    if features.is_pdf_a {
        warnings.push(
            "PDF/A metadata detected: lossy compression or profile conversion may alter PDF/A conformance."
                .to_string(),
        );
    }
    if features.has_layers {
        warnings.push(
            "Optional content layers (OCG) detected: layer visibility groups may be flattened during re-distillation."
                .to_string(),
        );
    }
    if features.has_accessibility_tags {
        warnings.push(
            "Accessibility structure tags detected: enable Compatibility Mode to maximize marked-content preservation."
                .to_string(),
        );
    }
    warnings
}

fn compute_honest_estimate(
    size_bytes: u64,
    stream_bytes_total: u64,
    image_bytes_total: u64,
) -> (Option<u64>, Option<u64>, Option<String>) {
    if size_bytes < 1024 || stream_bytes_total == 0 {
        return (None, None, None);
    }

    let image_ratio = (image_bytes_total as f64) / (size_bytes.max(1) as f64);
    if image_ratio >= 0.20 {
        let non_image = size_bytes.saturating_sub(image_bytes_total);
        // Conservative transparent range based on typical embedded image vs vector/font ratio
        let min_est = non_image.saturating_add((image_bytes_total as f64 * 0.25) as u64);
        let max_est = non_image.saturating_add((image_bytes_total as f64 * 0.72) as u64);
        return (
            Some(min_est.max(512)),
            Some(max_est.min(size_bytes)),
            Some(format!(
                "Approximate estimate only (~{:.0}% embedded image payload). Actual savings depend on source image encoding and preset.",
                image_ratio * 100.0
            )),
        );
    }

    (
        None,
        None,
        Some(
            "Document is mostly vector text/streams; exact output size depends on existing stream compression."
                .to_string(),
        ),
    )
}

pub fn get_compression_info(
    source_path_str: &str,
    password: Option<&str>,
) -> Result<CompressionSourceInfo, String> {
    let source_path = Path::new(source_path_str);
    validate_path_safety(source_path, "Source PDF")?;

    let precheck = validate_pdf_path(source_path);
    if !precheck.valid {
        return Err(precheck
            .reason
            .unwrap_or_else(|| "Invalid source PDF file.".to_string()));
    }

    let mut doc = Document::load(source_path)
        .map_err(|e| format!("Failed to read PDF '{}': {e}", precheck.file_name))?;

    let encrypted = doc.is_encrypted();
    if encrypted {
        if let Some(pwd) = password {
            doc.decrypt(pwd).map_err(|_| {
                format!(
                    "Incorrect password for encrypted PDF '{}'.",
                    precheck.file_name
                )
            })?;
        }
    }

    let pdf_version = Some(doc.version.clone());

    if encrypted && password.is_none() {
        return Ok(CompressionSourceInfo {
            file_path: source_path.to_string_lossy().into_owned(),
            file_name: precheck.file_name,
            size_bytes: precheck.size_bytes,
            page_count: doc.get_pages().len() as u32,
            first_page_width_pt: None,
            first_page_height_pt: None,
            encrypted: true,
            pdf_version,
            stream_bytes_total: 0,
            image_bytes_total: 0,
            features: PdfCompressionFeatures::default(),
            warnings: vec![
                "This PDF is encrypted. Unlock it with its password before compression."
                    .to_string(),
            ],
            estimated_compressed_min_bytes: None,
            estimated_compressed_max_bytes: None,
            estimate_basis: None,
        });
    }

    let page_count = doc.get_pages().len() as u32;
    let (first_page_width_pt, first_page_height_pt) = read_first_page_dimensions(&doc);
    let (features, stream_bytes_total, image_bytes_total) = inspect_pdf_features(&doc);
    let warnings = build_compatibility_warnings(encrypted, &features);
    let (est_min, est_max, est_basis) =
        compute_honest_estimate(precheck.size_bytes, stream_bytes_total, image_bytes_total);

    Ok(CompressionSourceInfo {
        file_path: source_path.to_string_lossy().into_owned(),
        file_name: precheck.file_name,
        size_bytes: precheck.size_bytes,
        page_count,
        first_page_width_pt,
        first_page_height_pt,
        encrypted,
        pdf_version,
        stream_bytes_total,
        image_bytes_total,
        features,
        warnings,
        estimated_compressed_min_bytes: est_min,
        estimated_compressed_max_bytes: est_max,
        estimate_basis: est_basis,
    })
}

pub fn validate_compressed_pdf(
    request: &ValidateCompressedPdfRequest,
) -> Result<CompressedOutputValidation, String> {
    let source_path = Path::new(&request.source_path);
    let compressed_path = Path::new(&request.compressed_path);
    validate_path_safety(source_path, "Source PDF")?;
    validate_path_safety(compressed_path, "Compressed PDF")?;

    let source_doc =
        load_validated_lopdf_document(source_path, request.source_password.as_deref())?;
    Ok(validate_compressed_output_against_source(
        &source_doc,
        compressed_path,
    ))
}

pub fn discard_compressed_file(source_path: &str, output_path: &str) -> Result<bool, String> {
    let src = Path::new(source_path);
    let out = Path::new(output_path);
    validate_path_safety(src, "Source PDF")?;
    validate_path_safety(out, "Output PDF")?;
    discard_compressed_output(src, out)
}

fn check_cancelled(cancel_flag: &AtomicBool, temp_path: Option<&Path>) -> Result<(), String> {
    if cancel_flag.load(Ordering::SeqCst) {
        if let Some(tmp) = temp_path {
            cleanup_temp_file(tmp);
        }
        return Err("Compression cancelled by user.".to_string());
    }
    Ok(())
}

#[allow(clippy::too_many_arguments)]
pub fn compress_single_pdf_with_binary<F>(
    request: &CompressPdfRequest,
    binary_override: Option<&Path>,
    cancel_flag: Arc<AtomicBool>,
    tracker: &CompressionProgressTracker,
    completed_docs: u32,
    total_docs: u32,
    mut emit_progress: F,
) -> Result<CompressionJobResult, String>
where
    F: FnMut(CompressionProgressEvent),
{
    let started_at = Instant::now();
    let source_path = Path::new(&request.source_path);
    let output_path = Path::new(&request.output_path);

    let file_name = source_path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("document.pdf")
        .to_string();

    let mut report = |stage: CompressionStage,
                      indeterminate: bool,
                      percent: Option<f64>,
                      current_page: Option<u32>,
                      total_pages: Option<u32>| {
        let ev = make_progress_event(
            &request.job_id,
            &request.document_id,
            &file_name,
            stage,
            indeterminate,
            percent,
            current_page,
            total_pages,
            completed_docs,
            total_docs,
            started_at,
        );
        tracker.record(&ev);
        emit_progress(ev);
    };

    // Stage 1: Validating source PDF
    report(CompressionStage::ValidatingSource, true, None, None, None);
    check_cancelled(&cancel_flag, None)?;
    validate_path_safety(source_path, "Source PDF")?;
    validate_path_safety(output_path, "Output PDF")?;
    ensure_paths_distinct(source_path, output_path)?;
    validate_output_destination(output_path, request.overwrite)?;

    let source_precheck = validate_pdf_path(source_path);
    if !source_precheck.valid {
        return Err(source_precheck
            .reason
            .unwrap_or_else(|| "Invalid source PDF.".to_string()));
    }
    let original_size = source_precheck.size_bytes;

    let source_doc =
        load_validated_lopdf_document(source_path, request.password.as_deref())?;
    let total_pages = source_doc.get_pages().len() as u32;
    if total_pages == 0 {
        return Err("Source PDF contains 0 readable pages.".to_string());
    }

    let (features, _, _) = inspect_pdf_features(&source_doc);
    let warnings = build_compatibility_warnings(false, &features);

    // Stage 2: Checking Ghostscript
    report(
        CompressionStage::CheckingGhostscript,
        true,
        None,
        None,
        Some(total_pages),
    );
    check_cancelled(&cancel_flag, None)?;

    let gs_status = detect_ghostscript_with_binary(binary_override);
    if !gs_status.installed {
        return Err(format!(
            "{} {}",
            gs_status.message, gs_status.install_instructions
        ));
    }
    if !gs_status.supported && binary_override.is_none() {
        return Err(gs_status.message);
    }

    // Stage 3: Preparing compression settings
    report(
        CompressionStage::PreparingSettings,
        true,
        None,
        None,
        Some(total_pages),
    );
    check_cancelled(&cancel_flag, None)?;
    validate_compression_settings(&request.settings)?;

    let temp_output = build_temp_output_path(output_path);
    let gs_args = build_ghostscript_arguments(
        &request.settings,
        source_path,
        &temp_output,
        request.password.as_deref(),
    )?;
    validate_ghostscript_args(&gs_args)?;

    // Stage 4: Running Ghostscript
    report(
        CompressionStage::RunningGhostscript,
        true,
        None,
        Some(0),
        Some(total_pages),
    );
    let gs_res = execute_ghostscript_process(
        binary_override,
        &gs_args,
        Arc::clone(&cancel_flag),
        request.password.as_deref(),
        |page_num| {
            let pct = if total_pages > 0 {
                Some(((page_num as f64 / total_pages as f64) * 100.0).min(99.0))
            } else {
                None
            };
            report(
                CompressionStage::RunningGhostscript,
                pct.is_none(),
                pct,
                Some(page_num),
                Some(total_pages),
            );
        },
    );

    if let Err(err) = gs_res {
        cleanup_temp_file(&temp_output);
        return Err(err);
    }

    // Stage 5: Validating compressed PDF
    report(
        CompressionStage::ValidatingOutput,
        true,
        Some(100.0),
        Some(total_pages),
        Some(total_pages),
    );
    check_cancelled(&cancel_flag, Some(&temp_output))?;

    // Optional safe object stream & unused object cleanup via lopdf for Lossless / ObjectStreams
    if request.settings.enable_object_streams
        && request.settings.preset_id == CompressionPresetId::Lossless
    {
        if let Ok(mut temp_doc) = Document::load(&temp_output) {
            temp_doc.prune_objects();
            temp_doc.renumber_objects();
            if request.settings.compress_streams {
                temp_doc.compress();
            }
            let cleaned_tmp = build_temp_output_path(&temp_output);
            if temp_doc.save(&cleaned_tmp).is_ok() {
                let orig_tmp_len = std::fs::metadata(&temp_output).map(|m| m.len()).unwrap_or(u64::MAX);
                let cleaned_len = std::fs::metadata(&cleaned_tmp).map(|m| m.len()).unwrap_or(u64::MAX);
                if cleaned_len > 0 && cleaned_len < orig_tmp_len {
                    let _ = std::fs::rename(&cleaned_tmp, &temp_output);
                } else {
                    cleanup_temp_file(&cleaned_tmp);
                }
            }
        }
    }

    let validation = validate_compressed_output_against_source(&source_doc, &temp_output);
    if !validation.valid {
        cleanup_temp_file(&temp_output);
        return Err(format!(
            "Output PDF validation failed: {}",
            validation.message
        ));
    }

    // Stage 6: Calculating output size
    report(
        CompressionStage::CalculatingSize,
        false,
        Some(100.0),
        Some(total_pages),
        Some(total_pages),
    );
    check_cancelled(&cancel_flag, Some(&temp_output))?;

    let compressed_size = validation.file_size_bytes;
    let (space_saved_bytes, compression_percent, size_increased) =
        calculate_size_comparison(original_size, compressed_size);

    // Stage 7: Finalizing output
    report(
        CompressionStage::FinalizingOutput,
        false,
        Some(100.0),
        Some(total_pages),
        Some(total_pages),
    );
    check_cancelled(&cancel_flag, Some(&temp_output))?;

    if let Err(err) = commit_validated_temp_file(source_path, &temp_output, output_path, request.overwrite)
    {
        cleanup_temp_file(&temp_output);
        return Err(err);
    }

    let output_name = output_path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("Compressed.pdf")
        .to_string();

    Ok(CompressionJobResult {
        job_id: request.job_id.clone(),
        document_id: request.document_id.clone(),
        original_name: file_name,
        original_path: request.source_path.clone(),
        output_path: request.output_path.clone(),
        output_name,
        original_size_bytes: original_size,
        compressed_size_bytes: compressed_size,
        space_saved_bytes,
        compression_percent,
        size_increased,
        preset_id: request.settings.preset_id.clone(),
        preset_label: preset_display_name(&request.settings.preset_id).to_string(),
        duration_ms: started_at.elapsed().as_millis() as u64,
        status: "completed".to_string(),
        error_message: None,
        validation: Some(validation),
        warnings,
        completed_at: current_timestamp_label(),
    })
}

pub fn compress_pdf_with_progress<F>(
    request: &CompressPdfRequest,
    cancel_flag: Arc<AtomicBool>,
    tracker: &CompressionProgressTracker,
    emit_progress: F,
) -> Result<CompressionJobResult, String>
where
    F: FnMut(CompressionProgressEvent),
{
    let res = compress_single_pdf_with_binary(
        request,
        None,
        cancel_flag,
        tracker,
        0,
        1,
        emit_progress,
    );
    tracker.finish();
    res
}

pub fn compress_multiple_pdfs_with_progress<F>(
    request: &CompressMultiplePdfsRequest,
    cancel_flag: Arc<AtomicBool>,
    tracker: &CompressionProgressTracker,
    mut emit_progress: F,
) -> Result<CompressionBatchSummary, String>
where
    F: FnMut(CompressionProgressEvent),
{
    let batch_started = Instant::now();
    if request.items.is_empty() {
        return Err("No PDF files were queued for batch compression.".to_string());
    }

    let out_dir = Path::new(&request.output_directory);
    validate_path_safety(out_dir, "Output folder")?;
    validate_output_directory(out_dir)?;

    let total_docs = request.items.len() as u32;
    let mut results: Vec<CompressionJobResult> = Vec::with_capacity(request.items.len());
    let mut batch_cancelled = false;

    for (idx, item) in request.items.iter().enumerate() {
        if cancel_flag.load(Ordering::SeqCst) {
            batch_cancelled = true;
            let src_name = Path::new(&item.source_path)
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("document.pdf")
                .to_string();
            results.push(CompressionJobResult {
                job_id: request.job_id.clone(),
                document_id: item.document_id.clone(),
                original_name: src_name,
                original_path: item.source_path.clone(),
                output_path: String::new(),
                output_name: item.output_file_name.clone(),
                original_size_bytes: std::fs::metadata(&item.source_path)
                    .map(|m| m.len())
                    .unwrap_or(0),
                compressed_size_bytes: 0,
                space_saved_bytes: 0,
                compression_percent: 0.0,
                size_increased: false,
                preset_id: item.settings.preset_id.clone(),
                preset_label: preset_display_name(&item.settings.preset_id).to_string(),
                duration_ms: 0,
                status: "cancelled".to_string(),
                error_message: Some("Compression cancelled by user.".to_string()),
                validation: None,
                warnings: vec![],
                completed_at: current_timestamp_label(),
            });
            continue;
        }

        let safe_file_name = Path::new(&item.output_file_name)
            .file_name()
            .and_then(|n| n.to_str())
            .ok_or_else(|| "Batch item output filename is invalid.".to_string())?;
        let mut target_path: PathBuf = out_dir.join(safe_file_name);
        if target_path.extension().and_then(|e| e.to_str()).map(|e| e.eq_ignore_ascii_case("pdf")) != Some(true) {
            target_path.set_extension("pdf");
        }

        let single_req = CompressPdfRequest {
            job_id: request.job_id.clone(),
            document_id: item.document_id.clone(),
            source_path: item.source_path.clone(),
            output_path: target_path.to_string_lossy().into_owned(),
            overwrite: request.overwrite,
            password: item.password.clone(),
            settings: item.settings.clone(),
        };

        match compress_single_pdf_with_binary(
            &single_req,
            None,
            Arc::clone(&cancel_flag),
            tracker,
            idx as u32,
            total_docs,
            &mut emit_progress,
        ) {
            Ok(job_res) => results.push(job_res),
            Err(err_msg) => {
                let cancelled_now = cancel_flag.load(Ordering::SeqCst)
                    || err_msg.to_lowercase().contains("cancelled");
                if cancelled_now {
                    batch_cancelled = true;
                }
                let src_name = Path::new(&item.source_path)
                    .file_name()
                    .and_then(|n| n.to_str())
                    .unwrap_or("document.pdf")
                    .to_string();
                results.push(CompressionJobResult {
                    job_id: request.job_id.clone(),
                    document_id: item.document_id.clone(),
                    original_name: src_name,
                    original_path: item.source_path.clone(),
                    output_path: target_path.to_string_lossy().into_owned(),
                    output_name: item.output_file_name.clone(),
                    original_size_bytes: std::fs::metadata(&item.source_path)
                        .map(|m| m.len())
                        .unwrap_or(0),
                    compressed_size_bytes: 0,
                    space_saved_bytes: 0,
                    compression_percent: 0.0,
                    size_increased: false,
                    preset_id: item.settings.preset_id.clone(),
                    preset_label: preset_display_name(&item.settings.preset_id).to_string(),
                    duration_ms: 0,
                    status: if cancelled_now {
                        "cancelled".to_string()
                    } else {
                        "failed".to_string()
                    },
                    error_message: Some(err_msg),
                    validation: None,
                    warnings: vec![],
                    completed_at: current_timestamp_label(),
                });
            }
        }
    }

    tracker.finish();

    Ok(CompressionBatchSummary {
        job_id: request.job_id.clone(),
        results,
        cancelled: batch_cancelled,
        total_duration_ms: batch_started.elapsed().as_millis() as u64,
    })
}

pub fn export_compressed_copy(
    compressed_source_path: &str,
    original_source_path: &str,
    destination_path: &str,
    overwrite: bool,
) -> Result<String, String> {
    let cmp_src = Path::new(compressed_source_path);
    let orig_src = Path::new(original_source_path);
    let dest = Path::new(destination_path);

    validate_path_safety(cmp_src, "Compressed PDF")?;
    validate_path_safety(orig_src, "Original PDF")?;
    validate_path_safety(dest, "Destination PDF")?;
    ensure_paths_distinct(orig_src, dest)?;
    validate_output_destination(dest, overwrite)?;

    let check = validate_pdf_path(cmp_src);
    if !check.valid {
        return Err(check
            .reason
            .unwrap_or_else(|| "Compressed source PDF is invalid.".to_string()));
    }

    let tmp = build_temp_output_path(dest);
    std::fs::copy(cmp_src, &tmp).map_err(|e| {
        cleanup_temp_file(&tmp);
        format!("Failed to stage compressed PDF copy: {e}")
    })?;

    if let Err(err) = commit_validated_temp_file(orig_src, &tmp, dest, overwrite) {
        cleanup_temp_file(&tmp);
        return Err(err);
    }

    Ok(dest.to_string_lossy().into_owned())
}

