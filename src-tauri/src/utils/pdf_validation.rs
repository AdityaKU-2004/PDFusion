use std::path::Path;

use lopdf::{Dictionary, Document, Object, ObjectId};

use crate::models::merge::OutputValidationReport;
use crate::utils::validation::validate_pdf_path;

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

    if !parent.exists() {
        return Err(format!(
            "Output directory does not exist: {}",
            parent.to_string_lossy()
        ));
    }

    let parent_meta = std::fs::metadata(parent)
        .map_err(|e| format!("Cannot inspect output directory: {e}"))?;
    if !parent_meta.is_dir() {
        return Err("Output parent path is not a directory.".to_string());
    }
    if parent_meta.permissions().readonly() {
        return Err("Permission denied: output directory is read-only.".to_string());
    }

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
                "PDF '{}' is password-protected. Unlock it before merging.",
                precheck.file_name
            ));
        }
    }

    Ok(doc)
}

fn extract_box_dimensions(dict: &Dictionary, key: &[u8]) -> Option<[f64; 4]> {
    let obj = dict.get(key).ok()?;
    let arr = obj.as_array().ok()?;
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

    let precheck = validate_pdf_path(output_path);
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
            "Page count mismatch after merge: expected {expected_pages}, found {actual_pages}."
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
        let box_coords = extract_box_dimensions(&temp_dict, b"MediaBox")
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
