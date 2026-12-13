use std::collections::HashSet;

use lopdf::{Document, Object, ObjectId};

use crate::models::metadata::{
    MetadataRemovalMode, MetadataRemovalOptions, MetadataRemovalPreview, MetadataRemovalPreviewItem,
};
use crate::services::attachment_inspection::inspect_attachments_from_doc;
use crate::services::encryption_inspection::resolve_dict;
use crate::services::metadata_service::{
    count_object_metadata_streams, extract_catalog_xmp_xml, STANDARD_METADATA_DEFS,
};
use crate::services::signature_inspection::{decode_pdf_string, inspect_signatures_from_doc};

fn standard_key_set() -> HashSet<&'static str> {
    STANDARD_METADATA_DEFS
        .iter()
        .map(|(k, _, _, _, _)| *k)
        .collect()
}

pub fn build_removal_preview(
    doc: &Document,
    file_size_bytes: u64,
    options: &MetadataRemovalOptions,
) -> MetadataRemovalPreview {
    let mut items: Vec<MetadataRemovalPreviewItem> = Vec::new();
    let mut warnings: Vec<String> = Vec::new();

    let info_dict = doc
        .trailer
        .get(b"Info")
        .ok()
        .and_then(|o| resolve_dict(doc, o));

    let std_keys = standard_key_set();

    // 1. Standard Info fields
    if let Some(dict) = info_dict {
        let mut present_std: Vec<String> = Vec::new();
        for key in &options.selected_standard_keys {
            if dict.has(key.as_bytes()) {
                present_std.push(key.clone());
            }
        }
        if !present_std.is_empty() {
            items.push(MetadataRemovalPreviewItem {
                category: "standard_info".to_string(),
                label: "Standard Info Dictionary Properties".to_string(),
                count: present_std.len() as u32,
                details: present_std.join(", "),
                destructive: false,
            });
        }

        if options.remove_custom_info_fields {
            let custom_keys: Vec<String> = dict
                .iter()
                .map(|(k, _)| String::from_utf8_lossy(k).into_owned())
                .filter(|k| !std_keys.contains(k.as_str()))
                .collect();
            if !custom_keys.is_empty() {
                items.push(MetadataRemovalPreviewItem {
                    category: "custom_info".to_string(),
                    label: "Custom Info Properties".to_string(),
                    count: custom_keys.len() as u32,
                    details: custom_keys.join(", "),
                    destructive: false,
                });
            }
        }
    }

    // 2. XMP packet
    if options.remove_xmp_metadata {
        if let Some((_, bytes)) = extract_catalog_xmp_xml(doc) {
            items.push(MetadataRemovalPreviewItem {
                category: "xmp_packet".to_string(),
                label: "Embedded XMP XML Metadata Stream".to_string(),
                count: 1,
                details: format!("Catalog /Metadata stream ({bytes} bytes)"),
                destructive: false,
            });
        }
    }

    // 3. Object-level metadata streams
    if options.remove_object_metadata_streams {
        let obj_meta_count = count_object_metadata_streams(doc);
        if obj_meta_count > 0 {
            items.push(MetadataRemovalPreviewItem {
                category: "object_metadata".to_string(),
                label: "Object-Level Metadata Streams".to_string(),
                count: obj_meta_count,
                details: format!("{obj_meta_count} embedded XML /Metadata reference(s)"),
                destructive: false,
            });
        }
    }

    // 4. Attachments
    let attachments = inspect_attachments_from_doc(doc);
    if options.remove_embedded_attachments && attachments.attachment_count > 0 {
        let selected_count = if options.selected_attachment_ids.is_empty() {
            attachments.attachment_count
        } else {
            attachments
                .attachments
                .iter()
                .filter(|a| options.selected_attachment_ids.contains(&a.id))
                .count() as u32
        };
        if selected_count > 0 {
            items.push(MetadataRemovalPreviewItem {
                category: "attachments".to_string(),
                label: "Embedded Files & Attachments".to_string(),
                count: selected_count,
                details: format!("{selected_count} embedded file(s) selected for removal"),
                destructive: true,
            });
        }
    }

    // 5. Annotations & Form fields & Outlines & PieceInfo & Document ID
    let mut annot_count = 0u32;
    for (_, pid) in doc.get_pages() {
        if let Ok(pd) = doc.get_dictionary(pid) {
            if let Ok(ann) = pd.get(b"Annots") {
                let c = match ann {
                    Object::Array(a) => a.len() as u32,
                    Object::Reference(id) => doc
                        .get_object(*id)
                        .and_then(|o| o.as_array())
                        .map(|a| a.len() as u32)
                        .unwrap_or(1),
                    _ => 0,
                };
                annot_count = annot_count.saturating_add(c);
            }
        }
    }

    if options.remove_annotations && annot_count > 0 {
        items.push(MetadataRemovalPreviewItem {
            category: "annotations".to_string(),
            label: "Page Annotations & Links".to_string(),
            count: annot_count,
            details: "Removes comments, highlights, links, and annotation widgets".to_string(),
            destructive: true,
        });
        warnings.push(
            "Removing annotations will delete comments, highlights, and interactive links on pages."
                .to_string(),
        );
    }

    let catalog = doc
        .trailer
        .get(b"Root")
        .ok()
        .and_then(|o| o.as_reference().ok())
        .and_then(|cid| doc.get_dictionary(cid).ok());

    if options.remove_form_fields {
        if let Some(cat) = catalog {
            if cat.has(b"AcroForm") {
                items.push(MetadataRemovalPreviewItem {
                    category: "acroform".to_string(),
                    label: "Interactive AcroForm Fields".to_string(),
                    count: 1,
                    details: "Removes Catalog /AcroForm dictionary and interactive fields".to_string(),
                    destructive: true,
                });
                warnings.push(
                    "Removing AcroForm fields removes interactive form entries and field values."
                        .to_string(),
                );
            }
        }
    }

    if options.remove_outlines {
        if let Some(cat) = catalog {
            if cat.has(b"Outlines") {
                items.push(MetadataRemovalPreviewItem {
                    category: "outlines".to_string(),
                    label: "Document Bookmarks / Outlines".to_string(),
                    count: 1,
                    details: "Removes Catalog /Outlines table of contents tree".to_string(),
                    destructive: false,
                });
            }
        }
    }

    if options.remove_piece_info {
        let mut piece_count = 0u32;
        for (_, obj) in &doc.objects {
            if let Object::Dictionary(d) = obj {
                if d.has(b"PieceInfo") {
                    piece_count += 1;
                }
            }
        }
        if piece_count > 0 {
            items.push(MetadataRemovalPreviewItem {
                category: "piece_info".to_string(),
                label: "Application Private Data (/PieceInfo)".to_string(),
                count: piece_count,
                details: "Removes editor-specific private metadata dictionaries".to_string(),
                destructive: false,
            });
        }
    }

    if options.remove_document_ids && doc.trailer.has(b"ID") {
        items.push(MetadataRemovalPreviewItem {
            category: "document_id".to_string(),
            label: "PDF Trailer /ID Fingerprint".to_string(),
            count: 1,
            details: "Clears trailer /ID array and /Prev incremental update pointers".to_string(),
            destructive: false,
        });
    }

    let sigs = inspect_signatures_from_doc(doc, file_size_bytes);
    if sigs.has_signatures {
        warnings.push(
            "This document contains digital signatures. Exporting a modified or sanitized copy will invalidate existing signatures."
                .to_string(),
        );
    }

    warnings.push(
        "Metadata removal cleans document properties and hidden metadata streams only; visible page text or images must be redacted in Redact PDF."
            .to_string(),
    );

    let total_items_to_remove = items.iter().map(|i| i.count).sum();

    let mut preserved_summary = vec![
        format!("All {} page(s) and visible page content streams", doc.get_pages().len()),
        "Embedded fonts, vector artwork, and page dimensions".to_string(),
    ];
    if !options.remove_annotations {
        preserved_summary.push("Page annotations and clickable links".to_string());
    }
    if !options.remove_outlines {
        preserved_summary.push("Document bookmarks / outlines".to_string());
    }

    MetadataRemovalPreview {
        total_items_to_remove,
        items,
        preserved_summary,
        warnings,
        requires_signature_confirmation: sigs.has_signatures,
    }
}

fn should_strip_attachment(
    target_id: &str,
    remove_all: bool,
    selected_ids: &HashSet<String>,
) -> bool {
    remove_all || selected_ids.contains(target_id)
}

fn filter_nametree_embedded_files(
    doc: &mut Document,
    node_id: ObjectId,
    remove_all: bool,
    selected_ids: &HashSet<String>,
    removed_count: &mut u32,
) -> bool {
    let Ok(mut dict) = doc.get_dictionary(node_id).cloned() else {
        return true;
    };

    if let Ok(Object::Array(names_arr)) = dict.get(b"Names").cloned() {
        let mut kept: Vec<Object> = Vec::new();
        let mut idx = 0;
        while idx + 1 < names_arr.len() {
            let key_obj = names_arr[idx].clone();
            let val_obj = names_arr[idx + 1].clone();
            let id_str = match &val_obj {
                Object::Reference(id) => format!("EmbeddedFiles:{}_{}", id.0, id.1),
                _ => {
                    let lbl = decode_pdf_string(&key_obj).unwrap_or_else(|| "item".to_string());
                    format!("EmbeddedFiles:ef_{lbl}")
                }
            };
            if should_strip_attachment(&id_str, remove_all, selected_ids) {
                *removed_count += 1;
            } else {
                kept.push(key_obj);
                kept.push(val_obj);
            }
            idx += 2;
        }
        if kept.is_empty() {
            dict.remove(b"Names");
        } else {
            dict.set("Names", Object::Array(kept));
        }
    }

    if let Ok(Object::Array(kids)) = dict.get(b"Kids").cloned() {
        let mut kept_kids: Vec<Object> = Vec::new();
        for kid in kids {
            if let Object::Reference(kid_id) = kid {
                let keep_kid = filter_nametree_embedded_files(
                    doc,
                    kid_id,
                    remove_all,
                    selected_ids,
                    removed_count,
                );
                if keep_kid {
                    kept_kids.push(Object::Reference(kid_id));
                }
            }
        }
        if kept_kids.is_empty() {
            dict.remove(b"Kids");
        } else {
            dict.set("Kids", Object::Array(kept_kids));
        }
    }

    let is_empty = !dict.has(b"Names") && !dict.has(b"Kids");
    doc.objects.insert(node_id, Object::Dictionary(dict));
    !is_empty
}

pub fn apply_metadata_removal(
    doc: &mut Document,
    options: &MetadataRemovalOptions,
) -> Vec<String> {
    let mut removed_summary: Vec<String> = Vec::new();
    let std_keys = standard_key_set();

    // 1. Info Dictionary removal
    let info_id_opt = doc
        .trailer
        .get(b"Info")
        .ok()
        .and_then(|o| o.as_reference().ok());

    if let Some(mut info_dict) = doc
        .trailer
        .get(b"Info")
        .ok()
        .and_then(|o| resolve_dict(doc, o).cloned())
    {
        let mut removed_std_count = 0u32;
        for key in &options.selected_standard_keys {
            if info_dict.remove(key.as_bytes()).is_some() {
                removed_std_count += 1;
            }
        }
        if removed_std_count > 0 {
            removed_summary.push(format!("{removed_std_count} Info field(s)"));
        }

        if options.remove_custom_info_fields {
            let custom_keys: Vec<Vec<u8>> = info_dict
                .iter()
                .map(|(k, _)| k.clone())
                .filter(|k| {
                    let s = String::from_utf8_lossy(k);
                    !std_keys.contains(s.as_ref())
                })
                .collect();
            let custom_count = custom_keys.len() as u32;
            for ck in custom_keys {
                info_dict.remove(&ck);
            }
            if custom_count > 0 {
                removed_summary.push(format!("{custom_count} Custom Info key(s)"));
            }
        }

        if info_dict.is_empty() {
            doc.trailer.remove(b"Info");
            if let Some(iid) = info_id_opt {
                doc.objects.remove(&iid);
            }
        } else if let Some(iid) = info_id_opt {
            doc.objects.insert(iid, Object::Dictionary(info_dict));
        } else {
            doc.trailer.set("Info", Object::Dictionary(info_dict));
        }
    }

    // 2. XMP Catalog Metadata removal
    let catalog_id_opt = doc
        .trailer
        .get(b"Root")
        .ok()
        .and_then(|o| o.as_reference().ok());

    if options.remove_xmp_metadata {
        if let Some(cid) = catalog_id_opt {
            let meta_ref = doc
                .get_dictionary(cid)
                .ok()
                .and_then(|c| c.get(b"Metadata").ok())
                .and_then(|o| o.as_reference().ok());
            if let Ok(cat_mut) = doc.get_object_mut(cid).and_then(|o| o.as_dict_mut()) {
                if cat_mut.remove(b"Metadata").is_some() {
                    removed_summary.push("Catalog XMP stream".to_string());
                }
            }
            if let Some(mid) = meta_ref {
                doc.objects.remove(&mid);
            }
        }
    }

    // 3. Object-level /Metadata streams
    if options.remove_object_metadata_streams {
        let mut obj_meta_ids: Vec<ObjectId> = Vec::new();
        let mut ref_stripped = 0u32;
        for (&oid, obj) in &mut doc.objects {
            match obj {
                Object::Dictionary(d) => {
                    if let Some(val) = d.remove(b"Metadata") {
                        ref_stripped += 1;
                        if let Object::Reference(mid) = val {
                            obj_meta_ids.push(mid);
                        }
                    }
                    if options.mode == MetadataRemovalMode::Deep {
                        d.remove(b"Alternates");
                    }
                }
                Object::Stream(s) => {
                    if let Some(val) = s.dict.remove(b"Metadata") {
                        ref_stripped += 1;
                        if let Object::Reference(mid) = val {
                            obj_meta_ids.push(mid);
                        }
                    }
                    if options.mode == MetadataRemovalMode::Deep {
                        s.dict.remove(b"Alternates");
                    }
                }
                _ => {}
            }
        }
        for mid in obj_meta_ids {
            doc.objects.remove(&mid);
        }
        if ref_stripped > 0 {
            removed_summary.push(format!("{ref_stripped} Object Metadata stream(s)"));
        }
    }

    // 4. PieceInfo
    if options.remove_piece_info {
        let mut piece_removed = 0u32;
        for (_, obj) in &mut doc.objects {
            match obj {
                Object::Dictionary(d) => {
                    if d.remove(b"PieceInfo").is_some() {
                        piece_removed += 1;
                    }
                }
                Object::Stream(s) => {
                    if s.dict.remove(b"PieceInfo").is_some() {
                        piece_removed += 1;
                    }
                }
                _ => {}
            }
        }
        if piece_removed > 0 {
            removed_summary.push(format!("{piece_removed} PieceInfo block(s)"));
        }
    }

    // 5. Embedded files & FileAttachment annotations
    if options.remove_embedded_attachments {
        let selected_set: HashSet<String> = options
            .selected_attachment_ids
            .iter()
            .cloned()
            .collect();
        let remove_all = selected_set.is_empty() || options.mode == MetadataRemovalMode::Deep;
        let mut attachments_removed = 0u32;

        if let Some(cid) = catalog_id_opt {
            let names_ref = doc
                .get_dictionary(cid)
                .ok()
                .and_then(|c| c.get(b"Names").ok())
                .and_then(|o| o.as_reference().ok());

            if let Some(nid) = names_ref {
                let ef_ref = doc
                    .get_dictionary(nid)
                    .ok()
                    .and_then(|n| n.get(b"EmbeddedFiles").ok())
                    .and_then(|o| o.as_reference().ok());
                if let Some(ef_id) = ef_ref {
                    let keep_tree = filter_nametree_embedded_files(
                        doc,
                        ef_id,
                        remove_all,
                        &selected_set,
                        &mut attachments_removed,
                    );
                    if !keep_tree {
                        if let Ok(names_mut) = doc.get_object_mut(nid).and_then(|o| o.as_dict_mut())
                        {
                            names_mut.remove(b"EmbeddedFiles");
                        }
                        doc.objects.remove(&ef_id);
                    }
                }
            } else if let Ok(mut cat) = doc.get_dictionary(cid).cloned() {
                if let Ok(Object::Dictionary(mut names_inline)) = cat.get(b"Names").cloned() {
                    if let Some(Object::Reference(ef_id)) = names_inline.get(b"EmbeddedFiles").ok().cloned() {
                        let keep_tree = filter_nametree_embedded_files(
                            doc,
                            ef_id,
                            remove_all,
                            &selected_set,
                            &mut attachments_removed,
                        );
                        if !keep_tree {
                            names_inline.remove(b"EmbeddedFiles");
                            doc.objects.remove(&ef_id);
                        }
                        cat.set("Names", Object::Dictionary(names_inline));
                        doc.objects.insert(cid, Object::Dictionary(cat));
                    } else if remove_all && names_inline.remove(b"EmbeddedFiles").is_some() {
                        attachments_removed += 1;
                        cat.set("Names", Object::Dictionary(names_inline));
                        doc.objects.insert(cid, Object::Dictionary(cat));
                    }
                }
            }

            // /AF array on catalog and pages
            if let Ok(mut cat) = doc.get_dictionary(cid).cloned() {
                if let Ok(Object::Array(af_arr)) = cat.get(b"AF").cloned() {
                    let mut kept_af: Vec<Object> = Vec::new();
                    for (idx, item) in af_arr.into_iter().enumerate() {
                        let id_str = match &item {
                            Object::Reference(id) => format!("AssociatedFiles:{}_{}", id.0, id.1),
                            _ => format!("AssociatedFiles:af_{idx}_item"),
                        };
                        if should_strip_attachment(&id_str, remove_all, &selected_set) {
                            attachments_removed += 1;
                        } else {
                            kept_af.push(item);
                        }
                    }
                    if kept_af.is_empty() {
                        cat.remove(b"AF");
                    } else {
                        cat.set("AF", Object::Array(kept_af));
                    }
                    doc.objects.insert(cid, Object::Dictionary(cat));
                }
            }
        }

        // FileAttachment annotations on pages
        let pages: Vec<(u32, ObjectId)> = doc.get_pages().into_iter().collect();
        for (page_num, page_id) in pages {
            let Ok(page_dict) = doc.get_dictionary(page_id).cloned() else {
                continue;
            };
            let Ok(annots_obj) = page_dict.get(b"Annots").cloned() else {
                continue;
            };
            let annots_arr = match &annots_obj {
                Object::Array(arr) => Some((None, arr.clone())),
                Object::Reference(aid) => doc
                    .get_object(*aid)
                    .and_then(|o| o.as_array())
                    .ok()
                    .map(|arr| (Some(*aid), arr.clone())),
                _ => None,
            };
            let Some((annots_ref_id, items)) = annots_arr else {
                continue;
            };
            let mut kept: Vec<Object> = Vec::new();
            for (idx, item) in items.into_iter().enumerate() {
                let Some(adict) = resolve_dict(doc, &item) else {
                    kept.push(item);
                    continue;
                };
                let is_file_att = adict
                    .get(b"Subtype")
                    .and_then(|o| o.as_name_str())
                    .map(|s| s == "FileAttachment")
                    .unwrap_or(false);
                if !is_file_att {
                    kept.push(item);
                    continue;
                }
                let id_str = match adict.get(b"FS") {
                    Ok(Object::Reference(id)) => {
                        format!("FileAttachmentAnnotation:{}_{}", id.0, id.1)
                    }
                    _ => format!("FileAttachmentAnnotation:p{page_num}_{idx}_item"),
                };
                if should_strip_attachment(&id_str, remove_all, &selected_set) {
                    attachments_removed += 1;
                } else {
                    kept.push(item);
                }
            }
            if let Some(aid) = annots_ref_id {
                doc.objects.insert(aid, Object::Array(kept));
            } else if let Ok(p_mut) = doc.get_object_mut(page_id).and_then(|o| o.as_dict_mut()) {
                if kept.is_empty() {
                    p_mut.remove(b"Annots");
                } else {
                    p_mut.set("Annots", Object::Array(kept));
                }
            }
        }

        if attachments_removed > 0 {
            removed_summary.push(format!("{attachments_removed} Attachment(s)"));
        }
    }

    // 6. Annotations
    if options.remove_annotations {
        let mut removed_annots = 0u32;
        let pages: Vec<ObjectId> = doc.get_pages().values().copied().collect();
        for page_id in pages {
            if let Ok(p_mut) = doc.get_object_mut(page_id).and_then(|o| o.as_dict_mut()) {
                if p_mut.remove(b"Annots").is_some() {
                    removed_annots += 1;
                }
            }
        }
        if removed_annots > 0 {
            removed_summary.push(format!("Annotations across {removed_annots} page(s)"));
        }
    }

    // 7. AcroForm
    if options.remove_form_fields {
        if let Some(cid) = catalog_id_opt {
            if let Ok(cat_mut) = doc.get_object_mut(cid).and_then(|o| o.as_dict_mut()) {
                if cat_mut.remove(b"AcroForm").is_some() {
                    removed_summary.push("AcroForm fields".to_string());
                }
            }
        }
    }

    // 8. Outlines
    if options.remove_outlines {
        if let Some(cid) = catalog_id_opt {
            if let Ok(cat_mut) = doc.get_object_mut(cid).and_then(|o| o.as_dict_mut()) {
                if cat_mut.remove(b"Outlines").is_some() {
                    removed_summary.push("Outlines".to_string());
                }
            }
        }
    }

    // 9. Document IDs & incremental pointers
    if options.remove_document_ids || options.mode == MetadataRemovalMode::Deep {
        if doc.trailer.remove(b"ID").is_some() {
            removed_summary.push("Document /ID".to_string());
        }
        doc.trailer.remove(b"Prev");
    }

    if options.mode == MetadataRemovalMode::Deep {
        doc.prune_objects();
    }

    removed_summary
}
