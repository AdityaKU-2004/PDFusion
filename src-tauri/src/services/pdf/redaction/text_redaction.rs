use std::collections::HashMap;

use lopdf::content::{Content, Operation};
use lopdf::{Document, Object, ObjectId};

use crate::utils::pdf_coordinates::{
    obj_as_f64, pdf_user_space_rect_to_visual, Matrix2D, PageGeometry, PdfUserRect, VisualRect,
};

#[derive(Debug, Clone)]
pub struct DecodedTextSpan {
    pub page_number: u32,
    pub text: String,
    pub pdf_rect: PdfUserRect,
    pub visual_rect: VisualRect,
    pub is_redaction_label: bool,
    pub glyph_rects: Vec<(usize, usize, PdfUserRect)>,
}

#[derive(Debug, Clone)]
pub struct TextRedactionOutcome {
    pub removed_count: u32,
    pub affected_hit: bool,
    pub requires_rasterization: bool,
    pub rasterization_reasons: Vec<String>,
}

#[derive(Debug, Clone)]
pub struct ParsedFontInfo {
    pub to_unicode: HashMap<u16, String>,
    pub differences: HashMap<u8, String>,
    pub widths: HashMap<u16, f64>,
    pub first_char: u16,
    pub default_width: f64,
    pub is_type3: bool,
    pub is_two_byte_cid: bool,
}

impl Default for ParsedFontInfo {
    fn default() -> Self {
        Self {
            to_unicode: HashMap::new(),
            differences: HashMap::new(),
            widths: HashMap::new(),
            first_char: 0,
            default_width: 550.0,
            is_type3: false,
            is_two_byte_cid: false,
        }
    }
}

fn glyph_name_to_str(name: &str) -> Option<&'static str> {
    match name {
        "space" => Some(" "),
        "exclam" => Some("!"),
        "quotedbl" => Some("\""),
        "numbersign" => Some("#"),
        "dollar" => Some("$"),
        "percent" => Some("%"),
        "ampersand" => Some("&"),
        "quotesingle" => Some("'"),
        "parenleft" => Some("("),
        "parenright" => Some(")"),
        "asterisk" => Some("*"),
        "plus" => Some("+"),
        "comma" => Some(","),
        "hyphen" | "minus" | "endash" => Some("-"),
        "period" => Some("."),
        "slash" => Some("/"),
        "colon" => Some(":"),
        "semicolon" => Some(";"),
        "less" => Some("<"),
        "equal" => Some("="),
        "greater" => Some(">"),
        "question" => Some("?"),
        "at" => Some("@"),
        "underscore" => Some("_"),
        _ => None,
    }
}

fn parse_tounicode_cmap(bytes: &[u8]) -> HashMap<u16, String> {
    let mut map = HashMap::new();
    let text = String::from_utf8_lossy(bytes);
    let mut in_bfchar = false;
    let mut in_bfrange = false;

    for raw_line in text.lines() {
        let line = raw_line.trim();
        if line.ends_with("beginbfchar") {
            in_bfchar = true;
            in_bfrange = false;
            continue;
        }
        if line.ends_with("endbfchar") {
            in_bfchar = false;
            continue;
        }
        if line.ends_with("beginbfrange") {
            in_bfrange = true;
            in_bfchar = false;
            continue;
        }
        if line.ends_with("endbfrange") {
            in_bfrange = false;
            continue;
        }

        if in_bfchar {
            let hex_tokens: Vec<&str> = line
                .split('<')
                .skip(1)
                .filter_map(|part| part.split('>').next())
                .collect();
            if hex_tokens.len() >= 2 {
                if let Ok(code) = u16::from_str_radix(hex_tokens[0], 16) {
                    if let Some(decoded) = decode_utf16be_hex(hex_tokens[1]) {
                        map.insert(code, decoded);
                    }
                }
            }
        } else if in_bfrange {
            let hex_tokens: Vec<&str> = line
                .split('<')
                .skip(1)
                .filter_map(|part| part.split('>').next())
                .collect();
            if hex_tokens.len() >= 3 {
                if let (Ok(start), Ok(end), Ok(dst)) = (
                    u16::from_str_radix(hex_tokens[0], 16),
                    u16::from_str_radix(hex_tokens[1], 16),
                    u16::from_str_radix(hex_tokens[2], 16),
                ) {
                    let span = (end.saturating_sub(start)).min(512);
                    for offset in 0..=span {
                        if let Some(ch) = char::from_u32((dst as u32) + (offset as u32)) {
                            map.insert(start + offset, ch.to_string());
                        }
                    }
                }
            }
        }
    }
    map
}

fn decode_utf16be_hex(hex: &str) -> Option<String> {
    let cleaned: String = hex.chars().filter(|c| c.is_ascii_hexdigit()).collect();
    if cleaned.is_empty() {
        return None;
    }
    let padded = if cleaned.len() % 2 == 1 {
        format!("0{cleaned}")
    } else {
        cleaned
    };
    let mut bytes = Vec::with_capacity(padded.len() / 2);
    for idx in (0..padded.len()).step_by(2) {
        bytes.push(u8::from_str_radix(&padded[idx..idx + 2], 16).ok()?);
    }
    if bytes.len() >= 2 && bytes.len() % 2 == 0 {
        let u16s: Vec<u16> = bytes
            .chunks_exact(2)
            .map(|c| u16::from_be_bytes([c[0], c[1]]))
            .collect();
        Some(String::from_utf16_lossy(&u16s))
    } else {
        Some(String::from_utf8_lossy(&bytes).into_owned())
    }
}

pub fn load_page_fonts(doc: &Document, page_id: ObjectId) -> HashMap<Vec<u8>, ParsedFontInfo> {
    let mut fonts_out = HashMap::new();
    let Ok((resources_opt, _)) = doc.get_page_resources(page_id) else {
        return fonts_out;
    };
    let Some(resources) = resources_opt else {
        return fonts_out;
    };
    let Ok(font_dict_obj) = resources.get(b"Font") else {
        return fonts_out;
    };
    let font_dict = match font_dict_obj {
        Object::Dictionary(d) => d.clone(),
        Object::Reference(id) => match doc.get_dictionary(*id) {
            Ok(d) => d.clone(),
            Err(_) => return fonts_out,
        },
        _ => return fonts_out,
    };

    for (font_key, font_val) in font_dict.iter() {
        let resolved_dict = match font_val {
            Object::Reference(id) => match doc.get_dictionary(*id) {
                Ok(d) => d.clone(),
                Err(_) => continue,
            },
            Object::Dictionary(d) => d.clone(),
            _ => continue,
        };

        let mut info = ParsedFontInfo::default();
        if let Ok(subtype) = resolved_dict.get(b"Subtype").and_then(|o| o.as_name_str()) {
            if subtype == "Type3" {
                info.is_type3 = true;
            }
            if subtype == "Type0" {
                info.is_two_byte_cid = true;
            }
        }

        if let Ok(fc) = resolved_dict.get(b"FirstChar").and_then(|o| o.as_i64()) {
            info.first_char = fc.max(0) as u16;
        }
        if let Ok(widths_arr) = resolved_dict.get(b"Widths").and_then(|o| o.as_array()) {
            for (idx, w_obj) in widths_arr.iter().enumerate() {
                if let Some(w) = obj_as_f64(w_obj) {
                    info.widths.insert(info.first_char + idx as u16, w);
                }
            }
        }

        if let Ok(tounicode_ref) = resolved_dict.get(b"ToUnicode").and_then(|o| o.as_reference()) {
            if let Ok(stream) = doc.get_object(tounicode_ref).and_then(|o| o.as_stream()) {
                if let Ok(decompressed) = stream.decompressed_content() {
                    info.to_unicode = parse_tounicode_cmap(&decompressed);
                } else {
                    info.to_unicode = parse_tounicode_cmap(&stream.content);
                }
            }
        }

        if let Ok(enc_obj) = resolved_dict.get(b"Encoding") {
            let enc_dict = match enc_obj {
                Object::Dictionary(d) => Some(d.clone()),
                Object::Reference(id) => doc.get_dictionary(*id).ok().cloned(),
                _ => None,
            };
            if let Some(d) = enc_dict {
                if let Ok(diffs) = d.get(b"Differences").and_then(|o| o.as_array()) {
                    let mut code: i64 = 0;
                    for item in diffs {
                        match item {
                            Object::Integer(n) => code = *n,
                            Object::Name(name_bytes) => {
                                let name = String::from_utf8_lossy(name_bytes);
                                let mapped = glyph_name_to_str(&name)
                                    .map(|s| s.to_string())
                                    .unwrap_or_else(|| {
                                        if name.len() == 1 {
                                            name.into_owned()
                                        } else {
                                            String::new()
                                        }
                                    });
                                if !mapped.is_empty() && (0..=255).contains(&code) {
                                    info.differences.insert(code as u8, mapped);
                                }
                                code += 1;
                            }
                            _ => {}
                        }
                    }
                }
            }
        }

        fonts_out.insert(font_key.clone(), info);
    }

    fonts_out
}

fn decode_pdf_bytes_with_font(bytes: &[u8], font: Option<&ParsedFontInfo>) -> String {
    if let Some(f) = font {
        if f.is_two_byte_cid && bytes.len() >= 2 && bytes.len() % 2 == 0 && !f.to_unicode.is_empty() {
            let mut out = String::new();
            for pair in bytes.chunks_exact(2) {
                let code = u16::from_be_bytes([pair[0], pair[1]]);
                if let Some(s) = f.to_unicode.get(&code) {
                    out.push_str(s);
                } else if (0x20..=0x7e).contains(&code) {
                    out.push((code as u8) as char);
                }
            }
            if !out.is_empty() {
                return out;
            }
        }

        let mut out = String::new();
        for &b in bytes {
            if let Some(s) = f.to_unicode.get(&(b as u16)) {
                out.push_str(s);
            } else if let Some(s) = f.differences.get(&b) {
                out.push_str(s);
            } else if (0x20..=0x7e).contains(&b) || b == b'\t' {
                out.push(b as char);
            } else if b >= 0xa0 {
                out.push(b as char);
            }
        }
        return out;
    }

    bytes
        .iter()
        .filter_map(|&b| {
            if (0x20..=0x7e).contains(&b) || b == b'\t' {
                Some(b as char)
            } else if b >= 0xa0 {
                Some(b as char)
            } else {
                None
            }
        })
        .collect()
}

fn estimate_glyph_advance(
    byte_code: u16,
    font: Option<&ParsedFontInfo>,
    font_size: f64,
    horiz_scale: f64,
    char_space: f64,
    word_space: f64,
) -> f64 {
    let em_width = font
        .and_then(|f| f.widths.get(&byte_code).copied())
        .unwrap_or_else(|| {
            if byte_code == 32 {
                280.0
            } else if matches!(byte_code as u8 as char, 'i' | 'l' | 'I' | '.' | ',' | ':' | ';') {
                280.0
            } else if matches!(byte_code as u8 as char, 'm' | 'w' | 'M' | 'W') {
                780.0
            } else {
                font.map(|f| f.default_width).unwrap_or(550.0)
            }
        });
    let extra_word = if byte_code == 32 { word_space } else { 0.0 };
    ((em_width / 1000.0) * font_size + char_space + extra_word) * (horiz_scale / 100.0)
}

#[derive(Debug, Clone)]
struct TextState {
    ctm: Matrix2D,
    text_matrix: Matrix2D,
    line_matrix: Matrix2D,
    font_key: Option<Vec<u8>>,
    font_size: f64,
    char_space: f64,
    word_space: f64,
    horiz_scale: f64,
    leading: f64,
    rise: f64,
    render_mode: i64,
}

impl Default for TextState {
    fn default() -> Self {
        Self {
            ctm: Matrix2D::identity(),
            text_matrix: Matrix2D::identity(),
            line_matrix: Matrix2D::identity(),
            font_key: None,
            font_size: 12.0,
            char_space: 0.0,
            word_space: 0.0,
            horiz_scale: 100.0,
            leading: 0.0,
            rise: 0.0,
            render_mode: 0,
        }
    }
}

fn compute_text_run_rect(
    state: &TextState,
    advance_width: f64,
) -> PdfUserRect {
    let fs = state.font_size.abs().max(2.0);
    // Conservative vertical ascent/descent envelope so diacritics & descenders are fully covered
    let y0 = state.rise - 0.28 * fs;
    let y1 = state.rise + 1.05 * fs;
    let x1 = advance_width.max(1.5);
    let combined = state.ctm.concat(&state.text_matrix);
    combined.transform_rect(0.0, y0, x1, y1)
}

fn slice_bytes_and_widths(
    bytes: &[u8],
    state: &TextState,
    font: Option<&ParsedFontInfo>,
) -> Vec<(Vec<u8>, f64, String)> {
    let step_two = font.map(|f| f.is_two_byte_cid && bytes.len() >= 2 && bytes.len() % 2 == 0).unwrap_or(false);
    let mut parts = Vec::new();
    if step_two {
        for chunk in bytes.chunks_exact(2) {
            let code = u16::from_be_bytes([chunk[0], chunk[1]]);
            let adv = estimate_glyph_advance(
                code,
                font,
                state.font_size,
                state.horiz_scale,
                state.char_space,
                state.word_space,
            );
            let txt = decode_pdf_bytes_with_font(chunk, font);
            parts.push((chunk.to_vec(), adv, txt));
        }
    } else {
        for &b in bytes {
            let adv = estimate_glyph_advance(
                b as u16,
                font,
                state.font_size,
                state.horiz_scale,
                state.char_space,
                state.word_space,
            );
            let txt = decode_pdf_bytes_with_font(&[b], font);
            parts.push((vec![b], adv, txt));
        }
    }
    parts
}

/// Decodes and extracts positioned text spans on a single PDF page in both PDF user space
/// and Visual PDF points. Also handles Form XObjects recursively when positioning text.
pub fn extract_page_text_spans(
    doc: &Document,
    page_number: u32,
    page_id: ObjectId,
    geom: &PageGeometry,
) -> Result<Vec<DecodedTextSpan>, String> {
    let raw_bytes = doc
        .get_page_content(page_id)
        .map_err(|e| format!("Failed to read page {page_number} content stream: {e}"))?;
    let content = Content::decode(&raw_bytes)
        .map_err(|e| format!("Failed to decode page {page_number} content stream: {e}"))?;
    let fonts = load_page_fonts(doc, page_id);

    let mut spans = Vec::new();
    let mut state = TextState::default();
    let mut stack: Vec<(Matrix2D, bool)> = Vec::new();
    let mut saw_fill_in_scope = false;
    let mut mc_stack: Vec<bool> = Vec::new();
    let mut redaction_label_depth: usize = 0;

    for op in &content.operations {
        match op.operator.as_str() {
            "q" => {
                stack.push((state.ctm, saw_fill_in_scope));
                saw_fill_in_scope = false;
            }
            "Q" => {
                if let Some((prev_ctm, prev_saw_fill)) = stack.pop() {
                    state.ctm = prev_ctm;
                    saw_fill_in_scope = prev_saw_fill;
                }
            }
            "f" | "F" | "B" | "B*" => {
                saw_fill_in_scope = true;
            }
            "BMC" | "BDC" => {
                let is_label_tag = op.operator == "BMC"
                    && matches!(
                        op.operands.first(),
                        Some(Object::Name(n)) if n.as_slice() == b"PDFusionRedactionLabel"
                    );
                mc_stack.push(is_label_tag);
                if is_label_tag {
                    redaction_label_depth += 1;
                }
            }
            "EMC" => {
                if mc_stack.pop() == Some(true) {
                    redaction_label_depth = redaction_label_depth.saturating_sub(1);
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
                    let m = Matrix2D { a, b, c, d, e, f };
                    state.ctm = state.ctm.concat(&m);
                }
            }
            "BT" => {
                state.text_matrix = Matrix2D::identity();
                state.line_matrix = Matrix2D::identity();
            }
            "ET" => {}
            "Tf" if op.operands.len() >= 2 => {
                if let Ok(name) = op.operands[0].as_name() {
                    state.font_key = Some(name.to_vec());
                }
                if let Some(sz) = obj_as_f64(&op.operands[1]) {
                    state.font_size = sz;
                }
            }
            "Tc" if !op.operands.is_empty() => {
                if let Some(v) = obj_as_f64(&op.operands[0]) {
                    state.char_space = v;
                }
            }
            "Tw" if !op.operands.is_empty() => {
                if let Some(v) = obj_as_f64(&op.operands[0]) {
                    state.word_space = v;
                }
            }
            "Tz" if !op.operands.is_empty() => {
                if let Some(v) = obj_as_f64(&op.operands[0]) {
                    state.horiz_scale = v;
                }
            }
            "TL" if !op.operands.is_empty() => {
                if let Some(v) = obj_as_f64(&op.operands[0]) {
                    state.leading = v;
                }
            }
            "Ts" if !op.operands.is_empty() => {
                if let Some(v) = obj_as_f64(&op.operands[0]) {
                    state.rise = v;
                }
            }
            "Tr" if !op.operands.is_empty() => {
                if let Ok(v) = op.operands[0].as_i64() {
                    state.render_mode = v;
                }
            }
            "Td" if op.operands.len() >= 2 => {
                if let (Some(tx), Some(ty)) = (
                    obj_as_f64(&op.operands[0]),
                    obj_as_f64(&op.operands[1]),
                ) {
                    let next = state.line_matrix.concat(&Matrix2D::translation(tx, ty));
                    state.line_matrix = next;
                    state.text_matrix = next;
                }
            }
            "TD" if op.operands.len() >= 2 => {
                if let (Some(tx), Some(ty)) = (
                    obj_as_f64(&op.operands[0]),
                    obj_as_f64(&op.operands[1]),
                ) {
                    state.leading = -ty;
                    let next = state.line_matrix.concat(&Matrix2D::translation(tx, ty));
                    state.line_matrix = next;
                    state.text_matrix = next;
                }
            }
            "Tm" if op.operands.len() >= 6 => {
                if let (Some(a), Some(b), Some(c), Some(d), Some(e), Some(f)) = (
                    obj_as_f64(&op.operands[0]),
                    obj_as_f64(&op.operands[1]),
                    obj_as_f64(&op.operands[2]),
                    obj_as_f64(&op.operands[3]),
                    obj_as_f64(&op.operands[4]),
                    obj_as_f64(&op.operands[5]),
                ) {
                    let m = Matrix2D { a, b, c, d, e, f };
                    state.line_matrix = m;
                    state.text_matrix = m;
                }
            }
            "T*" => {
                let next = state
                    .line_matrix
                    .concat(&Matrix2D::translation(0.0, -state.leading));
                state.line_matrix = next;
                state.text_matrix = next;
            }
            "Tj" | "'" | "\"" => {
                if op.operator == "'" {
                    let next = state
                        .line_matrix
                        .concat(&Matrix2D::translation(0.0, -state.leading));
                    state.line_matrix = next;
                    state.text_matrix = next;
                } else if op.operator == "\"" && op.operands.len() >= 3 {
                    if let Some(aw) = obj_as_f64(&op.operands[0]) {
                        state.word_space = aw;
                    }
                    if let Some(ac) = obj_as_f64(&op.operands[1]) {
                        state.char_space = ac;
                    }
                    let next = state
                        .line_matrix
                        .concat(&Matrix2D::translation(0.0, -state.leading));
                    state.line_matrix = next;
                    state.text_matrix = next;
                }
                let str_idx = if op.operator == "\"" { 2 } else { 0 };
                if let Some(Object::String(bytes, _)) = op.operands.get(str_idx) {
                    let font = state.font_key.as_ref().and_then(|k| fonts.get(k));
                    let glyphs = slice_bytes_and_widths(bytes, &state, font);
                    let mut total_adv = 0.0f64;
                    let mut decoded = String::new();
                    let mut glyph_rects: Vec<(usize, usize, PdfUserRect)> =
                        Vec::with_capacity(glyphs.len());
                    for (_, g_adv, g_txt) in glyphs {
                        let mut cursor_state = state.clone();
                        cursor_state.text_matrix = state
                            .text_matrix
                            .concat(&Matrix2D::translation(total_adv, 0.0));
                        let g_rect = compute_text_run_rect(&cursor_state, g_adv);
                        if !g_txt.is_empty() {
                            let start_b = decoded.len();
                            decoded.push_str(&g_txt);
                            let end_b = decoded.len();
                            glyph_rects.push((start_b, end_b, g_rect));
                        }
                        total_adv += g_adv;
                    }
                    let pdf_rect = compute_text_run_rect(&state, total_adv);
                    let is_label = redaction_label_depth > 0
                        && saw_fill_in_scope
                        && state.font_key.as_deref() == Some(b"PdfusionRedFont".as_slice());
                    if !decoded.trim().is_empty() {
                        spans.push(DecodedTextSpan {
                            page_number,
                            text: decoded,
                            pdf_rect,
                            visual_rect: pdf_user_space_rect_to_visual(pdf_rect, geom),
                            is_redaction_label: is_label,
                            glyph_rects,
                        });
                    }
                    state.text_matrix = state
                        .text_matrix
                        .concat(&Matrix2D::translation(total_adv, 0.0));
                }
            }
            "TJ" => {
                if let Some(Object::Array(arr)) = op.operands.first() {
                    let font = state.font_key.as_ref().and_then(|k| fonts.get(k));
                    let is_label = redaction_label_depth > 0
                        && saw_fill_in_scope
                        && state.font_key.as_deref() == Some(b"PdfusionRedFont".as_slice());
                    let mut combined_text = String::new();
                    let mut combined_rect: Option<PdfUserRect> = None;
                    let mut combined_glyph_rects: Vec<(usize, usize, PdfUserRect)> = Vec::new();

                    for item in arr {
                        match item {
                            Object::String(bytes, _) => {
                                let glyphs = slice_bytes_and_widths(bytes, &state, font);
                                let mut seg_adv = 0.0f64;
                                for (_, g_adv, g_txt) in glyphs {
                                    let mut cursor_state = state.clone();
                                    cursor_state.text_matrix = state
                                        .text_matrix
                                        .concat(&Matrix2D::translation(seg_adv, 0.0));
                                    let g_rect = compute_text_run_rect(&cursor_state, g_adv);
                                    if !g_txt.is_empty() {
                                        let start_b = combined_text.len();
                                        combined_text.push_str(&g_txt);
                                        let end_b = combined_text.len();
                                        combined_glyph_rects.push((start_b, end_b, g_rect));
                                        combined_rect = Some(match combined_rect {
                                            Some(prev) => prev.union(&g_rect),
                                            None => g_rect,
                                        });
                                    }
                                    seg_adv += g_adv;
                                }
                                state.text_matrix = state
                                    .text_matrix
                                    .concat(&Matrix2D::translation(seg_adv, 0.0));
                            }
                            Object::Integer(_) | Object::Real(_) => {
                                if let Some(adj) = obj_as_f64(item) {
                                    // Negative adjustment advances positively; large negative gap acts as space,
                                    // and gaps larger than 1em (>1000 units, e.g. from redacted text gaps) split spans
                                    // so surrounding kept fragments do not union across a redacted gap.
                                    let dx = (-adj / 1000.0)
                                        * state.font_size
                                        * (state.horiz_scale / 100.0);
                                    if adj < -1000.0 {
                                        if let Some(pdf_rect) = combined_rect.take() {
                                            if !combined_text.trim().is_empty() {
                                                spans.push(DecodedTextSpan {
                                                    page_number,
                                                    text: std::mem::take(&mut combined_text),
                                                    pdf_rect,
                                                    visual_rect: pdf_user_space_rect_to_visual(
                                                        pdf_rect, geom,
                                                    ),
                                                    is_redaction_label: is_label,
                                                    glyph_rects: std::mem::take(
                                                        &mut combined_glyph_rects,
                                                    ),
                                                });
                                            } else {
                                                combined_text.clear();
                                                combined_glyph_rects.clear();
                                            }
                                        } else {
                                            combined_text.clear();
                                            combined_glyph_rects.clear();
                                        }
                                    } else if adj < -180.0 && !combined_text.ends_with(' ') {
                                        combined_text.push(' ');
                                    }
                                    state.text_matrix = state
                                        .text_matrix
                                        .concat(&Matrix2D::translation(dx, 0.0));
                                }
                            }
                            _ => {}
                        }
                    }

                    if let Some(pdf_rect) = combined_rect {
                        if !combined_text.trim().is_empty() {
                            spans.push(DecodedTextSpan {
                                page_number,
                                text: combined_text,
                                pdf_rect,
                                visual_rect: pdf_user_space_rect_to_visual(pdf_rect, geom),
                                is_redaction_label: is_label,
                                glyph_rects: combined_glyph_rects,
                            });
                        }
                    }
                }
            }
            _ => {}
        }
    }

    Ok(spans)
}

/// Permanently removes text operations (or individual characters inside `Tj` / `TJ`) whose
/// PDF user-space bounding box intersects any redaction rectangle on the page.
pub fn redact_content_operations_text(
    doc: &Document,
    page_id: ObjectId,
    operations: Vec<Operation>,
    redaction_rects: &[PdfUserRect],
) -> (Vec<Operation>, TextRedactionOutcome) {
    let fonts = load_page_fonts(doc, page_id);
    let mut out_ops = Vec::with_capacity(operations.len());
    let mut state = TextState::default();
    let mut stack: Vec<Matrix2D> = Vec::new();
    let mut removed_count: u32 = 0;
    let mut affected_hit = false;
    let mut requires_rasterization = false;
    let mut rasterization_reasons: Vec<String> = Vec::new();

    for op in operations {
        match op.operator.as_str() {
            "q" => {
                stack.push(state.ctm);
                out_ops.push(op);
            }
            "Q" => {
                if let Some(prev) = stack.pop() {
                    state.ctm = prev;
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
                    state.ctm = state.ctm.concat(&Matrix2D { a, b, c, d, e, f });
                }
                out_ops.push(op);
            }
            "BT" => {
                state.text_matrix = Matrix2D::identity();
                state.line_matrix = Matrix2D::identity();
                out_ops.push(op);
            }
            "Tf" if op.operands.len() >= 2 => {
                if let Ok(name) = op.operands[0].as_name() {
                    state.font_key = Some(name.to_vec());
                }
                if let Some(sz) = obj_as_f64(&op.operands[1]) {
                    state.font_size = sz;
                }
                out_ops.push(op);
            }
            "Tc" if !op.operands.is_empty() => {
                if let Some(v) = obj_as_f64(&op.operands[0]) {
                    state.char_space = v;
                }
                out_ops.push(op);
            }
            "Tw" if !op.operands.is_empty() => {
                if let Some(v) = obj_as_f64(&op.operands[0]) {
                    state.word_space = v;
                }
                out_ops.push(op);
            }
            "Tz" if !op.operands.is_empty() => {
                if let Some(v) = obj_as_f64(&op.operands[0]) {
                    state.horiz_scale = v;
                }
                out_ops.push(op);
            }
            "TL" if !op.operands.is_empty() => {
                if let Some(v) = obj_as_f64(&op.operands[0]) {
                    state.leading = v;
                }
                out_ops.push(op);
            }
            "Ts" if !op.operands.is_empty() => {
                if let Some(v) = obj_as_f64(&op.operands[0]) {
                    state.rise = v;
                }
                out_ops.push(op);
            }
            "Tr" if !op.operands.is_empty() => {
                if let Ok(v) = op.operands[0].as_i64() {
                    state.render_mode = v;
                }
                out_ops.push(op);
            }
            "Td" if op.operands.len() >= 2 => {
                if let (Some(tx), Some(ty)) = (
                    obj_as_f64(&op.operands[0]),
                    obj_as_f64(&op.operands[1]),
                ) {
                    let next = state.line_matrix.concat(&Matrix2D::translation(tx, ty));
                    state.line_matrix = next;
                    state.text_matrix = next;
                }
                out_ops.push(op);
            }
            "TD" if op.operands.len() >= 2 => {
                if let (Some(tx), Some(ty)) = (
                    obj_as_f64(&op.operands[0]),
                    obj_as_f64(&op.operands[1]),
                ) {
                    state.leading = -ty;
                    let next = state.line_matrix.concat(&Matrix2D::translation(tx, ty));
                    state.line_matrix = next;
                    state.text_matrix = next;
                }
                out_ops.push(op);
            }
            "Tm" if op.operands.len() >= 6 => {
                if let (Some(a), Some(b), Some(c), Some(d), Some(e), Some(f)) = (
                    obj_as_f64(&op.operands[0]),
                    obj_as_f64(&op.operands[1]),
                    obj_as_f64(&op.operands[2]),
                    obj_as_f64(&op.operands[3]),
                    obj_as_f64(&op.operands[4]),
                    obj_as_f64(&op.operands[5]),
                ) {
                    let m = Matrix2D { a, b, c, d, e, f };
                    state.line_matrix = m;
                    state.text_matrix = m;
                }
                out_ops.push(op);
            }
            "T*" => {
                let next = state
                    .line_matrix
                    .concat(&Matrix2D::translation(0.0, -state.leading));
                state.line_matrix = next;
                state.text_matrix = next;
                out_ops.push(op);
            }
            "Tj" | "'" | "\"" => {
                if op.operator == "'" {
                    let next = state
                        .line_matrix
                        .concat(&Matrix2D::translation(0.0, -state.leading));
                    state.line_matrix = next;
                    state.text_matrix = next;
                    out_ops.push(Operation::new("T*", vec![]));
                } else if op.operator == "\"" && op.operands.len() >= 3 {
                    if let Some(aw) = obj_as_f64(&op.operands[0]) {
                        state.word_space = aw;
                        out_ops.push(Operation::new("Tw", vec![Object::Real(aw as f32)]));
                    }
                    if let Some(ac) = obj_as_f64(&op.operands[1]) {
                        state.char_space = ac;
                        out_ops.push(Operation::new("Tc", vec![Object::Real(ac as f32)]));
                    }
                    let next = state
                        .line_matrix
                        .concat(&Matrix2D::translation(0.0, -state.leading));
                    state.line_matrix = next;
                    state.text_matrix = next;
                    out_ops.push(Operation::new("T*", vec![]));
                }

                let str_idx = if op.operator == "\"" { 2 } else { 0 };
                let Some(Object::String(bytes, fmt)) = op.operands.get(str_idx) else {
                    out_ops.push(op);
                    continue;
                };

                let font = state.font_key.as_ref().and_then(|k| fonts.get(k));
                let glyphs = slice_bytes_and_widths(bytes, &state, font);
                let total_adv: f64 = glyphs.iter().map(|(_, a, _)| *a).sum();
                let full_rect = compute_text_run_rect(&state, total_adv);

                let intersects_any = redaction_rects.iter().any(|r| full_rect.intersects(r, 0.5));
                if !intersects_any {
                    // Preserve unredacted operation verbatim
                    if op.operator == "Tj" {
                        out_ops.push(op);
                    } else {
                        out_ops.push(Operation::new(
                            "Tj",
                            vec![Object::String(bytes.clone(), fmt.clone())],
                        ));
                    }
                    state.text_matrix = state
                        .text_matrix
                        .concat(&Matrix2D::translation(total_adv, 0.0));
                    continue;
                }

                affected_hit = true;
                if font.map(|f| f.is_type3).unwrap_or(false) {
                    requires_rasterization = true;
                    if !rasterization_reasons.iter().any(|r| r.contains("Type3")) {
                        rasterization_reasons
                            .push("Page uses custom Type3 font intersecting redaction zone".into());
                    }
                }

                // Filter out individual glyphs whose bounding boxes intersect any redaction rect
                let mut cursor_state = state.clone();
                let mut kept_array: Vec<Object> = Vec::new();
                let mut current_bytes: Vec<u8> = Vec::new();
                let mut pending_skip_width = 0.0f64;

                for (g_bytes, g_adv, _) in glyphs {
                    let g_rect = compute_text_run_rect(&cursor_state, g_adv);
                    let g_hit = redaction_rects.iter().any(|r| g_rect.intersects(r, 0.4));
                    if g_hit {
                        removed_count += 1;
                        if !current_bytes.is_empty() {
                            kept_array.push(Object::String(current_bytes.clone(), fmt.clone()));
                            current_bytes.clear();
                        }
                        pending_skip_width += g_adv;
                    } else {
                        if pending_skip_width > 0.001 {
                            let scale_denom =
                                (state.font_size * (state.horiz_scale / 100.0)).max(0.01);
                            let tj_adj = -((pending_skip_width / scale_denom) * 1000.0);
                            kept_array.push(Object::Real(tj_adj as f32));
                            pending_skip_width = 0.0;
                        }
                        current_bytes.extend(g_bytes);
                    }
                    cursor_state.text_matrix = cursor_state
                        .text_matrix
                        .concat(&Matrix2D::translation(g_adv, 0.0));
                }

                if !current_bytes.is_empty() {
                    kept_array.push(Object::String(current_bytes, fmt.clone()));
                }

                if pending_skip_width > 0.001 && !kept_array.is_empty() {
                    let scale_denom =
                        (state.font_size * (state.horiz_scale / 100.0)).max(0.01);
                    let tj_adj = -((pending_skip_width / scale_denom) * 1000.0);
                    kept_array.push(Object::Real(tj_adj as f32));
                }

                if !kept_array.is_empty() {
                    out_ops.push(Operation::new("TJ", vec![Object::Array(kept_array)]));
                }

                state.text_matrix = cursor_state.text_matrix;
            }
            "TJ" => {
                let Some(Object::Array(arr)) = op.operands.first() else {
                    out_ops.push(op);
                    continue;
                };
                let font = state.font_key.as_ref().and_then(|k| fonts.get(k));
                let mut cursor_state = state.clone();
                let mut kept_array: Vec<Object> = Vec::new();
                let mut pending_skip_width = 0.0f64;
                let mut any_removed_in_op = false;

                for item in arr {
                    match item {
                        Object::String(bytes, fmt) => {
                            let glyphs = slice_bytes_and_widths(bytes, &cursor_state, font);
                            let mut current_bytes: Vec<u8> = Vec::new();
                            for (g_bytes, g_adv, _) in glyphs {
                                let g_rect = compute_text_run_rect(&cursor_state, g_adv);
                                let g_hit =
                                    redaction_rects.iter().any(|r| g_rect.intersects(r, 0.4));
                                if g_hit {
                                    removed_count += 1;
                                    affected_hit = true;
                                    any_removed_in_op = true;
                                    if font.map(|f| f.is_type3).unwrap_or(false) {
                                        requires_rasterization = true;
                                    }
                                    if !current_bytes.is_empty() {
                                        kept_array.push(Object::String(
                                            current_bytes.clone(),
                                            fmt.clone(),
                                        ));
                                        current_bytes.clear();
                                    }
                                    pending_skip_width += g_adv;
                                } else {
                                    if pending_skip_width > 0.001 {
                                        let scale_denom =
                                            (state.font_size * (state.horiz_scale / 100.0))
                                                .max(0.01);
                                        let tj_adj =
                                            -((pending_skip_width / scale_denom) * 1000.0);
                                        kept_array.push(Object::Real(tj_adj as f32));
                                        pending_skip_width = 0.0;
                                    }
                                    current_bytes.extend(g_bytes);
                                }
                                cursor_state.text_matrix = cursor_state
                                    .text_matrix
                                    .concat(&Matrix2D::translation(g_adv, 0.0));
                            }
                            if !current_bytes.is_empty() {
                                kept_array.push(Object::String(current_bytes, fmt.clone()));
                            }
                        }
                        Object::Integer(_) | Object::Real(_) => {
                            if let Some(adj) = obj_as_f64(item) {
                                let dx = (-adj / 1000.0)
                                    * state.font_size
                                    * (state.horiz_scale / 100.0);
                                pending_skip_width += dx;
                                cursor_state.text_matrix = cursor_state
                                    .text_matrix
                                    .concat(&Matrix2D::translation(dx, 0.0));
                            }
                        }
                        _ => {}
                    }
                }

                if any_removed_in_op {
                    if pending_skip_width.abs() > 0.001 && !kept_array.is_empty() {
                        let scale_denom =
                            (state.font_size * (state.horiz_scale / 100.0)).max(0.01);
                        let tj_adj = -((pending_skip_width / scale_denom) * 1000.0);
                        kept_array.push(Object::Real(tj_adj as f32));
                    }
                    if !kept_array.is_empty() {
                        out_ops.push(Operation::new("TJ", vec![Object::Array(kept_array)]));
                    }
                } else {
                    out_ops.push(op);
                }

                state.text_matrix = cursor_state.text_matrix;
            }
            _ => out_ops.push(op),
        }
    }

    (
        out_ops,
        TextRedactionOutcome {
            removed_count,
            affected_hit,
            requires_rasterization,
            rasterization_reasons,
        },
    )
}
