use std::collections::{BTreeMap, HashMap, HashSet, VecDeque};

use lopdf::xref::XrefType;
use lopdf::{dictionary, Dictionary, Document, Object, ObjectId, Stream};

use crate::utils::pdf_coordinates::{obj_as_f64, PdfUserRect};
use crate::utils::pdf_validation::{prune_unreachable_objects, resolve_inherited_attribute};

fn alloc_fresh_id(next_id: &mut u32) -> ObjectId {
    let id = (*next_id, 0u16);
    *next_id = next_id.saturating_add(1);
    id
}

fn allocate_or_get_id(
    src_id: ObjectId,
    working_doc: &Document,
    next_id: &mut u32,
    id_map: &mut HashMap<ObjectId, ObjectId>,
    queue: &mut VecDeque<(ObjectId, ObjectId)>,
) -> Option<ObjectId> {
    if let Some(&mapped) = id_map.get(&src_id) {
        return Some(mapped);
    }
    if !working_doc.objects.contains_key(&src_id) {
        return None;
    }
    let fresh = alloc_fresh_id(next_id);
    id_map.insert(src_id, fresh);
    queue.push_back((src_id, fresh));
    Some(fresh)
}

fn remap_object_sanitized(
    obj: &Object,
    working_doc: &Document,
    next_id: &mut u32,
    id_map: &mut HashMap<ObjectId, ObjectId>,
    queue: &mut VecDeque<(ObjectId, ObjectId)>,
) -> Object {
    match obj {
        Object::Reference(src_id) => {
            match allocate_or_get_id(*src_id, working_doc, next_id, id_map, queue) {
                Some(mapped) => Object::Reference(mapped),
                None => Object::Null,
            }
        }
        Object::Array(items) => Object::Array(
            items
                .iter()
                .map(|item| remap_object_sanitized(item, working_doc, next_id, id_map, queue))
                .collect(),
        ),
        Object::Dictionary(dict) => Object::Dictionary(remap_dict_sanitized(
            dict,
            working_doc,
            next_id,
            id_map,
            queue,
        )),
        Object::Stream(stream) => {
            let mut new_dict =
                remap_dict_sanitized(&stream.dict, working_doc, next_id, id_map, queue);
            if new_dict
                .get(b"Subtype")
                .and_then(|o| o.as_name_str())
                .ok()
                == Some("Image")
            {
                new_dict.remove(b"Alternates");
            }
            Object::Stream(Stream::new(new_dict, stream.content.clone()))
        }
        other => other.clone(),
    }
}

fn remap_dict_sanitized(
    dict: &Dictionary,
    working_doc: &Document,
    next_id: &mut u32,
    id_map: &mut HashMap<ObjectId, ObjectId>,
    queue: &mut VecDeque<(ObjectId, ObjectId)>,
) -> Dictionary {
    let mut out = Dictionary::new();
    for (key, value) in dict.iter() {
        // Strip upward links (/Parent, /P) and alternate high-res image references (/Alternates)
        if key == b"Parent" || key == b"P" || key == b"Alternates" {
            continue;
        }
        // Omit dictionary entries whose indirect reference target does not exist rather than
        // keeping a dangling pointer.
        if let Object::Reference(src_id) = value {
            if let Some(mapped) =
                allocate_or_get_id(*src_id, working_doc, next_id, id_map, queue)
            {
                out.set(key.clone(), Object::Reference(mapped));
            }
            continue;
        }
        let remapped = remap_object_sanitized(value, working_doc, next_id, id_map, queue);
        out.set(key.clone(), remapped);
    }
    out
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

fn drain_copy_queue(
    working_doc: &Document,
    clean_doc: &mut Document,
    next_id: &mut u32,
    id_map: &mut HashMap<ObjectId, ObjectId>,
    queue: &mut VecDeque<(ObjectId, ObjectId)>,
    copied_sources: &mut HashSet<ObjectId>,
) {
    while let Some((src_id, dst_id)) = queue.pop_front() {
        if !copied_sources.insert(src_id) {
            continue;
        }
        if let Ok(obj) = working_doc.get_object(src_id) {
            let sanitized_obj =
                remap_object_sanitized(obj, working_doc, next_id, id_map, queue);
            clean_doc.objects.insert(dst_id, sanitized_obj);
        }
    }
}

/// Removes unreferenced/sensitive objects from `doc` and produces a brand-new PDF document
/// with fresh Catalog, clean Pages tree, zero `/AcroForm` / `/OCProperties` / `/EmbeddedFiles`
/// / `/AF` / `/Outlines` remnants, zero `/Prev` incremental update pointers, deterministic
/// sequential ObjectIds, and zero orphaned objects.
pub fn rebuild_sanitized_document(
    working_doc: &Document,
    ordered_page_ids: &BTreeMap<u32, ObjectId>,
) -> Result<Document, String> {
    if ordered_page_ids.is_empty() {
        return Err("Cannot sanitize an empty PDF document.".to_string());
    }

    let mut clean_doc = Document::with_version("1.5");
    let mut next_id: u32 = 1;
    let catalog_id = alloc_fresh_id(&mut next_id);
    let root_pages_id = alloc_fresh_id(&mut next_id);

    let mut id_map: HashMap<ObjectId, ObjectId> = HashMap::new();
    let mut queue: VecDeque<(ObjectId, ObjectId)> = VecDeque::new();
    let mut copied_sources: HashSet<ObjectId> = HashSet::new();

    // Pre-allocate destination IDs for every page and mark source page IDs already handled
    // so no surviving internal reference can ever pull an original unredacted page dict into clean_doc.
    let mut page_id_pairs: Vec<(u32, ObjectId, ObjectId)> =
        Vec::with_capacity(ordered_page_ids.len());
    for (&page_num, &src_page_id) in ordered_page_ids {
        let new_page_id = alloc_fresh_id(&mut next_id);
        id_map.insert(src_page_id, new_page_id);
        copied_sources.insert(src_page_id);
        page_id_pairs.push((page_num, src_page_id, new_page_id));
    }

    let mut out_kids: Vec<Object> = Vec::with_capacity(page_id_pairs.len());
    for (page_num, src_page_id, new_page_id) in page_id_pairs {
        let mut page_dict = working_doc
            .get_dictionary(src_page_id)
            .map_err(|_| format!("Page {page_num} dictionary missing during sanitization."))?
            .clone();

        // Materialize inherited attributes before detaching from source /Pages tree
        for inherited_key in [b"Resources".as_slice(), b"MediaBox", b"CropBox", b"Rotate"] {
            if !page_dict.has(inherited_key) {
                if let Some(val) =
                    resolve_inherited_attribute(working_doc, src_page_id, inherited_key)
                {
                    page_dict.set(inherited_key, val);
                }
            }
        }

        page_dict.remove(b"StructParents");
        page_dict.remove(b"AF");

        let mut sanitized_page = remap_dict_sanitized(
            &page_dict,
            working_doc,
            &mut next_id,
            &mut id_map,
            &mut queue,
        );
        sanitized_page.set("Type", "Page");
        sanitized_page.set("Parent", Object::Reference(root_pages_id));

        clean_doc
            .objects
            .insert(new_page_id, Object::Dictionary(sanitized_page));
        out_kids.push(Object::Reference(new_page_id));
    }

    drain_copy_queue(
        working_doc,
        &mut clean_doc,
        &mut next_id,
        &mut id_map,
        &mut queue,
        &mut copied_sources,
    );

    let pages_dict = dictionary! {
        "Type" => "Pages",
        "Kids" => out_kids,
        "Count" => ordered_page_ids.len() as i64,
    };
    clean_doc
        .objects
        .insert(root_pages_id, Object::Dictionary(pages_dict));

    // Fresh catalog deliberately omitting AcroForm, OCProperties, Outlines, Names/EmbeddedFiles, AF
    clean_doc.objects.insert(
        catalog_id,
        Object::Dictionary(dictionary! {
            "Type" => "Catalog",
            "Pages" => root_pages_id,
        }),
    );

    // Preserve non-empty document Info dictionary cleanly with an explicitly linked fresh ObjectId
    // so trailer.Info always matches its exact key in clean_doc.objects (never relying on lopdf
    // renumber_objects to rewrite trailer pointers).
    if let Ok(info_entry) = working_doc.trailer.get(b"Info") {
        let info_dict_opt = match info_entry {
            Object::Reference(info_id) => working_doc.get_dictionary(*info_id).ok().cloned(),
            Object::Dictionary(d) => Some(d.clone()),
            _ => None,
        };
        if let Some(info_dict) = info_dict_opt {
            if !info_dict.is_empty() {
                let remapped_info = remap_dict_sanitized(
                    &info_dict,
                    working_doc,
                    &mut next_id,
                    &mut id_map,
                    &mut queue,
                );
                if !remapped_info.is_empty() {
                    drain_copy_queue(
                        working_doc,
                        &mut clean_doc,
                        &mut next_id,
                        &mut id_map,
                        &mut queue,
                        &mut copied_sources,
                    );
                    let new_info_id = alloc_fresh_id(&mut next_id);
                    clean_doc
                        .objects
                        .insert(new_info_id, Object::Dictionary(remapped_info));
                    clean_doc
                        .trailer
                        .set("Info", Object::Reference(new_info_id));
                }
            }
        }
    }

    clean_doc.trailer.set("Root", Object::Reference(catalog_id));
    clean_doc.trailer.remove(b"Prev");
    clean_doc.trailer.remove(b"XRefStm");
    clean_doc.trailer.remove(b"ID");
    clean_doc.trailer.remove(b"Encrypt");
    clean_doc.reference_table.cross_reference_type = XrefType::CrossReferenceTable;
    clean_doc.max_id = next_id.saturating_sub(1);

    // Defense-in-depth: guarantee zero unreachable objects remain in the serialized object map.
    prune_unreachable_objects(&mut clean_doc);
    clean_doc.max_id = clean_doc
        .objects
        .keys()
        .map(|&(id, _)| id)
        .max()
        .unwrap_or(0);

    Ok(clean_doc)
}
