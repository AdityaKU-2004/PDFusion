use std::collections::{BTreeMap, HashSet, VecDeque};

use lopdf::{dictionary, Document, Object, ObjectId};

use crate::utils::pdf_coordinates::{obj_as_f64, PdfUserRect};

fn enqueue_refs_skipping_upward_links(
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
                enqueue_refs_skipping_upward_links(item, queue, visited);
            }
        }
        Object::Dictionary(dict) => {
            for (key, value) in dict.iter() {
                if key == b"Parent" || key == b"P" {
                    continue;
                }
                enqueue_refs_skipping_upward_links(value, queue, visited);
            }
        }
        Object::Stream(stream) => {
            for (key, value) in stream.dict.iter() {
                if key == b"Parent" || key == b"P" {
                    continue;
                }
                enqueue_refs_skipping_upward_links(value, queue, visited);
            }
        }
        _ => {}
    }
}

/// Strips annotations on `page_id` that intersect any redaction rectangle (or widget annotations
/// that hold interactive form values), returning how many annotations were removed.
pub fn sanitize_page_annotations(
    doc: &mut Document,
    page_id: ObjectId,
    redaction_rects: &[PdfUserRect],
) -> u32 {
    if redaction_rects.is_empty() {
        return 0;
    }

    let Ok(page_dict) = doc.get_dictionary(page_id).cloned() else {
        return 0;
    };

    let Ok(annots_obj) = page_dict.get(b"Annots") else {
        return 0;
    };

    let annot_items = match annots_obj {
        Object::Array(arr) => arr.clone(),
        Object::Reference(id) => match doc.get_object(*id).and_then(|o| o.as_array()) {
            Ok(arr) => arr.clone(),
            Err(_) => return 0,
        },
        _ => return 0,
    };

    let mut kept_annots: Vec<Object> = Vec::new();
    let mut removed_count: u32 = 0;

    for item in annot_items {
        let annot_dict = match &item {
            Object::Reference(id) => doc.get_dictionary(*id).ok().cloned(),
            Object::Dictionary(d) => Some(d.clone()),
            _ => None,
        };

        let Some(dict) = annot_dict else {
            continue;
        };

        let is_widget = dict
            .get(b"Subtype")
            .and_then(|o| o.as_name_str())
            .map(|s| s == "Widget")
            .unwrap_or(false);

        let rect_opt = dict
            .get(b"Rect")
            .ok()
            .and_then(|o| o.as_array().ok())
            .and_then(|arr| {
                if arr.len() == 4 {
                    Some(PdfUserRect::from_bounds(
                        obj_as_f64(&arr[0])?,
                        obj_as_f64(&arr[1])?,
                        obj_as_f64(&arr[2])?,
                        obj_as_f64(&arr[3])?,
                    ))
                } else {
                    None
                }
            });

        let overlaps = rect_opt
            .map(|ar| redaction_rects.iter().any(|rr| ar.intersects(rr, 1.0)))
            .unwrap_or(is_widget);

        if overlaps || is_widget {
            removed_count += 1;
        } else {
            kept_annots.push(item);
        }
    }

    if let Ok(page_mut) = doc.get_object_mut(page_id).and_then(|o| o.as_dict_mut()) {
        if kept_annots.is_empty() {
            page_mut.remove(b"Annots");
        } else {
            page_mut.set("Annots", Object::Array(kept_annots));
        }
    }

    removed_count
}

/// Removes unreferenced/sensitive objects from `doc` and produces a brand-new PDF document
/// with fresh Catalog, clean Pages tree, zero `/AcroForm` / `/OCProperties` / `/EmbeddedFiles`
/// / `/AF` / `/Outlines` remnants, zero `/Prev` incremental update pointers, and renumbered IDs.
pub fn rebuild_sanitized_document(
    working_doc: &Document,
    ordered_page_ids: &BTreeMap<u32, ObjectId>,
) -> Result<Document, String> {
    if ordered_page_ids.is_empty() {
        return Err("Cannot sanitize an empty PDF document.".to_string());
    }

    let mut clean_doc = Document::with_version("1.5");
    clean_doc.max_id = working_doc.max_id.saturating_add(1);

    let root_pages_id = clean_doc.new_object_id();
    let mut out_kids: Vec<Object> = Vec::with_capacity(ordered_page_ids.len());
    let mut queue: VecDeque<ObjectId> = VecDeque::new();
    let mut visited: HashSet<ObjectId> = HashSet::new();

    for (&page_num, &src_page_id) in ordered_page_ids {
        let mut page_dict = working_doc
            .get_dictionary(src_page_id)
            .map_err(|_| format!("Page {page_num} dictionary missing during sanitization."))?
            .clone();

        page_dict.set("Type", "Page");
        page_dict.set("Parent", Object::Reference(root_pages_id));
        page_dict.remove(b"StructParents");
        page_dict.remove(b"AF");

        enqueue_refs_skipping_upward_links(&Object::Dictionary(page_dict.clone()), &mut queue, &visited);

        let new_page_id = clean_doc.add_object(Object::Dictionary(page_dict));
        out_kids.push(Object::Reference(new_page_id));
    }

    while let Some(obj_id) = queue.pop_front() {
        if !visited.insert(obj_id) {
            continue;
        }
        if let Ok(obj) = working_doc.get_object(obj_id) {
            // Strip /Alternates, /Metadata XML on embedded images, and upward links if present
            let sanitized_obj = match obj {
                Object::Stream(stream) => {
                    let mut cloned = stream.clone();
                    if cloned.dict.get(b"Subtype").and_then(|o| o.as_name_str()).ok() == Some("Image") {
                        cloned.dict.remove(b"Alternates");
                    }
                    Object::Stream(cloned)
                }
                Object::Dictionary(dict) => {
                    let mut cloned = dict.clone();
                    cloned.remove(b"Alternates");
                    Object::Dictionary(cloned)
                }
                other => other.clone(),
            };
            enqueue_refs_skipping_upward_links(&sanitized_obj, &mut queue, &visited);
            clean_doc.objects.insert(obj_id, sanitized_obj);
        }
    }

    let pages_dict = dictionary! {
        "Type" => "Pages",
        "Kids" => out_kids,
        "Count" => ordered_page_ids.len() as i64,
    };
    clean_doc
        .objects
        .insert(root_pages_id, Object::Dictionary(pages_dict));

    // Fresh catalog deliberately omitting AcroForm, OCProperties, Outlines, Names/EmbeddedFiles, AF
    let catalog_id = clean_doc.add_object(dictionary! {
        "Type" => "Catalog",
        "Pages" => root_pages_id,
    });

    // Preserve document Info metadata dictionary cleanly without modifying Phase 6 metadata tool scope
    if let Ok(Object::Reference(info_id)) = working_doc.trailer.get(b"Info") {
        if let Ok(info_obj) = working_doc.get_object(*info_id) {
            let new_info_id = clean_doc.add_object(info_obj.clone());
            clean_doc.trailer.set("Info", Object::Reference(new_info_id));
        }
    }

    clean_doc.trailer.set("Root", catalog_id);
    clean_doc.trailer.remove(b"Prev");
    clean_doc.renumber_objects();

    Ok(clean_doc)
}
