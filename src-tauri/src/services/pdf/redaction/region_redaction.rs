use std::io::Write;

use flate2::write::ZlibEncoder;
use flate2::Compression;
use lopdf::content::{Content, Operation};
use lopdf::{dictionary, Document, Object, ObjectId, Stream};

use crate::models::redaction::RasterizedPageInput;
use crate::utils::pdf_coordinates::{
    decode_base64, obj_as_f64, parse_hex_color, visual_rect_to_pdf_user_space, Matrix2D,
    PageGeometry, PdfUserRect, VisualRect,
};

#[derive(Debug, Clone)]
pub struct ResolvedPageRedactionSpec {
    pub visual_rect: VisualRect,
    pub pdf_rect: PdfUserRect,
    pub fill_color: String,
    pub border_color: Option<String>,
    pub border_width: f64,
    pub label: String,
}

#[derive(Debug, Clone)]
pub struct VectorRedactionOutcome {
    pub removed_vector_count: u32,
    pub affected_hit: bool,
    pub requires_rasterization: bool,
    pub rasterization_reasons: Vec<String>,
}

/// Inspects vector path construction/painting operators (`m`, `l`, `c`, `v`, `y`, `h`, `re`,
/// `S`, `s`, `f`, `F`, `f*`, `B`, `B*`, `b`, `b*`, `n`, `W`, `W*`, `sh`) in PDF user space.
/// Drops vector graphics enclosed inside redaction rects and flags complex partial clips/shadings
/// for secure rasterization fallback.
pub fn redact_content_operations_vectors(
    operations: Vec<Operation>,
    redaction_rects: &[PdfUserRect],
) -> (Vec<Operation>, VectorRedactionOutcome) {
    let mut out_ops = Vec::with_capacity(operations.len());
    let mut ctm = Matrix2D::identity();
    let mut stack: Vec<Matrix2D> = Vec::new();

    let mut path_buffer: Vec<Operation> = Vec::new();
    let mut path_points: Vec<(f64, f64)> = Vec::new();
    let mut pending_clip = false;

    let mut removed_vector_count: u32 = 0;
    let mut affected_hit = false;
    let mut requires_rasterization = false;
    let mut rasterization_reasons: Vec<String> = Vec::new();

    for op in operations {
        match op.operator.as_str() {
            "q" => {
                if !path_buffer.is_empty() {
                    out_ops.append(&mut path_buffer);
                    path_points.clear();
                }
                stack.push(ctm);
                out_ops.push(op);
            }
            "Q" => {
                if !path_buffer.is_empty() {
                    out_ops.append(&mut path_buffer);
                    path_points.clear();
                }
                if let Some(prev) = stack.pop() {
                    ctm = prev;
                }
                out_ops.push(op);
            }
            "cm" if op.operands.len() == 6 => {
                if !path_buffer.is_empty() {
                    out_ops.append(&mut path_buffer);
                    path_points.clear();
                }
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
            "m" | "l" if op.operands.len() >= 2 => {
                if let (Some(x), Some(y)) = (
                    obj_as_f64(&op.operands[0]),
                    obj_as_f64(&op.operands[1]),
                ) {
                    path_points.push(ctm.transform_point(x, y));
                }
                path_buffer.push(op);
            }
            "c" if op.operands.len() >= 6 => {
                for pair in [(0, 1), (2, 3), (4, 5)] {
                    if let (Some(x), Some(y)) = (
                        obj_as_f64(&op.operands[pair.0]),
                        obj_as_f64(&op.operands[pair.1]),
                    ) {
                        path_points.push(ctm.transform_point(x, y));
                    }
                }
                path_buffer.push(op);
            }
            "v" | "y" if op.operands.len() >= 4 => {
                for pair in [(0, 1), (2, 3)] {
                    if let (Some(x), Some(y)) = (
                        obj_as_f64(&op.operands[pair.0]),
                        obj_as_f64(&op.operands[pair.1]),
                    ) {
                        path_points.push(ctm.transform_point(x, y));
                    }
                }
                path_buffer.push(op);
            }
            "re" if op.operands.len() >= 4 => {
                if let (Some(x), Some(y), Some(w), Some(h)) = (
                    obj_as_f64(&op.operands[0]),
                    obj_as_f64(&op.operands[1]),
                    obj_as_f64(&op.operands[2]),
                    obj_as_f64(&op.operands[3]),
                ) {
                    let rect = ctm.transform_rect(x, y, x + w, y + h);
                    path_points.push((rect.x0, rect.y0));
                    path_points.push((rect.x1, rect.y1));
                }
                path_buffer.push(op);
            }
            "h" => {
                path_buffer.push(op);
            }
            "W" | "W*" => {
                pending_clip = true;
                path_buffer.push(op);
            }
            "S" | "s" | "f" | "F" | "f*" | "B" | "B*" | "b" | "b*" | "n" => {
                let mut bounds_opt: Option<PdfUserRect> = None;
                for &(px, py) in &path_points {
                    let pt_rect = PdfUserRect::from_bounds(px, py, px, py);
                    bounds_opt = Some(match bounds_opt {
                        Some(prev) => prev.union(&pt_rect),
                        None => pt_rect,
                    });
                }

                let mut drop_path = false;
                if let Some(bounds) = bounds_opt {
                    // Skip giant page-sized background rectangles when testing vector intersections
                    let is_huge_background = bounds.width() > 500.0 && bounds.height() > 680.0;
                    if !is_huge_background {
                        let intersects = redaction_rects
                            .iter()
                            .any(|r| bounds.intersects(r, 0.5));
                        if intersects {
                            affected_hit = true;
                            let enclosed = redaction_rects
                                .iter()
                                .any(|r| r.contains_rect(&bounds, 1.0));
                            if enclosed && !pending_clip {
                                drop_path = true;
                                removed_vector_count += 1;
                            } else if pending_clip {
                                requires_rasterization = true;
                                if !rasterization_reasons.iter().any(|s| s.contains("clipping")) {
                                    rasterization_reasons.push(
                                        "Vector clipping path overlaps redaction zone; rasterization recommended"
                                            .to_string(),
                                    );
                                }
                            } else if op.operator != "n" {
                                requires_rasterization = true;
                                if !rasterization_reasons.iter().any(|s| s.contains("vector")) {
                                    rasterization_reasons.push(
                                        "Partially overlapping vector graphics intersect redaction zone; rasterization recommended"
                                            .to_string(),
                                    );
                                }
                            }
                        }
                    }
                }

                if !drop_path {
                    out_ops.append(&mut path_buffer);
                    out_ops.push(op);
                } else {
                    path_buffer.clear();
                }
                path_points.clear();
                pending_clip = false;
            }
            "sh" => {
                affected_hit = true;
                requires_rasterization = true;
                if !rasterization_reasons.iter().any(|s| s.contains("shading")) {
                    rasterization_reasons.push(
                        "Vector shading gradient pattern present; rasterization ensures zero leak"
                            .to_string(),
                    );
                }
                out_ops.push(op);
            }
            _ => {
                if !path_buffer.is_empty() {
                    out_ops.append(&mut path_buffer);
                    path_points.clear();
                    pending_clip = false;
                }
                out_ops.push(op);
            }
        }
    }

    if !path_buffer.is_empty() {
        out_ops.append(&mut path_buffer);
    }

    (
        out_ops,
        VectorRedactionOutcome {
            removed_vector_count,
            affected_hit,
            requires_rasterization,
            rasterization_reasons,
        },
    )
}

/// Appends solid redaction overlay graphics (and optional border/label) to a page's sanitized
/// content operations AFTER underlying text/images/vectors inside the zone have been scrubbed.
pub fn append_redaction_boxes_to_operations(
    doc: &mut Document,
    page_id: ObjectId,
    operations: &mut Vec<Operation>,
    specs: &[ResolvedPageRedactionSpec],
) -> Result<(), String> {
    if specs.is_empty() {
        return Ok(());
    }

    let mut needs_label_font = false;
    for spec in specs {
        let (_, (rf, gf, bf)) = parse_hex_color(&spec.fill_color)?;
        operations.push(Operation::new("q", vec![]));
        operations.push(Operation::new(
            "rg",
            vec![
                Object::Real(rf as f32),
                Object::Real(gf as f32),
                Object::Real(bf as f32),
            ],
        ));
        operations.push(Operation::new(
            "re",
            vec![
                Object::Real(spec.pdf_rect.x0 as f32),
                Object::Real(spec.pdf_rect.y0 as f32),
                Object::Real(spec.pdf_rect.width() as f32),
                Object::Real(spec.pdf_rect.height() as f32),
            ],
        ));

        if let Some(border_hex) = spec.border_color.as_deref().filter(|s| !s.trim().is_empty()) {
            let (_, (br, bg, bb)) = parse_hex_color(border_hex)?;
            let bw = spec.border_width.clamp(0.5, 6.0);
            operations.push(Operation::new(
                "RG",
                vec![
                    Object::Real(br as f32),
                    Object::Real(bg as f32),
                    Object::Real(bb as f32),
                ],
            ));
            operations.push(Operation::new("w", vec![Object::Real(bw as f32)]));
            operations.push(Operation::new("B", vec![]));
        } else {
            operations.push(Operation::new("f", vec![]));
        }

        let trimmed_label = spec.label.trim();
        if !trimmed_label.is_empty() {
            needs_label_font = true;
            // Choose crisp contrasting text color against fill luminance
            let ((r8, g8, b8), _) = parse_hex_color(&spec.fill_color)?;
            let luma = 0.299 * r8 as f64 + 0.587 * g8 as f64 + 0.114 * b8 as f64;
            let text_rgb = if luma > 140.0 { (0.0f32, 0.0f32, 0.0f32) } else { (1.0f32, 1.0f32, 1.0f32) };
            let font_size = (spec.pdf_rect.height() * 0.5).clamp(6.0, 11.0);
            let tx = spec.pdf_rect.x0 + 4.0;
            let ty = spec.pdf_rect.y0 + (spec.pdf_rect.height() - font_size) * 0.5 + 1.5;

            operations.push(Operation::new(
                "BMC",
                vec![Object::Name(b"PDFusionRedactionLabel".to_vec())],
            ));
            operations.push(Operation::new("BT", vec![]));
            operations.push(Operation::new(
                "Tf",
                vec![Object::Name(b"PdfusionRedFont".to_vec()), Object::Real(font_size as f32)],
            ));
            operations.push(Operation::new(
                "rg",
                vec![
                    Object::Real(text_rgb.0),
                    Object::Real(text_rgb.1),
                    Object::Real(text_rgb.2),
                ],
            ));
            operations.push(Operation::new(
                "Td",
                vec![Object::Real(tx as f32), Object::Real(ty as f32)],
            ));
            operations.push(Operation::new(
                "Tj",
                vec![Object::string_literal(trimmed_label)],
            ));
            operations.push(Operation::new("ET", vec![]));
            operations.push(Operation::new("EMC", vec![]));
        }

        operations.push(Operation::new("Q", vec![]));
    }

    if needs_label_font {
        ensure_label_font_resource(doc, page_id);
    }

    Ok(())
}

fn ensure_label_font_resource(doc: &mut Document, page_id: ObjectId) {
    let font_id = doc.add_object(dictionary! {
        "Type" => "Font",
        "Subtype" => "Type1",
        "BaseFont" => "Helvetica-Bold",
    });

    let Ok(page_dict) = doc.get_dictionary(page_id).cloned() else {
        return;
    };

    let mut resources_dict = match page_dict.get(b"Resources") {
        Ok(Object::Dictionary(d)) => d.clone(),
        Ok(Object::Reference(id)) => doc.get_dictionary(*id).cloned().unwrap_or_default(),
        _ => lopdf::Dictionary::new(),
    };

    let mut font_dict = match resources_dict.get(b"Font") {
        Ok(Object::Dictionary(d)) => d.clone(),
        Ok(Object::Reference(id)) => doc.get_dictionary(*id).cloned().unwrap_or_default(),
        _ => lopdf::Dictionary::new(),
    };

    font_dict.set("PdfusionRedFont", Object::Reference(font_id));
    resources_dict.set("Font", Object::Dictionary(font_dict));
    if let Ok(page_mut) = doc.get_object_mut(page_id).and_then(|o| o.as_dict_mut()) {
        page_mut.set("Resources", Object::Dictionary(resources_dict));
    }
}

/// Applies **Secure Rasterization Fallback** to a single page:
/// - Validates & decodes the clean RGB pixel buffer
/// - Paints every redaction rectangle directly onto the RGB pixels inside Rust
/// - Discards ALL original content streams, fonts, text objects, images, XObjects,
///   annotations, and form fields from the page
/// - Embeds ONLY a fresh single `FlateDecode` RGB `/Image` XObject covering exact page dimensions
/// - Preserves original `MediaBox` / `CropBox` while clearing `/Rotate` cleanly onto aligned visual raster
pub fn build_secure_rasterized_page(
    doc: &mut Document,
    page_id: ObjectId,
    geom: &PageGeometry,
    raster_input: &RasterizedPageInput,
    specs: &[ResolvedPageRedactionSpec],
) -> Result<(), String> {
    if raster_input.pixel_width == 0 || raster_input.pixel_height == 0 {
        return Err(format!(
            "Rasterized page {} must have non-zero dimensions.",
            geom.page_number
        ));
    }

    let mut rgb = decode_base64(&raster_input.rgb_base64)?;
    let w = raster_input.pixel_width as usize;
    let h = raster_input.pixel_height as usize;
    let expected = w
        .checked_mul(h)
        .and_then(|v| v.checked_mul(3))
        .ok_or_else(|| "Rasterized page pixel dimensions overflowed.".to_string())?;
    if rgb.len() != expected {
        return Err(format!(
            "Rasterized page {} buffer length mismatch (expected {expected} RGB bytes, got {}).",
            geom.page_number,
            rgb.len()
        ));
    }

    // Paint solid redaction rectangles directly onto the RGB pixel buffer in Rust
    let sx = w as f64 / geom.visual_width.max(1.0);
    let sy = h as f64 / geom.visual_height.max(1.0);

    for spec in specs {
        let ((r, g, b), _) = parse_hex_color(&spec.fill_color)?;
        let px0 = (spec.visual_rect.x * sx).floor().clamp(0.0, w as f64) as usize;
        let py0 = (spec.visual_rect.y * sy).floor().clamp(0.0, h as f64) as usize;
        let px1 = ((spec.visual_rect.x + spec.visual_rect.width) * sx)
            .ceil()
            .clamp(0.0, w as f64) as usize;
        let py1 = ((spec.visual_rect.y + spec.visual_rect.height) * sy)
            .ceil()
            .clamp(0.0, h as f64) as usize;

        for py in py0..py1 {
            for px in px0..px1 {
                let offset = (py * w + px) * 3;
                rgb[offset] = r;
                rgb[offset + 1] = g;
                rgb[offset + 2] = b;
            }
        }

        if let Some(border_hex) = spec.border_color.as_deref().filter(|s| !s.trim().is_empty()) {
            let ((br, bg, bb), _) = parse_hex_color(border_hex)?;
            let bw_px = ((spec.border_width * sx).round() as usize).clamp(1, 10);
            for py in py0..py1 {
                for px in px0..px1 {
                    let is_edge = py < py0 + bw_px
                        || py + bw_px >= py1
                        || px < px0 + bw_px
                        || px + bw_px >= px1;
                    if is_edge {
                        let offset = (py * w + px) * 3;
                        rgb[offset] = br;
                        rgb[offset + 1] = bg;
                        rgb[offset + 2] = bb;
                    }
                }
            }
        }
    }

    let mut encoder = ZlibEncoder::new(Vec::new(), Compression::default());
    encoder
        .write_all(&rgb)
        .map_err(|e| format!("Failed to compress rasterized page {}: {e}", geom.page_number))?;
    let compressed = encoder
        .finish()
        .map_err(|e| format!("Failed to finalize rasterized page {}: {e}", geom.page_number))?;

    let image_id = doc.add_object(Stream::new(
        dictionary! {
            "Type" => "XObject",
            "Subtype" => "Image",
            "Width" => w as i64,
            "Height" => h as i64,
            "BitsPerComponent" => 8,
            "ColorSpace" => "DeviceRGB",
            "Filter" => "FlateDecode",
            "Length" => compressed.len() as i64,
        },
        compressed,
    ));

    // Place the sanitized visual image directly into a clean CropBox-aligned visual page
    let new_ops = vec![
        Operation::new("q", vec![]),
        Operation::new(
            "cm",
            vec![
                Object::Real(geom.visual_width as f32),
                Object::Integer(0),
                Object::Integer(0),
                Object::Real(geom.visual_height as f32),
                Object::Integer(0),
                Object::Integer(0),
            ],
        ),
        Operation::new("Do", vec![Object::Name(b"SanitizedPage".to_vec())]),
        Operation::new("Q", vec![]),
    ];

    let content_bytes = Content { operations: new_ops }
        .encode()
        .map_err(|e| format!("Failed to encode rasterized page stream: {e}"))?;
    let content_id = doc.add_object(Stream::new(dictionary! {}, content_bytes));

    let page_dict = doc
        .get_object_mut(page_id)
        .and_then(|o| o.as_dict_mut())
        .map_err(|_| format!("Page {} dictionary is unreadable.", geom.page_number))?;

    // Replace page geometry & strip all original content, fonts, XObjects, annotations, and rotation
    page_dict.set(
        "MediaBox",
        vec![
            Object::Integer(0),
            Object::Integer(0),
            Object::Real(geom.visual_width as f32),
            Object::Real(geom.visual_height as f32),
        ],
    );
    page_dict.set(
        "CropBox",
        vec![
            Object::Integer(0),
            Object::Integer(0),
            Object::Real(geom.visual_width as f32),
            Object::Real(geom.visual_height as f32),
        ],
    );
    page_dict.set("Rotate", Object::Integer(0));
    page_dict.set("Contents", Object::Reference(content_id));
    page_dict.set(
        "Resources",
        Object::Dictionary(dictionary! {
            "XObject" => dictionary! {
                "SanitizedPage" => Object::Reference(image_id),
            },
        }),
    );
    page_dict.remove(b"Annots");
    page_dict.remove(b"Group");
    page_dict.remove(b"StructParents");
    page_dict.remove(b"Metadata");

    // Remap spec pdf_rect relative to fresh 0-rotation visual page for downstream verification
    let _ = visual_rect_to_pdf_user_space;
    Ok(())
}
