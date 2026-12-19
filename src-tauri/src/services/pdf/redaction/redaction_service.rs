use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use lopdf::content::Content;
use lopdf::{dictionary, Document, Object, ObjectId, Stream};

use crate::models::export::{build_temp_pdf_path, current_timestamp_label};
use crate::models::redaction::{
    ApplyPdfRedactionsRequest, GetPdfTextPositionsRequest, PdfTextPositionItem,
    PrepareRedactionRequest, RasterizedPageInput, RedactionPagePlan, RedactionPrepInfo,
    RedactionPreviewInfo, RedactionPreviewPageInfo, RedactionProgressPayload,
    RedactionRegionInput, RedactionResultSummary, RedactionValidationResult,
    RedactionVerificationReport, SearchPdfBoxFragment, SearchPdfMatchItem, SearchPdfTextRequest,
    ValidateRedactionRegionsRequest, VerifyRedactedPdfRequest,
};
use crate::services::pdf::redaction::image_redaction::redact_content_operations_images;
use crate::services::pdf::redaction::region_redaction::{
    append_redaction_boxes_to_operations, build_secure_rasterized_page,
    redact_content_operations_vectors, ResolvedPageRedactionSpec,
};
use crate::services::pdf::redaction::sanitization::{
    rebuild_sanitized_document, sanitize_page_annotations,
};
use crate::services::pdf::redaction::text_redaction::{
    extract_page_text_spans, redact_content_operations_text,
};
use crate::services::pdf::redaction::verification::verify_redacted_pdf_file;
use crate::utils::file_utils::normalize_file_path;
use crate::utils::pdf_coordinates::{
    extract_page_geometry, parse_hex_color, pdf_user_space_rect_to_visual,
    validate_and_map_region, PageGeometry, PdfUserRect,
};
use crate::utils::pdf_validation::{load_validated_lopdf_document, validate_output_destination};

fn check_cancelled(cancel_flag: &AtomicBool) -> Result<(), String> {
    if cancel_flag.load(Ordering::SeqCst) {
        return Err("Redaction operation was cancelled by user.".to_string());
    }
    Ok(())
}

fn ensure_not_source_file(source: &Path, target: &Path) -> Result<(), String> {
    if normalize_file_path(source) == normalize_file_path(target) {
        return Err(
            "Redacted output PDF cannot overwrite the original source document. Choose a different filename or folder."
                .to_string(),
        );
    }
    Ok(())
}

fn analyze_and_plan_pages(
    doc: &mut Document,
    regions: &[RedactionRegionInput],
    raster_preference: &str,
) -> Result<
    (
        BTreeMap<u32, PageGeometry>,
        BTreeMap<u32, Vec<ResolvedPageRedactionSpec>>,
        RedactionPrepInfo,
    ),
    String,
> {
    let pages = doc.get_pages();
    let total_pages = pages.len() as u32;
    if regions.is_empty() {
        return Err("At least one redaction region is required.".to_string());
    }

    let mut geom_by_page: BTreeMap<u32, PageGeometry> = BTreeMap::new();
    for (&page_num, &page_id) in &pages {
        geom_by_page.insert(page_num, extract_page_geometry(doc, page_num, page_id)?);
    }

    let mut specs_by_page: BTreeMap<u32, Vec<ResolvedPageRedactionSpec>> = BTreeMap::new();
    for region in regions {
        if region.page_number == 0 || region.page_number > total_pages {
            return Err(format!(
                "Invalid page number {} (source PDF has {total_pages} pages).",
                region.page_number
            ));
        }
        parse_hex_color(&region.fill_color)?;
        if let Some(border_hex) = region.border_color.as_deref().filter(|s| !s.trim().is_empty()) {
            parse_hex_color(border_hex)?;
        }

        let geom = geom_by_page
            .get(&region.page_number)
            .ok_or_else(|| format!("Page {} geometry missing.", region.page_number))?;
        let (visual_rect, pdf_rect) = validate_and_map_region(region, geom)?;

        specs_by_page
            .entry(region.page_number)
            .or_default()
            .push(ResolvedPageRedactionSpec {
                visual_rect,
                pdf_rect,
                fill_color: region.fill_color.clone(),
                border_color: region.border_color.clone(),
                border_width: region.border_width.unwrap_or(1.0),
                label: region.label.clone().unwrap_or_default(),
            });
    }

    let mut affected_pages = Vec::new();
    let mut rasterization_pages = Vec::new();
    let mut page_plans = Vec::new();
    let mut warnings = Vec::new();

    if let Ok(catalog) = doc.catalog() {
        if catalog.has(b"OCProperties") {
            warnings.push(
                "Optional Content layers (OCGs) detected and will be stripped during sanitization."
                    .to_string(),
            );
        }
        if catalog.has(b"AcroForm") {
            warnings.push(
                "Interactive form fields (AcroForm) detected and will be scrubbed from output."
                    .to_string(),
            );
        }
        if let Ok(names_obj) = catalog.get(b"Names") {
            let has_files = match names_obj {
                Object::Dictionary(d) => d.has(b"EmbeddedFiles"),
                Object::Reference(id) => doc
                    .get_dictionary(*id)
                    .map(|d| d.has(b"EmbeddedFiles"))
                    .unwrap_or(false),
                _ => false,
            };
            if has_files {
                warnings.push(
                    "Embedded file attachments detected and will be permanently removed."
                        .to_string(),
                );
            }
        }
    }

    // Dry-run each affected page with a cloned working document to detect complex constructs
    let mut probe_doc = doc.clone();
    for (&page_num, specs) in &specs_by_page {
        affected_pages.push(page_num);
        let Some(&page_id) = pages.get(&page_num) else {
            continue;
        };

        let raw_bytes = probe_doc.get_page_content(page_id).unwrap_or_default();
        let ops = Content::decode(&raw_bytes)
            .map(|c| c.operations)
            .unwrap_or_default();

        let pdf_rects: Vec<PdfUserRect> = specs.iter().map(|s| s.pdf_rect).collect();
        let rect_colors: Vec<(PdfUserRect, String)> = specs
            .iter()
            .map(|s| (s.pdf_rect, s.fill_color.clone()))
            .collect();

        let (ops_after_text, text_out) =
            redact_content_operations_text(&probe_doc, page_id, ops, &pdf_rects);
        let (ops_after_img, img_out) =
            redact_content_operations_images(&mut probe_doc, page_id, ops_after_text, &rect_colors);
        let (_, vec_out) = redact_content_operations_vectors(ops_after_img, &pdf_rects);

        let mut reasons = Vec::new();
        reasons.extend(text_out.rasterization_reasons);
        reasons.extend(img_out.rasterization_reasons);
        reasons.extend(vec_out.rasterization_reasons);

        let mut requires_raster = !reasons.is_empty();
        if raster_preference == "rasterize-affected" {
            requires_raster = true;
            if reasons.is_empty() {
                reasons.push("Secure rasterization requested by export preference".to_string());
            }
        } else if raster_preference == "native-only" && requires_raster {
            // Keep `requires_raster = true` so fail-closed check can explain limitation
        }

        if requires_raster {
            rasterization_pages.push(page_num);
        }

        page_plans.push(RedactionPagePlan {
            page_number: page_num,
            region_count: specs.len() as u32,
            requires_rasterization: requires_raster,
            reasons,
            has_text_targets: text_out.affected_hit,
            has_image_targets: img_out.affected_hit,
            has_vector_targets: vec_out.affected_hit,
        });
    }

    let can_proceed_native_only = page_plans.iter().all(|p| !p.requires_rasterization);
    let prep = RedactionPrepInfo {
        total_pages,
        affected_pages,
        rasterization_pages,
        page_plans,
        warnings,
        can_proceed_native_only,
    };

    Ok((geom_by_page, specs_by_page, prep))
}

pub fn get_pdf_text_positions(
    request: &GetPdfTextPositionsRequest,
) -> Result<Vec<PdfTextPositionItem>, String> {
    let doc = load_validated_lopdf_document(
        Path::new(&request.source_path),
        request.password.as_deref(),
    )?;
    let pages = doc.get_pages();
    let &page_id = pages.get(&request.page_number).ok_or_else(|| {
        format!(
            "Page {} does not exist (document has {} pages).",
            request.page_number,
            pages.len()
        )
    })?;
    let geom = extract_page_geometry(&doc, request.page_number, page_id)?;
    let spans = extract_page_text_spans(&doc, request.page_number, page_id, &geom)?;

    Ok(spans
        .into_iter()
        .map(|s| PdfTextPositionItem {
            page_number: s.page_number,
            text: s.text,
            x: s.visual_rect.x,
            y: s.visual_rect.y,
            width: s.visual_rect.width,
            height: s.visual_rect.height,
        })
        .collect())
}

pub fn search_pdf_text(request: &SearchPdfTextRequest) -> Result<Vec<SearchPdfMatchItem>, String> {
    let needle_raw = request.query.trim();
    if needle_raw.is_empty() {
        return Ok(Vec::new());
    }

    let doc = load_validated_lopdf_document(
        Path::new(&request.source_path),
        request.password.as_deref(),
    )?;
    let pages = doc.get_pages();
    let needle_cmp = if request.case_sensitive {
        needle_raw.to_string()
    } else {
        needle_raw.to_lowercase()
    };

    let mut matches: Vec<SearchPdfMatchItem> = Vec::new();
    let mut seq = 1u32;

    for (&page_num, &page_id) in &pages {
        let geom = extract_page_geometry(&doc, page_num, page_id)?;
        let spans = extract_page_text_spans(&doc, page_num, page_id, &geom)?;
        if spans.is_empty() {
            continue;
        }

        // Group horizontally aligned spans on the same visual Y line so multi-span words match reliably
        let mut sorted = spans;
        sorted.sort_by(|a, b| {
            let ay = a.visual_rect.y;
            let by = b.visual_rect.y;
            if (ay - by).abs() < 4.5 {
                a.visual_rect.x.total_cmp(&b.visual_rect.x)
            } else {
                ay.total_cmp(&by)
            }
        });

        let mut lines: Vec<Vec<usize>> = Vec::new();
        for idx in 0..sorted.len() {
            if let Some(last_line) = lines.last_mut() {
                let first_in_line = &sorted[last_line[0]];
                if (first_in_line.visual_rect.y - sorted[idx].visual_rect.y).abs() < 6.0 {
                    last_line.push(idx);
                    continue;
                }
            }
            lines.push(vec![idx]);
        }

        for line_indices in lines {
            // Concatenate spans on the visual line tracking exact character-offset -> span mapping
            let mut line_text = String::new();
            let mut span_char_ranges: Vec<(usize, usize, usize)> = Vec::new();

            for &sp_idx in &line_indices {
                let sp = &sorted[sp_idx];
                if !line_text.is_empty() {
                    let prev_sp = &sorted[*span_char_ranges.last().map(|(_, _, i)| i).unwrap_or(&sp_idx)];
                    let gap = sp.visual_rect.x - (prev_sp.visual_rect.x + prev_sp.visual_rect.width);
                    if gap > 2.2 && !line_text.ends_with(' ') && !sp.text.starts_with(' ') {
                        line_text.push(' ');
                    }
                }
                let start_byte = line_text.len();
                line_text.push_str(&sp.text);
                let end_byte = line_text.len();
                span_char_ranges.push((start_byte, end_byte, sp_idx));
            }

            let hay_cmp = if request.case_sensitive {
                line_text.clone()
            } else {
                line_text.to_lowercase()
            };

            let mut search_start = 0usize;
            while let Some(rel_idx) = hay_cmp[search_start..].find(&needle_cmp) {
                let match_start = search_start + rel_idx;
                let match_end = match_start + needle_cmp.len();
                let matched_slice = line_text
                    .get(match_start..match_end)
                    .unwrap_or(needle_raw)
                    .to_string();

                let mut box_fragments: Vec<SearchPdfBoxFragment> = Vec::new();
                for &(sp_start, sp_end, sp_idx) in &span_char_ranges {
                    if sp_end <= match_start || sp_start >= match_end {
                        continue;
                    }
                    let sp = &sorted[sp_idx];
                    let local_match_start = match_start.saturating_sub(sp_start);
                    let local_match_end = match_end.min(sp_end).saturating_sub(sp_start);
                    let frag_visual = if !sp.glyph_rects.is_empty() {
                        let mut union_pdf: Option<PdfUserRect> = None;
                        for &(gs, ge, g_rect) in &sp.glyph_rects {
                            if ge > local_match_start && gs < local_match_end {
                                union_pdf = Some(match union_pdf {
                                    Some(prev) => prev.union(&g_rect),
                                    None => g_rect,
                                });
                            }
                        }
                        union_pdf.map(|u| pdf_user_space_rect_to_visual(u, &geom))
                    } else {
                        None
                    };
                    let (fx, fy, fw, fh) = if let Some(vr) = frag_visual {
                        (vr.x, vr.y, vr.width.max(4.0), vr.height.max(6.0))
                    } else {
                        let sp_len = (sp_end - sp_start).max(1) as f64;
                        let local_s = local_match_start as f64 / sp_len;
                        let local_e = local_match_end as f64 / sp_len;
                        (
                            sp.visual_rect.x + sp.visual_rect.width * local_s,
                            sp.visual_rect.y,
                            (sp.visual_rect.width * (local_e - local_s)).max(4.0),
                            sp.visual_rect.height.max(6.0),
                        )
                    };
                    box_fragments.push(SearchPdfBoxFragment {
                        page_number: page_num,
                        x: (fx * 100.0).round() / 100.0,
                        y: (fy * 100.0).round() / 100.0,
                        width: (fw * 100.0).round() / 100.0,
                        height: (fh * 100.0).round() / 100.0,
                    });
                }

                if let Some(first) = box_fragments.first() {
                    let mut min_x = first.x;
                    let mut min_y = first.y;
                    let mut max_x = first.x + first.width;
                    let mut max_y = first.y + first.height;
                    for frag in &box_fragments[1..] {
                        min_x = min_x.min(frag.x);
                        min_y = min_y.min(frag.y);
                        max_x = max_x.max(frag.x + frag.width);
                        max_y = max_y.max(frag.y + frag.height);
                    }

                    matches.push(SearchPdfMatchItem {
                        id: format!("match-{page_num}-{seq}"),
                        page_number: page_num,
                        matched_text: matched_slice,
                        snippet: line_text.trim().to_string(),
                        x: min_x,
                        y: min_y,
                        width: (max_x - min_x).max(4.0),
                        height: (max_y - min_y).max(6.0),
                        boxes: box_fragments,
                    });
                    seq += 1;
                }

                search_start = match_end.max(search_start + 1);
                if search_start >= hay_cmp.len() {
                    break;
                }
            }
        }
    }

    Ok(matches)
}

pub fn prepare_redaction(request: &PrepareRedactionRequest) -> Result<RedactionPrepInfo, String> {
    let mut doc = load_validated_lopdf_document(
        Path::new(&request.source_path),
        request.password.as_deref(),
    )?;
    let pref = request
        .raster_preference
        .as_deref()
        .unwrap_or("auto");
    let (_, _, prep) = analyze_and_plan_pages(&mut doc, &request.regions, pref)?;
    Ok(prep)
}

pub fn validate_redaction_regions(
    request: &ValidateRedactionRegionsRequest,
) -> RedactionValidationResult {
    let mut errors = Vec::new();
    let mut warnings = Vec::new();

    if request.regions.is_empty() {
        errors.push("Add at least one redaction rectangle or text region before exporting.".into());
        return RedactionValidationResult {
            valid: false,
            region_count: 0,
            affected_pages: vec![],
            errors,
            warnings,
        };
    }

    let mut doc = match load_validated_lopdf_document(
        Path::new(&request.source_path),
        request.password.as_deref(),
    ) {
        Ok(d) => d,
        Err(err) => {
            errors.push(err);
            return RedactionValidationResult {
                valid: false,
                region_count: request.regions.len() as u32,
                affected_pages: vec![],
                errors,
                warnings,
            };
        }
    };

    match analyze_and_plan_pages(&mut doc, &request.regions, "auto") {
        Ok((_, _, prep)) => {
            warnings = prep.warnings;
            RedactionValidationResult {
                valid: true,
                region_count: request.regions.len() as u32,
                affected_pages: prep.affected_pages,
                errors,
                warnings,
            }
        }
        Err(err) => {
            errors.push(err);
            RedactionValidationResult {
                valid: false,
                region_count: request.regions.len() as u32,
                affected_pages: vec![],
                errors,
                warnings,
            }
        }
    }
}

pub fn get_redaction_preview_info(
    request: &PrepareRedactionRequest,
) -> Result<RedactionPreviewInfo, String> {
    let mut doc = load_validated_lopdf_document(
        Path::new(&request.source_path),
        request.password.as_deref(),
    )?;
    let pref = request.raster_preference.as_deref().unwrap_or("auto");
    let (geom_by_page, specs_by_page, prep) =
        analyze_and_plan_pages(&mut doc, &request.regions, pref)?;

    let plan_map: HashMap<u32, &RedactionPagePlan> =
        prep.page_plans.iter().map(|p| (p.page_number, p)).collect();

    let mut pages_out = Vec::with_capacity(geom_by_page.len());
    for (&page_num, geom) in &geom_by_page {
        let plan = plan_map.get(&page_num).copied();
        let region_count = specs_by_page
            .get(&page_num)
            .map(|v| v.len() as u32)
            .unwrap_or(0);
        pages_out.push(RedactionPreviewPageInfo {
            page_number: page_num,
            visual_width: geom.visual_width,
            visual_height: geom.visual_height,
            rotation: geom.rotation,
            region_count,
            requires_rasterization: plan.map(|p| p.requires_rasterization).unwrap_or(false),
            reasons: plan.map(|p| p.reasons.clone()).unwrap_or_default(),
        });
    }

    Ok(RedactionPreviewInfo {
        total_pages: prep.total_pages,
        total_regions: request.regions.len() as u32,
        affected_pages: prep.affected_pages,
        rasterized_pages: prep.rasterization_pages,
        pages: pages_out,
        warnings: prep.warnings,
    })
}

pub fn verify_redacted_pdf(
    request: &VerifyRedactedPdfRequest,
) -> Result<RedactionVerificationReport, String> {
    let rasterized = request.rasterized_pages.as_deref().unwrap_or(&[]);
    verify_redacted_pdf_file(
        Path::new(&request.output_path),
        &request.regions,
        request.expected_pages,
        rasterized,
    )
}

pub fn apply_pdf_redactions_with_progress<F>(
    request: &ApplyPdfRedactionsRequest,
    cancel_flag: Arc<AtomicBool>,
    mut on_progress: F,
) -> Result<RedactionResultSummary, String>
where
    F: FnMut(RedactionProgressPayload),
{
    cancel_flag.store(false, Ordering::SeqCst);

    let source_path = Path::new(&request.source_path);
    let output_path = PathBuf::from(&request.output_path);
    ensure_not_source_file(source_path, &output_path)?;
    validate_output_destination(&output_path, request.overwrite)?;

    on_progress(RedactionProgressPayload {
        stage: "loading".to_string(),
        percent: 6,
        message: "Loading source PDF...".to_string(),
        current_page: None,
        total_pages: None,
    });

    let mut working_doc = load_validated_lopdf_document(source_path, request.password.as_deref())?;
    check_cancelled(&cancel_flag)?;

    on_progress(RedactionProgressPayload {
        stage: "analyzing".to_string(),
        percent: 16,
        message: "Analyzing page content and coordinate geometry...".to_string(),
        current_page: Some(1),
        total_pages: Some(working_doc.get_pages().len() as u32),
    });

    let pref = request.raster_preference.as_deref().unwrap_or("auto");
    let (geom_by_page, specs_by_page, prep) =
        analyze_and_plan_pages(&mut working_doc, &request.regions, pref)?;

    let total_pages = prep.total_pages;
    let pages = working_doc.get_pages();

    let raster_input_map: HashMap<u32, &RasterizedPageInput> = request
        .rasterized_pages
        .as_deref()
        .unwrap_or(&[])
        .iter()
        .map(|r| (r.page_number, r))
        .collect();

    if pref == "native-only" && !prep.can_proceed_native_only {
        return Err(
            "One or more pages contain complex vector/image/form constructs that cannot be safely redacted without rasterization. Enable secure rasterization fallback to continue."
                .to_string(),
        );
    }

    let mut rasterized_pages_used: Vec<u32> = Vec::new();
    let mut warnings = prep.warnings.clone();
    let affected_total = specs_by_page.len().max(1);

    for (idx, (&page_num, specs)) in specs_by_page.iter().enumerate() {
        check_cancelled(&cancel_flag)?;
        let &page_id = pages
            .get(&page_num)
            .ok_or_else(|| format!("Page {page_num} not found in document."))?;
        let geom = geom_by_page
            .get(&page_num)
            .ok_or_else(|| format!("Page {page_num} geometry missing."))?;

        let plan_requires_raster = prep
            .page_plans
            .iter()
            .find(|p| p.page_number == page_num)
            .map(|p| p.requires_rasterization)
            .unwrap_or(false);

        let use_raster = plan_requires_raster || pref == "rasterize-affected";

        if use_raster {
            let Some(raster_input) = raster_input_map.get(&page_num) else {
                return Err(format!(
                    "Page {page_num} requires secure rasterization fallback, but no rendered page bitmap was supplied."
                ));
            };

            on_progress(RedactionProgressPayload {
                stage: "processing-images".to_string(),
                percent: (24 + ((idx + 1) * 42 / affected_total)) as u8,
                message: format!(
                    "Applying secure rasterization & scrubbing page {page_num}..."
                ),
                current_page: Some(page_num),
                total_pages: Some(total_pages),
            });

            build_secure_rasterized_page(&mut working_doc, page_id, geom, raster_input, specs)?;
            rasterized_pages_used.push(page_num);
            continue;
        }

        // Native content-stream permanent redaction (text -> images -> vectors -> annotations)
        let raw_bytes = working_doc
            .get_page_content(page_id)
            .map_err(|e| format!("Failed to load page {page_num} content stream: {e}"))?;
        let content = Content::decode(&raw_bytes)
            .map_err(|e| format!("Failed to decode page {page_num} content operations: {e}"))?;

        let pdf_rects: Vec<PdfUserRect> = specs.iter().map(|s| s.pdf_rect).collect();
        let rect_colors: Vec<(PdfUserRect, String)> = specs
            .iter()
            .map(|s| (s.pdf_rect, s.fill_color.clone()))
            .collect();

        on_progress(RedactionProgressPayload {
            stage: "processing-text".to_string(),
            percent: (24 + ((idx + 1) * 14 / affected_total)) as u8,
            message: format!("Removing redacted text operations on page {page_num}..."),
            current_page: Some(page_num),
            total_pages: Some(total_pages),
        });

        let (ops_after_text, text_outcome) =
            redact_content_operations_text(&working_doc, page_id, content.operations, &pdf_rects);
        if text_outcome.requires_rasterization {
            return Err(format!(
                "Page {page_num} requires secure rasterization fallback for safe text removal."
            ));
        }

        on_progress(RedactionProgressPayload {
            stage: "processing-images".to_string(),
            percent: (38 + ((idx + 1) * 14 / affected_total)) as u8,
            message: format!("Scrubbing intersecting images on page {page_num}..."),
            current_page: Some(page_num),
            total_pages: Some(total_pages),
        });

        let (ops_after_img, img_outcome) = redact_content_operations_images(
            &mut working_doc,
            page_id,
            ops_after_text,
            &rect_colors,
        );
        if img_outcome.requires_rasterization {
            return Err(format!(
                "Page {page_num} requires secure rasterization fallback for partial image masking."
            ));
        }

        on_progress(RedactionProgressPayload {
            stage: "processing-vectors".to_string(),
            percent: (52 + ((idx + 1) * 14 / affected_total)) as u8,
            message: format!("Sanitizing vector paths on page {page_num}..."),
            current_page: Some(page_num),
            total_pages: Some(total_pages),
        });

        let (mut ops_after_vec, vec_outcome) =
            redact_content_operations_vectors(ops_after_img, &pdf_rects);
        if vec_outcome.requires_rasterization {
            return Err(format!(
                "Page {page_num} requires secure rasterization fallback for overlapping vectors."
            ));
        }

        // Paint solid redaction rectangles AFTER content removal
        append_redaction_boxes_to_operations(
            &mut working_doc,
            page_id,
            &mut ops_after_vec,
            specs,
        )?;

        // Update page XObject dictionary if images were removed or pixel-masked
        if !img_outcome.removed_xobject_keys.is_empty()
            || !img_outcome.new_xobject_entries.is_empty()
        {
            update_page_xobjects(
                &mut working_doc,
                page_id,
                &img_outcome.removed_xobject_keys,
                &img_outcome.new_xobject_entries,
            );
        }

        // Write updated page content stream replacing all prior multi-stream segments cleanly
        let encoded = Content {
            operations: ops_after_vec,
        }
        .encode()
        .map_err(|e| format!("Failed to encode redacted stream for page {page_num}: {e}"))?;
        let new_stream_id = working_doc.add_object(Stream::new(dictionary! {}, encoded));
        if let Ok(page_mut) = working_doc
            .get_object_mut(page_id)
            .and_then(|o| o.as_dict_mut())
        {
            page_mut.set("Contents", Object::Reference(new_stream_id));
        }

        // Strip intersecting annotations / widgets on this page
        sanitize_page_annotations(&mut working_doc, page_id, &pdf_rects);
    }

    check_cancelled(&cancel_flag)?;

    on_progress(RedactionProgressPayload {
        stage: "sanitizing".to_string(),
        percent: 72,
        message: "Sanitizing PDF object graph and removing unreferenced resources...".to_string(),
        current_page: Some(total_pages),
        total_pages: Some(total_pages),
    });

    // Rebuild completely fresh document (no unreferenced objects, no incremental revisions, no attachments)
    let mut sanitized_doc = rebuild_sanitized_document(&working_doc, &pages)?;
    check_cancelled(&cancel_flag)?;

    on_progress(RedactionProgressPayload {
        stage: "writing".to_string(),
        percent: 82,
        message: "Writing sanitized PDF to temporary file...".to_string(),
        current_page: Some(total_pages),
        total_pages: Some(total_pages),
    });

    let temp_path = build_temp_pdf_path(&output_path);
    if let Err(err) = sanitized_doc.save(&temp_path) {
        let _ = std::fs::remove_file(&temp_path);
        return Err(format!("Failed to write redacted temporary PDF: {err}"));
    }

    on_progress(RedactionProgressPayload {
        stage: "verifying".to_string(),
        percent: 92,
        message: "Verifying text, image, structure, and render integrity...".to_string(),
        current_page: Some(total_pages),
        total_pages: Some(total_pages),
    });

    // Adjust regions for verification when page was rasterized (since rasterized pages normalize Rotate=0)
    let raster_set: HashSet<u32> = rasterized_pages_used.iter().copied().collect();
    let verification_report = match verify_redacted_pdf_file(
        &temp_path,
        &request.regions,
        Some(total_pages),
        &rasterized_pages_used,
    ) {
        Ok(report) => report,
        Err(err) => {
            let _ = std::fs::remove_file(&temp_path);
            return Err(format!("Redaction verification failed: {err}"));
        }
    };

    if !verification_report.passed {
        let diag_msg = if verification_report.diagnostics.is_empty() {
            "One or more mandatory verification checks failed.".to_string()
        } else {
            verification_report.diagnostics.join(" | ")
        };
        let _ = std::fs::remove_file(&temp_path);
        return Err(format!(
            "Verification failed — unsafe output was discarded: {diag_msg}"
        ));
    }

    if output_path.exists() && request.overwrite {
        if let Err(err) = std::fs::remove_file(&output_path) {
            let _ = std::fs::remove_file(&temp_path);
            return Err(format!("Failed to replace existing output file: {err}"));
        }
    }

    if let Err(err) = std::fs::rename(&temp_path, &output_path) {
        let _ = std::fs::remove_file(&temp_path);
        return Err(format!("Failed to move verified redacted PDF to destination: {err}"));
    }

    let meta = std::fs::metadata(&output_path)
        .map_err(|e| format!("Unable to inspect finalized PDF size: {e}"))?;

    if !raster_set.is_empty() {
        warnings.push(format!(
            "Secure rasterization fallback applied to page(s): {}. Original selectable text/vectors on those pages were permanently flattened into sanitized pixels.",
            rasterized_pages_used
                .iter()
                .map(|p| p.to_string())
                .collect::<Vec<_>>()
                .join(", ")
        ));
    }

    let output_file_name = output_path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("PDFusion_Redacted.pdf")
        .to_string();
    let output_directory = output_path
        .parent()
        .map(normalize_file_path)
        .unwrap_or_default();

    on_progress(RedactionProgressPayload {
        stage: "completed".to_string(),
        percent: 100,
        message: "Redaction completed and verification passed.".to_string(),
        current_page: Some(total_pages),
        total_pages: Some(total_pages),
    });

    Ok(RedactionResultSummary {
        output_path: normalize_file_path(&output_path),
        output_file_name,
        output_directory,
        output_size_bytes: meta.len(),
        processed_page_count: specs_by_page.len() as u32,
        total_pages,
        redacted_region_count: request.regions.len() as u32,
        rasterized_used: !rasterized_pages_used.is_empty(),
        rasterized_pages: rasterized_pages_used,
        verification: verification_report,
        completed_at: current_timestamp_label(),
        warnings,
    })
}

fn update_page_xobjects(
    doc: &mut Document,
    page_id: ObjectId,
    removed_keys: &HashSet<Vec<u8>>,
    added_entries: &HashMap<Vec<u8>, ObjectId>,
) {
    let Ok(page_dict) = doc.get_dictionary(page_id).cloned() else {
        return;
    };

    let mut res_dict = match page_dict.get(b"Resources") {
        Ok(Object::Dictionary(d)) => d.clone(),
        Ok(Object::Reference(id)) => doc.get_dictionary(*id).cloned().unwrap_or_default(),
        _ => return,
    };

    let mut xobj_dict = match res_dict.get(b"XObject") {
        Ok(Object::Dictionary(d)) => d.clone(),
        Ok(Object::Reference(id)) => doc.get_dictionary(*id).cloned().unwrap_or_default(),
        _ => lopdf::Dictionary::new(),
    };

    for key in removed_keys {
        xobj_dict.remove(key);
    }
    for (key, &obj_id) in added_entries {
        xobj_dict.set(key.clone(), Object::Reference(obj_id));
    }

    res_dict.set("XObject", Object::Dictionary(xobj_dict));
    if let Ok(page_mut) = doc.get_object_mut(page_id).and_then(|o| o.as_dict_mut()) {
        page_mut.set("Resources", Object::Dictionary(res_dict));
    }
}
