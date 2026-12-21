use std::collections::{BTreeMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use lopdf::{Document, ObjectId};

use crate::models::export::{current_timestamp_label, sanitize_pdf_filename};
use crate::models::split::{
    ExtractPagesRequest, GeneratedPdfInfo, SplitByIntervalRequest, SplitByRangesRequest,
    SplitEqualGroupsRequest, SplitEveryPageRequest, SplitPageGroupInput, SplitProgressPayload,
    SplitResolvedGroup, SplitResultSummary, SplitValidationErrorItem, SplitValidationResult,
    ValidateSplitConfigurationRequest,
};
use crate::services::pdf::page_extraction::{
    build_extracted_document, write_and_validate_pdf_atomic, PageExtractionSpec,
};
use crate::utils::file_utils::normalize_file_path;
use crate::utils::page_range_parser::parse_page_ranges;
use crate::utils::pdf_validation::{
    load_validated_lopdf_document, validate_output_destination, validate_output_directory,
};

fn check_cancelled(cancel_flag: &AtomicBool) -> Result<(), String> {
    if cancel_flag.load(Ordering::SeqCst) {
        return Err("Split operation was cancelled by user.".to_string());
    }
    Ok(())
}

fn ensure_not_source_file(source: &Path, target: &Path) -> Result<(), String> {
    if normalize_file_path(source) == normalize_file_path(target) {
        return Err(
            "Output file cannot overwrite the original source PDF. Choose a different filename or folder."
                .to_string(),
        );
    }
    Ok(())
}

fn collect_document_warnings(doc: &Document) -> Vec<String> {
    let mut warnings = Vec::new();
    if let Ok(catalog) = doc.catalog() {
        if catalog.has(b"AcroForm") || catalog.has(b"Outlines") {
            warnings.push(
                "Document-level bookmarks (Outlines) and interactive AcroForm fields are omitted from extracted parts; page content, fonts, images, dimensions, and rotations are preserved."
                    .to_string(),
            );
        }
    }
    warnings
}

fn validate_custom_groups(
    groups: &[SplitPageGroupInput],
    total_pages: u32,
) -> Result<Vec<(String, Vec<u32>)>, String> {
    if groups.is_empty() {
        return Err("At least one output group must be selected for splitting.".to_string());
    }

    let mut used_names: HashSet<String> = HashSet::new();
    let mut resolved = Vec::with_capacity(groups.len());

    for (idx, g) in groups.iter().enumerate() {
        if g.pages.is_empty() {
            return Err(format!("Output group #{} contains no pages.", idx + 1));
        }
        for &p in &g.pages {
            if p == 0 || p > total_pages {
                return Err(format!(
                    "Page {p} in group '{}' is out of bounds (1..={total_pages}).",
                    g.output_file_name
                ));
            }
        }
        let fallback = format!("PDFusion_Part_{:03}.pdf", idx + 1);
        let safe_name = sanitize_pdf_filename(&g.output_file_name, &fallback);
        if !used_names.insert(safe_name.to_lowercase()) {
            return Err(format!(
                "Duplicate output filename '{safe_name}'. Rename duplicate groups before exporting."
            ));
        }
        resolved.push((safe_name, g.pages.clone()));
    }

    Ok(resolved)
}

fn execute_multi_group_split<F>(
    operation_label: &str,
    source_path: &Path,
    output_dir: &Path,
    password: Option<&str>,
    overwrite: bool,
    groups: Vec<(String, Vec<u32>)>,
    cancel_flag: Arc<AtomicBool>,
    mut on_progress: F,
) -> Result<SplitResultSummary, String>
where
    F: FnMut(SplitProgressPayload),
{
    cancel_flag.store(false, Ordering::SeqCst);

    on_progress(SplitProgressPayload {
        stage: "reading".to_string(),
        percent: 5,
        message: "Reading source document...".to_string(),
        current_output_name: None,
        current_document_index: Some(0),
        total_documents: Some(groups.len() as u32),
    });

    validate_output_directory(output_dir)?;
    let source_doc = load_validated_lopdf_document(source_path, password)?;
    let pages_by_number: BTreeMap<u32, ObjectId> = source_doc.get_pages();
    let total_source_pages = pages_by_number.len() as u32;
    let warnings = collect_document_warnings(&source_doc);

    if groups.is_empty() {
        return Err("No output groups were configured for splitting.".to_string());
    }

    on_progress(SplitProgressPayload {
        stage: "preparing".to_string(),
        percent: 15,
        message: format!("Preparing {} output PDF groups...", groups.len()),
        current_output_name: None,
        current_document_index: Some(0),
        total_documents: Some(groups.len() as u32),
    });

    // Validate all destination filenames & bounds up front before creating any files
    for (file_name, pages) in &groups {
        check_cancelled(&cancel_flag)?;
        if pages.is_empty() {
            return Err(format!("Output group '{file_name}' has no pages."));
        }
        for &p in pages {
            if p == 0 || p > total_source_pages {
                return Err(format!(
                    "Page {p} is out of range for a {total_source_pages}-page PDF."
                ));
            }
        }
        let target_path = output_dir.join(file_name);
        ensure_not_source_file(source_path, &target_path)?;
        validate_output_destination(&target_path, overwrite)?;
    }

    let total_groups = groups.len() as u32;
    let mut generated_files: Vec<GeneratedPdfInfo> = Vec::with_capacity(groups.len());
    let mut total_pages_processed: u32 = 0;
    let mut total_output_bytes: u64 = 0;

    for (idx, (file_name, pages)) in groups.into_iter().enumerate() {
        check_cancelled(&cancel_flag)?;
        let current_idx = (idx + 1) as u32;
        let base_pct = 18 + ((idx as f32 / total_groups as f32) * 72.0) as u8;

        on_progress(SplitProgressPayload {
            stage: "extracting".to_string(),
            percent: base_pct.min(90),
            message: format!("Extracting {file_name} ({current_idx} of {total_groups})..."),
            current_output_name: Some(file_name.clone()),
            current_document_index: Some(current_idx),
            total_documents: Some(total_groups),
        });

        let specs: Vec<PageExtractionSpec> = pages
            .iter()
            .map(|&p| PageExtractionSpec {
                original_page_number: p,
                rotation_delta: 0,
            })
            .collect();

        let mut extracted_doc = build_extracted_document(&source_doc, &pages_by_number, &specs)?;
        let target_path = output_dir.join(&file_name);

        on_progress(SplitProgressPayload {
            stage: "writing".to_string(),
            percent: (base_pct + 4).min(94),
            message: format!("Writing and validating {file_name}..."),
            current_output_name: Some(file_name.clone()),
            current_document_index: Some(current_idx),
            total_documents: Some(total_groups),
        });

        let (size_bytes, verified_pages) = write_and_validate_pdf_atomic(
            &mut extracted_doc,
            &target_path,
            pages.len() as u32,
            overwrite,
        )?;

        total_pages_processed += verified_pages;
        total_output_bytes += size_bytes;

        generated_files.push(GeneratedPdfInfo {
            file_path: normalize_file_path(&target_path),
            file_name,
            page_count: verified_pages,
            size_bytes,
            source_pages: pages,
        });
    }

    on_progress(SplitProgressPayload {
        stage: "validating".to_string(),
        percent: 96,
        message: "Finalizing generated documents...".to_string(),
        current_output_name: None,
        current_document_index: Some(total_groups),
        total_documents: Some(total_groups),
    });

    let summary = SplitResultSummary {
        operation_label: operation_label.to_string(),
        output_directory: normalize_file_path(output_dir),
        total_output_files: generated_files.len() as u32,
        total_pages_processed,
        total_output_bytes,
        generated_files,
        validated: true,
        completed_at: current_timestamp_label(),
        warnings,
    };

    on_progress(SplitProgressPayload {
        stage: "completed".to_string(),
        percent: 100,
        message: "Completed".to_string(),
        current_output_name: None,
        current_document_index: Some(total_groups),
        total_documents: Some(total_groups),
    });

    Ok(summary)
}

pub fn extract_pdf_pages_with_progress<F>(
    request: &ExtractPagesRequest,
    cancel_flag: Arc<AtomicBool>,
    mut on_progress: F,
) -> Result<SplitResultSummary, String>
where
    F: FnMut(SplitProgressPayload),
{
    cancel_flag.store(false, Ordering::SeqCst);

    if request.pages.is_empty() {
        return Err("Select at least one page to extract.".to_string());
    }

    let source_path = Path::new(&request.source_path);
    let output_path = PathBuf::from(&request.output_path);
    ensure_not_source_file(source_path, &output_path)?;
    validate_output_destination(&output_path, request.overwrite)?;

    on_progress(SplitProgressPayload {
        stage: "reading".to_string(),
        percent: 12,
        message: "Reading source document...".to_string(),
        current_output_name: None,
        current_document_index: Some(1),
        total_documents: Some(1),
    });

    let source_doc = load_validated_lopdf_document(source_path, request.password.as_deref())?;
    let pages_by_number = source_doc.get_pages();
    let warnings = collect_document_warnings(&source_doc);

    check_cancelled(&cancel_flag)?;

    let out_name = output_path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("PDFusion_Extracted.pdf")
        .to_string();

    on_progress(SplitProgressPayload {
        stage: "extracting".to_string(),
        percent: 45,
        message: format!("Extracting {} selected pages...", request.pages.len()),
        current_output_name: Some(out_name.clone()),
        current_document_index: Some(1),
        total_documents: Some(1),
    });

    let specs: Vec<PageExtractionSpec> = request
        .pages
        .iter()
        .map(|&p| PageExtractionSpec {
            original_page_number: p,
            rotation_delta: 0,
        })
        .collect();

    let mut extracted = build_extracted_document(&source_doc, &pages_by_number, &specs)?;
    check_cancelled(&cancel_flag)?;

    on_progress(SplitProgressPayload {
        stage: "writing".to_string(),
        percent: 78,
        message: format!("Writing and validating {out_name}..."),
        current_output_name: Some(out_name.clone()),
        current_document_index: Some(1),
        total_documents: Some(1),
    });

    let (size_bytes, verified_pages) = write_and_validate_pdf_atomic(
        &mut extracted,
        &output_path,
        request.pages.len() as u32,
        request.overwrite,
    )?;

    let parent_dir = output_path
        .parent()
        .map(normalize_file_path)
        .unwrap_or_default();

    on_progress(SplitProgressPayload {
        stage: "completed".to_string(),
        percent: 100,
        message: "Completed".to_string(),
        current_output_name: Some(out_name.clone()),
        current_document_index: Some(1),
        total_documents: Some(1),
    });

    Ok(SplitResultSummary {
        operation_label: "Extract Selected Pages".to_string(),
        output_directory: parent_dir,
        generated_files: vec![GeneratedPdfInfo {
            file_path: normalize_file_path(&output_path),
            file_name: out_name,
            page_count: verified_pages,
            size_bytes,
            source_pages: request.pages.clone(),
        }],
        total_output_files: 1,
        total_pages_processed: verified_pages,
        total_output_bytes: size_bytes,
        validated: true,
        completed_at: current_timestamp_label(),
        warnings,
    })
}

pub fn split_pdf_by_ranges_with_progress<F>(
    request: &SplitByRangesRequest,
    cancel_flag: Arc<AtomicBool>,
    on_progress: F,
) -> Result<SplitResultSummary, String>
where
    F: FnMut(SplitProgressPayload),
{
    let source_path = Path::new(&request.source_path);
    let source_doc = load_validated_lopdf_document(source_path, request.password.as_deref())?;
    let total_pages = source_doc.get_pages().len() as u32;
    let prefix = if request.filename_prefix.trim().is_empty() {
        "PDFusion".to_string()
    } else {
        request.filename_prefix.trim().to_string()
    };

    let groups = if let Some(custom) = &request.custom_groups {
        validate_custom_groups(custom, total_pages)?
    } else {
        let parsed = parse_page_ranges(
            &request.range_expression,
            total_pages,
            request.preserve_range_order,
        )?;
        parsed
            .groups_one_based
            .into_iter()
            .enumerate()
            .map(|(idx, pages)| {
                let raw_name = format!("{prefix}_Part_{:03}.pdf", idx + 1);
                (sanitize_pdf_filename(&raw_name, "PDFusion_Part.pdf"), pages)
            })
            .collect()
    };

    execute_multi_group_split(
        "Split by Page Ranges",
        source_path,
        Path::new(&request.output_directory),
        request.password.as_deref(),
        request.overwrite,
        groups,
        cancel_flag,
        on_progress,
    )
}

pub fn split_pdf_every_page_with_progress<F>(
    request: &SplitEveryPageRequest,
    cancel_flag: Arc<AtomicBool>,
    on_progress: F,
) -> Result<SplitResultSummary, String>
where
    F: FnMut(SplitProgressPayload),
{
    let source_path = Path::new(&request.source_path);
    let source_doc = load_validated_lopdf_document(source_path, request.password.as_deref())?;
    let total_pages = source_doc.get_pages().len() as u32;
    let prefix = if request.filename_prefix.trim().is_empty() {
        "PDFusion".to_string()
    } else {
        request.filename_prefix.trim().to_string()
    };

    let groups = if let Some(custom) = &request.custom_groups {
        validate_custom_groups(custom, total_pages)?
    } else {
        (1..=total_pages)
            .map(|p| {
                let raw_name = format!("{prefix}_Page_{p:03}.pdf");
                (sanitize_pdf_filename(&raw_name, "PDFusion_Page.pdf"), vec![p])
            })
            .collect()
    };

    execute_multi_group_split(
        "Extract Every Page",
        source_path,
        Path::new(&request.output_directory),
        request.password.as_deref(),
        request.overwrite,
        groups,
        cancel_flag,
        on_progress,
    )
}

pub fn split_pdf_by_interval_with_progress<F>(
    request: &SplitByIntervalRequest,
    cancel_flag: Arc<AtomicBool>,
    on_progress: F,
) -> Result<SplitResultSummary, String>
where
    F: FnMut(SplitProgressPayload),
{
    if request.interval == 0 {
        return Err("Interval must be at least 1 page.".to_string());
    }

    let source_path = Path::new(&request.source_path);
    let source_doc = load_validated_lopdf_document(source_path, request.password.as_deref())?;
    let total_pages = source_doc.get_pages().len() as u32;
    let prefix = if request.filename_prefix.trim().is_empty() {
        "PDFusion".to_string()
    } else {
        request.filename_prefix.trim().to_string()
    };

    let groups = if let Some(custom) = &request.custom_groups {
        validate_custom_groups(custom, total_pages)?
    } else {
        let mut built = Vec::new();
        let mut part_idx = 1;
        let mut start = 1;
        while start <= total_pages {
            let end = (start + request.interval - 1).min(total_pages);
            let pages: Vec<u32> = (start..=end).collect();
            let raw_name = format!("{prefix}_Part_{part_idx:03}.pdf");
            built.push((sanitize_pdf_filename(&raw_name, "PDFusion_Part.pdf"), pages));
            part_idx += 1;
            start = end + 1;
        }
        built
    };

    execute_multi_group_split(
        "Split at Intervals",
        source_path,
        Path::new(&request.output_directory),
        request.password.as_deref(),
        request.overwrite,
        groups,
        cancel_flag,
        on_progress,
    )
}

pub fn split_pdf_equal_groups_with_progress<F>(
    request: &SplitEqualGroupsRequest,
    cancel_flag: Arc<AtomicBool>,
    on_progress: F,
) -> Result<SplitResultSummary, String>
where
    F: FnMut(SplitProgressPayload),
{
    if request.group_count == 0 {
        return Err("Group count must be at least 1.".to_string());
    }

    let source_path = Path::new(&request.source_path);
    let source_doc = load_validated_lopdf_document(source_path, request.password.as_deref())?;
    let total_pages = source_doc.get_pages().len() as u32;
    let prefix = if request.filename_prefix.trim().is_empty() {
        "PDFusion".to_string()
    } else {
        request.filename_prefix.trim().to_string()
    };

    let groups = if let Some(custom) = &request.custom_groups {
        validate_custom_groups(custom, total_pages)?
    } else {
        let effective = request.group_count.min(total_pages);
        let base_size = total_pages / effective;
        let remainder = total_pages % effective;

        let mut built = Vec::with_capacity(effective as usize);
        let mut cursor = 1;
        for idx in 0..effective {
            let size = base_size + if idx < remainder { 1 } else { 0 };
            let pages: Vec<u32> = (cursor..cursor + size).collect();
            cursor += size;
            let raw_name = format!("{prefix}_Part_{:03}.pdf", idx + 1);
            built.push((sanitize_pdf_filename(&raw_name, "PDFusion_Part.pdf"), pages));
        }
        built
    };

    execute_multi_group_split(
        "Split into Equal Groups",
        source_path,
        Path::new(&request.output_directory),
        request.password.as_deref(),
        request.overwrite,
        groups,
        cancel_flag,
        on_progress,
    )
}

pub fn validate_split_configuration(
    request: &ValidateSplitConfigurationRequest,
) -> SplitValidationResult {
    let mut errors: Vec<SplitValidationErrorItem> = Vec::new();
    let doc = match load_validated_lopdf_document(
        Path::new(&request.source_path),
        request.password.as_deref(),
    ) {
        Ok(d) => d,
        Err(err) => {
            errors.push(SplitValidationErrorItem {
                code: "source_error".to_string(),
                message: err,
            });
            return SplitValidationResult {
                valid: false,
                total_output_files: 0,
                total_output_pages: 0,
                duplicates: vec![],
                errors,
                resolved_groups: vec![],
            };
        }
    };

    let total_pages = doc.get_pages().len() as u32;
    let prefix = request
        .filename_prefix
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("PDFusion");

    let mut duplicates = Vec::new();
    let mut resolved_groups = Vec::new();

    match request.mode.as_str() {
        "selected" => {
            let selected = request.selected_pages.as_deref().unwrap_or(&[]);
            if selected.is_empty() {
                errors.push(SplitValidationErrorItem {
                    code: "empty_selection".to_string(),
                    message: "Select at least one page to extract.".to_string(),
                });
            } else {
                for &p in selected {
                    if p == 0 || p > total_pages {
                        errors.push(SplitValidationErrorItem {
                            code: "page_out_of_range".to_string(),
                            message: format!(
                                "Page {p} is outside valid 1..={total_pages} page range."
                            ),
                        });
                    }
                }
                if errors.is_empty() {
                    resolved_groups.push(SplitResolvedGroup {
                        output_file_name: sanitize_pdf_filename(
                            &format!("{prefix}_Extracted.pdf"),
                            "PDFusion_Extracted.pdf",
                        ),
                        pages: selected.to_vec(),
                    });
                }
            }
        }
        "ranges" => {
            let expr = request.range_expression.as_deref().unwrap_or("");
            let preserve = request.preserve_range_order.unwrap_or(true);
            match parse_page_ranges(expr, total_pages, preserve) {
                Ok(parsed) => {
                    duplicates = parsed.duplicates_one_based;
                    for (idx, pages) in parsed.groups_one_based.into_iter().enumerate() {
                        resolved_groups.push(SplitResolvedGroup {
                            output_file_name: sanitize_pdf_filename(
                                &format!("{prefix}_Part_{:03}.pdf", idx + 1),
                                "PDFusion_Part.pdf",
                            ),
                            pages,
                        });
                    }
                }
                Err(msg) => errors.push(SplitValidationErrorItem {
                    code: "invalid_range".to_string(),
                    message: msg,
                }),
            }
        }
        "every-page" => {
            for p in 1..=total_pages {
                resolved_groups.push(SplitResolvedGroup {
                    output_file_name: sanitize_pdf_filename(
                        &format!("{prefix}_Page_{p:03}.pdf"),
                        "PDFusion_Page.pdf",
                    ),
                    pages: vec![p],
                });
            }
        }
        "interval" => {
            let interval = request.interval.unwrap_or(0);
            if interval == 0 {
                errors.push(SplitValidationErrorItem {
                    code: "invalid_interval".to_string(),
                    message: "Split interval must be at least 1 page.".to_string(),
                });
            } else {
                let mut part_idx = 1;
                let mut start = 1;
                while start <= total_pages {
                    let end = (start + interval - 1).min(total_pages);
                    resolved_groups.push(SplitResolvedGroup {
                        output_file_name: sanitize_pdf_filename(
                            &format!("{prefix}_Part_{part_idx:03}.pdf"),
                            "PDFusion_Part.pdf",
                        ),
                        pages: (start..=end).collect(),
                    });
                    part_idx += 1;
                    start = end + 1;
                }
            }
        }
        "equal-groups" => {
            let count = request.group_count.unwrap_or(0);
            if count == 0 {
                errors.push(SplitValidationErrorItem {
                    code: "invalid_group_count".to_string(),
                    message: "Group count must be at least 1.".to_string(),
                });
            } else {
                let effective = count.min(total_pages);
                let base_size = total_pages / effective;
                let remainder = total_pages % effective;
                let mut cursor = 1;
                for idx in 0..effective {
                    let size = base_size + if idx < remainder { 1 } else { 0 };
                    resolved_groups.push(SplitResolvedGroup {
                        output_file_name: sanitize_pdf_filename(
                            &format!("{prefix}_Part_{:03}.pdf", idx + 1),
                            "PDFusion_Part.pdf",
                        ),
                        pages: (cursor..cursor + size).collect(),
                    });
                    cursor += size;
                }
            }
        }
        other => errors.push(SplitValidationErrorItem {
            code: "unknown_mode".to_string(),
            message: format!("Unsupported split mode '{other}'."),
        }),
    }

    let total_output_pages = resolved_groups.iter().map(|g| g.pages.len() as u32).sum();
    SplitValidationResult {
        valid: errors.is_empty() && !resolved_groups.is_empty(),
        total_output_files: resolved_groups.len() as u32,
        total_output_pages,
        duplicates,
        errors,
        resolved_groups,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::utils::pdf_coordinates::obj_as_f64;
    use crate::utils::pdf_validation::{describe_pdf_object, find_orphaned_object_ids};
    use lopdf::content::{Content, Operation};
    use lopdf::{dictionary, Object, Stream};
    use std::time::{SystemTime, UNIX_EPOCH};

    fn create_sample_pdf(path: &Path, page_count: usize, width: f32, height: f32) {
        let mut doc = Document::with_version("1.5");
        let pages_id = doc.new_object_id();
        let font_id = doc.add_object(dictionary! {
            "Type" => "Font",
            "Subtype" => "Type1",
            "BaseFont" => "Helvetica",
        });
        let resources_id = doc.add_object(dictionary! {
            "Font" => dictionary! { "F1" => font_id },
        });

        let mut kids = Vec::new();
        for idx in 0..page_count {
            let content = Content {
                operations: vec![
                    Operation::new("BT", vec![]),
                    Operation::new("Tf", vec!["F1".into(), 12.into()]),
                    Operation::new("Td", vec![72.into(), (height - 72.0).into()]),
                    Operation::new("Tj", vec![Object::string_literal(format!("Page {}", idx + 1))]),
                    Operation::new("ET", vec![]),
                ],
            };
            let stream_id = doc.add_object(Stream::new(dictionary! {}, content.encode().unwrap()));
            let page_id = doc.add_object(dictionary! {
                "Type" => "Page",
                "Parent" => pages_id,
                "MediaBox" => vec![0.into(), 0.into(), width.into(), height.into()],
                "Contents" => stream_id,
                "Resources" => resources_id,
            });
            kids.push(page_id.into());
        }

        doc.objects.insert(
            pages_id,
            Object::Dictionary(dictionary! {
                "Type" => "Pages",
                "Kids" => kids,
                "Count" => page_count as i64,
            }),
        );
        let catalog_id = doc.add_object(dictionary! {
            "Type" => "Catalog",
            "Pages" => pages_id,
        });
        doc.trailer.set("Root", catalog_id);
        doc.save(path).unwrap();
    }

    fn temp_dir(label: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "pdfusion_split_test_{label}_{}",
            SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn test_extract_one_and_multiple_pages_preserves_dimensions_and_source() {
        let dir = temp_dir("extract");
        let src = dir.join("Source.pdf");
        create_sample_pdf(&src, 5, 595.0, 842.0);
        let original_bytes = std::fs::read(&src).unwrap();

        let out_one = dir.join("One.pdf");
        let s1 = extract_pdf_pages_with_progress(
            &ExtractPagesRequest {
                source_path: src.to_string_lossy().into_owned(),
                output_path: out_one.to_string_lossy().into_owned(),
                overwrite: true,
                password: None,
                pages: vec![3],
            },
            Arc::new(AtomicBool::new(false)),
            |_| {},
        )
        .unwrap();
        assert_eq!(s1.total_pages_processed, 1);

        let out_multi = dir.join("Multi.pdf");
        let s2 = extract_pdf_pages_with_progress(
            &ExtractPagesRequest {
                source_path: src.to_string_lossy().into_owned(),
                output_path: out_multi.to_string_lossy().into_owned(),
                overwrite: true,
                password: None,
                pages: vec![5, 2, 1],
            },
            Arc::new(AtomicBool::new(false)),
            |_| {},
        )
        .unwrap();
        assert_eq!(s2.total_pages_processed, 3);

        let reloaded = Document::load(&out_multi).unwrap();
        let orphans = find_orphaned_object_ids(&reloaded);
        let orphan_details: Vec<String> = orphans
            .iter()
            .map(|id| describe_pdf_object(&reloaded, *id))
            .collect();
        assert!(
            orphans.is_empty(),
            "Unexpected orphaned objects in extracted PDF: {orphan_details:?}"
        );
        assert_eq!(reloaded.get_pages().len(), 3);
        let p1_dict = reloaded
            .get_dictionary(*reloaded.get_pages().get(&1).unwrap())
            .unwrap();
        let mb = p1_dict.get(b"MediaBox").unwrap().as_array().unwrap();
        assert_eq!(obj_as_f64(&mb[2]).expect("MediaBox width"), 595.0);
        assert_eq!(obj_as_f64(&mb[3]).expect("MediaBox height"), 842.0);

        // Original source untouched
        assert_eq!(std::fs::read(&src).unwrap(), original_bytes);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn test_split_by_ranges_every_page_interval_and_equal_groups() {
        let dir = temp_dir("all_modes");
        let src = dir.join("TenPages.pdf");
        create_sample_pdf(&src, 10, 612.0, 792.0);

        // 1. Ranges
        let range_dir = dir.join("ranges");
        std::fs::create_dir_all(&range_dir).unwrap();
        let r_res = split_pdf_by_ranges_with_progress(
            &SplitByRangesRequest {
                source_path: src.to_string_lossy().into_owned(),
                output_directory: range_dir.to_string_lossy().into_owned(),
                filename_prefix: "Doc".into(),
                range_expression: "1-3, 7, 9-10".into(),
                preserve_range_order: true,
                overwrite: true,
                password: None,
                custom_groups: None,
            },
            Arc::new(AtomicBool::new(false)),
            |_| {},
        )
        .unwrap();
        assert_eq!(r_res.total_output_files, 3);
        assert_eq!(r_res.generated_files[0].file_name, "Doc_Part_001.pdf");
        assert_eq!(r_res.generated_files[0].page_count, 3);
        assert_eq!(r_res.generated_files[1].page_count, 1);
        assert_eq!(r_res.generated_files[2].page_count, 2);

        // 2. Every page
        let every_dir = dir.join("every");
        std::fs::create_dir_all(&every_dir).unwrap();
        let e_res = split_pdf_every_page_with_progress(
            &SplitEveryPageRequest {
                source_path: src.to_string_lossy().into_owned(),
                output_directory: every_dir.to_string_lossy().into_owned(),
                filename_prefix: "Doc".into(),
                overwrite: true,
                password: None,
                custom_groups: None,
            },
            Arc::new(AtomicBool::new(false)),
            |_| {},
        )
        .unwrap();
        assert_eq!(e_res.total_output_files, 10);
        assert_eq!(e_res.generated_files[0].file_name, "Doc_Page_001.pdf");
        assert_eq!(e_res.generated_files[9].file_name, "Doc_Page_010.pdf");

        // 3. Interval with uneven final group (10 / 4 -> 4, 4, 2)
        let int_dir = dir.join("interval");
        std::fs::create_dir_all(&int_dir).unwrap();
        let i_res = split_pdf_by_interval_with_progress(
            &SplitByIntervalRequest {
                source_path: src.to_string_lossy().into_owned(),
                output_directory: int_dir.to_string_lossy().into_owned(),
                filename_prefix: "Int".into(),
                interval: 4,
                overwrite: true,
                password: None,
                custom_groups: None,
            },
            Arc::new(AtomicBool::new(false)),
            |_| {},
        )
        .unwrap();
        assert_eq!(i_res.total_output_files, 3);
        assert_eq!(i_res.generated_files[0].page_count, 4);
        assert_eq!(i_res.generated_files[1].page_count, 4);
        assert_eq!(i_res.generated_files[2].page_count, 2);

        // 4. Equal groups with uneven distribution (10 into 4 -> 3, 3, 2, 2)
        let eq_dir = dir.join("equal");
        std::fs::create_dir_all(&eq_dir).unwrap();
        let eq_res = split_pdf_equal_groups_with_progress(
            &SplitEqualGroupsRequest {
                source_path: src.to_string_lossy().into_owned(),
                output_directory: eq_dir.to_string_lossy().into_owned(),
                filename_prefix: "Eq".into(),
                group_count: 4,
                overwrite: true,
                password: None,
                custom_groups: None,
            },
            Arc::new(AtomicBool::new(false)),
            |_| {},
        )
        .unwrap();
        assert_eq!(eq_res.total_output_files, 4);
        assert_eq!(eq_res.generated_files[0].page_count, 3);
        assert_eq!(eq_res.generated_files[1].page_count, 3);
        assert_eq!(eq_res.generated_files[2].page_count, 2);
        assert_eq!(eq_res.generated_files[3].page_count, 2);

        // 5. Invalid & out-of-range configuration rejected cleanly
        let bad_val = validate_split_configuration(&ValidateSplitConfigurationRequest {
            source_path: src.to_string_lossy().into_owned(),
            password: None,
            mode: "ranges".into(),
            selected_pages: None,
            range_expression: Some("1-15".into()),
            preserve_range_order: Some(true),
            interval: None,
            group_count: None,
            filename_prefix: None,
        });
        assert!(!bad_val.valid);

        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn test_extract_preserves_mixed_dims_rotations_cropbox_inherited_resources_and_annotations() {
        let dir = temp_dir("extract_complex");
        let src = dir.join("Complex.pdf");
        let out = dir.join("Extracted.pdf");

        let mut doc = Document::with_version("1.5");
        let pages_id = doc.new_object_id();
        let font_id = doc.add_object(dictionary! {
            "Type" => "Font",
            "Subtype" => "Type1",
            "BaseFont" => "Helvetica",
        });
        let shared_res_id = doc.add_object(dictionary! {
            "Font" => dictionary! { "F1" => font_id },
        });
        let mut kids = Vec::new();
        let specs: [(f32, f32, i64, [f32; 4]); 3] = [
            (612.0, 792.0, 90, [10.0, 20.0, 600.0, 780.0]),
            (595.5, 841.25, 180, [0.0, 0.0, 595.5, 841.25]),
            (792.0, 612.0, 270, [0.0, 0.0, 792.0, 612.0]),
        ];
        for (idx, (w, h, rot, crop)) in specs.iter().enumerate() {
            let annot_id = doc.add_object(dictionary! {
                "Type" => "Annot",
                "Subtype" => "Text",
                "Rect" => vec![30.into(), 30.into(), 60.into(), 60.into()],
                "Contents" => Object::string_literal(format!("Note {}", idx + 1)),
            });
            let stream_id = doc.add_object(Stream::new(
                dictionary! {},
                format!("BT /F1 12 Tf 50 50 Td (P{}) Tj ET", idx + 1).into_bytes(),
            ));
            let page_id = doc.add_object(dictionary! {
                "Type" => "Page",
                "Parent" => pages_id,
                "MediaBox" => vec![0.into(), 0.into(), (*w).into(), (*h).into()],
                "CropBox" => vec![crop[0].into(), crop[1].into(), crop[2].into(), crop[3].into()],
                "Rotate" => *rot,
                "Contents" => stream_id,
                "Annots" => vec![annot_id.into()],
            });
            kids.push(page_id.into());
        }
        doc.objects.insert(
            pages_id,
            Object::Dictionary(dictionary! {
                "Type" => "Pages",
                "Kids" => kids,
                "Count" => 3,
                "Resources" => shared_res_id,
            }),
        );
        let catalog_id = doc.add_object(dictionary! {
            "Type" => "Catalog",
            "Pages" => pages_id,
        });
        doc.trailer.set("Root", catalog_id);
        doc.save(&src).unwrap();
        let original_bytes = std::fs::read(&src).unwrap();

        let summary = extract_pdf_pages_with_progress(
            &ExtractPagesRequest {
                source_path: src.to_string_lossy().into_owned(),
                output_path: out.to_string_lossy().into_owned(),
                overwrite: true,
                password: None,
                pages: vec![3, 1, 2],
            },
            Arc::new(AtomicBool::new(false)),
            |_| {},
        )
        .expect("complex extraction succeeds");
        assert_eq!(summary.total_pages_processed, 3);

        let reloaded = Document::load(&out).unwrap();
        let orphans = find_orphaned_object_ids(&reloaded);
        let orphan_details: Vec<String> = orphans
            .iter()
            .map(|id| describe_pdf_object(&reloaded, *id))
            .collect();
        assert!(
            orphans.is_empty(),
            "Unexpected orphaned objects in complex extracted PDF: {orphan_details:?}"
        );
        let pages = reloaded.get_pages();

        // Output page 1 came from source page 3 (792 x 612, Rotate 270)
        let p1 = reloaded.get_dictionary(*pages.get(&1).unwrap()).unwrap();
        let mb1 = p1.get(b"MediaBox").unwrap().as_array().unwrap();
        assert_eq!(obj_as_f64(&mb1[2]).unwrap(), 792.0);
        assert_eq!(obj_as_f64(&mb1[3]).unwrap(), 612.0);
        assert_eq!(p1.get(b"Rotate").unwrap().as_i64().unwrap(), 270);
        assert!(p1.has(b"Resources"));
        assert!(p1.has(b"Annots"));

        // Output page 2 came from source page 1 (612 x 792, Rotate 90, CropBox [10,20,600,780])
        let p2 = reloaded.get_dictionary(*pages.get(&2).unwrap()).unwrap();
        let cb2 = p2.get(b"CropBox").unwrap().as_array().unwrap();
        assert_eq!(obj_as_f64(&cb2[0]).unwrap(), 10.0);
        assert_eq!(obj_as_f64(&cb2[1]).unwrap(), 20.0);
        assert_eq!(obj_as_f64(&cb2[2]).unwrap(), 600.0);
        assert_eq!(obj_as_f64(&cb2[3]).unwrap(), 780.0);
        assert_eq!(p2.get(b"Rotate").unwrap().as_i64().unwrap(), 90);

        // Output page 3 came from source page 2 (595.5 x 841.25, Rotate 180)
        let p3 = reloaded.get_dictionary(*pages.get(&3).unwrap()).unwrap();
        let mb3 = p3.get(b"MediaBox").unwrap().as_array().unwrap();
        assert!((obj_as_f64(&mb3[2]).unwrap() - 595.5).abs() < 1e-3);
        assert!((obj_as_f64(&mb3[3]).unwrap() - 841.25).abs() < 1e-3);
        assert_eq!(p3.get(b"Rotate").unwrap().as_i64().unwrap(), 180);

        assert_eq!(std::fs::read(&src).unwrap(), original_bytes);
        let _ = std::fs::remove_dir_all(dir);
    }
}
