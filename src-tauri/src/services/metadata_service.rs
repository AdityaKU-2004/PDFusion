use std::collections::BTreeMap;
use std::path::Path;

use lopdf::{Document, Object};

use crate::models::metadata::{
    MetadataConflict, MetadataFieldEntry, PdfMetadataInspection, XmpPropertyEntry,
};
use crate::services::encryption_inspection::{load_document_maybe_encrypted, resolve_dict};
use crate::services::signature_inspection::decode_pdf_string;
use crate::utils::file_utils::normalize_file_path;

pub const STANDARD_METADATA_DEFS: &[(&str, &str, bool, bool, bool)] = &[
    // (key, label, editable, removable, sensitive_hint)
    ("Title", "Title", true, true, false),
    ("Author", "Author", true, true, true),
    ("Subject", "Subject", true, true, false),
    ("Keywords", "Keywords", true, true, false),
    ("Creator", "Creator Application", true, true, true),
    ("Producer", "PDF Producer", true, true, true),
    ("CreationDate", "Creation Date", true, true, true),
    ("ModDate", "Modification Date", true, true, true),
    ("Trapped", "Trapped", false, true, false),
];

fn unescape_xml(raw: &str) -> String {
    raw.replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
}

fn strip_cdata_and_tags(raw: &str) -> String {
    let without_cdata = raw
        .replace("<![CDATA[", "")
        .replace("]]>", "");
    // Extract <rdf:li ...>...</rdf:li> entries if present
    let mut li_values: Vec<String> = Vec::new();
    let mut cursor = without_cdata.as_str();
    while let Some(start) = cursor.find("<rdf:li") {
        let after_start = &cursor[start..];
        if let Some(tag_end) = after_start.find('>') {
            let content_start = &after_start[tag_end + 1..];
            if let Some(close_idx) = content_start.find("</rdf:li>") {
                let val = content_start[..close_idx].trim();
                if !val.is_empty() {
                    li_values.push(unescape_xml(val));
                }
                cursor = &content_start[close_idx + 9..];
                continue;
            }
        }
        break;
    }

    if !li_values.is_empty() {
        return li_values.join(", ");
    }

    // Fallback: strip any remaining XML tags
    let mut out = String::with_capacity(without_cdata.len());
    let mut in_tag = false;
    for ch in without_cdata.chars() {
        if ch == '<' {
            in_tag = true;
        } else if ch == '>' {
            in_tag = false;
        } else if !in_tag {
            out.push(ch);
        }
    }
    unescape_xml(out.trim())
}

fn namespace_for_prefix(prefix: &str) -> &'static str {
    match prefix {
        "dc" => "http://purl.org/dc/elements/1.1/",
        "xmp" => "http://ns.adobe.com/xap/1.0/",
        "pdf" => "http://ns.adobe.com/pdf/1.3/",
        "xmpMM" => "http://ns.adobe.com/xap/1.0/mm/",
        "pdfaid" => "http://www.aiim.org/pdfa/ns/id/",
        "photoshop" => "http://ns.adobe.com/photoshop/1.0/",
        _ => "urn:xmp:embedded",
    }
}

fn is_known_xmp_prefix(prefix: &str) -> bool {
    matches!(
        prefix,
        "dc" | "xmp" | "pdf" | "xmpMM" | "pdfaid" | "photoshop" | "pdfx" | "xmpRights"
    )
}

pub fn parse_xmp_properties_from_xml(xml: &str) -> Vec<XmpPropertyEntry> {
    let mut entries: Vec<XmpPropertyEntry> = Vec::new();
    let mut seen: BTreeMap<String, usize> = BTreeMap::new();

    // 1. Parse attribute-style properties inside <rdf:Description ...>
    let mut desc_cursor = xml;
    while let Some(idx) = desc_cursor.find("<rdf:Description") {
        let rest = &desc_cursor[idx + 16..];
        let Some(end_idx) = rest.find('>') else {
            break;
        };
        let attrs_block = &rest[..end_idx];
        let mut attr_pos = 0;
        let bytes = attrs_block.as_bytes();
        while attr_pos < bytes.len() {
            while attr_pos < bytes.len() && bytes[attr_pos].is_ascii_whitespace() {
                attr_pos += 1;
            }
            let name_start = attr_pos;
            while attr_pos < bytes.len()
                && bytes[attr_pos] != b'='
                && !bytes[attr_pos].is_ascii_whitespace()
            {
                attr_pos += 1;
            }
            let attr_name = attrs_block[name_start..attr_pos].trim();
            while attr_pos < bytes.len() && bytes[attr_pos].is_ascii_whitespace() {
                attr_pos += 1;
            }
            if attr_pos >= bytes.len() || bytes[attr_pos] != b'=' {
                attr_pos += 1;
                continue;
            }
            attr_pos += 1; // skip '='
            while attr_pos < bytes.len() && bytes[attr_pos].is_ascii_whitespace() {
                attr_pos += 1;
            }
            if attr_pos >= bytes.len() {
                break;
            }
            let quote = bytes[attr_pos];
            if quote != b'"' && quote != b'\'' {
                attr_pos += 1;
                continue;
            }
            attr_pos += 1;
            let val_start = attr_pos;
            while attr_pos < bytes.len() && bytes[attr_pos] != quote {
                attr_pos += 1;
            }
            let raw_val = &attrs_block[val_start..attr_pos];
            if attr_pos < bytes.len() {
                attr_pos += 1;
            }

            if let Some((prefix, prop)) = attr_name.split_once(':') {
                if is_known_xmp_prefix(prefix) && prefix != "xmlns" {
                    let clean_val = unescape_xml(raw_val.trim());
                    if !clean_val.is_empty() {
                        let key = format!("{prefix}:{prop}");
                        if !seen.contains_key(&key) {
                            seen.insert(key, entries.len());
                            entries.push(XmpPropertyEntry {
                                namespace: namespace_for_prefix(prefix).to_string(),
                                prefix: prefix.to_string(),
                                property: prop.to_string(),
                                value: clean_val,
                                source: "XMP".to_string(),
                                editable: matches!(
                                    (prefix, prop),
                                    ("dc", "title" | "creator" | "description" | "subject")
                                        | ("xmp", "CreatorTool" | "CreateDate" | "ModifyDate")
                                        | ("pdf", "Producer" | "Keywords")
                                ),
                                removable: true,
                            });
                        }
                    }
                }
            }
        }
        desc_cursor = &rest[end_idx + 1..];
    }

    // 2. Parse element-style properties (<dc:title>...</dc:title>, <xmp:CreatorTool>...</xmp:CreatorTool>, etc.)
    let mut scan = xml;
    while let Some(lt) = scan.find('<') {
        let after_lt = &scan[lt + 1..];
        if after_lt.starts_with('/') || after_lt.starts_with('?') || after_lt.starts_with('!') {
            if let Some(gt) = after_lt.find('>') {
                scan = &after_lt[gt + 1..];
                continue;
            } else {
                break;
            }
        }
        let Some(gt) = after_lt.find('>') else {
            break;
        };
        let tag_header = &after_lt[..gt];
        let tag_name = tag_header
            .split_whitespace()
            .next()
            .unwrap_or("")
            .trim_end_matches('/');

        if tag_header.trim_end().ends_with('/') {
            scan = &after_lt[gt + 1..];
            continue;
        }

        if let Some((prefix, prop)) = tag_name.split_once(':') {
            if is_known_xmp_prefix(prefix) {
                let close_tag = format!("</{tag_name}>");
                let inner_start = &after_lt[gt + 1..];
                if let Some(close_idx) = inner_start.find(&close_tag) {
                    let raw_inner = &inner_start[..close_idx];
                    let val = strip_cdata_and_tags(raw_inner);
                    if !val.is_empty() {
                        let key = format!("{prefix}:{prop}");
                        if let Some(&existing_idx) = seen.get(&key) {
                            entries[existing_idx].value = val;
                        } else {
                            seen.insert(key, entries.len());
                            entries.push(XmpPropertyEntry {
                                namespace: namespace_for_prefix(prefix).to_string(),
                                prefix: prefix.to_string(),
                                property: prop.to_string(),
                                value: val,
                                source: "XMP".to_string(),
                                editable: matches!(
                                    (prefix, prop),
                                    ("dc", "title" | "creator" | "description" | "subject")
                                        | ("xmp", "CreatorTool" | "CreateDate" | "ModifyDate")
                                        | ("pdf", "Producer" | "Keywords")
                                ),
                                removable: true,
                            });
                        }
                    }
                    scan = &inner_start[close_idx + close_tag.len()..];
                    continue;
                }
            }
        }
        scan = &after_lt[gt + 1..];
    }

    entries
}

pub fn extract_catalog_xmp_xml(doc: &Document) -> Option<(String, u64)> {
    let catalog_id = doc.trailer.get(b"Root").ok()?.as_reference().ok()?;
    let catalog = doc.get_dictionary(catalog_id).ok()?;
    let meta_id = catalog.get(b"Metadata").ok()?.as_reference().ok()?;
    let stream = doc.get_object(meta_id).ok()?.as_stream().ok()?;
    let bytes = stream
        .decompressed_content()
        .unwrap_or_else(|_| stream.content.clone());
    let len = bytes.len() as u64;
    Some((String::from_utf8_lossy(&bytes).into_owned(), len))
}

pub fn count_object_metadata_streams(doc: &Document) -> u32 {
    let catalog_meta_id = doc
        .trailer
        .get(b"Root")
        .ok()
        .and_then(|o| o.as_reference().ok())
        .and_then(|cid| doc.get_dictionary(cid).ok())
        .and_then(|c| c.get(b"Metadata").ok())
        .and_then(|o| o.as_reference().ok());

    let mut count = 0u32;
    for (&obj_id, obj) in &doc.objects {
        if Some(obj_id) == catalog_meta_id {
            continue;
        }
        match obj {
            Object::Stream(stream) => {
                let is_meta_subtype = stream
                    .dict
                    .get(b"Subtype")
                    .and_then(|o| o.as_name_str())
                    .map(|s| s == "XML")
                    .unwrap_or(false);
                let is_meta_type = stream
                    .dict
                    .get(b"Type")
                    .and_then(|o| o.as_name_str())
                    .map(|s| s == "Metadata")
                    .unwrap_or(false);
                if (is_meta_type && is_meta_subtype) || stream.dict.has(b"Metadata") {
                    count += 1;
                }
            }
            Object::Dictionary(dict) => {
                if dict.has(b"Metadata") {
                    count += 1;
                }
            }
            _ => {}
        }
    }
    count
}

fn find_xmp_value_for_standard_key(
    key: &str,
    xmp_props: &[XmpPropertyEntry],
) -> Option<String> {
    let target = match key {
        "Title" => vec![("dc", "title")],
        "Author" => vec![("dc", "creator")],
        "Subject" => vec![("dc", "description")],
        "Keywords" => vec![("pdf", "Keywords"), ("dc", "subject")],
        "Creator" => vec![("xmp", "CreatorTool")],
        "Producer" => vec![("pdf", "Producer")],
        "CreationDate" => vec![("xmp", "CreateDate")],
        "ModDate" => vec![("xmp", "ModifyDate")],
        _ => vec![],
    };

    for (pfx, prop) in target {
        if let Some(entry) = xmp_props
            .iter()
            .find(|e| e.prefix == pfx && e.property == prop)
        {
            if !entry.value.trim().is_empty() {
                return Some(entry.value.clone());
            }
        }
    }
    None
}

fn normalize_for_conflict_compare(key: &str, val: &str) -> String {
    let trimmed = val.trim();
    if key == "CreationDate" || key == "ModDate" {
        // Normalize D:YYYYMMDDHHmmSS... and ISO YYYY-MM-DDTHH:mm:ss... to digits prefix YYYYMMDDHHmmSS
        let digits: String = trimmed.chars().filter(|c| c.is_ascii_digit()).collect();
        if digits.len() >= 8 {
            return digits[..digits.len().min(14)].to_string();
        }
    }
    trimmed.to_string()
}

pub fn inspect_metadata_from_doc(
    doc: &Document,
    file_path: &Path,
    file_size_bytes: u64,
    encrypted: bool,
    unlocked: bool,
) -> PdfMetadataInspection {
    let file_name = file_path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("document.pdf")
        .to_string();

    let info_dict = doc
        .trailer
        .get(b"Info")
        .ok()
        .and_then(|obj| resolve_dict(doc, obj));

    let has_info_dictionary = info_dict.is_some();
    let xmp_opt = if unlocked { extract_catalog_xmp_xml(doc) } else { None };
    let (has_xmp_metadata, xmp_bytes_count, xmp_properties) = match xmp_opt {
        Some((xml, bytes)) => (true, bytes, parse_xmp_properties_from_xml(&xml)),
        None => (false, 0, Vec::new()),
    };

    let mut standard_fields: Vec<MetadataFieldEntry> = Vec::new();
    let mut conflicts: Vec<MetadataConflict> = Vec::new();
    let mut standard_key_set = std::collections::HashSet::new();

    for &(key, label, editable, removable, sensitive_hint) in STANDARD_METADATA_DEFS {
        standard_key_set.insert(key.to_string());
        let info_value = if unlocked {
            info_dict
                .and_then(|d| d.get(key.as_bytes()).ok())
                .and_then(decode_pdf_string)
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
        } else {
            None
        };

        let xmp_value = if unlocked {
            find_xmp_value_for_standard_key(key, &xmp_properties)
        } else {
            None
        };

        let (has_conflict, conflict_detail) = match (&info_value, &xmp_value) {
            (Some(iv), Some(xv))
                if normalize_for_conflict_compare(key, iv)
                    != normalize_for_conflict_compare(key, xv) =>
            {
                let msg = format!(
                    "{label} differs between Info Dictionary (\"{iv}\") and XMP stream (\"{xv}\")."
                );
                conflicts.push(MetadataConflict {
                    field: label.to_string(),
                    info_value: iv.clone(),
                    xmp_value: xv.clone(),
                    message: msg.clone(),
                });
                (true, Some(msg))
            }
            _ => (false, None),
        };

        let source = match (&info_value, &xmp_value) {
            (Some(_), Some(_)) => "Info Dictionary + XMP",
            (Some(_), None) => "Info Dictionary",
            (None, Some(_)) => "XMP",
            (None, None) => "Info Dictionary",
        };

        let display_value = info_value.clone().or_else(|| xmp_value.clone());

        standard_fields.push(MetadataFieldEntry {
            key: key.to_string(),
            label: label.to_string(),
            info_value,
            xmp_value,
            display_value,
            source: source.to_string(),
            editable,
            removable,
            has_conflict,
            conflict_detail,
            sensitive_hint,
        });
    }

    let mut custom_fields: Vec<MetadataFieldEntry> = Vec::new();
    if unlocked {
        if let Some(dict) = info_dict {
            for (raw_key, obj) in dict.iter() {
                let key_str = String::from_utf8_lossy(raw_key).into_owned();
                if standard_key_set.contains(&key_str) {
                    continue;
                }
                let val_str = decode_pdf_string(obj).unwrap_or_else(|| format!("{obj:?}"));
                custom_fields.push(MetadataFieldEntry {
                    key: key_str.clone(),
                    label: key_str,
                    info_value: Some(val_str.clone()),
                    xmp_value: None,
                    display_value: Some(val_str),
                    source: "Custom Info".to_string(),
                    editable: true,
                    removable: true,
                    has_conflict: false,
                    conflict_detail: None,
                    sensitive_hint: true,
                });
            }
        }
    }

    let additional_metadata_stream_count = if unlocked {
        count_object_metadata_streams(doc)
    } else {
        0
    };

    let incremental_updates_detected = doc.trailer.has(b"Prev");
    let document_id_present = doc.trailer.has(b"ID");

    let mut warnings: Vec<String> = Vec::new();
    if encrypted && !unlocked {
        warnings.push(
            "PDF is password-protected; unlock it to read Info Dictionary, custom keys, and XMP streams."
                .to_string(),
        );
    }
    if !conflicts.is_empty() {
        warnings.push(format!(
            "{} metadata field(s) contain conflicting values between Info Dictionary and XMP.",
            conflicts.len()
        ));
    }
    if incremental_updates_detected {
        warnings.push(
            "Trailer contains /Prev incremental update pointer; full sanitization writes a clean non-incremental file."
                .to_string(),
        );
    }
    if additional_metadata_stream_count > 0 {
        warnings.push(format!(
            "Detected {additional_metadata_stream_count} object-level /Metadata reference(s) outside the catalog."
        ));
    }

    PdfMetadataInspection {
        file_path: normalize_file_path(file_path),
        file_name,
        file_size_bytes,
        page_count: doc.get_pages().len() as u32,
        pdf_version: Some(doc.version.clone()),
        encrypted,
        unlocked,
        has_info_dictionary,
        has_xmp_metadata,
        xmp_bytes_count,
        additional_metadata_stream_count,
        incremental_updates_detected,
        document_id_present,
        standard_fields,
        custom_fields,
        xmp_properties,
        conflicts,
        warnings,
    }
}

pub fn get_pdf_metadata(
    path: &Path,
    password: Option<&str>,
) -> Result<PdfMetadataInspection, String> {
    let size_bytes = std::fs::metadata(path).map(|m| m.len()).unwrap_or(0);
    let (doc, encrypted, unlocked, _) = load_document_maybe_encrypted(path, password)?;
    Ok(inspect_metadata_from_doc(
        &doc,
        path,
        size_bytes,
        encrypted,
        unlocked,
    ))
}

pub fn get_pdf_xmp_metadata(
    path: &Path,
    password: Option<&str>,
) -> Result<Vec<XmpPropertyEntry>, String> {
    let (doc, encrypted, unlocked, _) = load_document_maybe_encrypted(path, password)?;
    if encrypted && !unlocked {
        return Err("PDF is password-protected. Unlock it before inspecting XMP metadata.".to_string());
    }
    Ok(extract_catalog_xmp_xml(&doc)
        .map(|(xml, _)| parse_xmp_properties_from_xml(&xml))
        .unwrap_or_default())
}
