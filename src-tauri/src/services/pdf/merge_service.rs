use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

use lopdf::xref::XrefType;
use lopdf::{dictionary, Document, Object, ObjectId};

use crate::models::merge::{
    MergePdfsRequest, MergePreviewInfo, MergePreviewSourceSummary, MergeProgressPayload,
    MergeResultSummary, MergeSourceValidationError, MergeValidationResult,
};
use crate::utils::file_utils::normalize_file_path;
use crate::utils::pdf_validation::{
    load_validated_lopdf_document, prune_unreachable_objects, resolve_inherited_attribute,
    validate_merged_output_file, validate_output_destination,
};
use crate::utils::time::current_iso_timestamp;
use crate::utils::validation::validate_pdf_path;

fn build_temp_output_path(output_path: &Path) -> PathBuf {
    let parent = output_path.parent().unwrap_or_else(|| Path::new("."));
    let stem = output_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("PDFusion_Merged");
    let nonce = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    parent.join(format!(".{stem}.{nonce}.pdfusion.tmp.pdf"))
}

fn check_cancelled(cancel_flag: &AtomicBool, temp_path: Option<&Path>) -> Result<(), String> {
    if cancel_flag.load(Ordering::SeqCst) {
        if let Some(tmp) = temp_path {
            let _ = std::fs::remove_file(tmp);
        }
        return Err("Merge operation was cancelled by user.".to_string());
    }
    Ok(())
}

pub fn validate_merge_sources(request: &MergePdfsRequest) -> MergeValidationResult {
    let mut errors: Vec<MergeSourceValidationError> = Vec::new();
    let mut total_input_pages: u32 = 0;

    if request.sources.is_empty() {
        errors.push(MergeSourceValidationError {
            document_id: String::new(),
            file_path: String::new(),
            message: "No source documents or pages were provided for merging.".to_string(),
        });
        return MergeValidationResult {
            valid: false,
            total_input_pages: 0,
            errors,
        };
    }

    // Cache loaded page counts per unique file path so interleaved batches only load each PDF once
    let mut page_count_cache: HashMap<String, Result<u32, String>> = HashMap::new();

    for source in &request.sources {
        if source.pages.is_empty() {
            continue;
        }

        let cache_key = source.file_path.clone();
        let cached = page_count_cache
            .entry(cache_key)
            .or_insert_with(|| {
                let path = Path::new(&source.file_path);
                let doc = load_validated_lopdf_document(path, source.password.as_deref())?;
                Ok(doc.get_pages().len() as u32)
            })
            .clone();

        match cached {
            Ok(doc_pages) => {
                for &page_num in &source.pages {
                    if page_num == 0 || page_num > doc_pages {
                        errors.push(MergeSourceValidationError {
                            document_id: source.document_id.clone(),
                            file_path: source.file_path.clone(),
                            message: format!(
                                "Page {page_num} is out of range for document with {doc_pages} pages (1-based indexing)."
                            ),
                        });
                    } else {
                        total_input_pages += 1;
                    }
                }
            }
            Err(err_msg) => {
                errors.push(MergeSourceValidationError {
                    document_id: source.document_id.clone(),
                    file_path: source.file_path.clone(),
                    message: err_msg,
                });
            }
        }
    }

    if total_input_pages == 0 && errors.is_empty() {
        errors.push(MergeSourceValidationError {
            document_id: String::new(),
            file_path: String::new(),
            message: "At least one page must be selected to merge.".to_string(),
        });
    }

    MergeValidationResult {
        valid: errors.is_empty() && total_input_pages > 0,
        total_input_pages,
        errors,
    }
}

pub fn get_merge_preview_info(request: &MergePdfsRequest) -> Result<MergePreviewInfo, String> {
    let mut doc_page_counts: HashMap<String, (String, u32, u64)> = HashMap::new();
    let mut summaries_by_doc: HashMap<String, MergePreviewSourceSummary> = HashMap::new();
    let mut doc_order: Vec<String> = Vec::new();
    let mut total_output_pages: u32 = 0;

    for source in &request.sources {
        if source.pages.is_empty() {
            continue;
        }
        let path = Path::new(&source.file_path);
        let entry = doc_page_counts.entry(source.file_path.clone()).or_insert_with(|| {
            let validation = validate_pdf_path(path);
            let doc = load_validated_lopdf_document(path, source.password.as_deref());
            let count = doc.map(|d| d.get_pages().len() as u32).unwrap_or(0);
            (validation.file_name, count, validation.size_bytes)
        });

        let (file_name, source_page_count, _size_bytes) = entry.clone();
        if !summaries_by_doc.contains_key(&source.document_id) {
            doc_order.push(source.document_id.clone());
            summaries_by_doc.insert(
                source.document_id.clone(),
                MergePreviewSourceSummary {
                    document_id: source.document_id.clone(),
                    file_name,
                    source_page_count,
                    selected_page_count: 0,
                },
            );
        }

        if let Some(summary) = summaries_by_doc.get_mut(&source.document_id) {
            summary.selected_page_count += source.pages.len() as u32;
        }
        total_output_pages += source.pages.len() as u32;
    }

    let mut estimated_output_bytes: u64 = 0;
    for (_path, (_name, source_pages, size_bytes)) in doc_page_counts {
        if source_pages > 0 {
            estimated_output_bytes += size_bytes / 2;
        }
    }

    let source_summaries = doc_order
        .into_iter()
        .filter_map(|id| summaries_by_doc.remove(&id))
        .collect();

    Ok(MergePreviewInfo {
        total_output_pages,
        source_summaries,
        estimated_output_bytes,
    })
}

struct CachedLoadedDoc {
    doc: Document,
    pages_by_number: BTreeMap<u32, ObjectId>,
    file_name: String,
}

pub fn merge_pdfs_with_progress<F>(
    request: &MergePdfsRequest,
    cancel_flag: Arc<AtomicBool>,
    mut on_progress: F,
) -> Result<MergeResultSummary, String>
where
    F: FnMut(MergeProgressPayload),
{
    cancel_flag.store(false, Ordering::SeqCst);

    on_progress(MergeProgressPayload {
        stage: "preparing".to_string(),
        percent: 5,
        message: "Preparing documents...".to_string(),
        current_page: None,
        total_pages: None,
    });

    if request.sources.is_empty() {
        return Err("No source documents provided for merging.".to_string());
    }

    let total_requested_pages: u32 = request
        .sources
        .iter()
        .map(|s| s.pages.len() as u32)
        .sum();
    if total_requested_pages == 0 {
        return Err("At least one page must be selected before merging.".to_string());
    }

    let output_path = PathBuf::from(&request.output_path);
    validate_output_destination(&output_path, request.overwrite)?;

    check_cancelled(&cancel_flag, None)?;

    on_progress(MergeProgressPayload {
        stage: "loading".to_string(),
        percent: 18,
        message: "Loading source PDFs...".to_string(),
        current_page: Some(0),
        total_pages: Some(total_requested_pages),
    });

    // Load each unique source PDF once, renumber its objects into non-overlapping ID ranges,
    // and collect into result_doc.objects.
    let mut loaded_cache: HashMap<String, CachedLoadedDoc> = HashMap::new();
    let mut result_doc = Document::with_version("1.5");
    let mut next_object_id: u32 = 1;
    let mut warnings: Vec<String> = Vec::new();
    let mut has_forms_or_outlines = false;

    for source in &request.sources {
        if source.pages.is_empty() {
            continue;
        }
        check_cancelled(&cancel_flag, None)?;

        let src_path = Path::new(&source.file_path);
        let canonical_key = normalize_file_path(src_path);

        if !loaded_cache.contains_key(&canonical_key) {
            let mut src_doc =
                load_validated_lopdf_document(src_path, source.password.as_deref())?;

            if let Ok(catalog) = src_doc.catalog() {
                if catalog.has(b"AcroForm") || catalog.has(b"Outlines") {
                    has_forms_or_outlines = true;
                }
            }

            // Shift all object IDs in this source PDF so zero ID collisions occur
            src_doc.renumber_objects_with(next_object_id);
            next_object_id = src_doc.max_id.saturating_add(1);

            let pages_by_number = src_doc.get_pages();
            let file_name = src_path
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("source.pdf")
                .to_string();

            // Copy all source objects into result_doc while retaining src_doc for page tree inspection
            for (obj_id, obj) in &src_doc.objects {
                result_doc.objects.insert(*obj_id, obj.clone());
            }

            loaded_cache.insert(
                canonical_key.clone(),
                CachedLoadedDoc {
                    doc: src_doc,
                    pages_by_number,
                    file_name,
                },
            );
        }
    }

    if has_forms_or_outlines {
        warnings.push(
            "Document-level bookmarks (Outlines) and interactive AcroForm trees are omitted in merged outputs to prevent cross-document object conflicts; page content, fonts, images, and rotations are preserved."
                .to_string(),
        );
    }

    result_doc.max_id = next_object_id;
    let root_pages_id = result_doc.new_object_id();
    let mut all_kids: Vec<Object> = Vec::with_capacity(total_requested_pages as usize);
    let mut processed_pages: u32 = 0;

    for source in &request.sources {
        if source.pages.is_empty() {
            continue;
        }
        let canonical_key = normalize_file_path(Path::new(&source.file_path));
        let cached = loaded_cache.get(&canonical_key).ok_or_else(|| {
            format!("Internal cache error for source file '{}'.", source.file_path)
        })?;

        for &page_num in &source.pages {
            check_cancelled(&cancel_flag, None)?;

            let &page_id = cached.pages_by_number.get(&page_num).ok_or_else(|| {
                format!(
                    "Invalid 1-based page index {} for '{}' (document has {} pages).",
                    page_num,
                    cached.file_name,
                    cached.pages_by_number.len()
                )
            })?;

            let original_dict = cached.doc.get_dictionary(page_id).map_err(|_| {
                format!(
                    "Page {} in '{}' could not be read from the PDF object table.",
                    page_num, cached.file_name
                )
            })?;

            // Clone leaf Page dictionary into a fresh ObjectId so repeated pages are distinct objects
            let mut cloned_dict = original_dict.clone();
            cloned_dict.set("Type", "Page");
            cloned_dict.set("Parent", Object::Reference(root_pages_id));
            cloned_dict.remove(b"StructParents");

            // Materialize inherited page attributes so page dimensions, rotation, and resources
            // remain intact when detached from the source document's /Pages tree.
            for inherited_key in [b"Resources".as_slice(), b"MediaBox", b"CropBox", b"Rotate"] {
                if !cloned_dict.has(inherited_key) {
                    if let Some(inherited_val) =
                        resolve_inherited_attribute(&cached.doc, page_id, inherited_key)
                    {
                        cloned_dict.set(inherited_key, inherited_val);
                    }
                }
            }

            let cloned_page_id = result_doc.add_object(Object::Dictionary(cloned_dict));
            all_kids.push(Object::Reference(cloned_page_id));
            processed_pages += 1;

            let progress_pct =
                20 + ((processed_pages as f32 / total_requested_pages as f32) * 55.0) as u8;
            on_progress(MergeProgressPayload {
                stage: "processing".to_string(),
                percent: progress_pct.min(75),
                message: format!(
                    "Processing page {} of {}...",
                    processed_pages, total_requested_pages
                ),
                current_page: Some(processed_pages),
                total_pages: Some(total_requested_pages),
            });
        }
    }

    let pages_dict = dictionary! {
        "Type" => "Pages",
        "Kids" => all_kids,
        "Count" => processed_pages as i64,
    };
    result_doc
        .objects
        .insert(root_pages_id, Object::Dictionary(pages_dict));

    let catalog_id = result_doc.add_object(dictionary! {
        "Type" => "Catalog",
        "Pages" => root_pages_id,
    });
    result_doc.trailer.set("Root", catalog_id);

    // Remove unreachable objects from unselected pages/catalogs and compact IDs cleanly
    prune_unreachable_objects(&mut result_doc);
    result_doc.renumber_objects();
    result_doc.reference_table.cross_reference_type = XrefType::CrossReferenceTable;

    let temp_output = build_temp_output_path(&output_path);
    check_cancelled(&cancel_flag, Some(&temp_output))?;

    on_progress(MergeProgressPayload {
        stage: "writing".to_string(),
        percent: 82,
        message: "Writing output PDF...".to_string(),
        current_page: Some(processed_pages),
        total_pages: Some(total_requested_pages),
    });

    if let Err(err) = result_doc.save(&temp_output) {
        let _ = std::fs::remove_file(&temp_output);
        return Err(format!("Failed to write merged PDF to disk: {err}"));
    }

    check_cancelled(&cancel_flag, Some(&temp_output))?;

    on_progress(MergeProgressPayload {
        stage: "validating".to_string(),
        percent: 92,
        message: "Validating output...".to_string(),
        current_page: Some(processed_pages),
        total_pages: Some(total_requested_pages),
    });

    let validation_report = match validate_merged_output_file(&temp_output, processed_pages) {
        Ok(report) => report,
        Err(err) => {
            let _ = std::fs::remove_file(&temp_output);
            return Err(format!("Merged output validation failed: {err}"));
        }
    };

    check_cancelled(&cancel_flag, Some(&temp_output))?;

    if output_path.exists() && request.overwrite {
        if let Err(err) = std::fs::remove_file(&output_path) {
            let _ = std::fs::remove_file(&temp_output);
            return Err(format!("Could not replace existing output file: {err}"));
        }
    }

    if let Err(err) = std::fs::rename(&temp_output, &output_path) {
        let _ = std::fs::remove_file(&temp_output);
        return Err(format!("Failed to finalize merged PDF file: {err}"));
    }

    let output_file_name = output_path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("PDFusion_Merged.pdf")
        .to_string();

    let summary = MergeResultSummary {
        output_path: normalize_file_path(&output_path),
        output_file_name,
        output_size_bytes: validation_report.file_size_bytes,
        total_pages: validation_report.page_count,
        source_document_count: loaded_cache.len() as u32,
        validated: validation_report.valid,
        completed_at: current_iso_timestamp(),
        warnings,
    };

    on_progress(MergeProgressPayload {
        stage: "completed".to_string(),
        percent: 100,
        message: "Completed".to_string(),
        current_page: Some(summary.total_pages),
        total_pages: Some(summary.total_pages),
    });

    Ok(summary)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::merge::MergeSourceInput;
    use crate::utils::pdf_coordinates::obj_as_f64;
    use crate::utils::pdf_validation::{describe_pdf_object, find_orphaned_object_ids};
    use lopdf::content::{Content, Operation};
    use lopdf::Stream;

    fn create_synthetic_pdf(path: &Path, page_sizes: &[(f32, f32)], labels: &[&str]) {
        let mut doc = Document::with_version("1.5");
        let pages_id = doc.new_object_id();
        let font_id = doc.add_object(dictionary! {
            "Type" => "Font",
            "Subtype" => "Type1",
            "BaseFont" => "Helvetica",
        });
        let resources_id = doc.add_object(dictionary! {
            "Font" => dictionary! {
                "F1" => font_id,
            },
        });

        let mut kids = Vec::new();
        for (idx, &(w, h)) in page_sizes.iter().enumerate() {
            let label = labels.get(idx).copied().unwrap_or("Page");
            let content = Content {
                operations: vec![
                    Operation::new("BT", vec![]),
                    Operation::new("Tf", vec!["F1".into(), 14.into()]),
                    Operation::new("Td", vec![72.into(), (h - 72.0).into()]),
                    Operation::new("Tj", vec![Object::string_literal(label)]),
                    Operation::new("ET", vec![]),
                ],
            };
            let content_id = doc.add_object(Stream::new(
                dictionary! {},
                content.encode().expect("encode content stream"),
            ));
            let page_id = doc.add_object(dictionary! {
                "Type" => "Page",
                "Parent" => pages_id,
                "MediaBox" => vec![0.into(), 0.into(), w.into(), h.into()],
                "Contents" => content_id,
                "Resources" => resources_id,
            });
            kids.push(page_id.into());
        }

        doc.objects.insert(
            pages_id,
            Object::Dictionary(dictionary! {
                "Type" => "Pages",
                "Kids" => kids,
                "Count" => page_sizes.len() as i64,
            }),
        );
        let catalog_id = doc.add_object(dictionary! {
            "Type" => "Catalog",
            "Pages" => pages_id,
        });
        doc.trailer.set("Root", catalog_id);
        doc.save(path).expect("save synthetic test pdf");
    }

    fn temp_test_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "pdfusion_merge_test_{}_{}",
            name,
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn test_two_document_merge() {
        let dir = temp_test_dir("two_docs");
        let p1 = dir.join("doc1.pdf");
        let p2 = dir.join("doc2.pdf");
        let out = dir.join("merged.pdf");

        create_synthetic_pdf(&p1, &[(612.0, 792.0), (612.0, 792.0)], &["D1P1", "D1P2"]);
        create_synthetic_pdf(&p2, &[(612.0, 792.0)], &["D2P1"]);

        let req = MergePdfsRequest {
            output_path: out.to_string_lossy().into_owned(),
            overwrite: true,
            sources: vec![
                MergeSourceInput {
                    document_id: "d1".into(),
                    file_path: p1.to_string_lossy().into_owned(),
                    pages: vec![1, 2],
                    password: None,
                },
                MergeSourceInput {
                    document_id: "d2".into(),
                    file_path: p2.to_string_lossy().into_owned(),
                    pages: vec![1],
                    password: None,
                },
            ],
        };

        let summary = merge_pdfs_with_progress(&req, Arc::new(AtomicBool::new(false)), |_| {})
            .expect("two-doc merge succeeds");
        assert_eq!(summary.total_pages, 3);
        assert!(summary.validated);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn test_multiple_documents_and_custom_order_with_repeated_pages() {
        let dir = temp_test_dir("multi_custom_repeat");
        let p1 = dir.join("a.pdf");
        let p2 = dir.join("b.pdf");
        let p3 = dir.join("c.pdf");
        let out = dir.join("out.pdf");

        create_synthetic_pdf(&p1, &[(612.0, 792.0), (612.0, 792.0)], &["A1", "A2"]);
        create_synthetic_pdf(&p2, &[(595.0, 842.0), (595.0, 842.0)], &["B1", "B2"]);
        create_synthetic_pdf(&p3, &[(792.0, 612.0)], &["C1"]);

        let req = MergePdfsRequest {
            output_path: out.to_string_lossy().into_owned(),
            overwrite: true,
            sources: vec![
                MergeSourceInput {
                    document_id: "a".into(),
                    file_path: p1.to_string_lossy().into_owned(),
                    pages: vec![2, 1, 2],
                    password: None,
                },
                MergeSourceInput {
                    document_id: "c".into(),
                    file_path: p3.to_string_lossy().into_owned(),
                    pages: vec![1, 1],
                    password: None,
                },
                MergeSourceInput {
                    document_id: "b".into(),
                    file_path: p2.to_string_lossy().into_owned(),
                    pages: vec![2],
                    password: None,
                },
            ],
        };

        let summary = merge_pdfs_with_progress(&req, Arc::new(AtomicBool::new(false)), |_| {})
            .expect("multi-doc merge with repeated & custom order succeeds");
        assert_eq!(summary.total_pages, 6);
        assert_eq!(summary.source_document_count, 3);

        // Verify distinct page ObjectIds, zero orphans, and preserved MediaBox sizes
        // (lopdf serializes integral floats such as 792.0/612.0 as PDF integers).
        let loaded = Document::load(&out).expect("reload merged");
        let orphans = find_orphaned_object_ids(&loaded);
        let orphan_details: Vec<String> = orphans
            .iter()
            .map(|id| describe_pdf_object(&loaded, *id))
            .collect();
        assert!(
            orphans.is_empty(),
            "Unexpected orphaned objects in merged PDF: {orphan_details:?}"
        );
        let pages = loaded.get_pages();
        assert_eq!(pages.len(), 6);
        let distinct_ids: std::collections::HashSet<_> = pages.values().copied().collect();
        assert_eq!(distinct_ids.len(), 6);
        let page4 = loaded.get_dictionary(*pages.get(&4).unwrap()).unwrap();
        let mb4 = page4.get(b"MediaBox").unwrap().as_array().unwrap();
        assert_eq!(obj_as_f64(&mb4[2]).expect("MediaBox width"), 792.0);
        assert_eq!(obj_as_f64(&mb4[3]).expect("MediaBox height"), 612.0);

        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn test_selected_pages_and_different_page_sizes() {
        let dir = temp_test_dir("selected_sizes");
        let p1 = dir.join("mixed.pdf");
        let out = dir.join("selected.pdf");

        create_synthetic_pdf(
            &p1,
            &[(612.0, 792.0), (595.0, 842.0), (1000.0, 700.0)],
            &["P1", "P2", "P3"],
        );

        let req = MergePdfsRequest {
            output_path: out.to_string_lossy().into_owned(),
            overwrite: true,
            sources: vec![MergeSourceInput {
                document_id: "m".into(),
                file_path: p1.to_string_lossy().into_owned(),
                pages: vec![3, 1],
                password: None,
            }],
        };

        let summary = merge_pdfs_with_progress(&req, Arc::new(AtomicBool::new(false)), |_| {})
            .expect("selected page merge succeeds");
        assert_eq!(summary.total_pages, 2);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn test_empty_invalid_index_and_missing_file_rejections() {
        let dir = temp_test_dir("errors");
        let valid_pdf = dir.join("valid.pdf");
        create_synthetic_pdf(&valid_pdf, &[(612.0, 792.0)], &["OnlyPage"]);

        // 1. Empty input
        let empty_req = MergePdfsRequest {
            output_path: dir.join("o1.pdf").to_string_lossy().into_owned(),
            overwrite: true,
            sources: vec![],
        };
        assert!(merge_pdfs_with_progress(&empty_req, Arc::new(AtomicBool::new(false)), |_| {}).is_err());

        // 2. Invalid 1-based index (0 and out-of-range)
        let bad_idx_req = MergePdfsRequest {
            output_path: dir.join("o2.pdf").to_string_lossy().into_owned(),
            overwrite: true,
            sources: vec![MergeSourceInput {
                document_id: "v".into(),
                file_path: valid_pdf.to_string_lossy().into_owned(),
                pages: vec![2],
                password: None,
            }],
        };
        let validation = validate_merge_sources(&bad_idx_req);
        assert!(!validation.valid);

        // 3. Missing source file
        let missing_req = MergePdfsRequest {
            output_path: dir.join("o3.pdf").to_string_lossy().into_owned(),
            overwrite: true,
            sources: vec![MergeSourceInput {
                document_id: "missing".into(),
                file_path: dir.join("does_not_exist.pdf").to_string_lossy().into_owned(),
                pages: vec![1],
                password: None,
            }],
        };
        let missing_validation = validate_merge_sources(&missing_req);
        assert!(!missing_validation.valid);

        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn test_merge_preserves_inherited_resources_annotations_and_integer_or_real_mediabox() {
        let dir = temp_test_dir("inherited_and_annots");
        let p1 = dir.join("inherited.pdf");
        let p2 = dir.join("real_dims.pdf");
        let out = dir.join("merged_complex.pdf");

        // Build p1 with Resources & MediaBox inherited on /Pages node and a link annotation on page 1
        let mut d1 = Document::with_version("1.5");
        let pages1_id = d1.new_object_id();
        let font1_id = d1.add_object(dictionary! {
            "Type" => "Font",
            "Subtype" => "Type1",
            "BaseFont" => "Helvetica",
        });
        let res1_id = d1.add_object(dictionary! {
            "Font" => dictionary! { "F1" => font1_id },
        });
        let annot_id = d1.add_object(dictionary! {
            "Type" => "Annot",
            "Subtype" => "Text",
            "Rect" => vec![50.into(), 50.into(), 80.into(), 80.into()],
            "Contents" => Object::string_literal("Keep this note"),
        });
        let c1_id = d1.add_object(Stream::new(dictionary! {}, b"BT /F1 12 Tf 72 700 Td (Inherited) Tj ET".to_vec()));
        let pg1_id = d1.add_object(dictionary! {
            "Type" => "Page",
            "Parent" => pages1_id,
            "Contents" => c1_id,
            "Annots" => vec![annot_id.into()],
            "StructParents" => 0,
        });
        d1.objects.insert(
            pages1_id,
            Object::Dictionary(dictionary! {
                "Type" => "Pages",
                "Kids" => vec![pg1_id.into()],
                "Count" => 1,
                "MediaBox" => vec![0.into(), 0.into(), 612.into(), 792.into()],
                "Resources" => res1_id,
            }),
        );
        let cat1_id = d1.add_object(dictionary! {
            "Type" => "Catalog",
            "Pages" => pages1_id,
        });
        d1.trailer.set("Root", cat1_id);
        d1.save(&p1).unwrap();

        // Build p2 with non-integer float MediaBox dimensions
        create_synthetic_pdf(&p2, &[(595.5, 841.25)], &["RealDims"]);

        let req = MergePdfsRequest {
            output_path: out.to_string_lossy().into_owned(),
            overwrite: true,
            sources: vec![
                MergeSourceInput {
                    document_id: "i1".into(),
                    file_path: p1.to_string_lossy().into_owned(),
                    pages: vec![1, 1],
                    password: None,
                },
                MergeSourceInput {
                    document_id: "r2".into(),
                    file_path: p2.to_string_lossy().into_owned(),
                    pages: vec![1],
                    password: None,
                },
            ],
        };

        let summary = merge_pdfs_with_progress(&req, Arc::new(AtomicBool::new(false)), |_| {})
            .expect("complex merge succeeds");
        assert_eq!(summary.total_pages, 3);

        let loaded = Document::load(&out).unwrap();
        let orphans = find_orphaned_object_ids(&loaded);
        let orphan_details: Vec<String> = orphans
            .iter()
            .map(|id| describe_pdf_object(&loaded, *id))
            .collect();
        assert!(
            orphans.is_empty(),
            "Unexpected orphaned objects in complex merged PDF: {orphan_details:?}"
        );
        let pages = loaded.get_pages();
        let out_p1 = loaded.get_dictionary(*pages.get(&1).unwrap()).unwrap();
        assert!(out_p1.has(b"Resources"));
        assert!(out_p1.has(b"Annots"));
        assert!(!out_p1.has(b"StructParents"));
        let mb1 = out_p1.get(b"MediaBox").unwrap().as_array().unwrap();
        assert_eq!(obj_as_f64(&mb1[2]).unwrap(), 612.0);
        assert_eq!(obj_as_f64(&mb1[3]).unwrap(), 792.0);

        let out_p3 = loaded.get_dictionary(*pages.get(&3).unwrap()).unwrap();
        let mb3 = out_p3.get(b"MediaBox").unwrap().as_array().unwrap();
        assert!((obj_as_f64(&mb3[2]).unwrap() - 595.5).abs() < 1e-3);
        assert!((obj_as_f64(&mb3[3]).unwrap() - 841.25).abs() < 1e-3);

        let _ = std::fs::remove_dir_all(dir);
    }
}
