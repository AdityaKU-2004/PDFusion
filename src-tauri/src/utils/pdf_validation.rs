use std::collections::{HashSet, VecDeque};
use std::path::Path;

use lopdf::{Dictionary, Document, Object, ObjectId};

use crate::models::merge::OutputValidationReport;
use crate::models::split::{ValidateGeneratedPdfCheck, ValidateGeneratedPdfsResult};
use crate::utils::validation::{validate_pdf_content_file, validate_pdf_path};

pub fn validate_output_directory(output_dir: &Path) -> Result<(), String> {
    if !output_dir.exists() {
        return Err(format!(
            "Output directory does not exist: {}",
            output_dir.to_string_lossy()
        ));
    }

    let meta = std::fs::metadata(output_dir)
        .map_err(|e| format!("Cannot inspect output directory: {e}"))?;
    if !meta.is_dir() {
        return Err("Selected output destination is not a directory.".to_string());
    }
    if meta.permissions().readonly() {
        return Err("Permission denied: selected output directory is read-only.".to_string());
    }
    Ok(())
}

pub fn validate_output_destination(output_path: &Path, overwrite: bool) -> Result<(), String> {
    let file_name = output_path
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or_else(|| "Output file path must include a valid filename.".to_string())?;

    if !file_name.to_lowercase().ends_with(".pdf") {
        return Err("Output filename must use the .pdf extension.".to_string());
    }

    let parent = output_path
        .parent()
        .ok_or_else(|| "Output path does not have a parent directory.".to_string())?;

    validate_output_directory(parent)?;

    if output_path.exists() && !overwrite {
        return Err(format!(
            "Output file already exists at {}. Enable overwrite confirmation to replace it.",
            output_path.to_string_lossy()
        ));
    }

    Ok(())
}

pub fn load_validated_lopdf_document(
    path: &Path,
    password: Option<&str>,
) -> Result<Document, String> {
    let precheck = validate_pdf_path(path);
    if !precheck.valid {
        return Err(precheck
            .reason
            .unwrap_or_else(|| "Invalid source PDF file.".to_string()));
    }

    let mut doc = Document::load(path).map_err(|err| {
        format!(
            "Failed to parse PDF '{}': {}",
            precheck.file_name, err
        )
    })?;

    if doc.is_encrypted() {
        if let Some(pwd) = password {
            doc.decrypt(pwd).map_err(|_| {
                format!(
                    "Incorrect password for encrypted PDF '{}'.",
                    precheck.file_name
                )
            })?;
        } else {
            return Err(format!(
                "PDF '{}' is password-protected. Unlock it before processing.",
                precheck.file_name
            ));
        }
    }

    Ok(doc)
}

fn extract_box_dimensions(doc: &Document, dict: &Dictionary, key: &[u8]) -> Option<[f64; 4]> {
    let obj = dict.get(key).ok()?;
    let arr = match obj {
        Object::Array(a) => a,
        Object::Reference(id) => doc.get_object(*id).ok()?.as_array().ok()?,
        _ => return None,
    };
    if arr.len() != 4 {
        return None;
    }
    let mut vals = [0.0f64; 4];
    for (idx, item) in arr.iter().enumerate() {
        vals[idx] = match item {
            Object::Integer(v) => *v as f64,
            Object::Real(v) => *v as f64,
            _ => return None,
        };
    }
    Some(vals)
}

pub fn resolve_inherited_attribute(
    doc: &Document,
    page_id: ObjectId,
    key: &[u8],
) -> Option<Object> {
    let mut current_id = Some(page_id);
    let mut depth = 0;

    while let Some(obj_id) = current_id {
        if depth > 64 {
            break;
        }
        depth += 1;
        let dict = doc.get_dictionary(obj_id).ok()?;
        if let Ok(val) = dict.get(key) {
            return Some(val.clone());
        }
        current_id = dict
            .get(b"Parent")
            .ok()
            .and_then(|obj| obj.as_reference().ok());
    }

    None
}

pub fn normalize_pdf_rotation(degrees: i32) -> i64 {
    let rem = degrees.rem_euclid(360);
    match rem {
        0 | 90 | 180 | 270 => rem as i64,
        _ => ((rem + 45) / 90 * 90).rem_euclid(360) as i64,
    }
}

pub fn extract_effective_page_rotation(doc: &Document, page_id: ObjectId) -> i64 {
    match resolve_inherited_attribute(doc, page_id, b"Rotate") {
        Some(Object::Integer(val)) => normalize_pdf_rotation(val as i32),
        Some(Object::Real(val)) => normalize_pdf_rotation(val.round() as i32),
        _ => 0,
    }
}

pub fn validate_merged_output_file(
    output_path: &Path,
    expected_pages: u32,
) -> Result<OutputValidationReport, String> {
    let meta = std::fs::metadata(output_path)
        .map_err(|e| format!("Generated output file could not be accessed: {e}"))?;

    let size_bytes = meta.len();
    if size_bytes == 0 {
        return Err("Generated output PDF is empty (0 bytes).".to_string());
    }

    let precheck = validate_pdf_content_file(output_path);
    if !precheck.valid {
        return Err(
            precheck
                .reason
                .unwrap_or_else(|| "Generated file failed PDF header validation.".to_string()),
        );
    }

    let doc = Document::load(output_path)
        .map_err(|e| format!("Generated PDF failed structure verification: {e}"))?;

    let pages = doc.get_pages();
    let actual_pages = pages.len() as u32;
    if actual_pages != expected_pages {
        return Err(format!(
            "Page count mismatch after PDF generation: expected {expected_pages}, found {actual_pages}."
        ));
    }

    for (page_num, page_id) in pages {
        let dict = doc
            .get_dictionary(page_id)
            .map_err(|_| format!("Output page {page_num} dictionary is missing."))?;

        let media_box_obj = resolve_inherited_attribute(&doc, page_id, b"MediaBox")
            .ok_or_else(|| format!("Output page {page_num} is missing a valid MediaBox."))?;

        let mut temp_dict = dict.clone();
        temp_dict.set("MediaBox", media_box_obj);
        let box_coords = extract_box_dimensions(&doc, &temp_dict, b"MediaBox")
            .ok_or_else(|| format!("Output page {page_num} has malformed MediaBox dimensions."))?;

        let width = (box_coords[2] - box_coords[0]).abs();
        let height = (box_coords[3] - box_coords[1]).abs();
        if width <= 0.0 || height <= 0.0 {
            return Err(format!(
                "Output page {page_num} has non-positive dimensions ({width} x {height})."
            ));
        }
    }

    Ok(OutputValidationReport {
        valid: true,
        page_count: actual_pages,
        file_size_bytes: size_bytes,
        message: format!("Validated {actual_pages} pages successfully."),
    })
}

pub fn validate_generated_pdfs_list(
    checks: &[ValidateGeneratedPdfCheck],
) -> ValidateGeneratedPdfsResult {
    let mut errors: Vec<String> = Vec::new();
    for item in checks {
        if let Err(err) = validate_merged_output_file(Path::new(&item.file_path), item.expected_pages) {
            errors.push(format!("{}: {err}", item.file_path));
        }
    }

    ValidateGeneratedPdfsResult {
        valid: errors.is_empty(),
        checked_count: checks.len() as u32,
        errors,
    }
}

fn enqueue_object_references(
    obj: &Object,
    queue: &mut VecDeque<ObjectId>,
    reachable: &HashSet<ObjectId>,
) {
    match obj {
        Object::Reference(id) => {
            if !reachable.contains(id) {
                queue.push_back(*id);
            }
        }
        Object::Array(items) => {
            for item in items {
                enqueue_object_references(item, queue, reachable);
            }
        }
        Object::Dictionary(dict) => {
            for (_, val) in dict.iter() {
                enqueue_object_references(val, queue, reachable);
            }
        }
        Object::Stream(stream) => {
            for (_, val) in stream.dict.iter() {
                enqueue_object_references(val, queue, reachable);
            }
        }
        _ => {}
    }
}

fn is_trailer_xref_stream(doc: &Document, id: ObjectId, root_id: ObjectId) -> bool {
    let Some(Object::Stream(stream)) = doc.objects.get(&id) else {
        return false;
    };
    let is_xref_type = stream
        .dict
        .get(b"Type")
        .and_then(|o| o.as_name_str())
        .ok()
        == Some("XRef");
    if !is_xref_type {
        return false;
    }
    let has_valid_size = matches!(stream.dict.get(b"Size"), Ok(Object::Integer(n)) if *n > 0);
    let has_valid_w = matches!(
        stream.dict.get(b"W"),
        Ok(Object::Array(w)) if w.len() == 3 && w.iter().all(|v| matches!(v, Object::Integer(_)))
    );
    let matches_root = stream
        .dict
        .get(b"Root")
        .and_then(|o| o.as_reference())
        .ok()
        == Some(root_id);
    has_valid_size && has_valid_w && matches_root
}

/// Formats a human-readable diagnostic label for an object ID, including its PDF object kind
/// and `/Type` / `/Subtype` names when present (for both dictionaries and streams).
pub fn describe_pdf_object(doc: &Document, id: ObjectId) -> String {
    let format_dict_tags = |kind: &str, dict: &Dictionary| -> String {
        let obj_type = dict.get(b"Type").and_then(|o| o.as_name_str()).ok();
        let subtype = dict.get(b"Subtype").and_then(|o| o.as_name_str()).ok();
        match (obj_type, subtype) {
            (Some(t), Some(st)) => format!("{} {} ({kind} /Type={t} /Subtype={st})", id.0, id.1),
            (Some(t), None) => format!("{} {} ({kind} /Type={t})", id.0, id.1),
            (None, Some(st)) => format!("{} {} ({kind} /Subtype={st})", id.0, id.1),
            (None, None) => format!("{} {} ({kind})", id.0, id.1),
        }
    };

    match doc.objects.get(&id) {
        Some(Object::Stream(stream)) => format_dict_tags("Stream", &stream.dict),
        Some(Object::Dictionary(dict)) => format_dict_tags("Dict", dict),
        Some(Object::Array(items)) => format!("{} {} (Array len={})", id.0, id.1, items.len()),
        Some(Object::Reference(target)) => {
            format!("{} {} (Ref {} {})", id.0, id.1, target.0, target.1)
        }
        Some(Object::Null) => format!("{} {} (Null)", id.0, id.1),
        Some(Object::Integer(v)) => format!("{} {} (Int {v})", id.0, id.1),
        Some(Object::Real(v)) => format!("{} {} (Real {v})", id.0, id.1),
        Some(Object::Boolean(v)) => format!("{} {} (Bool {v})", id.0, id.1),
        Some(Object::Name(name)) => {
            format!("{} {} (Name /{})", id.0, id.1, String::from_utf8_lossy(name))
        }
        Some(Object::String(..)) => format!("{} {} (String)", id.0, id.1),
        None => format!("{} {} (Missing)", id.0, id.1),
    }
}

/// Returns all indirect `ObjectId`s in `doc.objects` that are unreachable from
/// `trailer.Root` (or `trailer.Info`, when present as an indirect reference), excluding
/// at most one valid trailer `/Type /XRef` cross-reference stream matching `trailer.Root`
/// when no `/Prev` incremental update marker is present.
pub fn find_orphaned_object_ids(doc: &Document) -> Vec<ObjectId> {
    let Ok(Object::Reference(root_id)) = doc.trailer.get(b"Root") else {
        let mut all_ids: Vec<ObjectId> = doc.objects.keys().copied().collect();
        all_ids.sort();
        return all_ids;
    };

    let mut reachable: HashSet<ObjectId> = HashSet::new();
    let mut queue: VecDeque<ObjectId> = VecDeque::new();
    queue.push_back(*root_id);

    if let Ok(Object::Reference(info_id)) = doc.trailer.get(b"Info") {
        queue.push_back(*info_id);
    }

    while let Some(id) = queue.pop_front() {
        if !reachable.insert(id) {
            continue;
        }
        if let Ok(obj) = doc.get_object(id) {
            enqueue_object_references(obj, &mut queue, &reachable);
        }
    }

    let mut orphans: Vec<ObjectId> = doc
        .objects
        .keys()
        .copied()
        .filter(|id| !reachable.contains(id))
        .collect();
    orphans.sort();

    // Per ISO 32000-1 §7.5.8, a PDF 1.5+ cross-reference stream (/Type /XRef) is located
    // via startxref and is never referenced by /Root or /Info. Exempt it ONLY when there is
    // no incremental /Prev chain and exactly one valid trailer XRef stream exists.
    if !doc.trailer.has(b"Prev") {
        let xref_indices: Vec<usize> = orphans
            .iter()
            .enumerate()
            .filter_map(|(idx, id)| is_trailer_xref_stream(doc, *id, *root_id).then_some(idx))
            .collect();
        if xref_indices.len() == 1 {
            orphans.remove(xref_indices[0]);
        }
    }

    orphans
}

/// Removes all indirect objects from `doc` that cannot be reached from `trailer.Root`
/// or `trailer.Info`, returning the removed `ObjectId`s.
pub fn prune_unreachable_objects(doc: &mut Document) -> Vec<ObjectId> {
    let orphaned = find_orphaned_object_ids(doc);
    for id in &orphaned {
        doc.objects.remove(id);
    }
    orphaned
}

#[cfg(test)]
mod tests {
    use super::*;
    use lopdf::{dictionary, Document, Object, Stream};
    use std::time::{SystemTime, UNIX_EPOCH};

    fn make_temp_dir(label: &str) -> std::path::PathBuf {
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let dir = std::env::temp_dir().join(format!("pdfusion_pdfval_test_{label}_{nonce}"));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn save_valid_one_page_pdf(path: &Path) {
        let mut doc = Document::with_version("1.5");
        let pages_id = doc.new_object_id();
        let stream_id = doc.add_object(Stream::new(dictionary! {}, b"BT ET".to_vec()));
        let page_id = doc.add_object(dictionary! {
            "Type" => "Page",
            "Parent" => pages_id,
            "MediaBox" => vec![0.into(), 0.into(), 612.into(), 792.into()],
            "Contents" => stream_id,
        });
        doc.objects.insert(
            pages_id,
            Object::Dictionary(dictionary! {
                "Type" => "Pages",
                "Kids" => vec![page_id.into()],
                "Count" => 1,
            }),
        );
        let catalog_id = doc.add_object(dictionary! {
            "Type" => "Catalog",
            "Pages" => pages_id,
        });
        doc.trailer.set("Root", catalog_id);
        doc.save(path).unwrap();
    }

    #[test]
    fn validates_generated_temp_and_final_pdf_outputs_while_enforcing_import_extension() {
        let dir = make_temp_dir("generated_temp");
        let temp_tmp = dir.join(".out.1.pdfusion.tmp");
        let temp_tmp_pdf = dir.join(".out.2.pdfusion.tmp.pdf");
        let final_pdf = dir.join("out.pdf");

        save_valid_one_page_pdf(&temp_tmp);
        save_valid_one_page_pdf(&temp_tmp_pdf);
        save_valid_one_page_pdf(&final_pdf);

        assert!(validate_merged_output_file(&temp_tmp, 1).is_ok());
        assert!(validate_merged_output_file(&temp_tmp_pdf, 1).is_ok());
        assert!(validate_merged_output_file(&final_pdf, 1).is_ok());

        // Page count mismatch and corrupt files still fail
        assert!(validate_merged_output_file(&temp_tmp_pdf, 2).is_err());

        // Strict import validation continues rejecting non-.pdf extensions
        assert!(load_validated_lopdf_document(&temp_tmp, None).is_err());
        assert!(load_validated_lopdf_document(&final_pdf, None).is_ok());

        let _ = std::fs::remove_dir_all(dir);
    }

    fn build_minimal_doc() -> (Document, ObjectId) {
        let mut doc = Document::with_version("1.5");
        let pages_id = doc.new_object_id();
        let stream_id = doc.add_object(Stream::new(dictionary! {}, b"BT ET".to_vec()));
        let page_id = doc.add_object(dictionary! {
            "Type" => "Page",
            "Parent" => pages_id,
            "MediaBox" => vec![0.into(), 0.into(), 612.into(), 792.into()],
            "Contents" => stream_id,
        });
        doc.objects.insert(
            pages_id,
            Object::Dictionary(dictionary! {
                "Type" => "Pages",
                "Kids" => vec![page_id.into()],
                "Count" => 1,
            }),
        );
        let catalog_id = doc.add_object(dictionary! {
            "Type" => "Catalog",
            "Pages" => pages_id,
        });
        doc.trailer.set("Root", catalog_id);
        (doc, catalog_id)
    }

    fn make_xref_stream(root_id: ObjectId, size: i64) -> Stream {
        Stream::new(
            dictionary! {
                "Type" => "XRef",
                "Size" => size,
                "W" => vec![1.into(), 2.into(), 1.into()],
                "Root" => root_id,
            },
            vec![0, 0, 0, 0],
        )
    }

    #[test]
    fn find_orphaned_object_ids_exempts_only_single_valid_trailer_xref_stream() {
        // 1. Clean doc + single valid trailer /Type /XRef stream (no /Prev) => no orphans
        let (mut doc, catalog_id) = build_minimal_doc();
        assert!(find_orphaned_object_ids(&doc).is_empty());
        let xref_id = doc.add_object(make_xref_stream(catalog_id, (doc.max_id + 2) as i64));
        assert!(find_orphaned_object_ids(&doc).is_empty());

        // 2. Real unreferenced object is still flagged alongside the valid /XRef stream
        let orphan_font_id = doc.add_object(dictionary! {
            "Type" => "Font",
            "Subtype" => "Type1",
            "BaseFont" => "Helvetica",
        });
        assert_eq!(find_orphaned_object_ids(&doc), vec![orphan_font_id]);
        doc.objects.remove(&orphan_font_id);

        // 3. Adding a second valid /Type /XRef stream flags both
        let second_xref_id = doc.add_object(make_xref_stream(catalog_id, (doc.max_id + 2) as i64));
        assert_eq!(find_orphaned_object_ids(&doc), vec![xref_id, second_xref_id]);
        doc.objects.remove(&second_xref_id);

        // 4. Setting /Prev on trailer disables the exemption
        doc.trailer.set("Prev", 123);
        assert_eq!(find_orphaned_object_ids(&doc), vec![xref_id]);
        doc.trailer.remove(b"Prev");

        // 5. Mismatched /Root inside /Type /XRef stream is flagged
        doc.objects.remove(&xref_id);
        let bad_root: ObjectId = (999, 0);
        let bad_xref_id = doc.add_object(make_xref_stream(bad_root, (doc.max_id + 2) as i64));
        assert_eq!(find_orphaned_object_ids(&doc), vec![bad_xref_id]);
        doc.objects.remove(&bad_xref_id);

        // 6. Unreferenced /Type /ObjStm stream is flagged
        let objstm_id = doc.add_object(Stream::new(
            dictionary! {
                "Type" => "ObjStm",
                "N" => 0,
                "First" => 0,
            },
            vec![],
        ));
        assert_eq!(find_orphaned_object_ids(&doc), vec![objstm_id]);
    }

    #[test]
    fn describe_pdf_object_reports_kind_type_and_subtype() {
        let (mut doc, catalog_id) = build_minimal_doc();
        let xref_id = doc.add_object(make_xref_stream(catalog_id, 10));
        let font_id = doc.add_object(dictionary! {
            "Type" => "Font",
            "Subtype" => "Type1",
        });
        let raw_stream_id = doc.add_object(Stream::new(dictionary! {}, b"x".to_vec()));
        let int_id = doc.add_object(Object::Integer(42));
        let missing_id: ObjectId = (999, 0);

        assert_eq!(
            describe_pdf_object(&doc, xref_id),
            format!("{} {} (Stream /Type=XRef)", xref_id.0, xref_id.1)
        );
        assert_eq!(
            describe_pdf_object(&doc, font_id),
            format!("{} {} (Dict /Type=Font /Subtype=Type1)", font_id.0, font_id.1)
        );
        assert_eq!(
            describe_pdf_object(&doc, raw_stream_id),
            format!("{} {} (Stream)", raw_stream_id.0, raw_stream_id.1)
        );
        assert_eq!(
            describe_pdf_object(&doc, int_id),
            format!("{} {} (Int 42)", int_id.0, int_id.1)
        );
        assert_eq!(
            describe_pdf_object(&doc, missing_id),
            format!("{} {} (Missing)", missing_id.0, missing_id.1)
        );
    }
}
