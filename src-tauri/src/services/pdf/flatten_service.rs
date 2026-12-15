use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use lopdf::content::{Content, Operation};
use lopdf::{dictionary, Document, Object, ObjectId, Stream};
use tauri::{AppHandle, Emitter};

use crate::models::flatten::{
    FlattenEngineMode, FlattenInspectionReport, FlattenPdfRequest, FlattenPdfResult,
    FlattenProgressEvent,
};
use crate::services::compression_output::{cleanup_temp_file, commit_validated_temp_file};
use crate::services::compression_validation::{ensure_paths_distinct, validate_path_safety};
use crate::services::encryption_inspection::{load_document_maybe_encrypted, resolve_dict};
use crate::services::ghostscript::{
    check_ghostscript, execute_ghostscript_process, sanitize_ghostscript_error,
};
use crate::services::signature_inspection::inspect_signatures_from_doc;
use crate::utils::pdf_coordinates::obj_as_f64;
use crate::utils::pdf_validation::{validate_merged_output_file, validate_output_destination};

fn build_flatten_temp_path(final_output_path: &Path) -> PathBuf {
    let parent = final_output_path.parent().unwrap_or_else(|| Path::new("."));
    let stem = final_output_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("PDFusion_Flattened");
    let nonce = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    parent.join(format!(".{stem}.{nonce}.pdfusion-flat.tmp.pdf"))
}

fn emit_flatten_progress(
    app: Option<&AppHandle>,
    job_id: &str,
    stage: &str,
    percent: u32,
    message: &str,
) {
    if let Some(handle) = app {
        let _ = handle.emit(
            "flatten-progress",
            FlattenProgressEvent {
                job_id: job_id.to_string(),
                stage: stage.to_string(),
                percent,
                message: message.to_string(),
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

fn count_acroform_fields(doc: &Document) -> (u32, bool, bool) {
    let catalog = doc
        .trailer
        .get(b"Root")
        .ok()
        .and_then(|o| resolve_dict(doc, o));
    let Some(cat) = catalog else {
        return (0, false, false);
    };
    let Ok(acro_obj) = cat.get(b"AcroForm") else {
        return (0, false, false);
    };
    let Some(acro_dict) = resolve_dict(doc, acro_obj) else {
        return (0, true, false);
    };
    let has_xfa = acro_dict.has(b"XFA");
    let field_count = match acro_dict.get(b"Fields").ok() {
        Some(Object::Array(arr)) => arr.len() as u32,
        Some(Object::Reference(id)) => doc
            .get_object(*id)
            .and_then(|o| o.as_array())
            .map(|a| a.len() as u32)
            .unwrap_or(0),
        _ => 0,
    };
    (field_count, true, has_xfa)
}

fn has_optional_content_layers(doc: &Document) -> bool {
    doc.trailer
        .get(b"Root")
        .ok()
        .and_then(|o| resolve_dict(doc, o))
        .map(|cat| cat.has(b"OCProperties"))
        .unwrap_or(false)
}

pub fn inspect_flatten_targets(
    path: &Path,
    password: Option<&str>,
) -> Result<FlattenInspectionReport, String> {
    validate_path_safety(path, "Source PDF")?;
    let (doc, encrypted, unlocked, _) = load_document_maybe_encrypted(path, password)?;
    let size_bytes = std::fs::metadata(path).map(|m| m.len()).unwrap_or(0);

    let (acro_fields, has_acroform, has_xfa) = count_acroform_fields(&doc);
    let mut annot_total = 0u32;
    let mut link_total = 0u32;
    let mut widget_total = 0u32;

    let pages = doc.get_pages();
    for &page_id in pages.values() {
        let Ok(page_dict) = doc.get_dictionary(page_id) else {
            continue;
        };
        let Ok(annots_obj) = page_dict.get(b"Annots") else {
            continue;
        };
        let items: Vec<Object> = match annots_obj {
            Object::Array(arr) => arr.clone(),
            Object::Reference(id) => doc
                .get_object(*id)
                .and_then(|o| o.as_array())
                .cloned()
                .unwrap_or_default(),
            _ => Vec::new(),
        };
        for item in items {
            let Some(dict) = resolve_dict(&doc, &item) else {
                continue;
            };
            annot_total += 1;
            let subtype = dict.get(b"Subtype").and_then(|o| o.as_name_str()).unwrap_or("");
            if subtype == "Link" {
                link_total += 1;
            } else if subtype == "Widget" {
                widget_total += 1;
            }
        }
    }

    let sigs = inspect_signatures_from_doc(&doc, size_bytes);
    let gs = check_ghostscript();

    Ok(FlattenInspectionReport {
        file_path: path.to_string_lossy().into_owned(),
        page_count: pages.len() as u32,
        form_field_count: acro_fields.max(widget_total),
        annotation_count: annot_total,
        link_annotation_count: link_total,
        has_acroform,
        has_xfa,
        has_optional_content_layers: has_optional_content_layers(&doc),
        has_signatures: sigs.has_signatures,
        encrypted,
        unlocked,
        ghostscript_available: gs.installed && gs.supported,
    })
}

fn extract_normal_appearance_stream_id(
    doc: &Document,
    annot_dict: &lopdf::Dictionary,
) -> Option<ObjectId> {
    let ap_obj = annot_dict.get(b"AP").ok()?;
    let ap_dict = resolve_dict(doc, ap_obj)?;
    let n_obj = ap_dict.get(b"N").ok()?;
    match n_obj {
        Object::Reference(id) => {
            if matches!(doc.get_object(*id), Ok(Object::Stream(_))) {
                return Some(*id);
            }
            if let Ok(state_dict) = doc.get_dictionary(*id) {
                if let Ok(as_name) = annot_dict.get(b"AS").and_then(|o| o.as_name()) {
                    if let Ok(Object::Reference(stream_id)) = state_dict.get(as_name) {
                        return Some(*stream_id);
                    }
                }
                for (k, v) in state_dict.iter() {
                    if k != b"Off" {
                        if let Object::Reference(stream_id) = v {
                            return Some(*stream_id);
                        }
                    }
                }
            }
            None
        }
        Object::Dictionary(state_dict) => {
            if let Ok(as_name) = annot_dict.get(b"AS").and_then(|o| o.as_name()) {
                if let Ok(Object::Reference(stream_id)) = state_dict.get(as_name) {
                    return Some(*stream_id);
                }
            }
            for (k, v) in state_dict.iter() {
                if k != b"Off" {
                    if let Object::Reference(stream_id) = v {
                        return Some(*stream_id);
                    }
                }
            }
            None
        }
        _ => None,
    }
}

fn parse_rect_bounds(obj: &Object) -> Option<[f64; 4]> {
    let arr = obj.as_array().ok()?;
    if arr.len() != 4 {
        return None;
    }
    let x1 = obj_as_f64(&arr[0])?;
    let y1 = obj_as_f64(&arr[1])?;
    let x2 = obj_as_f64(&arr[2])?;
    let y2 = obj_as_f64(&arr[3])?;
    Some([x1.min(x2), y1.min(y2), x1.max(x2), y1.max(y2)])
}

fn apply_native_flatten(
    doc: &mut Document,
    request: &FlattenPdfRequest,
    warnings: &mut Vec<String>,
) -> Result<(u32, u32, bool), String> {
    let (acro_fields, has_acroform, has_xfa) = count_acroform_fields(doc);
    if has_xfa {
        warnings.push(
            "Dynamic XFA forms were present; appearance streams available in static fallback layers were baked and interactive XFA packets stripped."
                .to_string(),
        );
    }

    let pages: Vec<(u32, ObjectId)> = doc.get_pages().into_iter().collect();
    let mut flattened_annotations: u32 = 0;
    let mut flattened_widgets: u32 = 0;

    for (_page_num, page_id) in pages {
        let Ok(page_dict) = doc.get_dictionary(page_id).cloned() else {
            continue;
        };
        let Ok(annots_obj) = page_dict.get(b"Annots").cloned() else {
            continue;
        };
        let annot_items: Vec<Object> = match annots_obj {
            Object::Array(arr) => arr,
            Object::Reference(id) => doc
                .get_object(id)
                .and_then(|o| o.as_array())
                .cloned()
                .unwrap_or_default(),
            _ => Vec::new(),
        };
        if annot_items.is_empty() {
            continue;
        }

        let mut kept_annots: Vec<Object> = Vec::new();
        let mut draw_ops: Vec<Operation> = Vec::new();
        let mut added_xobjects: Vec<(String, ObjectId)> = Vec::new();
        let mut xobj_index = 1usize;

        for item in annot_items {
            let Some(annot_dict) = resolve_dict(doc, &item).cloned() else {
                continue;
            };
            let subtype = annot_dict
                .get(b"Subtype")
                .and_then(|o| o.as_name_str())
                .unwrap_or("");

            let is_widget = subtype == "Widget";
            let is_link = subtype == "Link";

            if is_link && request.preserve_links {
                kept_annots.push(item);
                continue;
            }

            let should_flatten = if is_widget {
                request.flatten_forms
            } else {
                request.flatten_annotations
            };

            if !should_flatten {
                kept_annots.push(item);
                continue;
            }

            // Bake normal appearance stream (/AP /N) onto the page stream if present
            if let Some(ap_stream_id) = extract_normal_appearance_stream_id(doc, &annot_dict) {
                if let Some([rx1, ry1, rx2, ry2]) =
                    annot_dict.get(b"Rect").ok().and_then(parse_rect_bounds)
                {
                    let rw = (rx2 - rx1).abs();
                    let rh = (ry2 - ry1).abs();

                    let bbox = doc
                        .get_object(ap_stream_id)
                        .ok()
                        .and_then(|o| match o {
                            Object::Stream(s) => s.dict.get(b"BBox").ok().and_then(parse_rect_bounds),
                            _ => None,
                        })
                        .unwrap_or([0.0, 0.0, rw.max(1.0), rh.max(1.0)]);

                    let bw = (bbox[2] - bbox[0]).abs();
                    let bh = (bbox[3] - bbox[1]).abs();
                    if rw > 0.0 && rh > 0.0 && bw > 0.0 && bh > 0.0 {
                        let sx = rw / bw;
                        let sy = rh / bh;
                        let tx = rx1 - bbox[0] * sx;
                        let ty = ry1 - bbox[1] * sy;

                        let xobj_name = format!("PDFFlat_{}_{}", page_id.0, xobj_index);
                        xobj_index += 1;

                        // Ensure XObject stream declares /Type /XObject and /Subtype /Form
                        if let Ok(Object::Stream(ref mut stream)) = doc.get_object_mut(ap_stream_id) {
                            stream.dict.set("Type", "XObject");
                            stream.dict.set("Subtype", "Form");
                            if !stream.dict.has(b"BBox") {
                                stream.dict.set(
                                    "BBox",
                                    vec![
                                        Object::Real(bbox[0] as f32),
                                        Object::Real(bbox[1] as f32),
                                        Object::Real(bbox[2] as f32),
                                        Object::Real(bbox[3] as f32),
                                    ],
                                );
                            }
                        }

                        added_xobjects.push((xobj_name.clone(), ap_stream_id));
                        draw_ops.push(Operation::new("q", vec![]));
                        draw_ops.push(Operation::new(
                            "cm",
                            vec![
                                Object::Real(sx as f32),
                                Object::Real(0.0),
                                Object::Real(0.0),
                                Object::Real(sy as f32),
                                Object::Real(tx as f32),
                                Object::Real(ty as f32),
                            ],
                        ));
                        draw_ops.push(Operation::new(
                            "Do",
                            vec![Object::Name(xobj_name.into_bytes())],
                        ));
                        draw_ops.push(Operation::new("Q", vec![]));
                    }
                }
            }

            if is_widget {
                flattened_widgets += 1;
            } else {
                flattened_annotations += 1;
            }
        }

        // Attach baked Form XObjects to page Resources and append drawing overlay stream
        if !added_xobjects.is_empty() && !draw_ops.is_empty() {
            let mut xobj_dict = lopdf::Dictionary::new();
            for (name, id) in added_xobjects {
                xobj_dict.set(name.into_bytes(), Object::Reference(id));
            }

            // Merge into existing page Resources /XObject dictionary
            let existing_res_ref = doc
                .get_dictionary(page_id)
                .ok()
                .and_then(|d| d.get(b"Resources").ok().cloned());

            match existing_res_ref {
                Some(Object::Reference(res_id)) => {
                    if let Ok(res_dict) = doc.get_object_mut(res_id).and_then(|o| o.as_dict_mut()) {
                        let existing_xobj = res_dict.get(b"XObject").ok().cloned();
                        match existing_xobj {
                            Some(Object::Dictionary(mut d)) => {
                                for (k, v) in xobj_dict.iter() {
                                    d.set(k.clone(), v.clone());
                                }
                                res_dict.set("XObject", Object::Dictionary(d));
                            }
                            _ => {
                                res_dict.set("XObject", Object::Dictionary(xobj_dict));
                            }
                        }
                    }
                }
                Some(Object::Dictionary(mut res_dict)) => {
                    let existing_xobj = res_dict.get(b"XObject").ok().cloned();
                    match existing_xobj {
                        Some(Object::Dictionary(mut d)) => {
                            for (k, v) in xobj_dict.iter() {
                                d.set(k.clone(), v.clone());
                            }
                            res_dict.set("XObject", Object::Dictionary(d));
                        }
                        _ => {
                            res_dict.set("XObject", Object::Dictionary(xobj_dict));
                        }
                    }
                    if let Ok(page_mut) = doc.get_object_mut(page_id).and_then(|o| o.as_dict_mut()) {
                        page_mut.set("Resources", Object::Dictionary(res_dict));
                    }
                }
                _ => {
                    let mut res_dict = lopdf::Dictionary::new();
                    res_dict.set("XObject", Object::Dictionary(xobj_dict));
                    if let Ok(page_mut) = doc.get_object_mut(page_id).and_then(|o| o.as_dict_mut()) {
                        page_mut.set("Resources", Object::Dictionary(res_dict));
                    }
                }
            }

            let content = Content {
                operations: draw_ops,
            };
            if let Ok(encoded) = content.encode() {
                let overlay_stream_id = doc.add_object(Stream::new(dictionary! {}, encoded));
                if let Ok(page_mut) = doc.get_object_mut(page_id).and_then(|o| o.as_dict_mut()) {
                    let new_contents = match page_mut.get(b"Contents").ok().cloned() {
                        Some(Object::Array(mut arr)) => {
                            arr.push(Object::Reference(overlay_stream_id));
                            Object::Array(arr)
                        }
                        Some(Object::Reference(existing_id)) => {
                            Object::Array(vec![
                                Object::Reference(existing_id),
                                Object::Reference(overlay_stream_id),
                            ])
                        }
                        _ => Object::Reference(overlay_stream_id),
                    };
                    page_mut.set("Contents", new_contents);
                }
            }
        }

        if let Ok(page_mut) = doc.get_object_mut(page_id).and_then(|o| o.as_dict_mut()) {
            if kept_annots.is_empty() {
                page_mut.remove(b"Annots");
            } else {
                page_mut.set("Annots", Object::Array(kept_annots));
            }
        }
    }

    // Remove AcroForm & optional content layers from Catalog
    let mut layers_flattened = false;
    if let Ok(Object::Reference(root_id)) = doc.trailer.get(b"Root").cloned() {
        if let Ok(cat) = doc.get_object_mut(root_id).and_then(|o| o.as_dict_mut()) {
            if request.flatten_forms && has_acroform {
                cat.remove(b"AcroForm");
            }
            if request.flatten_layers && cat.has(b"OCProperties") {
                cat.remove(b"OCProperties");
                layers_flattened = true;
            }
        }
    }

    let _unused: HashSet<u32> = HashSet::new();
    let total_fields = flattened_widgets.max(if request.flatten_forms { acro_fields } else { 0 });
    Ok((flattened_annotations, total_fields, layers_flattened))
}

fn build_ghostscript_flatten_args(
    source_path: &Path,
    temp_output_path: &Path,
    password: Option<&str>,
    preserve_links: bool,
) -> Result<Vec<String>, String> {
    let src_str = source_path
        .to_str()
        .ok_or_else(|| "Source PDF path contains invalid UTF-8 characters.".to_string())?;
    let out_str = temp_output_path
        .to_str()
        .ok_or_else(|| "Output PDF path contains invalid UTF-8 characters.".to_string())?;

    let mut args = vec![
        "-sDEVICE=pdfwrite".to_string(),
        "-dBATCH".to_string(),
        "-dNOPAUSE".to_string(),
        "-dSAFER".to_string(),
        "-dCompatibilityLevel=1.5".to_string(),
        "-dPrinted=true".to_string(),
        format!(
            "-dPreserveAnnots={}",
            if preserve_links { "true" } else { "false" }
        ),
        "-dPreserveMarkedContent=false".to_string(),
    ];

    if let Some(pwd) = password {
        if !pwd.is_empty() {
            args.push(format!("-sPDFPassword={pwd}"));
        }
    }

    args.push(format!("-sOutputFile={out_str}"));
    args.push("-f".to_string());
    args.push(src_str.to_string());

    Ok(args)
}

pub fn flatten_pdf(
    app: Option<&AppHandle>,
    cancel_flag: Option<Arc<AtomicBool>>,
    request: &FlattenPdfRequest,
) -> Result<FlattenPdfResult, String> {
    let start = Instant::now();
    let job_id = request
        .job_id
        .clone()
        .unwrap_or_else(|| "flatten-job".to_string());

    let source_path = Path::new(&request.source_path);
    let output_path = Path::new(&request.output_path);

    validate_path_safety(source_path, "Source PDF")?;
    validate_path_safety(output_path, "Output PDF")?;
    ensure_paths_distinct(source_path, output_path)?;
    validate_output_destination(output_path, request.overwrite)?;

    let original_size_bytes = std::fs::metadata(source_path).map(|m| m.len()).unwrap_or(0);
    let output_name = output_path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("PDFusion_Flattened.pdf")
        .to_string();

    emit_flatten_progress(
        app,
        &job_id,
        "inspecting",
        15,
        "Analyzing forms, annotations, and layers...",
    );
    check_cancelled(cancel_flag.as_ref())?;

    let (source_doc, encrypted, unlocked, _) =
        load_document_maybe_encrypted(source_path, request.password.as_deref())?;
    if encrypted && !unlocked {
        return Err("PDF is password-protected. Unlock it before flattening.".to_string());
    }

    let sigs = inspect_signatures_from_doc(&source_doc, original_size_bytes);
    if sigs.has_signatures && !request.confirm_signed_modification {
        return Err(
            "This PDF contains digital signatures. Confirm that signature invalidation is acceptable before flattening."
                .to_string(),
        );
    }

    let expected_pages = source_doc.get_pages().len() as u32;
    let temp_path = build_flatten_temp_path(output_path);
    let mut warnings: Vec<String> = Vec::new();
    let mut flattened_annotations_count: u32 = 0;
    let mut flattened_fields_count: u32 = 0;
    let mut layers_flattened = false;
    let engine_used: String;

    let work_result = (|| -> Result<(), String> {
        match request.mode {
            FlattenEngineMode::NativeInteractive => {
                engine_used_placeholder();
                emit_flatten_progress(
                    app,
                    &job_id,
                    "flattening",
                    45,
                    "Baking form fields, appearances, and annotations into static page streams...",
                );
                check_cancelled(cancel_flag.as_ref())?;

                let mut working_doc = source_doc.clone();
                let (ann_cnt, fld_cnt, ocg_flat) =
                    apply_native_flatten(&mut working_doc, request, &mut warnings)?;
                flattened_annotations_count = ann_cnt;
                flattened_fields_count = fld_cnt;
                layers_flattened = ocg_flat;

                check_cancelled(cancel_flag.as_ref())?;
                emit_flatten_progress(
                    app,
                    &job_id,
                    "writing",
                    75,
                    "Writing flattened PDF structure to temporary file...",
                );
                working_doc.trailer.remove(b"Encrypt");
                working_doc
                    .save(&temp_path)
                    .map_err(|e| format!("Failed to save flattened PDF: {e}"))?;
            }
            FlattenEngineMode::GhostscriptPrint => {
                let gs = check_ghostscript();
                if !gs.installed || !gs.supported {
                    return Err(gs.install_instructions);
                }

                emit_flatten_progress(
                    app,
                    &job_id,
                    "flattening",
                    40,
                    "Running local Ghostscript print-flattening pipeline...",
                );
                let args = build_ghostscript_flatten_args(
                    source_path,
                    &temp_path,
                    request.password.as_deref(),
                    request.preserve_links,
                )?;
                let flag = cancel_flag
                    .clone()
                    .unwrap_or_else(|| Arc::new(AtomicBool::new(false)));
                execute_ghostscript_process(
                    None,
                    &args,
                    flag,
                    request.password.as_deref(),
                    |page_num| {
                        let pct = if expected_pages > 0 {
                            40 + ((page_num.min(expected_pages) * 40) / expected_pages)
                        } else {
                            65
                        };
                        emit_flatten_progress(
                            app,
                            &job_id,
                            "flattening",
                            pct,
                            &format!("Flattening page {page_num} of {expected_pages}..."),
                        );
                    },
                )
                .map_err(|err| sanitize_ghostscript_error(&err, request.password.as_deref()))?;

                let inspection = inspect_flatten_targets(source_path, request.password.as_deref())?;
                flattened_annotations_count = inspection.annotation_count;
                flattened_fields_count = inspection.form_field_count;
                layers_flattened = inspection.has_optional_content_layers;
            }
        }

        check_cancelled(cancel_flag.as_ref())?;
        emit_flatten_progress(
            app,
            &job_id,
            "verifying",
            92,
            "Validating flattened output PDF pages and geometry...",
        );
        validate_merged_output_file(&temp_path, expected_pages)?;
        commit_validated_temp_file(source_path, &temp_path, output_path, request.overwrite)?;
        Ok(())
    })();

    engine_used = match request.mode {
        FlattenEngineMode::NativeInteractive => "Native PDFusion (lopdf)".to_string(),
        FlattenEngineMode::GhostscriptPrint => "Local Ghostscript Print Flatten".to_string(),
    };

    match work_result {
        Ok(()) => {
            let output_size_bytes = std::fs::metadata(output_path).map(|m| m.len()).unwrap_or(0);
            emit_flatten_progress(
                app,
                &job_id,
                "completed",
                100,
                "Flattened PDF verified and saved cleanly.",
            );
            Ok(FlattenPdfResult {
                job_id,
                status: "completed".to_string(),
                engine_used,
                source_path: source_path.to_string_lossy().into_owned(),
                output_path: output_path.to_string_lossy().into_owned(),
                output_name,
                page_count: expected_pages,
                original_size_bytes,
                output_size_bytes,
                flattened_annotations_count,
                flattened_fields_count,
                layers_flattened,
                verified: true,
                warnings,
                duration_ms: start.elapsed().as_millis() as u64,
            })
        }
        Err(err) if err == "__CANCELLED__" => {
            cleanup_temp_file(&temp_path);
            Ok(FlattenPdfResult {
                job_id,
                status: "cancelled".to_string(),
                engine_used,
                source_path: source_path.to_string_lossy().into_owned(),
                output_path: output_path.to_string_lossy().into_owned(),
                output_name,
                page_count: expected_pages,
                original_size_bytes,
                output_size_bytes: 0,
                flattened_annotations_count: 0,
                flattened_fields_count: 0,
                layers_flattened: false,
                verified: false,
                warnings,
                duration_ms: start.elapsed().as_millis() as u64,
            })
        }
        Err(err) => {
            cleanup_temp_file(&temp_path);
            Err(err)
        }
    }
}

fn engine_used_placeholder() {}
