use lopdf::{Dictionary, Document, Object, ObjectId};

use crate::models::redaction::RedactionRegionInput;
use crate::utils::pdf_validation::{extract_effective_page_rotation, resolve_inherited_attribute};

/// Axis-aligned rectangle in **Visual PDF Points** (top-left origin relative to the visible
/// CropBox after applying clockwise `/Rotate` at scale 1.0).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct VisualRect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

/// Axis-aligned rectangle in **PDF User Space** (unrotated bottom-left origin in PDF points).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct PdfUserRect {
    pub x0: f64,
    pub y0: f64,
    pub x1: f64,
    pub y1: f64,
}

impl PdfUserRect {
    pub fn from_bounds(x0: f64, y0: f64, x1: f64, y1: f64) -> Self {
        Self {
            x0: x0.min(x1),
            y0: y0.min(y1),
            x1: x0.max(x1),
            y1: y0.max(y1),
        }
    }

    pub fn width(&self) -> f64 {
        (self.x1 - self.x0).max(0.0)
    }

    pub fn height(&self) -> f64 {
        (self.y1 - self.y0).max(0.0)
    }

    pub fn intersects(&self, other: &PdfUserRect, tolerance: f64) -> bool {
        self.x0 < other.x1 + tolerance
            && self.x1 > other.x0 - tolerance
            && self.y0 < other.y1 + tolerance
            && self.y1 > other.y0 - tolerance
    }

    pub fn contains_point(&self, x: f64, y: f64, tolerance: f64) -> bool {
        x >= self.x0 - tolerance
            && x <= self.x1 + tolerance
            && y >= self.y0 - tolerance
            && y <= self.y1 + tolerance
    }

    pub fn contains_rect(&self, other: &PdfUserRect, tolerance: f64) -> bool {
        other.x0 >= self.x0 - tolerance
            && other.x1 <= self.x1 + tolerance
            && other.y0 >= self.y0 - tolerance
            && other.y1 <= self.y1 + tolerance
    }

    pub fn union(&self, other: &PdfUserRect) -> PdfUserRect {
        PdfUserRect {
            x0: self.x0.min(other.x0),
            y0: self.y0.min(other.y0),
            x1: self.x1.max(other.x1),
            y1: self.y1.max(other.y1),
        }
    }
}

/// Extracted geometry metadata for a single PDF page.
#[derive(Debug, Clone, Copy)]
pub struct PageGeometry {
    pub page_number: u32,
    pub media_box: PdfUserRect,
    pub crop_box: PdfUserRect,
    pub rotation: i64,
    pub visual_width: f64,
    pub visual_height: f64,
}

fn parse_rect_array(doc: &Document, dict: &Dictionary, key: &[u8]) -> Option<PdfUserRect> {
    let obj = dict.get(key).ok()?;
    let arr = match obj {
        Object::Array(a) => a,
        Object::Reference(id) => doc.get_object(*id).ok()?.as_array().ok()?,
        _ => return None,
    };
    if arr.len() != 4 {
        return None;
    }
    let mut nums = [0.0f64; 4];
    for (idx, item) in arr.iter().enumerate() {
        nums[idx] = match item {
            Object::Integer(v) => *v as f64,
            Object::Real(v) => *v as f64,
            _ => return None,
        };
    }
    Some(PdfUserRect::from_bounds(nums[0], nums[1], nums[2], nums[3]))
}

pub fn extract_page_geometry(
    doc: &Document,
    page_number: u32,
    page_id: ObjectId,
) -> Result<PageGeometry, String> {
    let media_obj = resolve_inherited_attribute(doc, page_id, b"MediaBox")
        .ok_or_else(|| format!("Page {page_number} is missing a MediaBox."))?;
    let mut temp_dict = Dictionary::new();
    temp_dict.set("MediaBox", media_obj);
    let media_box = parse_rect_array(doc, &temp_dict, b"MediaBox")
        .ok_or_else(|| format!("Page {page_number} has an invalid MediaBox."))?;

    let crop_box = match resolve_inherited_attribute(doc, page_id, b"CropBox") {
        Some(crop_obj) => {
            temp_dict.set("CropBox", crop_obj);
            parse_rect_array(doc, &temp_dict, b"CropBox").unwrap_or(media_box)
        }
        None => media_box,
    };

    let rotation = extract_effective_page_rotation(doc, page_id);
    let (visual_width, visual_height) = if rotation == 90 || rotation == 270 {
        (crop_box.height(), crop_box.width())
    } else {
        (crop_box.width(), crop_box.height())
    };

    if visual_width <= 0.0 || visual_height <= 0.0 {
        return Err(format!(
            "Page {page_number} has non-positive dimensions ({visual_width}x{visual_height})."
        ));
    }

    Ok(PageGeometry {
        page_number,
        media_box,
        crop_box,
        rotation,
        visual_width,
        visual_height,
    })
}

/// Converts a single visual point `(vx, vy)` (top-left origin on rotated CropBox) into
/// unrotated PDF user space `(ux, uy)` (bottom-left origin inside CropBox).
///
/// Matches PDF.js `PageViewport` default rotation & CropBox mapping for rotations `0, 90, 180, 270`.
pub fn visual_point_to_pdf_user_space(vx: f64, vy: f64, geom: &PageGeometry) -> (f64, f64) {
    let cx0 = geom.crop_box.x0;
    let cy0 = geom.crop_box.y0;
    let cx1 = geom.crop_box.x1;
    let cy1 = geom.crop_box.y1;

    match geom.rotation.rem_euclid(360) {
        90 => {
            // Clockwise 90°: visual X increases bottom->top (y0->y1); visual Y increases left->right (x0->x1)
            (cx0 + vy, cy0 + vx)
        }
        180 => {
            // Clockwise 180°: visual X goes right->left (x1->x0); visual Y goes bottom->top (y0->y1)
            (cx1 - vx, cy0 + vy)
        }
        270 => {
            // Clockwise 270°: visual X goes top->bottom (y1->y0); visual Y goes right->left (x1->x0)
            (cx1 - vy, cy1 - vx)
        }
        _ => {
            // 0°: visual X goes left->right (x0->x1); visual Y goes top->bottom (y1->y0)
            (cx0 + vx, cy1 - vy)
        }
    }
}

/// Converts an unrotated PDF user-space point `(ux, uy)` into Visual PDF points `(vx, vy)`.
pub fn pdf_user_space_point_to_visual(ux: f64, uy: f64, geom: &PageGeometry) -> (f64, f64) {
    let cx0 = geom.crop_box.x0;
    let cy0 = geom.crop_box.y0;
    let cx1 = geom.crop_box.x1;
    let cy1 = geom.crop_box.y1;

    match geom.rotation.rem_euclid(360) {
        90 => (uy - cy0, ux - cx0),
        180 => (cx1 - ux, uy - cy0),
        270 => (cy1 - uy, cx1 - ux),
        _ => (ux - cx0, cy1 - uy),
    }
}

/// Converts a visual rectangle (top-left origin, unscaled visual PDF points) into
/// unrotated PDF user space, clamping inside the page's visible CropBox.
pub fn visual_rect_to_pdf_user_space(rect: VisualRect, geom: &PageGeometry) -> PdfUserRect {
    let vx0 = rect.x.clamp(0.0, geom.visual_width);
    let vy0 = rect.y.clamp(0.0, geom.visual_height);
    let vx1 = (rect.x + rect.width).clamp(0.0, geom.visual_width);
    let vy1 = (rect.y + rect.height).clamp(0.0, geom.visual_height);

    let (ux_a, uy_a) = visual_point_to_pdf_user_space(vx0, vy0, geom);
    let (ux_b, uy_b) = visual_point_to_pdf_user_space(vx1, vy1, geom);

    PdfUserRect::from_bounds(ux_a, uy_a, ux_b, uy_b)
}

/// Converts an unrotated PDF user-space bounding box into Visual PDF points (clamped to page).
pub fn pdf_user_space_rect_to_visual(rect: PdfUserRect, geom: &PageGeometry) -> VisualRect {
    let (vx_a, vy_a) = pdf_user_space_point_to_visual(rect.x0, rect.y0, geom);
    let (vx_b, vy_b) = pdf_user_space_point_to_visual(rect.x1, rect.y1, geom);

    let min_x = vx_a.min(vx_b).clamp(0.0, geom.visual_width);
    let min_y = vy_a.min(vy_b).clamp(0.0, geom.visual_height);
    let max_x = vx_a.max(vx_b).clamp(0.0, geom.visual_width);
    let max_y = vy_a.max(vy_b).clamp(0.0, geom.visual_height);

    VisualRect {
        x: min_x,
        y: min_y,
        width: (max_x - min_x).max(0.0),
        height: (max_y - min_y).max(0.0),
    }
}

/// Maps a validated frontend `RedactionRegionInput` into clamped `VisualRect` + `PdfUserRect`.
pub fn validate_and_map_region(
    region: &RedactionRegionInput,
    geom: &PageGeometry,
) -> Result<(VisualRect, PdfUserRect), String> {
    if !region.x.is_finite()
        || !region.y.is_finite()
        || !region.width.is_finite()
        || !region.height.is_finite()
    {
        return Err(format!(
            "Redaction coordinates on page {} must be finite numbers.",
            region.page_number
        ));
    }

    if region.width <= 0.5 || region.height <= 0.5 {
        return Err(format!(
            "Redaction rectangle on page {} must have positive width and height.",
            region.page_number
        ));
    }

    if region.x + region.width <= 0.0
        || region.y + region.height <= 0.0
        || region.x >= geom.visual_width
        || region.y >= geom.visual_height
    {
        return Err(format!(
            "Redaction rectangle on page {} lies outside visible page bounds ({:.1}x{:.1} pt).",
            region.page_number, geom.visual_width, geom.visual_height
        ));
    }

    let clamped_x0 = region.x.clamp(0.0, geom.visual_width);
    let clamped_y0 = region.y.clamp(0.0, geom.visual_height);
    let clamped_x1 = (region.x + region.width).clamp(0.0, geom.visual_width);
    let clamped_y1 = (region.y + region.height).clamp(0.0, geom.visual_height);

    let visual = VisualRect {
        x: clamped_x0,
        y: clamped_y0,
        width: (clamped_x1 - clamped_x0).max(1.0),
        height: (clamped_y1 - clamped_y0).max(1.0),
    };
    let pdf_rect = visual_rect_to_pdf_user_space(visual, geom);
    Ok((visual, pdf_rect))
}

/// 2D affine matrix `[a, b, c, d, e, f]` matching PDF matrix convention:
/// `x' = a*x + c*y + e`, `y' = b*x + d*y + f`.
#[derive(Debug, Clone, Copy)]
pub struct Matrix2D {
    pub a: f64,
    pub b: f64,
    pub c: f64,
    pub d: f64,
    pub e: f64,
    pub f: f64,
}

impl Matrix2D {
    pub fn identity() -> Self {
        Self {
            a: 1.0,
            b: 0.0,
            c: 0.0,
            d: 1.0,
            e: 0.0,
            f: 0.0,
        }
    }

    pub fn translation(tx: f64, ty: f64) -> Self {
        Self {
            a: 1.0,
            b: 0.0,
            c: 0.0,
            d: 1.0,
            e: tx,
            f: ty,
        }
    }

    /// Multiplies `self * other` in PDF row-vector order `[x y 1] * other * self`
    /// where `transform_point` returns `(a*x + c*y + e, b*x + d*y + f)`.
    pub fn concat(&self, m: &Matrix2D) -> Matrix2D {
        Matrix2D {
            a: self.a * m.a + self.c * m.b,
            b: self.b * m.a + self.d * m.b,
            c: self.a * m.c + self.c * m.d,
            d: self.b * m.c + self.d * m.d,
            e: self.a * m.e + self.c * m.f + self.e,
            f: self.b * m.e + self.d * m.f + self.f,
        }
    }

    pub fn transform_point(&self, x: f64, y: f64) -> (f64, f64) {
        (
            self.a * x + self.c * y + self.e,
            self.b * x + self.d * y + self.f,
        )
    }

    pub fn transform_unit_square(&self) -> PdfUserRect {
        self.transform_rect(0.0, 0.0, 1.0, 1.0)
    }

    pub fn transform_rect(&self, x0: f64, y0: f64, x1: f64, y1: f64) -> PdfUserRect {
        let p1 = self.transform_point(x0, y0);
        let p2 = self.transform_point(x1, y0);
        let p3 = self.transform_point(x0, y1);
        let p4 = self.transform_point(x1, y1);

        let min_x = p1.0.min(p2.0).min(p3.0).min(p4.0);
        let max_x = p1.0.max(p2.0).max(p3.0).max(p4.0);
        let min_y = p1.1.min(p2.1).min(p3.1).min(p4.1);
        let max_y = p1.1.max(p2.1).max(p3.1).max(p4.1);

        PdfUserRect {
            x0: min_x,
            y0: min_y,
            x1: max_x,
            y1: max_y,
        }
    }
}

pub fn obj_as_f64(obj: &Object) -> Option<f64> {
    match obj {
        Object::Integer(v) => Some(*v as f64),
        Object::Real(v) => Some(*v as f64),
        _ => None,
    }
}

/// Parses hex color like `#000000`, `#FFF`, or `#1E293B` into RGB bytes `(u8, u8, u8)` and
/// normalized PDF RGB floats `(f64, f64, f64)`.
pub fn parse_hex_color(input: &str) -> Result<((u8, u8, u8), (f64, f64, f64)), String> {
    let trimmed = input.trim().trim_start_matches('#');
    let expanded = if trimmed.len() == 3 {
        let chars: Vec<char> = trimmed.chars().collect();
        format!(
            "{0}{0}{1}{1}{2}{2}",
            chars[0], chars[1], chars[2]
        )
    } else if trimmed.len() == 6 {
        trimmed.to_string()
    } else {
        return Err(format!("Invalid hex color '{input}'. Expected #RRGGBB."));
    };

    let r = u8::from_str_radix(&expanded[0..2], 16)
        .map_err(|_| format!("Invalid red channel in hex color '{input}'."))?;
    let g = u8::from_str_radix(&expanded[2..4], 16)
        .map_err(|_| format!("Invalid green channel in hex color '{input}'."))?;
    let b = u8::from_str_radix(&expanded[4..6], 16)
        .map_err(|_| format!("Invalid blue channel in hex color '{input}'."))?;

    Ok((
        (r, g, b),
        (r as f64 / 255.0, g as f64 / 255.0, b as f64 / 255.0),
    ))
}

/// Standard base64 decoder for rasterized RGB payloads sent from the frontend PDF.js canvas.
pub fn decode_base64(input: &str) -> Result<Vec<u8>, String> {
    let clean: Vec<u8> = input
        .bytes()
        .filter(|b| !b.is_ascii_whitespace())
        .collect();
    if clean.len() % 4 != 0 {
        return Err("Invalid base64 payload length.".to_string());
    }
    let mut out = Vec::with_capacity((clean.len() / 4) * 3);
    for chunk in clean.chunks_exact(4) {
        let mut vals = [0u8; 4];
        let mut pad = 0;
        for (idx, &byte) in chunk.iter().enumerate() {
            vals[idx] = match byte {
                b'A'..=b'Z' => byte - b'A',
                b'a'..=b'z' => byte - b'a' + 26,
                b'0'..=b'9' => byte - b'0' + 52,
                b'+' => 62,
                b'/' => 63,
                b'=' => {
                    pad += 1;
                    0
                }
                _ => return Err("Unexpected character in base64 payload.".to_string()),
            };
        }
        let n = ((vals[0] as u32) << 18)
            | ((vals[1] as u32) << 12)
            | ((vals[2] as u32) << 6)
            | (vals[3] as u32);
        out.push(((n >> 16) & 0xff) as u8);
        if pad < 2 {
            out.push(((n >> 8) & 0xff) as u8);
        }
        if pad == 0 {
            out.push((n & 0xff) as u8);
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_geom(rotation: i64, crop: [f64; 4]) -> PageGeometry {
        let crop_box = PdfUserRect::from_bounds(crop[0], crop[1], crop[2], crop[3]);
        let (vw, vh) = if rotation == 90 || rotation == 270 {
            (crop_box.height(), crop_box.width())
        } else {
            (crop_box.width(), crop_box.height())
        };
        PageGeometry {
            page_number: 1,
            media_box: PdfUserRect::from_bounds(0.0, 0.0, 800.0, 1000.0),
            crop_box,
            rotation,
            visual_width: vw,
            visual_height: vh,
        }
    }

    #[test]
    fn test_visual_and_pdf_user_space_roundtrip_all_rotations_and_crop_offset() {
        let crop = [50.0, 100.0, 650.0, 900.0]; // 600 x 800
        for rotation in [0, 90, 180, 270] {
            let geom = sample_geom(rotation, crop);
            let visual = VisualRect {
                x: 40.0,
                y: 80.0,
                width: 120.0,
                height: 36.0,
            };
            let pdf_rect = visual_rect_to_pdf_user_space(visual, &geom);
            let roundtrip = pdf_user_space_rect_to_visual(pdf_rect, &geom);

            assert!((roundtrip.x - visual.x).abs() < 1e-6);
            assert!((roundtrip.y - visual.y).abs() < 1e-6);
            assert!((roundtrip.width - visual.width).abs() < 1e-6);
            assert!((roundtrip.height - visual.height).abs() < 1e-6);
            assert!(pdf_rect.x0 >= crop[0] - 1e-6 && pdf_rect.x1 <= crop[2] + 1e-6);
            assert!(pdf_rect.y0 >= crop[1] - 1e-6 && pdf_rect.y1 <= crop[3] + 1e-6);
        }
    }

    #[test]
    fn test_validate_rejects_invalid_and_out_of_bounds_regions() {
        let geom = sample_geom(0, [0.0, 0.0, 612.0, 792.0]);

        let zero_w = RedactionRegionInput {
            page_number: 1,
            x: 10.0,
            y: 10.0,
            width: 0.0,
            height: 20.0,
            fill_color: "#000000".into(),
            border_color: None,
            border_width: None,
            label: None,
            selected_text: None,
            source_type: None,
        };
        assert!(validate_and_map_region(&zero_w, &geom).is_err());

        let oob = RedactionRegionInput {
            page_number: 1,
            x: 700.0,
            y: 100.0,
            width: 50.0,
            height: 30.0,
            fill_color: "#000000".into(),
            border_color: None,
            border_width: None,
            label: None,
            selected_text: None,
            source_type: None,
        };
        assert!(validate_and_map_region(&oob, &geom).is_err());
    }

    #[test]
    fn test_hex_color_and_base64_decode() {
        let ((r, g, b), (rf, gf, bf)) = parse_hex_color("#16A36A").unwrap();
        assert_eq!((r, g, b), (22, 163, 106));
        assert!((rf - 22.0 / 255.0).abs() < 1e-6);
        assert!((gf - 163.0 / 255.0).abs() < 1e-6);
        assert!((bf - 106.0 / 255.0).abs() < 1e-6);
        assert!(parse_hex_color("not-a-color").is_err());

        let decoded = decode_base64("UERG").unwrap();
        assert_eq!(decoded, b"PDF");
    }
}
