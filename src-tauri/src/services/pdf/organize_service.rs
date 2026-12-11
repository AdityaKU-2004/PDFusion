use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use crate::models::export::current_timestamp_label;
use crate::models::page_operation::{
    DeletePdfPagesRequest, DuplicatePdfPagesRequest, OrganizePdfRequest, OrganizeProgressPayload,
    OrganizeResultSummary, OrganizedPageSpec, RotatePdfPagesRequest,
};
use crate::services::pdf::page_extraction::{
    build_extracted_document, write_and_validate_pdf_atomic, PageExtractionSpec,
};
use crate::utils::file_utils::normalize_file_path;
use crate::utils::pdf_validation::{
    extract_effective_page_rotation, load_validated_lopdf_document, validate_output_destination,
};

fn check_cancelled(cancel_flag: &AtomicBool) -> Result<(), String> {
    if cancel_flag.load(Ordering::SeqCst) {
        return Err("Organize operation was cancelled by user.".to_string());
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

fn execute_organize_specs<F>(
    source_path: &Path,
    output_path: &Path,
    overwrite: bool,
    password: Option<&str>,
    page_specs: &[OrganizedPageSpec],
    deleted_page_count: u32,
    duplicated_page_count: u32,
    cancel_flag: Arc<AtomicBool>,
    mut on_progress: F,
) -> Result<OrganizeResultSummary, String>
where
    F: FnMut(OrganizeProgressPayload),
{
    cancel_flag.store(false, Ordering::SeqCst);

    if page_specs.is_empty() {
        return Err("Cannot export an empty PDF. Keep at least one page.".to_string());
    }

    ensure_not_source_file(source_path, output_path)?;
    validate_output_destination(output_path, overwrite)?;

    on_progress(OrganizeProgressPayload {
        stage: "reading".to_string(),
        percent: 10,
        message: "Reading source document...".to_string(),
        current_page: Some(0),
        total_pages: Some(page_specs.len() as u32),
    });

    let source_doc = load_validated_lopdf_document(source_path, password)?;
    let pages_by_number = source_doc.get_pages();
    let total_source_pages = pages_by_number.len() as u32;

    let mut warnings = Vec::new();
    if let Ok(catalog) = source_doc.catalog() {
        if catalog.has(b"AcroForm") || catalog.has(b"Outlines") {
            warnings.push(
                "Document-level bookmarks (Outlines) and interactive AcroForm fields are omitted in reorganized outputs to prevent stale page links; all page content, fonts, images, dimensions, and rotations are preserved."
                    .to_string(),
            );
        }
    }

    check_cancelled(&cancel_flag)?;

    on_progress(OrganizeProgressPayload {
        stage: "preparing".to_string(),
        percent: 25,
        message: format!("Preparing {} organized pages...", page_specs.len()),
        current_page: Some(0),
        total_pages: Some(page_specs.len() as u32),
    });

    let mut extraction_specs = Vec::with_capacity(page_specs.len());
    let mut rotated_page_count: u32 = 0;

    for (idx, item) in page_specs.iter().enumerate() {
        check_cancelled(&cancel_flag)?;
        if item.original_page_number == 0 || item.original_page_number > total_source_pages {
            return Err(format!(
                "Invalid 1-based page number {} (source document has {} pages).",
                item.original_page_number, total_source_pages
            ));
        }
        let normalized_delta = item.rotation_delta.rem_euclid(360);
        if normalized_delta != 0 {
            rotated_page_count += 1;
        }
        extraction_specs.push(PageExtractionSpec {
            original_page_number: item.original_page_number,
            rotation_delta: item.rotation_delta,
        });

        if idx % 10 == 0 {
            let pct = 28 + (((idx + 1) as f32 / page_specs.len() as f32) * 35.0) as u8;
            on_progress(OrganizeProgressPayload {
                stage: "transforming".to_string(),
                percent: pct.min(65),
                message: format!(
                    "Applying transformations (page {} of {})...",
                    idx + 1,
                    page_specs.len()
                ),
                current_page: Some((idx + 1) as u32),
                total_pages: Some(page_specs.len() as u32),
            });
        }
    }

    let mut output_doc =
        build_extracted_document(&source_doc, &pages_by_number, &extraction_specs)?;
    check_cancelled(&cancel_flag)?;

    on_progress(OrganizeProgressPayload {
        stage: "writing".to_string(),
        percent: 78,
        message: "Writing organized PDF...".to_string(),
        current_page: Some(page_specs.len() as u32),
        total_pages: Some(page_specs.len() as u32),
    });

    let (output_size_bytes, total_pages) = write_and_validate_pdf_atomic(
        &mut output_doc,
        output_path,
        page_specs.len() as u32,
        overwrite,
    )?;

    on_progress(OrganizeProgressPayload {
        stage: "validating".to_string(),
        percent: 94,
        message: "Validating generated document...".to_string(),
        current_page: Some(total_pages),
        total_pages: Some(total_pages),
    });

    let output_file_name = output_path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("PDFusion_Organized.pdf")
        .to_string();
    let output_directory = output_path
        .parent()
        .map(normalize_file_path)
        .unwrap_or_default();

    on_progress(OrganizeProgressPayload {
        stage: "completed".to_string(),
        percent: 100,
        message: "Completed".to_string(),
        current_page: Some(total_pages),
        total_pages: Some(total_pages),
    });

    Ok(OrganizeResultSummary {
        output_path: normalize_file_path(output_path),
        output_file_name,
        output_directory,
        output_size_bytes,
        total_pages,
        rotated_page_count,
        deleted_page_count,
        duplicated_page_count,
        validated: true,
        completed_at: current_timestamp_label(),
        warnings,
    })
}

pub fn organize_pdf_pages_with_progress<F>(
    request: &OrganizePdfRequest,
    cancel_flag: Arc<AtomicBool>,
    on_progress: F,
) -> Result<OrganizeResultSummary, String>
where
    F: FnMut(OrganizeProgressPayload),
{
    let source_path = Path::new(&request.source_path);
    let source_doc = load_validated_lopdf_document(source_path, request.password.as_deref())?;
    let source_count = source_doc.get_pages().len() as u32;

    let mut seen = std::collections::HashSet::new();
    let mut dup_count: u32 = 0;
    for spec in &request.pages {
        if !seen.insert(spec.original_page_number) {
            dup_count += 1;
        }
    }
    let deleted_count = source_count.saturating_sub(seen.len() as u32);

    execute_organize_specs(
        source_path,
        &PathBuf::from(&request.output_path),
        request.overwrite,
        request.password.as_deref(),
        &request.pages,
        deleted_count,
        dup_count,
        cancel_flag,
        on_progress,
    )
}

pub fn rotate_pdf_pages_with_progress<F>(
    request: &RotatePdfPagesRequest,
    cancel_flag: Arc<AtomicBool>,
    on_progress: F,
) -> Result<OrganizeResultSummary, String>
where
    F: FnMut(OrganizeProgressPayload),
{
    let source_path = Path::new(&request.source_path);
    let source_doc = load_validated_lopdf_document(source_path, request.password.as_deref())?;
    let total_pages = source_doc.get_pages().len() as u32;

    let mut rotation_map: HashMap<u32, i32> = HashMap::new();
    for instr in &request.rotations {
        if instr.page_number == 0 || instr.page_number > total_pages {
            return Err(format!(
                "Invalid 1-based page number {} (source PDF has {total_pages} pages).",
                instr.page_number
            ));
        }
        let current = rotation_map.get(&instr.page_number).copied().unwrap_or(0);
        rotation_map.insert(instr.page_number, (current + instr.rotation_delta).rem_euclid(360));
    }

    let specs: Vec<OrganizedPageSpec> = (1..=total_pages)
        .map(|p| OrganizedPageSpec {
            original_page_number: p,
            rotation_delta: rotation_map.get(&p).copied().unwrap_or(0),
        })
        .collect();

    execute_organize_specs(
        source_path,
        &PathBuf::from(&request.output_path),
        request.overwrite,
        request.password.as_deref(),
        &specs,
        0,
        0,
        cancel_flag,
        on_progress,
    )
}

pub fn delete_pdf_pages_with_progress<F>(
    request: &DeletePdfPagesRequest,
    cancel_flag: Arc<AtomicBool>,
    on_progress: F,
) -> Result<OrganizeResultSummary, String>
where
    F: FnMut(OrganizeProgressPayload),
{
    let source_path = Path::new(&request.source_path);
    let source_doc = load_validated_lopdf_document(source_path, request.password.as_deref())?;
    let total_pages = source_doc.get_pages().len() as u32;

    let mut delete_set = std::collections::HashSet::new();
    for &p in &request.delete_pages {
        if p == 0 || p > total_pages {
            return Err(format!(
                "Cannot delete page {p}: valid page numbers are 1..={total_pages}."
            ));
        }
        delete_set.insert(p);
    }

    let specs: Vec<OrganizedPageSpec> = (1..=total_pages)
        .filter(|p| !delete_set.contains(p))
        .map(|p| OrganizedPageSpec {
            original_page_number: p,
            rotation_delta: 0,
        })
        .collect();

    if specs.is_empty() {
        return Err("Cannot delete all pages from the document.".to_string());
    }

    execute_organize_specs(
        source_path,
        &PathBuf::from(&request.output_path),
        request.overwrite,
        request.password.as_deref(),
        &specs,
        delete_set.len() as u32,
        0,
        cancel_flag,
        on_progress,
    )
}

pub fn duplicate_pdf_pages_with_progress<F>(
    request: &DuplicatePdfPagesRequest,
    cancel_flag: Arc<AtomicBool>,
    on_progress: F,
) -> Result<OrganizeResultSummary, String>
where
    F: FnMut(OrganizeProgressPayload),
{
    let source_path = Path::new(&request.source_path);
    let source_doc = load_validated_lopdf_document(source_path, request.password.as_deref())?;
    let total_pages = source_doc.get_pages().len() as u32;

    let mut dup_counts: HashMap<u32, u32> = HashMap::new();
    for &p in &request.duplicate_pages {
        if p == 0 || p > total_pages {
            return Err(format!(
                "Cannot duplicate page {p}: valid page numbers are 1..={total_pages}."
            ));
        }
        *dup_counts.entry(p).or_insert(0) += 1;
    }

    let mut specs = Vec::new();
    let mut added: u32 = 0;
    for p in 1..=total_pages {
        specs.push(OrganizedPageSpec {
            original_page_number: p,
            rotation_delta: 0,
        });
        if let Some(&count) = dup_counts.get(&p) {
            for _ in 0..count {
                specs.push(OrganizedPageSpec {
                    original_page_number: p,
                    rotation_delta: 0,
                });
                added += 1;
            }
        }
    }

    execute_organize_specs(
        source_path,
        &PathBuf::from(&request.output_path),
        request.overwrite,
        request.password.as_deref(),
        &specs,
        0,
        added,
        cancel_flag,
        on_progress,
    )
}

/// Inspects 1-based page rotation metadata directly from a local PDF via lopdf.
pub fn get_source_page_rotations(
    path: &str,
    password: Option<&str>,
) -> Result<Vec<(u32, i64)>, String> {
    let doc = load_validated_lopdf_document(Path::new(path), password)?;
    let pages = doc.get_pages();
    Ok(pages
        .into_iter()
        .map(|(page_num, page_id)| (page_num, extract_effective_page_rotation(&doc, page_id)))
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::page_operation::PageRotationInstruction;
    use lopdf::content::{Content, Operation};
    use lopdf::{dictionary, Document, Object, Stream};
    use std::time::{SystemTime, UNIX_EPOCH};

    fn create_test_pdf_with_rotations(path: &Path, page_rotations: &[i64]) {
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
        for (idx, &rot) in page_rotations.iter().enumerate() {
            let content = Content {
                operations: vec![
                    Operation::new("BT", vec![]),
                    Operation::new("Tf", vec!["F1".into(), 12.into()]),
                    Operation::new("Td", vec![72.into(), 700.into()]),
                    Operation::new("Tj", vec![Object::string_literal(format!("P{}", idx + 1))]),
                    Operation::new("ET", vec![]),
                ],
            };
            let stream_id = doc.add_object(Stream::new(dictionary! {}, content.encode().unwrap()));
            let page_id = doc.add_object(dictionary! {
                "Type" => "Page",
                "Parent" => pages_id,
                "MediaBox" => vec![0.into(), 0.into(), 612.into(), 792.into()],
                "Rotate" => rot,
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
                "Count" => page_rotations.len() as i64,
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
            "pdfusion_organize_test_{label}_{}",
            SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn test_reorder_rotate_delete_and_duplicate_pages() {
        let dir = temp_dir("ops");
        let src = dir.join("Source.pdf");
        // Page 1 starts with 0°, Page 2 with 90°, Page 3 with 180°
        create_test_pdf_with_rotations(&src, &[0, 90, 180]);
        let original_bytes = std::fs::read(&src).unwrap();

        // 1. Organize: reorder [3, 1, 1] with rotation deltas (+90, +180, +270)
        let out_org = dir.join("Organized.pdf");
        let res = organize_pdf_pages_with_progress(
            &OrganizePdfRequest {
                source_path: src.to_string_lossy().into_owned(),
                output_path: out_org.to_string_lossy().into_owned(),
                overwrite: true,
                password: None,
                pages: vec![
                    OrganizedPageSpec {
                        original_page_number: 3,
                        rotation_delta: 90, // 180 + 90 = 270
                    },
                    OrganizedPageSpec {
                        original_page_number: 1,
                        rotation_delta: 180, // 0 + 180 = 180
                    },
                    OrganizedPageSpec {
                        original_page_number: 1,
                        rotation_delta: 270, // duplicated copy rotated 270
                    },
                ],
            },
            Arc::new(AtomicBool::new(false)),
            |_| {},
        )
        .unwrap();
        assert_eq!(res.total_pages, 3);
        assert_eq!(res.rotated_page_count, 3);
        assert_eq!(res.deleted_page_count, 1);
        assert_eq!(res.duplicated_page_count, 1);

        let reloaded = Document::load(&out_org).unwrap();
        let pages = reloaded.get_pages();
        assert_eq!(
            extract_effective_page_rotation(&reloaded, *pages.get(&1).unwrap()),
            270
        );
        assert_eq!(
            extract_effective_page_rotation(&reloaded, *pages.get(&2).unwrap()),
            180
        );
        assert_eq!(
            extract_effective_page_rotation(&reloaded, *pages.get(&3).unwrap()),
            270
        );

        // 2. Rotate specific page (Page 2: base 90 + 90 = 180)
        let out_rot = dir.join("Rotated.pdf");
        rotate_pdf_pages_with_progress(
            &RotatePdfPagesRequest {
                source_path: src.to_string_lossy().into_owned(),
                output_path: out_rot.to_string_lossy().into_owned(),
                overwrite: true,
                password: None,
                rotations: vec![PageRotationInstruction {
                    page_number: 2,
                    rotation_delta: 90,
                }],
            },
            Arc::new(AtomicBool::new(false)),
            |_| {},
        )
        .unwrap();
        let rot_doc = Document::load(&out_rot).unwrap();
        assert_eq!(
            extract_effective_page_rotation(&rot_doc, *rot_doc.get_pages().get(&2).unwrap()),
            180
        );

        // 3. Delete page 2 -> 2 remaining pages; deleting all pages errors
        let out_del = dir.join("Deleted.pdf");
        let del_res = delete_pdf_pages_with_progress(
            &DeletePdfPagesRequest {
                source_path: src.to_string_lossy().into_owned(),
                output_path: out_del.to_string_lossy().into_owned(),
                overwrite: true,
                password: None,
                delete_pages: vec![2],
            },
            Arc::new(AtomicBool::new(false)),
            |_| {},
        )
        .unwrap();
        assert_eq!(del_res.total_pages, 2);

        let del_all_err = delete_pdf_pages_with_progress(
            &DeletePdfPagesRequest {
                source_path: src.to_string_lossy().into_owned(),
                output_path: dir.join("Empty.pdf").to_string_lossy().into_owned(),
                overwrite: true,
                password: None,
                delete_pages: vec![1, 2, 3],
            },
            Arc::new(AtomicBool::new(false)),
            |_| {},
        );
        assert!(del_all_err.is_err());

        // 4. Duplicate page 1 -> 4 pages total
        let out_dup = dir.join("Dup.pdf");
        let dup_res = duplicate_pdf_pages_with_progress(
            &DuplicatePdfPagesRequest {
                source_path: src.to_string_lossy().into_owned(),
                output_path: out_dup.to_string_lossy().into_owned(),
                overwrite: true,
                password: None,
                duplicate_pages: vec![1],
            },
            Arc::new(AtomicBool::new(false)),
            |_| {},
        )
        .unwrap();
        assert_eq!(dup_res.total_pages, 4);

        // Source file untouched
        assert_eq!(std::fs::read(&src).unwrap(), original_bytes);
        let _ = std::fs::remove_dir_all(dir);
    }
}
