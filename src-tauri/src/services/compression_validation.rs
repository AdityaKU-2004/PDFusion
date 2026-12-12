use std::path::Path;

use lopdf::{Document, Object, ObjectId};

use crate::models::compression::{
    CompressedOutputValidation, CompressionPresetId, CompressionSettings, ImageCompressionAlgorithm,
};
use crate::utils::pdf_validation::resolve_inherited_attribute;
use crate::utils::validation::validate_pdf_path;

pub fn validate_compression_settings(settings: &CompressionSettings) -> Result<(), String> {
    if !(36..=1200).contains(&settings.color_dpi) {
        return Err("Color image resolution must be between 36 and 1200 DPI.".to_string());
    }
    if !(36..=1200).contains(&settings.gray_dpi) {
        return Err("Grayscale image resolution must be between 36 and 1200 DPI.".to_string());
    }
    if !(72..=2400).contains(&settings.mono_dpi) {
        return Err("Monochrome image resolution must be between 72 and 2400 DPI.".to_string());
    }
    if !(20..=100).contains(&settings.jpeg_quality) {
        return Err("JPEG quality must be between 20 and 100.".to_string());
    }

    if settings.preset_id == CompressionPresetId::Lossless {
        if settings.downsample_color
            || settings.downsample_gray
            || settings.downsample_mono
            || settings.color_compression == ImageCompressionAlgorithm::Jpeg
            || settings.gray_compression == ImageCompressionAlgorithm::Jpeg
        {
            return Err(
                "Lossless optimization settings cannot enable image downsampling or lossy JPEG compression."
                    .to_string(),
            );
        }
    }

    Ok(())
}

pub fn validate_ghostscript_args(args: &[String]) -> Result<(), String> {
    const ALLOWED_EXACT: &[&str] = &[
        "-sDEVICE=pdfwrite",
        "-dBATCH",
        "-dNOPAUSE",
        "-dSAFER",
        "-dSubsetFonts=true",
        "-dDownsampleColorImages=true",
        "-dDownsampleColorImages=false",
        "-dDownsampleGrayImages=true",
        "-dDownsampleGrayImages=false",
        "-dDownsampleMonoImages=true",
        "-dDownsampleMonoImages=false",
        "-dColorImageDownsampleType=/Bicubic",
        "-dGrayImageDownsampleType=/Bicubic",
        "-dMonoImageDownsampleType=/Subsample",
        "-dAutoFilterColorImages=true",
        "-dAutoFilterColorImages=false",
        "-dAutoFilterGrayImages=true",
        "-dAutoFilterGrayImages=false",
        "-dAutoFilterMonoImages=true",
        "-dAutoFilterMonoImages=false",
        "-dEncodeColorImages=true",
        "-dEncodeColorImages=false",
        "-dEncodeGrayImages=true",
        "-dEncodeGrayImages=false",
        "-dEncodeMonoImages=true",
        "-dEncodeMonoImages=false",
        "-dColorImageFilter=/DCTEncode",
        "-dColorImageFilter=/FlateEncode",
        "-dGrayImageFilter=/DCTEncode",
        "-dGrayImageFilter=/FlateEncode",
        "-dMonoImageFilter=/CCITTFaxEncode",
        "-dMonoImageFilter=/FlateEncode",
        "-dMonoImageFilter=/RunLengthEncode",
        "-dDetectDuplicateImages=true",
        "-dDetectDuplicateImages=false",
        "-dCompressPages=true",
        "-dCompressPages=false",
        "-dCompressFonts=true",
        "-dCompressFonts=false",
        "-dColorConversionStrategy=/LeaveColorUnchanged",
        "-dColorConversionStrategy=/sRGB",
        "-dPreserveAnnots=true",
        "-dPreserveAnnots=false",
        "-dPrinted=false",
        "-dPreserveMarkedContent=true",
        "-f",
    ];

    let mut expect_input_file = false;
    for arg in args {
        if expect_input_file {
            if arg.contains('\0') {
                return Err("Invalid source path null byte rejected.".to_string());
            }
            expect_input_file = false;
            continue;
        }

        if arg == "-f" {
            expect_input_file = true;
            continue;
        }

        if ALLOWED_EXACT.contains(&arg.as_str()) {
            continue;
        }

        if let Some(level) = arg.strip_prefix("-dCompatibilityLevel=") {
            if matches!(level, "1.4" | "1.5" | "1.6" | "1.7") {
                continue;
            }
            return Err(format!("Unsupported PDF compatibility level: {level}"));
        }

        if let Some(dpi) = arg.strip_prefix("-dColorImageResolution=") {
            let parsed: u32 = dpi
                .parse()
                .map_err(|_| "Invalid ColorImageResolution value.".to_string())?;
            if (36..=1200).contains(&parsed) {
                continue;
            }
            return Err("ColorImageResolution out of bounds.".to_string());
        }

        if let Some(dpi) = arg.strip_prefix("-dGrayImageResolution=") {
            let parsed: u32 = dpi
                .parse()
                .map_err(|_| "Invalid GrayImageResolution value.".to_string())?;
            if (36..=1200).contains(&parsed) {
                continue;
            }
            return Err("GrayImageResolution out of bounds.".to_string());
        }

        if let Some(dpi) = arg.strip_prefix("-dMonoImageResolution=") {
            let parsed: u32 = dpi
                .parse()
                .map_err(|_| "Invalid MonoImageResolution value.".to_string())?;
            if (72..=2400).contains(&parsed) {
                continue;
            }
            return Err("MonoImageResolution out of bounds.".to_string());
        }

        if let Some(q) = arg.strip_prefix("-dJPEGQ=") {
            let parsed: u32 = q
                .parse()
                .map_err(|_| "Invalid JPEGQ value.".to_string())?;
            if (20..=100).contains(&parsed) {
                continue;
            }
            return Err("JPEGQ out of bounds.".to_string());
        }

        if arg.starts_with("-sOutputFile=") || arg.starts_with("-sPDFPassword=") {
            if arg.contains('\0') {
                return Err("Invalid null byte in Ghostscript path or parameter.".to_string());
            }
            continue;
        }

        return Err(format!("Rejected unsupported Ghostscript argument: {arg}"));
    }

    if expect_input_file {
        return Err("Ghostscript arguments ended without an input PDF path.".to_string());
    }

    Ok(())
}

pub fn ensure_paths_distinct(source: &Path, output: &Path) -> Result<(), String> {
    if source == output {
        return Err("Compressed output path cannot overwrite the original PDF file.".to_string());
    }

    if let (Ok(c_src), Ok(c_out)) = (std::fs::canonicalize(source), std::fs::canonicalize(output)) {
        if c_src == c_out {
            return Err(
                "Compressed output path resolves to the original PDF file. Choose a different destination."
                    .to_string(),
            );
        }
    }

    Ok(())
}

pub fn validate_path_safety(path: &Path, label: &str) -> Result<(), String> {
    let raw = path.to_string_lossy();
    if raw.trim().is_empty() {
        return Err(format!("{label} path cannot be empty."));
    }
    if raw.contains('\0') {
        return Err(format!("{label} path contains an invalid null byte."));
    }
    Ok(())
}

fn page_dimensions(doc: &Document, page_id: ObjectId) -> Option<(f64, f64)> {
    let media_obj = resolve_inherited_attribute(doc, page_id, b"MediaBox")?;
    let arr = media_obj.as_array().ok()?;
    if arr.len() != 4 {
        return None;
    }
    let nums: Vec<f64> = arr
        .iter()
        .filter_map(|o| match o {
            Object::Integer(v) => Some(*v as f64),
            Object::Real(v) => Some(*v as f64),
            _ => None,
        })
        .collect();
    if nums.len() != 4 {
        return None;
    }
    Some(((nums[2] - nums[0]).abs(), (nums[3] - nums[1]).abs()))
}

pub fn validate_compressed_output_against_source(
    source_doc: &Document,
    compressed_path: &Path,
) -> CompressedOutputValidation {
    let file_exists = compressed_path.exists();
    if !file_exists {
        return CompressedOutputValidation {
            valid: false,
            file_exists: false,
            non_empty: false,
            valid_header: false,
            structurally_readable: false,
            page_count_matches: false,
            dimensions_preserved: false,
            expected_pages: source_doc.get_pages().len() as u32,
            actual_pages: 0,
            file_size_bytes: 0,
            warnings: vec![],
            message: "Compressed PDF file does not exist.".to_string(),
        };
    }

    let size_bytes = std::fs::metadata(compressed_path).map(|m| m.len()).unwrap_or(0);
    let non_empty = size_bytes > 0;
    if !non_empty {
        return CompressedOutputValidation {
            valid: false,
            file_exists: true,
            non_empty: false,
            valid_header: false,
            structurally_readable: false,
            page_count_matches: false,
            dimensions_preserved: false,
            expected_pages: source_doc.get_pages().len() as u32,
            actual_pages: 0,
            file_size_bytes: 0,
            warnings: vec![],
            message: "Compressed PDF output is empty (0 bytes).".to_string(),
        };
    }

    let precheck = validate_pdf_path(compressed_path);
    if !precheck.valid {
        return CompressedOutputValidation {
            valid: false,
            file_exists: true,
            non_empty: true,
            valid_header: false,
            structurally_readable: false,
            page_count_matches: false,
            dimensions_preserved: false,
            expected_pages: source_doc.get_pages().len() as u32,
            actual_pages: 0,
            file_size_bytes: size_bytes,
            warnings: vec![],
            message: precheck
                .reason
                .unwrap_or_else(|| "Compressed PDF failed header validation.".to_string()),
        };
    }

    let out_doc = match Document::load(compressed_path) {
        Ok(d) => d,
        Err(e) => {
            return CompressedOutputValidation {
                valid: false,
                file_exists: true,
                non_empty: true,
                valid_header: true,
                structurally_readable: false,
                page_count_matches: false,
                dimensions_preserved: false,
                expected_pages: source_doc.get_pages().len() as u32,
                actual_pages: 0,
                file_size_bytes: size_bytes,
                warnings: vec![],
                message: format!("Compressed PDF is not structurally readable: {e}"),
            };
        }
    };

    let src_pages = source_doc.get_pages();
    let out_pages = out_doc.get_pages();
    let expected_pages = src_pages.len() as u32;
    let actual_pages = out_pages.len() as u32;
    let page_count_matches = expected_pages == actual_pages;

    let mut dimensions_preserved = true;
    let mut warnings: Vec<String> = Vec::new();

    for (page_num, out_id) in &out_pages {
        let Some((ow, oh)) = page_dimensions(&out_doc, *out_id) else {
            dimensions_preserved = false;
            warnings.push(format!("Page {page_num} is missing readable MediaBox dimensions."));
            break;
        };
        if ow <= 0.0 || oh <= 0.0 {
            dimensions_preserved = false;
            warnings.push(format!("Page {page_num} has invalid non-positive dimensions."));
            break;
        }
        if let Some(src_id) = src_pages.get(page_num) {
            if let Some((sw, sh)) = page_dimensions(source_doc, *src_id) {
                let src_rot = crate::utils::pdf_validation::extract_effective_page_rotation(
                    source_doc, *src_id,
                );
                let out_rot = crate::utils::pdf_validation::extract_effective_page_rotation(
                    &out_doc, *out_id,
                );
                let (ew, eh) = if (src_rot - out_rot).abs() == 90 || (src_rot - out_rot).abs() == 270
                {
                    (sh, sw)
                } else {
                    (sw, sh)
                };
                // Allow tiny floating-point rounding drift from Ghostscript (<= 4pt)
                if (ow - ew).abs() > 4.0 || (oh - eh).abs() > 4.0 {
                    dimensions_preserved = false;
                    warnings.push(format!(
                        "Page {page_num} dimensions shifted ({ow:.1}x{oh:.1}pt vs {ew:.1}x{eh:.1}pt)."
                    ));
                }
            }
        }
    }

    let valid = page_count_matches && dimensions_preserved;
    let message = if !page_count_matches {
        format!(
            "Page count mismatch: expected {expected_pages} pages, found {actual_pages} pages."
        )
    } else if !dimensions_preserved {
        "Compressed PDF page dimensions did not match the original PDF.".to_string()
    } else {
        format!("Validated {actual_pages} compressed pages successfully.")
    };

    CompressedOutputValidation {
        valid,
        file_exists: true,
        non_empty: true,
        valid_header: true,
        structurally_readable: true,
        page_count_matches,
        dimensions_preserved,
        expected_pages,
        actual_pages,
        file_size_bytes: size_bytes,
        warnings,
        message,
    }
}
