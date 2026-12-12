use std::collections::{HashMap, HashSet};
use std::io::{Read, Write};

use flate2::read::ZlibDecoder;
use flate2::write::ZlibEncoder;
use flate2::Compression;
use lopdf::content::Operation;
use lopdf::{dictionary, Document, Object, ObjectId, Stream};

use crate::utils::pdf_coordinates::{obj_as_f64, parse_hex_color, Matrix2D, PdfUserRect};

#[derive(Debug, Clone)]
pub struct ImageRedactionOutcome {
    pub removed_image_count: u32,
    pub masked_image_count: u32,
    pub affected_hit: bool,
    pub requires_rasterization: bool,
    pub rasterization_reasons: Vec<String>,
    pub scrubbed_source_object_ids: HashSet<ObjectId>,
    pub new_xobject_entries: HashMap<Vec<u8>, ObjectId>,
    pub removed_xobject_keys: HashSet<Vec<u8>>,
}

#[derive(Debug, Clone)]
struct XObjectInspection {
    object_id: ObjectId,
    subtype: String,
    form_bbox: Option<PdfUserRect>,
}

fn collect_page_xobjects(doc: &Document, page_id: ObjectId) -> HashMap<Vec<u8>, XObjectInspection> {
    let mut map = HashMap::new();
    let Ok((resources_opt, _)) = doc.get_page_resources(page_id) else {
        return map;
    };
    let Some(resources) = resources_opt else {
        return map;
    };
    let Ok(xobj_obj) = resources.get(b"XObject") else {
        return map;
    };
    let xobj_dict = match xobj_obj {
        Object::Dictionary(d) => d.clone(),
        Object::Reference(id) => match doc.get_dictionary(*id) {
            Ok(d) => d.clone(),
            Err(_) => return map,
        },
        _ => return map,
    };

    for (key, val) in xobj_dict.iter() {
        let Ok(obj_id) = val.as_reference() else {
            continue;
        };
        let Ok(stream) = doc.get_object(obj_id).and_then(|o| o.as_stream()) else {
            continue;
        };
        let subtype = stream
            .dict
            .get(b"Subtype")
            .and_then(|o| o.as_name_str())
            .unwrap_or("")
            .to_string();

        let form_bbox = if subtype == "Form" {
            stream
                .dict
                .get(b"BBox")
                .ok()
                .and_then(|b| b.as_array().ok())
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
                })
        } else {
            None
        };

        map.insert(
            key.clone(),
            XObjectInspection {
                object_id: obj_id,
                subtype,
                form_bbox,
            },
        );
    }

    map
}

fn decode_image_bytes(stream: &Stream) -> Option<Vec<u8>> {
    let filter_name = stream
        .dict
        .get(b"Filter")
        .ok()
        .and_then(|o| match o {
            Object::Name(n) => Some(String::from_utf8_lossy(n).into_owned()),
            Object::Array(arr) if arr.len() == 1 => arr[0]
                .as_name_str()
                .ok()
                .map(|s| s.to_string()),
            _ => None,
        });

    if stream.dict.has(b"DecodeParms") {
        return None;
    }

    match filter_name.as_deref() {
        None => Some(stream.content.clone()),
        Some("FlateDecode") => {
            let mut decoder = ZlibDecoder::new(stream.content.as_slice());
            let mut decoded = Vec::new();
            decoder.read_to_end(&mut decoded).ok()?;
            Some(decoded)
        }
        _ => None,
    }
}

fn encode_flate_bytes(raw: &[u8]) -> Result<Vec<u8>, String> {
    let mut encoder = ZlibEncoder::new(Vec::new(), Compression::default());
    encoder
        .write_all(raw)
        .map_err(|e| format!("Failed to compress sanitized image data: {e}"))?;
    encoder
        .finish()
        .map_err(|e| format!("Failed to finalize compressed image data: {e}"))
}

fn mask_partial_image_stream(
    doc: &mut Document,
    src_image_id: ObjectId,
    image_ctm: &Matrix2D,
    overlapping_rects: &[(PdfUserRect, String)],
) -> Option<ObjectId> {
    let stream = doc.get_object(src_image_id).and_then(|o| o.as_stream()).ok()?.clone();
    let width = stream.dict.get(b"Width").and_then(|o| o.as_i64()).ok()? as usize;
    let height = stream.dict.get(b"Height").and_then(|o| o.as_i64()).ok()? as usize;
    let bpc = stream.dict.get(b"BitsPerComponent").and_then(|o| o.as_i64()).ok()?;
    if width == 0 || height == 0 || bpc != 8 {
        return None;
    }

    let color_space = stream
        .dict
        .get(b"ColorSpace")
        .and_then(|o| o.as_name_str())
        .ok()?;
    let channels: usize = match color_space {
        "DeviceRGB" => 3,
        "DeviceGray" => 1,
        "DeviceCMYK" => 4,
        _ => return None,
    };

    let mut pixels = decode_image_bytes(&stream)?;
    let expected_len = width.checked_mul(height)?.checked_mul(channels)?;
    if pixels.len() < expected_len {
        return None;
    }

    let image_bounds = image_ctm.transform_unit_square();
    let iw = image_bounds.width().max(1e-6);
    let ih = image_bounds.height().max(1e-6);

    for (rect, hex_color) in overlapping_rects {
        let ((r, g, b), _) = parse_hex_color(hex_color).ok()?;

        // Compute normalized UV coordinates in PDF user space (axis-aligned approximation)
        let u0 = ((rect.x0 - image_bounds.x0) / iw).clamp(0.0, 1.0);
        let u1 = ((rect.x1 - image_bounds.x0) / iw).clamp(0.0, 1.0);
        // Image row 0 is TOP (PDF y1), row height-1 is BOTTOM (PDF y0)
        let v_top = ((image_bounds.y1 - rect.y1) / ih).clamp(0.0, 1.0);
        let v_bot = ((image_bounds.y1 - rect.y0) / ih).clamp(0.0, 1.0);

        let px0 = (u0 * width as f64).floor() as usize;
        let px1 = (u1 * width as f64).ceil().min(width as f64) as usize;
        let py0 = (v_top * height as f64).floor() as usize;
        let py1 = (v_bot * height as f64).ceil().min(height as f64) as usize;

        for py in py0..py1 {
            for px in px0..px1 {
                let idx = (py * width + px) * channels;
                match channels {
                    3 => {
                        pixels[idx] = r;
                        pixels[idx + 1] = g;
                        pixels[idx + 2] = b;
                    }
                    1 => {
                        let luma = (0.299 * r as f64 + 0.587 * g as f64 + 0.114 * b as f64)
                            .round()
                            .clamp(0.0, 255.0) as u8;
                        pixels[idx] = luma;
                    }
                    4 => {
                        let rf = r as f64 / 255.0;
                        let gf = g as f64 / 255.0;
                        let bf = b as f64 / 255.0;
                        let k = 1.0 - rf.max(gf).max(bf);
                        let (c, m, y) = if (1.0 - k) > 1e-5 {
                            (
                                ((1.0 - rf - k) / (1.0 - k)) * 255.0,
                                ((1.0 - gf - k) / (1.0 - k)) * 255.0,
                                ((1.0 - bf - k) / (1.0 - k)) * 255.0,
                            )
                        } else {
                            (0.0, 0.0, 0.0)
                        };
                        pixels[idx] = c.round() as u8;
                        pixels[idx + 1] = m.round() as u8;
                        pixels[idx + 2] = y.round() as u8;
                        pixels[idx + 3] = (k * 255.0).round() as u8;
                    }
                    _ => {}
                }
            }
        }
    }

    let compressed = encode_flate_bytes(&pixels[..expected_len]).ok()?;
    let mut new_dict = dictionary! {
        "Type" => "XObject",
        "Subtype" => "Image",
        "Width" => width as i64,
        "Height" => height as i64,
        "BitsPerComponent" => 8,
        "ColorSpace" => color_space,
        "Filter" => "FlateDecode",
        "Length" => compressed.len() as i64,
    };

    // Explicitly omit /Alternates, /Metadata, /Mask, /SMask so no hidden original pixels survive
    let _ = new_dict.remove(b"Alternates");
    let new_id = doc.add_object(Stream::new(new_dict, compressed));
    Some(new_id)
}

/// Inspects `operations` for XObject (`Do`) image and form placements, removing or
/// pixel-sanitizing intersecting images and escalating undecodable/complex images to rasterization.
pub fn redact_content_operations_images(
    doc: &mut Document,
    page_id: ObjectId,
    operations: Vec<Operation>,
    redaction_rects: &[(PdfUserRect, String)],
) -> (Vec<Operation>, ImageRedactionOutcome) {
    let xobjects = collect_page_xobjects(doc, page_id);
    let mut out_ops = Vec::with_capacity(operations.len());
    let mut ctm = Matrix2D::identity();
    let mut stack: Vec<Matrix2D> = Vec::new();

    let mut removed_image_count: u32 = 0;
    let mut masked_image_count: u32 = 0;
    let mut affected_hit = false;
    let mut requires_rasterization = false;
    let mut rasterization_reasons: Vec<String> = Vec::new();
    let mut scrubbed_source_object_ids: HashSet<ObjectId> = HashSet::new();
    let mut new_xobject_entries: HashMap<Vec<u8>, ObjectId> = HashMap::new();
    let mut removed_xobject_keys: HashSet<Vec<u8>> = HashSet::new();
    let mut rewritten_by_source_id: HashMap<ObjectId, Vec<u8>> = HashMap::new();
    let mut replacement_counter: u32 = 1;

    for op in operations {
        match op.operator.as_str() {
            "q" => {
                stack.push(ctm);
                out_ops.push(op);
            }
            "Q" => {
                if let Some(prev) = stack.pop() {
                    ctm = prev;
                }
                out_ops.push(op);
            }
            "cm" if op.operands.len() == 6 => {
                if let (Some(a), Some(b), Some(c), Some(d), Some(e), Some(f)) = (
                    obj_as_f64(&op.operands[0]),
                    obj_as_f64(&op.operands[1]),
                    obj_as_f64(&op.operands[2]),
                    obj_as_f64(&op.operands[3]),
                    obj_as_f64(&op.operands[4]),
                    obj_as_f64(&op.operands[5]),
                ) {
                    ctm = ctm.concat(&Matrix2D { a, b, c, d, e, f });
                }
                out_ops.push(op);
            }
            "Do" if !op.operands.is_empty() => {
                let Ok(name_bytes) = op.operands[0].as_name() else {
                    out_ops.push(op);
                    continue;
                };
                let Some(info) = xobjects.get(name_bytes) else {
                    out_ops.push(op);
                    continue;
                };

                if info.subtype == "Form" {
                    let bbox = info
                        .form_bbox
                        .map(|b| ctm.transform_rect(b.x0, b.y0, b.x1, b.y1))
                        .unwrap_or_else(|| ctm.transform_unit_square());
                    if redaction_rects
                        .iter()
                        .any(|(r, _)| bbox.intersects(r, 0.5))
                    {
                        affected_hit = true;
                        requires_rasterization = true;
                        if !rasterization_reasons.iter().any(|s| s.contains("Form XObject")) {
                            rasterization_reasons.push(
                                "Nested Form XObject intersects redaction region; rasterization required for safe scrubbing"
                                    .to_string(),
                            );
                        }
                    }
                    out_ops.push(op);
                    continue;
                }

                if info.subtype != "Image" {
                    out_ops.push(op);
                    continue;
                }

                let image_rect = ctm.transform_unit_square();
                let overlapping: Vec<(PdfUserRect, String)> = redaction_rects
                    .iter()
                    .filter(|(r, _)| image_rect.intersects(r, 0.5))
                    .cloned()
                    .collect();

                if overlapping.is_empty() {
                    out_ops.push(op);
                    continue;
                }

                affected_hit = true;
                let fully_covered = redaction_rects
                    .iter()
                    .any(|(r, _)| r.contains_rect(&image_rect, 1.0));

                if fully_covered {
                    removed_image_count += 1;
                    scrubbed_source_object_ids.insert(info.object_id);
                    removed_xobject_keys.insert(name_bytes.to_vec());
                    // Omit the `Do` invocation completely
                    continue;
                }

                if let Some(existing_key) = rewritten_by_source_id.get(&info.object_id) {
                    masked_image_count += 1;
                    out_ops.push(Operation::new(
                        "Do",
                        vec![Object::Name(existing_key.clone())],
                    ));
                    continue;
                }

                if let Some(masked_id) =
                    mask_partial_image_stream(doc, info.object_id, &ctm, &overlapping)
                {
                    let new_key = format!("RedImg{replacement_counter}").into_bytes();
                    replacement_counter += 1;
                    scrubbed_source_object_ids.insert(info.object_id);
                    removed_xobject_keys.insert(name_bytes.to_vec());
                    new_xobject_entries.insert(new_key.clone(), masked_id);
                    rewritten_by_source_id.insert(info.object_id, new_key.clone());
                    masked_image_count += 1;
                    out_ops.push(Operation::new("Do", vec![Object::Name(new_key)]));
                } else {
                    requires_rasterization = true;
                    if !rasterization_reasons.iter().any(|s| s.contains("image")) {
                        rasterization_reasons.push(
                            "Partially overlapping encoded image cannot be pixel-masked directly; secure rasterization fallback required"
                                .to_string(),
                        );
                    }
                    out_ops.push(op);
                }
            }
            _ => out_ops.push(op),
        }
    }

    (
        out_ops,
        ImageRedactionOutcome {
            removed_image_count,
            masked_image_count,
            affected_hit,
            requires_rasterization,
            rasterization_reasons,
            scrubbed_source_object_ids,
            new_xobject_entries,
            removed_xobject_keys,
        },
    )
}
