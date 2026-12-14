use std::path::Path;

use lopdf::{Document, Object, ObjectId};

use crate::models::workspace::{WorkspaceBackendPageInfo, WorkspaceDocumentInfoResponse};
use crate::utils::pdf_validation::{
    extract_effective_page_rotation, load_validated_lopdf_document, resolve_inherited_attribute,
};
use crate::utils::validation::validate_pdf_path;

fn parse_rect_dimensions(obj: Option<Object>) -> Option<(f64, f64)> {
    let arr = match obj? {
        Object::Array(items) => items,
        _ => return None,
    };
    if arr.len() != 4 {
        return None;
    }

    let mut coords = [0.0f64; 4];
    for (idx, item) in arr.iter().enumerate() {
        coords[idx] = match item {
            Object::Integer(v) => *v as f64,
            Object::Real(v) => *v as f64,
            _ => return None,
        };
    }

    let width = (coords[2] - coords[0]).abs();
    let height = (coords[3] - coords[1]).abs();
    if width > 0.0 && height > 0.0 {
        Some((width, height))
    } else {
        None
    }
}

fn resolve_page_dimensions(doc: &Document, page_id: ObjectId) -> (f64, f64) {
    if let Some(dims) = parse_rect_dimensions(resolve_inherited_attribute(doc, page_id, b"CropBox"))
    {
        return dims;
    }
    if let Some(dims) =
        parse_rect_dimensions(resolve_inherited_attribute(doc, page_id, b"MediaBox"))
    {
        return dims;
    }
    (612.0, 792.0)
}

pub fn inspect_workspace_document(
    path: &Path,
    password: Option<&str>,
) -> Result<WorkspaceDocumentInfoResponse, String> {
    if path.to_string_lossy().contains('\0') {
        return Err("Invalid file path containing null bytes.".to_string());
    }

    let precheck = validate_pdf_path(path);
    if !precheck.valid {
        return Err(precheck
            .reason
            .unwrap_or_else(|| "Invalid PDF file.".to_string()));
    }

    let raw_doc = Document::load(path)
        .map_err(|err| format!("Failed to parse PDF '{}': {}", precheck.file_name, err))?;
    let encrypted = raw_doc.is_encrypted();

    let doc = if encrypted {
        load_validated_lopdf_document(path, password)?
    } else {
        raw_doc
    };

    let pages_map = doc.get_pages();
    let page_count = pages_map.len() as u32;
    let mut pages = Vec::with_capacity(pages_map.len());

    for (page_number, page_id) in pages_map {
        let (width_pt, height_pt) = resolve_page_dimensions(&doc, page_id);
        let rotation = extract_effective_page_rotation(&doc, page_id);
        pages.push(WorkspaceBackendPageInfo {
            page_number,
            width_pt,
            height_pt,
            rotation,
        });
    }

    Ok(WorkspaceDocumentInfoResponse {
        file_path: path.to_string_lossy().to_string(),
        file_name: precheck.file_name,
        size_bytes: precheck.size_bytes,
        page_count,
        pages,
        encrypted,
    })
}

pub fn extract_workspace_page_references(
    path: &Path,
    password: Option<&str>,
) -> Result<Vec<WorkspaceBackendPageInfo>, String> {
    let info = inspect_workspace_document(path, password)?;
    Ok(info.pages)
}
