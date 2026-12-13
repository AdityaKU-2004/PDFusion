use std::path::Path;

use lopdf::{Document, Object};

use crate::models::metadata::{CustomPropertyInput, SanitizedOutputValidation};
use crate::services::attachment_inspection::inspect_attachments_from_doc;
use crate::services::encryption_inspection::resolve_dict;
use crate::services::metadata_service::{
    extract_catalog_xmp_xml, parse_xmp_properties_from_xml, STANDARD_METADATA_DEFS,
};
use crate::services::signature_inspection::decode_pdf_string;
use crate::utils::pdf_validation::resolve_inherited_attribute;
use crate::utils::validation::validate_pdf_path;

fn page_dimensions(doc: &Document, page_id: lopdf::ObjectId) -> Option<(f64, f64)> {
    let media_obj = resolve_inherited_attribute(doc, page_id, b"MediaBox")?;
    let arr = media_obj.as_array().ok()?;
    if arr.len() != 4 {
        return None;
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
        return None;
    }
    Some(((vals[2] - vals[0]).abs(), (vals[3] - vals[1]).abs()))
}

pub fn validate_sanitized_pdf_output(
    source_doc: &Document,
    sanitized_path: &Path,
    expected_cleared_keys: &[String],
    expected_present_fields: &[CustomPropertyInput],
    expect_xmp_removed: bool,
    expect_attachments_removed: bool,
) -> SanitizedOutputValidation {
    let expected_pages = source_doc.get_pages().len() as u32;
    let file_exists = sanitized_path.exists();
    if !file_exists {
        return SanitizedOutputValidation {
            valid: false,
            file_exists: false,
            non_empty: false,
            valid_header: false,
            structurally_readable: false,
            page_count_matches: false,
            dimensions_preserved: false,
            expected_pages,
            actual_pages: 0,
            file_size_bytes: 0,
            requested_fields_verified: false,
            removed_items_verified: false,
            remaining_metadata_count: 0,
            remaining_xmp_present: false,
            remaining_attachment_count: 0,
            warnings: vec![],
            message: "Output PDF file was not created on disk.".to_string(),
        };
    }

    let size_bytes = std::fs::metadata(sanitized_path).map(|m| m.len()).unwrap_or(0);
    if size_bytes == 0 {
        return SanitizedOutputValidation {
            valid: false,
            file_exists: true,
            non_empty: false,
            valid_header: false,
            structurally_readable: false,
            page_count_matches: false,
            dimensions_preserved: false,
            expected_pages,
            actual_pages: 0,
            file_size_bytes: 0,
            requested_fields_verified: false,
            removed_items_verified: false,
            remaining_metadata_count: 0,
            remaining_xmp_present: false,
            remaining_attachment_count: 0,
            warnings: vec![],
            message: "Output PDF file is empty (0 bytes).".to_string(),
        };
    }

    let precheck = validate_pdf_path(sanitized_path);
    if !precheck.valid {
        return SanitizedOutputValidation {
            valid: false,
            file_exists: true,
            non_empty: true,
            valid_header: false,
            structurally_readable: false,
            page_count_matches: false,
            dimensions_preserved: false,
            expected_pages,
            actual_pages: 0,
            file_size_bytes: size_bytes,
            requested_fields_verified: false,
            removed_items_verified: false,
            remaining_metadata_count: 0,
            remaining_xmp_present: false,
            remaining_attachment_count: 0,
            warnings: vec![],
            message: precheck
                .reason
                .unwrap_or_else(|| "Output file failed %PDF- header check.".to_string()),
        };
    }

    let out_doc = match Document::load(sanitized_path) {
        Ok(d) => d,
        Err(e) => {
            return SanitizedOutputValidation {
                valid: false,
                file_exists: true,
                non_empty: true,
                valid_header: true,
                structurally_readable: false,
                page_count_matches: false,
                dimensions_preserved: false,
                expected_pages,
                actual_pages: 0,
                file_size_bytes: size_bytes,
                requested_fields_verified: false,
                removed_items_verified: false,
                remaining_metadata_count: 0,
                remaining_xmp_present: false,
                remaining_attachment_count: 0,
                warnings: vec![],
                message: format!("Output PDF failed structural parsing: {e}"),
            };
        }
    };

    let src_pages = source_doc.get_pages();
    let out_pages = out_doc.get_pages();
    let actual_pages = out_pages.len() as u32;
    let page_count_matches = expected_pages == actual_pages;

    let mut dimensions_preserved = true;
    let mut warnings: Vec<String> = Vec::new();

    for (page_num, out_id) in &out_pages {
        let Some((ow, oh)) = page_dimensions(&out_doc, *out_id) else {
            dimensions_preserved = false;
            warnings.push(format!("Page {page_num} is missing a valid MediaBox."));
            break;
        };
        if let Some(src_id) = src_pages.get(page_num) {
            if let Some((sw, sh)) = page_dimensions(source_doc, *src_id) {
                if (ow - sw).abs() > 1.0 || (oh - sh).abs() > 1.0 {
                    dimensions_preserved = false;
                    warnings.push(format!(
                        "Page {page_num} dimensions changed unexpectedly ({ow:.1}x{oh:.1} vs {sw:.1}x{sh:.1})."
                    ));
                }
            }
        }
    }

    let info_dict = out_doc
        .trailer
        .get(b"Info")
        .ok()
        .and_then(|o| resolve_dict(&out_doc, o));

    let remaining_metadata_count = info_dict.map(|d| d.len() as u32).unwrap_or(0);

    let xmp_opt = extract_catalog_xmp_xml(&out_doc);
    let remaining_xmp_present = xmp_opt.is_some();
    let xmp_props = xmp_opt
        .map(|(xml, _)| parse_xmp_properties_from_xml(&xml))
        .unwrap_or_default();

    let attachments = inspect_attachments_from_doc(&out_doc);
    let remaining_attachment_count = attachments.attachment_count;

    let mut requested_fields_verified = true;
    for expected in expected_present_fields {
        if expected.value.trim().is_empty() {
            continue;
        }
        let actual = info_dict
            .and_then(|d| d.get(expected.key.as_bytes()).ok())
            .and_then(decode_pdf_string)
            .unwrap_or_default();
        if actual.trim() != expected.value.trim() {
            requested_fields_verified = false;
            warnings.push(format!(
                "Expected metadata field '{}' value did not match written PDF.",
                expected.key
            ));
        }
    }

    let mut removed_items_verified = true;
    for cleared_key in expected_cleared_keys {
        if let Some(dict) = info_dict {
            if dict.has(cleared_key.as_bytes()) {
                removed_items_verified = false;
                warnings.push(format!(
                    "Cleared metadata field '{}' is still present in Info dictionary.",
                    cleared_key
                ));
            }
        }
        // Also verify XMP does not carry cleared standard fields
        if STANDARD_METADATA_DEFS
            .iter()
            .any(|(k, _, _, _, _)| k == &cleared_key.as_str())
        {
            let target_xmp_prop = match cleared_key.as_str() {
                "Title" => Some(("dc", "title")),
                "Author" => Some(("dc", "creator")),
                "Subject" => Some(("dc", "description")),
                "Keywords" => Some(("pdf", "Keywords")),
                "Creator" => Some(("xmp", "CreatorTool")),
                "Producer" => Some(("pdf", "Producer")),
                "CreationDate" => Some(("xmp", "CreateDate")),
                "ModDate" => Some(("xmp", "ModifyDate")),
                _ => None,
            };
            if let Some((pfx, prop)) = target_xmp_prop {
                if xmp_props
                    .iter()
                    .any(|p| p.prefix == pfx && p.property == prop && !p.value.trim().is_empty())
                {
                    removed_items_verified = false;
                    warnings.push(format!(
                        "Cleared field '{cleared_key}' remained inside XMP packet ({pfx}:{prop})."
                    ));
                }
            }
        }
    }

    if expect_xmp_removed && remaining_xmp_present {
        removed_items_verified = false;
        warnings.push("Catalog XMP metadata stream was expected to be removed but is still present.".to_string());
    }

    if expect_attachments_removed && remaining_attachment_count > 0 {
        removed_items_verified = false;
        warnings.push(format!(
            "{remaining_attachment_count} attachment(s) remained after attachment removal."
        ));
    }

    let valid = page_count_matches
        && dimensions_preserved
        && requested_fields_verified
        && removed_items_verified;

    let message = if valid {
        format!("Verified {actual_pages} pages and metadata changes successfully.")
    } else if !warnings.is_empty() {
        warnings[0].clone()
    } else {
        "Post-export metadata validation failed.".to_string()
    };

    SanitizedOutputValidation {
        valid,
        file_exists: true,
        non_empty: true,
        valid_header: true,
        structurally_readable: true,
        page_count_matches,
        dimensions_preserved,
        expected_pages,
        actual_pages,
        file_size_bytes: size_bytes,
        requested_fields_verified,
        removed_items_verified,
        remaining_metadata_count,
        remaining_xmp_present,
        remaining_attachment_count,
        warnings,
        message,
    }
}
