use std::collections::HashSet;
use std::path::Path;

use lopdf::{Dictionary, Document, Object, ObjectId};

use crate::models::metadata::{AttachmentInfo, AttachmentsInspectionReport};
use crate::services::encryption_inspection::{load_document_maybe_encrypted, resolve_dict};
use crate::services::signature_inspection::decode_pdf_string;

fn extract_filespec_info(
    doc: &Document,
    fs_obj: &Object,
    default_name: Option<String>,
    source_location: &str,
    page_number: Option<u32>,
    id_prefix: &str,
) -> Option<AttachmentInfo> {
    let obj_id_part = match fs_obj {
        Object::Reference(id) => format!("{}_{}", id.0, id.1),
        _ => format!("{}_{}", id_prefix, default_name.as_deref().unwrap_or("item")),
    };

    let dict = resolve_dict(doc, fs_obj)?;
    let name = dict
        .get(b"UF")
        .ok()
        .and_then(decode_pdf_string)
        .or_else(|| dict.get(b"F").ok().and_then(decode_pdf_string))
        .or(default_name)
        .unwrap_or_else(|| "Embedded_File".to_string());

    let description = dict.get(b"Desc").ok().and_then(decode_pdf_string);

    let ef_dict = dict
        .get(b"EF")
        .ok()
        .and_then(|o| resolve_dict(doc, o));

    let ef_stream_obj = ef_dict.and_then(|ef| {
        ef.get(b"UF")
            .ok()
            .or_else(|| ef.get(b"F").ok())
            .or_else(|| ef.iter().next().map(|(_, v)| v))
    });

    let (size_bytes, mime_type) = match ef_stream_obj {
        Some(Object::Reference(stream_id)) => {
            if let Ok(Object::Stream(stream)) = doc.get_object(*stream_id) {
                let params_size = stream
                    .dict
                    .get(b"Params")
                    .ok()
                    .and_then(|o| resolve_dict(doc, o))
                    .and_then(|p| p.get(b"Size").ok())
                    .and_then(|o| o.as_i64().ok())
                    .filter(|&v| v >= 0)
                    .map(|v| v as u64)
                    .or_else(|| {
                        stream
                            .decompressed_content()
                            .ok()
                            .map(|b| b.len() as u64)
                            .or(Some(stream.content.len() as u64))
                    });
                let subtype = stream
                    .dict
                    .get(b"Subtype")
                    .ok()
                    .and_then(decode_pdf_string)
                    .map(|s| s.replace("#2F", "/"));
                (params_size, subtype)
            } else {
                (None, None)
            }
        }
        Some(Object::Stream(stream)) => {
            let subtype = stream
                .dict
                .get(b"Subtype")
                .ok()
                .and_then(decode_pdf_string)
                .map(|s| s.replace("#2F", "/"));
            (Some(stream.content.len() as u64), subtype)
        }
        _ => (None, None),
    };

    Some(AttachmentInfo {
        id: format!("{source_location}:{obj_id_part}"),
        name,
        size_bytes,
        mime_type,
        source_location: source_location.to_string(),
        page_number,
        description,
    })
}

fn collect_nametree_filespecs(
    doc: &Document,
    node_dict: &Dictionary,
    visited: &mut HashSet<ObjectId>,
    out: &mut Vec<AttachmentInfo>,
) {
    if let Ok(Object::Array(names_arr)) = node_dict.get(b"Names") {
        let mut idx = 0;
        while idx + 1 < names_arr.len() {
            let label = decode_pdf_string(&names_arr[idx]);
            let value = &names_arr[idx + 1];
            if let Some(info) =
                extract_filespec_info(doc, value, label, "EmbeddedFiles", None, "ef")
            {
                out.push(info);
            }
            idx += 2;
        }
    }

    if let Ok(Object::Array(kids)) = node_dict.get(b"Kids") {
        for kid in kids {
            if let Object::Reference(kid_id) = kid {
                if !visited.insert(*kid_id) {
                    continue;
                }
                if let Ok(kid_dict) = doc.get_dictionary(*kid_id) {
                    collect_nametree_filespecs(doc, kid_dict, visited, out);
                }
            }
        }
    }
}

pub fn inspect_attachments_from_doc(doc: &Document) -> AttachmentsInspectionReport {
    let mut attachments: Vec<AttachmentInfo> = Vec::new();
    let mut seen_ids: HashSet<String> = HashSet::new();

    if let Ok(catalog_id) = doc.trailer.get(b"Root").and_then(|o| o.as_reference()) {
        if let Ok(catalog) = doc.get_dictionary(catalog_id) {
            if let Some(names_dict) = catalog.get(b"Names").ok().and_then(|o| resolve_dict(doc, o)) {
                if let Some(ef_tree) = names_dict
                    .get(b"EmbeddedFiles")
                    .ok()
                    .and_then(|o| resolve_dict(doc, o))
                {
                    let mut visited = HashSet::new();
                    let mut list = Vec::new();
                    collect_nametree_filespecs(doc, ef_tree, &mut visited, &mut list);
                    for item in list {
                        if seen_ids.insert(item.id.clone()) {
                            attachments.push(item);
                        }
                    }
                }
            }

            if let Ok(Object::Array(af_arr)) = catalog.get(b"AF") {
                for (i, item) in af_arr.iter().enumerate() {
                    if let Some(info) = extract_filespec_info(
                        doc,
                        item,
                        None,
                        "AssociatedFiles",
                        None,
                        &format!("af_{i}"),
                    ) {
                        if seen_ids.insert(info.id.clone()) {
                            attachments.push(info);
                        }
                    }
                }
            }
        }
    }

    // Check FileAttachment annotations across pages
    for (page_num, page_id) in doc.get_pages() {
        if let Ok(page_dict) = doc.get_dictionary(page_id) {
            if let Ok(annots_obj) = page_dict.get(b"Annots") {
                let items = match annots_obj {
                    Object::Array(arr) => Some(arr.clone()),
                    Object::Reference(id) => doc
                        .get_object(*id)
                        .and_then(|o| o.as_array())
                        .ok()
                        .cloned(),
                    _ => None,
                };
                if let Some(arr) = items {
                    for (idx, item) in arr.iter().enumerate() {
                        let Some(annot_dict) = resolve_dict(doc, item) else {
                            continue;
                        };
                        let is_file_attachment = annot_dict
                            .get(b"Subtype")
                            .and_then(|o| o.as_name_str())
                            .map(|s| s == "FileAttachment")
                            .unwrap_or(false);
                        if !is_file_attachment {
                            continue;
                        }
                        if let Ok(fs_obj) = annot_dict.get(b"FS") {
                            let label = annot_dict.get(b"T").ok().and_then(decode_pdf_string);
                            if let Some(info) = extract_filespec_info(
                                doc,
                                fs_obj,
                                label,
                                "FileAttachmentAnnotation",
                                Some(page_num),
                                &format!("p{page_num}_{idx}"),
                            ) {
                                if seen_ids.insert(info.id.clone()) {
                                    attachments.push(info);
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    let count = attachments.len() as u32;
    AttachmentsInspectionReport {
        has_attachments: count > 0,
        attachment_count: count,
        attachments,
    }
}

pub fn inspect_pdf_attachments(
    path: &Path,
    password: Option<&str>,
) -> Result<AttachmentsInspectionReport, String> {
    let (doc, encrypted, unlocked, _) = load_document_maybe_encrypted(path, password)?;
    if encrypted && !unlocked {
        return Err("PDF is password-protected. Unlock it before inspecting attachments.".to_string());
    }
    Ok(inspect_attachments_from_doc(&doc))
}
