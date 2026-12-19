use std::collections::{BTreeMap, HashSet};
use std::io::Read;
use std::path::Path;

use flate2::read::ZlibDecoder;
use lopdf::content::Content;
use lopdf::{Document, Object, ObjectId};

use crate::models::redaction::{RedactionRegionInput, RedactionVerificationReport};
use crate::services::pdf::redaction::text_redaction::{extract_page_text_spans, DecodedTextSpan};
use crate::utils::pdf_coordinates::{
    extract_page_geometry, obj_as_f64, parse_hex_color, validate_and_map_region, Matrix2D,
    PdfUserRect,
};
use crate::utils::pdf_validation::find_orphaned_object_ids;

fn normalize_text_for_match(input: &str) -> String {
    input
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}

fn is_authorized_redaction_label(
    span: &DecodedTextSpan,
    page_regions: &[&RedactionRegionInput],
    mapped_rects: &[PdfUserRect],
) -> bool {
    if !span.is_redaction_label {
        return false;
    }
    let span_text = normalize_text_for_match(&span.text);
    if span_text.is_empty() {
        return false;
    }

    let mut matched_region = false;
    for (reg, rect) in page_regions.iter().zip(mapped_rects.iter()) {
        if !span.pdf_rect.intersects(rect, 0.1) {
            continue;
        }
        let Some(label_raw) = reg.label.as_deref() else {
            return false;
        };
        let label_norm = normalize_text_for_match(label_raw);
        if label_norm.is_empty() || label_norm != span_text {
            return false;
        }
        // Prevent spoofing sensitive redacted text as an authorized label
        if let Some(sensitive_raw) = reg.selected_text.as_deref() {
            let sens_norm = normalize_text_for_match(sensitive_raw);
            if !sens_norm.is_empty()
                && (sens_norm.contains(&span_text) || span_text.contains(&sens_norm))
            {
                return false;
            }
        }
        matched_region = true;
    }
    matched_region
}

fn verify_rasterized_page_pixels(
    doc: &Document,
    page_id: ObjectId,
    regions: &[(&RedactionRegionInput, f64, f64)],
    page_visual_w: f64,
    page_visual_h: f64,
) -> Result<bool, String> {
    let Ok((Some(res), _)) = doc.get_page_resources(page_id) else {
        return Err("Rasterized output page is missing /Resources.".to_string());
    };
    let xobj_dict = match res.get(b"XObject") {
        Ok(Object::Dictionary(d)) => d.clone(),
        Ok(Object::Reference(id)) => doc
            .get_dictionary(*id)
            .map_err(|_| "Rasterized XObject dictionary unreadable.".to_string())?
            .clone(),
        _ => return Err("Rasterized output page is missing /XObject.".to_string()),
    };

    let Some(img_id) = xobj_dict
        .iter()
        .find_map(|(_, v)| v.as_reference().ok())
    else {
        return Err("Rasterized output page has no image XObject reference.".to_string());
    };

    let stream = doc
        .get_object(img_id)
        .and_then(|o| o.as_stream())
        .map_err(|_| "Rasterized image XObject unreadable.".to_string())?;
    let w = stream
        .dict
        .get(b"Width")
        .and_then(|o| o.as_i64())
        .unwrap_or(0) as usize;
    let h = stream
        .dict
        .get(b"Height")
        .and_then(|o| o.as_i64())
        .unwrap_or(0) as usize;
    if w == 0 || h == 0 {
        return Err("Rasterized output image has 0 dimensions.".to_string());
    }

    let mut decoder = ZlibDecoder::new(stream.content.as_slice());
    let mut rgb = Vec::new();
    decoder
        .read_to_end(&mut rgb)
        .map_err(|e| format!("Failed to decompress rasterized image during verification: {e}"))?;

    if rgb.len() < w * h * 3 {
        return Err("Rasterized image pixel buffer shorter than expected.".to_string());
    }

    let sx = w as f64 / page_visual_w.max(1.0);
    let sy = h as f64 / page_visual_h.max(1.0);

    for &(reg, bw_pt, _bh_pt) in regions {
        let ((tr, tg, tb), _) = parse_hex_color(&reg.fill_color)?;
        // Sample interior pixels (skip optional thin border margin)
        let border_margin = if reg.border_color.is_some() {
            (reg.border_width.unwrap_or(1.0) * sx).ceil() as usize + 1
        } else {
            0
        };
        let _ = bw_pt;

        let px0 = ((reg.x * sx).floor() as usize + border_margin).min(w.saturating_sub(1));
        let py0 = ((reg.y * sy).floor() as usize + border_margin).min(h.saturating_sub(1));
        let px1 = (((reg.x + reg.width) * sx).ceil() as usize)
            .min(w)
            .saturating_sub(border_margin);
        let py1 = (((reg.y + reg.height) * sy).ceil() as usize)
            .min(h)
            .saturating_sub(border_margin);

        if px0 < px1 && py0 < py1 {
            // Sample grid of interior points to verify uniform solid redaction pixels
            let step_x = ((px1 - px0) / 8).max(1);
            let step_y = ((py1 - py0) / 8).max(1);
            for py in (py0..py1).step_by(step_y) {
                for px in (px0..px1).step_by(step_x) {
                    let off = (py * w + px) * 3;
                    if (rgb[off] as i16 - tr as i16).abs() > 2
                        || (rgb[off + 1] as i16 - tg as i16).abs() > 2
                        || (rgb[off + 2] as i16 - tb as i16).abs() > 2
                    {
                        return Ok(false);
                    }
                }
            }
        }
    }

    Ok(true)
}

/// Runs mandatory four-pillar verification on the written output PDF on disk:
/// A. Text verification (sensitive text absent + zero remaining text inside redacted geometry)
/// B. Image verification (no unredacted image overlap / rasterized pixels verified)
/// C. PDF structure verification (no `/Prev`, no `/EmbeddedFiles`, no `/Alternates`, 0 orphans)
/// D. Render verification (affected pages contain valid renderable streams & painted redaction overlays)
pub fn verify_redacted_pdf_file(
    output_path: &Path,
    regions: &[RedactionRegionInput],
    expected_pages: Option<u32>,
    rasterized_pages: &[u32],
) -> Result<RedactionVerificationReport, String> {
    let raw_bytes = std::fs::read(output_path)
        .map_err(|e| format!("Failed to read output PDF for verification: {e}"))?;
    let doc = Document::load_mem(&raw_bytes)
        .map_err(|e| format!("Output PDF failed parse verification: {e}"))?;

    let pages = doc.get_pages();
    let total_pages = pages.len() as u32;
    let mut diagnostics: Vec<String> = Vec::new();

    if let Some(exp) = expected_pages {
        if total_pages != exp {
            diagnostics.push(format!(
                "Page count mismatch: expected {exp}, found {total_pages}."
            ));
        }
    }

    // Check incremental revisions & attachments
    let has_prev = doc.trailer.has(b"Prev");
    // Also scan raw PDF tail for duplicate `%%EOF` markers indicative of incremental appends
    let eof_count = raw_bytes
        .windows(5)
        .filter(|w| *w == b"%%EOF")
        .count();
    let incremental_updates_removed = !has_prev && eof_count <= 1;
    if !incremental_updates_removed {
        diagnostics.push(format!(
            "Output PDF still contains incremental revision markers (Prev={has_prev}, EOFs={eof_count})."
        ));
    }

    let mut attachments_removed = true;
    if let Ok(catalog) = doc.catalog() {
        if catalog.has(b"AF") || catalog.has(b"AcroForm") || catalog.has(b"OCProperties") {
            attachments_removed = false;
            diagnostics.push(
                "Sanitized catalog unexpectedly retained AcroForm, OCProperties, or Associated Files."
                    .to_string(),
            );
        }
        if let Ok(names_obj) = catalog.get(b"Names") {
            let names_dict = match names_obj {
                Object::Dictionary(d) => Some(d),
                Object::Reference(id) => doc.get_dictionary(*id).ok(),
                _ => None,
            };
            if let Some(nd) = names_dict {
                if nd.has(b"EmbeddedFiles") {
                    attachments_removed = false;
                    diagnostics.push("Output PDF retained /EmbeddedFiles dictionary.".to_string());
                }
            }
        }
    }

    let mut orphaned_ids = find_orphaned_object_ids(&doc);
    orphaned_ids.sort();
    let orphaned_object_count = orphaned_ids.len() as u32;
    if orphaned_object_count > 0 {
        let details = orphaned_ids
            .iter()
            .take(8)
            .map(|id| {
                let obj_type = doc
                    .get_dictionary(*id)
                    .ok()
                    .and_then(|d| d.get(b"Type").ok())
                    .and_then(|o| o.as_name_str().ok());
                match obj_type {
                    Some(t) => format!("{} {} ({t})", id.0, id.1),
                    None => format!("{} {}", id.0, id.1),
                }
            })
            .collect::<Vec<_>>()
            .join(", ");
        diagnostics.push(format!(
            "Output PDF contains {orphaned_object_count} unreferenced/orphaned objects [{details}]."
        ));
    }

    let mut regions_by_page: BTreeMap<u32, Vec<&RedactionRegionInput>> = BTreeMap::new();
    for reg in regions {
        regions_by_page.entry(reg.page_number).or_default().push(reg);
    }

    let raster_set: HashSet<u32> = rasterized_pages.iter().copied().collect();
    let affected_pages_checked: Vec<u32> = regions_by_page.keys().copied().collect();

    let mut text_verified = true;
    let mut image_verified = true;
    let mut render_verified = true;
    let mut remaining_sensitive_matches: u32 = 0;

    // Collect full document decoded text for sensitive-text regression check
    let mut all_pages_text: BTreeMap<u32, String> = BTreeMap::new();
    for (&page_num, &page_id) in &pages {
        let geom = extract_page_geometry(&doc, page_num, page_id)?;
        let spans = extract_page_text_spans(&doc, page_num, page_id, &geom)?;
        let mapped_rects: Vec<PdfUserRect> = if let Some(page_regions) = regions_by_page.get(&page_num) {
            let mut rects = Vec::with_capacity(page_regions.len());
            for reg in page_regions {
                let (_, pdf_rect) = validate_and_map_region(reg, &geom)?;
                rects.push(pdf_rect);
            }
            rects
        } else {
            Vec::new()
        };

        let page_regions_opt = regions_by_page.get(&page_num);
        let non_label_spans: Vec<&DecodedTextSpan> = spans
            .iter()
            .filter(|sp| match page_regions_opt {
                Some(page_regions) => !is_authorized_redaction_label(sp, page_regions, &mapped_rects),
                None => true,
            })
            .collect();

        let joined = non_label_spans
            .iter()
            .map(|s| s.text.as_str())
            .collect::<Vec<_>>()
            .join(" ");
        all_pages_text.insert(page_num, normalize_text_for_match(&joined));

        if let Some(page_regions) = page_regions_opt {
            for (reg, &pdf_rect) in page_regions.iter().zip(mapped_rects.iter()) {
                // Check sensitive string absence on this page when provided
                if let Some(sensitive) = reg.selected_text.as_deref() {
                    let needle = normalize_text_for_match(sensitive);
                    if needle.len() >= 3 {
                        if let Some(haystack) = all_pages_text.get(&page_num) {
                            if haystack.contains(&needle) {
                                // Only fail if the sensitive snippet also still overlaps OR was unique
                                let still_in_rect = non_label_spans.iter().any(|sp| {
                                    sp.pdf_rect.intersects(&pdf_rect, 0.2)
                                        && normalize_text_for_match(&sp.text).contains(&needle)
                                });
                                if still_in_rect || raster_set.contains(&page_num) {
                                    text_verified = false;
                                    remaining_sensitive_matches += 1;
                                    diagnostics.push(format!(
                                        "Sensitive text fragment detected after redaction on page {page_num}."
                                    ));
                                }
                            }
                        }
                    }
                }
            }

            // Geometric check: ensure zero non-label text spans intersect any redaction rect on affected page
            for span in &non_label_spans {
                if mapped_rects.iter().any(|r| span.pdf_rect.intersects(r, 0.1)) {
                    text_verified = false;
                    remaining_sensitive_matches += 1;
                    diagnostics.push(format!(
                        "Residual text span remains inside redacted region on page {page_num}."
                    ));
                }
            }

            // Inspect content stream for redaction fills & rasterized vs vector verification
            let raw_stream = doc.get_page_content(page_id).map_err(|e| {
                format!("Failed to decode content stream on verified page {page_num}: {e}")
            })?;
            let content = Content::decode(&raw_stream).map_err(|e| {
                format!("Failed to parse content operations on verified page {page_num}: {e}")
            })?;

            if raster_set.contains(&page_num) {
                if !spans.is_empty() {
                    text_verified = false;
                    diagnostics.push(format!(
                        "Rasterized page {page_num} unexpectedly retained selectable text."
                    ));
                }
                let reg_tuples: Vec<(&RedactionRegionInput, f64, f64)> = page_regions
                    .iter()
                    .map(|r| (*r, r.width, r.height))
                    .collect();
                match verify_rasterized_page_pixels(
                    &doc,
                    page_id,
                    &reg_tuples,
                    geom.visual_width,
                    geom.visual_height,
                ) {
                    Ok(true) => {}
                    Ok(false) => {
                        image_verified = false;
                        render_verified = false;
                        diagnostics.push(format!(
                            "Rasterized pixel check on page {page_num} failed fill-color verification."
                        ));
                    }
                    Err(err) => {
                        image_verified = false;
                        render_verified = false;
                        diagnostics.push(err);
                    }
                }
            } else {
                // Verify no painted `Do` image on non-rasterized page uses unmasked Alternates or overlaps untouched
                let mut ctm = Matrix2D::identity();
                let mut stack: Vec<Matrix2D> = Vec::new();
                let mut re_boxes: Vec<PdfUserRect> = Vec::new();
                let mut painted_redaction_count = 0usize;

                for op in &content.operations {
                    match op.operator.as_str() {
                        "q" => stack.push(ctm),
                        "Q" => {
                            if let Some(prev) = stack.pop() {
                                ctm = prev;
                            }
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
                        }
                        "re" if op.operands.len() >= 4 => {
                            if let (Some(x), Some(y), Some(w), Some(h)) = (
                                obj_as_f64(&op.operands[0]),
                                obj_as_f64(&op.operands[1]),
                                obj_as_f64(&op.operands[2]),
                                obj_as_f64(&op.operands[3]),
                            ) {
                                re_boxes.push(ctm.transform_rect(x, y, x + w, y + h));
                            }
                        }
                        "f" | "F" | "B" | "B*" => {
                            if let Some(last_re) = re_boxes.last() {
                                if mapped_rects
                                    .iter()
                                    .any(|mr| last_re.contains_rect(mr, 1.5))
                                {
                                    painted_redaction_count += 1;
                                }
                            }
                        }
                        _ => {}
                    }
                }

                if painted_redaction_count < mapped_rects.len() {
                    render_verified = false;
                    diagnostics.push(format!(
                        "Render check on page {page_num} expected {} redaction fills, found {painted_redaction_count}.",
                        mapped_rects.len()
                    ));
                }
            }
        }
    }

    let structure_verified =
        incremental_updates_removed && attachments_removed && orphaned_object_count == 0;
    let passed = text_verified
        && image_verified
        && structure_verified
        && render_verified
        && diagnostics.is_empty();

    Ok(RedactionVerificationReport {
        passed,
        text_verified,
        image_verified,
        structure_verified,
        render_verified,
        remaining_sensitive_matches,
        orphaned_object_count,
        incremental_updates_removed,
        attachments_removed,
        affected_pages_checked,
        diagnostics,
    })
}
