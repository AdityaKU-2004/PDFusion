use std::collections::{BTreeMap, HashSet, VecDeque};
use std::path::Path;

use lopdf::xref::XrefType;
use lopdf::{dictionary, Document, Object, ObjectId};

use crate::models::export::build_temp_pdf_path;
use crate::services::pdf::page_rotation::apply_page_rotation_delta;
use crate::utils::pdf_validation::{
    prune_unreachable_objects, resolve_inherited_attribute, validate_merged_output_file,
    validate_output_destination,
};

/// Describes one output page to extract from a validated source PDF document.
#[derive(Debug, Clone, Copy)]
pub struct PageExtractionSpec {
    /// 1-based page number (`1..=source_total_pages`).
    pub original_page_number: u32,
    /// Clockwise rotation delta in degrees (0, 90, 180, 270).
    pub rotation_delta: i32,
}

fn enqueue_refs_from_object(
    obj: &Object,
    queue: &mut VecDeque<ObjectId>,
    visited: &HashSet<ObjectId>,
) {
    match obj {
        Object::Reference(id) => {
            if !visited.contains(id) {
                queue.push_back(*id);
            }
        }
        Object::Array(items) => {
            for item in items {
                enqueue_refs_from_object(item, queue, visited);
            }
        }
        Object::Dictionary(dict) => {
            for (key, value) in dict.iter() {
                // Skip Parent / P / StructParent upward tree links so sibling pages are never pulled in
                if key == b"Parent" || key == b"P" {
                    continue;
                }
                enqueue_refs_from_object(value, queue, visited);
            }
        }
        Object::Stream(stream) => {
            for (key, value) in stream.dict.iter() {
                if key == b"Parent" || key == b"P" {
                    continue;
                }
                enqueue_refs_from_object(value, queue, visited);
            }
        }
        _ => {}
    }
}

/// Builds an independent, self-contained `lopdf::Document` containing only the specified
/// 1-based source pages (supporting repetition, reordering, and per-page rotation deltas)
/// plus all referenced Resources, Fonts, Images, Content streams, MediaBox, CropBox, and Rotate.
pub fn build_extracted_document(
    source_doc: &Document,
    pages_by_number: &BTreeMap<u32, ObjectId>,
    specs: &[PageExtractionSpec],
) -> Result<Document, String> {
    if specs.is_empty() {
        return Err("Cannot generate a PDF with 0 pages.".to_string());
    }

    let total_source_pages = pages_by_number.len() as u32;
    let mut out_doc = Document::with_version("1.5");
    out_doc.max_id = source_doc.max_id.saturating_add(1);

    let root_pages_id = out_doc.new_object_id();
    let mut out_kids: Vec<Object> = Vec::with_capacity(specs.len());
    let mut reachable_queue: VecDeque<ObjectId> = VecDeque::new();
    let mut visited_ids: HashSet<ObjectId> = HashSet::new();

    for spec in specs {
        let &src_page_id = pages_by_number.get(&spec.original_page_number).ok_or_else(|| {
            format!(
                "Page {} is out of range (source document has {} pages).",
                spec.original_page_number, total_source_pages
            )
        })?;

        let src_dict = source_doc.get_dictionary(src_page_id).map_err(|_| {
            format!(
                "Page {} dictionary is missing or unreadable.",
                spec.original_page_number
            )
        })?;

        // Clone leaf Page dictionary with a fresh ObjectId so duplicated pages stay independent
        let mut cloned_dict = src_dict.clone();
        cloned_dict.set("Type", "Page");
        cloned_dict.set("Parent", Object::Reference(root_pages_id));
        cloned_dict.remove(b"StructParents");

        // Materialize inherited Resources, MediaBox, CropBox, and Rotate before applying delta
        for inherited_key in [b"Resources".as_slice(), b"MediaBox", b"CropBox", b"Rotate"] {
            if !cloned_dict.has(inherited_key) {
                if let Some(val) =
                    resolve_inherited_attribute(source_doc, src_page_id, inherited_key)
                {
                    cloned_dict.set(inherited_key, val);
                }
            }
        }

        if spec.rotation_delta != 0 {
            apply_page_rotation_delta(
                source_doc,
                src_page_id,
                &mut cloned_dict,
                spec.rotation_delta,
            );
        }

        // Strip upward /P annotation links pointing back to the old source page object if present
        enqueue_refs_from_object(&Object::Dictionary(cloned_dict.clone()), &mut reachable_queue, &visited_ids);

        let new_page_id = out_doc.add_object(Object::Dictionary(cloned_dict));
        out_kids.push(Object::Reference(new_page_id));
    }

    // Copy all reachable referenced objects (Contents, Fonts, Images, Resources, etc.)
    while let Some(obj_id) = reachable_queue.pop_front() {
        if !visited_ids.insert(obj_id) {
            continue;
        }
        if let Ok(obj) = source_doc.get_object(obj_id) {
            enqueue_refs_from_object(obj, &mut reachable_queue, &visited_ids);
            out_doc.objects.insert(obj_id, obj.clone());
        }
    }

    let pages_dict = dictionary! {
        "Type" => "Pages",
        "Kids" => out_kids,
        "Count" => specs.len() as i64,
    };
    out_doc
        .objects
        .insert(root_pages_id, Object::Dictionary(pages_dict));

    let catalog_id = out_doc.add_object(dictionary! {
        "Type" => "Catalog",
        "Pages" => root_pages_id,
    });
    out_doc.trailer.set("Root", catalog_id);

    prune_unreachable_objects(&mut out_doc);
    out_doc.renumber_objects();
    out_doc.reference_table.cross_reference_type = XrefType::CrossReferenceTable;
    Ok(out_doc)
}

/// Writes `doc` atomically through a temporary file, validates its structure and dimensions,
/// and moves it into `output_path` only when verification succeeds.
pub fn write_and_validate_pdf_atomic(
    doc: &mut Document,
    output_path: &Path,
    expected_pages: u32,
    overwrite: bool,
) -> Result<(u64, u32), String> {
    validate_output_destination(output_path, overwrite)?;

    let temp_path = build_temp_pdf_path(output_path);
    if let Err(err) = doc.save(&temp_path) {
        let _ = std::fs::remove_file(&temp_path);
        return Err(format!("Failed to write PDF to disk: {err}"));
    }

    let report = match validate_merged_output_file(&temp_path, expected_pages) {
        Ok(rep) => rep,
        Err(err) => {
            let _ = std::fs::remove_file(&temp_path);
            return Err(format!("Generated PDF validation failed: {err}"));
        }
    };

    if output_path.exists() && overwrite {
        if let Err(err) = std::fs::remove_file(output_path) {
            let _ = std::fs::remove_file(&temp_path);
            return Err(format!("Failed to replace existing output file: {err}"));
        }
    }

    if let Err(err) = std::fs::rename(&temp_path, output_path) {
        let _ = std::fs::remove_file(&temp_path);
        return Err(format!("Failed to finalize output PDF file: {err}"));
    }

    Ok((report.file_size_bytes, report.page_count))
}
