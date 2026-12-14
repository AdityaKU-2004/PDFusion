use std::fs::File;
use std::io::Read;
use std::path::Path;

use lopdf::Document;

use crate::models::phase9::{
    OutputValidationReportExtended, ValidatePdfOutputRequest, ValidationCheckItem,
};
use crate::utils::pdf_validation::{extract_effective_page_rotation, resolve_inherited_attribute};
use crate::utils::validation::has_pdf_magic_header;

pub fn validate_pdf_output(
    request: &ValidatePdfOutputRequest,
) -> Result<OutputValidationReportExtended, String> {
    let out_path = Path::new(&request.output_path);
    let mut checks: Vec<ValidationCheckItem> = Vec::new();
    let mut warnings: Vec<String> = Vec::new();

    if request.output_path.contains('\0') {
        return Err("Invalid output path containing null bytes.".to_string());
    }

    // 1. Existence & readability
    let meta = match std::fs::metadata(out_path) {
        Ok(m) => m,
        Err(_) => {
            checks.push(ValidationCheckItem {
                name: "File Exists".to_string(),
                passed: false,
                detail: "Output file does not exist on disk.".to_string(),
            });
            return Ok(OutputValidationReportExtended {
                valid: false,
                output_path: request.output_path.clone(),
                file_size_bytes: 0,
                page_count: 0,
                expected_page_count: request.expected_page_count,
                header_valid: false,
                structure_parseable: false,
                readable: false,
                dimensions_preserved: false,
                operation_verified: false,
                warnings,
                checks,
            });
        }
    };

    if !meta.is_file() {
        return Err("Validated output target is not a regular file.".to_string());
    }
    checks.push(ValidationCheckItem {
        name: "File Exists".to_string(),
        passed: true,
        detail: "Output file created on disk.".to_string(),
    });

    // 2. Non-empty check
    let size_bytes = meta.len();
    let non_empty = size_bytes >= 64;
    checks.push(ValidationCheckItem {
        name: "Non-Empty Output".to_string(),
        passed: non_empty,
        detail: format!("{size_bytes} bytes written."),
    });
    if !non_empty {
        return Ok(OutputValidationReportExtended {
            valid: false,
            output_path: request.output_path.clone(),
            file_size_bytes: size_bytes,
            page_count: 0,
            expected_page_count: request.expected_page_count,
            header_valid: false,
            structure_parseable: false,
            readable: true,
            dimensions_preserved: false,
            operation_verified: false,
            warnings,
            checks,
        });
    }

    // 3. Header signature check
    let mut file = match File::open(out_path) {
        Ok(f) => f,
        Err(err) => {
            checks.push(ValidationCheckItem {
                name: "File Readable".to_string(),
                passed: false,
                detail: format!("Unable to open output for verification: {err}"),
            });
            return Ok(OutputValidationReportExtended {
                valid: false,
                output_path: request.output_path.clone(),
                file_size_bytes: size_bytes,
                page_count: 0,
                expected_page_count: request.expected_page_count,
                header_valid: false,
                structure_parseable: false,
                readable: false,
                dimensions_preserved: false,
                operation_verified: false,
                warnings,
                checks,
            });
        }
    };

    let mut header_buf = [0u8; 1024];
    let read_len = file.read(&mut header_buf).unwrap_or(0);
    let header_valid = has_pdf_magic_header(&header_buf[..read_len]);
    checks.push(ValidationCheckItem {
        name: "PDF Header".to_string(),
        passed: header_valid,
        detail: if header_valid {
            "Valid %PDF- header detected.".to_string()
        } else {
            "Missing %PDF- header.".to_string()
        },
    });
    if !header_valid {
        return Ok(OutputValidationReportExtended {
            valid: false,
            output_path: request.output_path.clone(),
            file_size_bytes: size_bytes,
            page_count: 0,
            expected_page_count: request.expected_page_count,
            header_valid: false,
            structure_parseable: false,
            readable: true,
            dimensions_preserved: false,
            operation_verified: false,
            warnings,
            checks,
        });
    }

    // 4. Parse PDF structure with lopdf
    let doc = match Document::load(out_path) {
        Ok(d) => d,
        Err(err) => {
            checks.push(ValidationCheckItem {
                name: "PDF Structure".to_string(),
                passed: false,
                detail: format!("Failed to parse output PDF: {err}"),
            });
            return Ok(OutputValidationReportExtended {
                valid: false,
                output_path: request.output_path.clone(),
                file_size_bytes: size_bytes,
                page_count: 0,
                expected_page_count: request.expected_page_count,
                header_valid: true,
                structure_parseable: false,
                readable: true,
                dimensions_preserved: false,
                operation_verified: false,
                warnings,
                checks,
            });
        }
    };
    checks.push(ValidationCheckItem {
        name: "PDF Structure".to_string(),
        passed: true,
        detail: "Catalog and cross-reference objects loaded cleanly.".to_string(),
    });

    // 5. Page count & dimension checks
    let pages_map = doc.get_pages();
    let actual_page_count = pages_map.len() as u32;
    let count_matches = match request.expected_page_count {
        Some(expected) => actual_page_count == expected && actual_page_count > 0,
        None => actual_page_count > 0,
    };
    checks.push(ValidationCheckItem {
        name: "Page Count".to_string(),
        passed: count_matches,
        detail: match request.expected_page_count {
            Some(exp) => format!("Actual {actual_page_count} pages (expected {exp})."),
            None => format!("{actual_page_count} readable pages."),
        },
    });

    let mut dimensions_preserved = !pages_map.is_empty();
    for (&page_num, &page_id) in &pages_map {
        let has_box = resolve_inherited_attribute(&doc, page_id, b"MediaBox").is_some()
            || resolve_inherited_attribute(&doc, page_id, b"CropBox").is_some();
        if !has_box {
            dimensions_preserved = false;
            warnings.push(format!(
                "Page {page_num} is missing explicit MediaBox/CropBox attributes."
            ));
        }
    }
    checks.push(ValidationCheckItem {
        name: "Page Dimensions".to_string(),
        passed: dimensions_preserved,
        detail: if dimensions_preserved {
            "All pages define valid MediaBox/CropBox geometry.".to_string()
        } else {
            "One or more pages lack geometry boxes.".to_string()
        },
    });

    // 6. Operation-specific verification
    let mut operation_verified = count_matches && dimensions_preserved;
    let op = request.operation_type.as_deref().unwrap_or("");

    if let Some(ref rotations) = request.expected_rotations {
        let mut rot_ok = true;
        for &(page_num, expected_rot) in rotations {
            if let Some(&page_id) = pages_map.get(&page_num) {
                let actual = extract_effective_page_rotation(&doc, page_id);
                if actual != expected_rot {
                    rot_ok = false;
                    warnings.push(format!(
                        "Page {page_num} rotation is {actual}° (expected {expected_rot}°)."
                    ));
                }
            }
        }
        checks.push(ValidationCheckItem {
            name: "Page Rotations".to_string(),
            passed: rot_ok,
            detail: if rot_ok {
                "Verified requested page rotation angles.".to_string()
            } else {
                "One or more page rotations did not match expected orientation.".to_string()
            },
        });
        operation_verified &= rot_ok;
    }

    if let Some(ref removed_keys) = request.removed_metadata_keys {
        let mut meta_clean = true;
        if let Ok(info_ref) = doc.trailer.get(b"Info").and_then(|o| o.as_reference()) {
            if let Ok(info_dict) = doc.get_dictionary(info_ref) {
                for key in removed_keys {
                    if info_dict.has(key.as_bytes()) {
                        meta_clean = false;
                    }
                }
            }
        }
        checks.push(ValidationCheckItem {
            name: "Metadata Verification".to_string(),
            passed: meta_clean,
            detail: if meta_clean {
                "Requested Info dictionary properties verified removed.".to_string()
            } else {
                "Some requested metadata keys remain in Info dictionary.".to_string()
            },
        });
        operation_verified &= meta_clean;
    }

    if op == "redact" {
        // Verify stream text absence when non-sensitive check tokens are requested; remain conservative if rasterized/inconclusive
        if let Some(ref snippets) = request.disallowed_text_snippets {
            let mut extracted_all = String::new();
            for page_num in pages_map.keys() {
                if let Ok(txt) = doc.extract_text(&[*page_num]) {
                    extracted_all.push_str(&txt);
                }
            }
            let leaked = snippets
                .iter()
                .filter(|s| !s.trim().is_empty())
                .any(|s| extracted_all.contains(s.as_str()));
            if leaked {
                operation_verified = false;
                warnings.push(
                    "Verification detected extractable text matching a requested redaction term."
                        .to_string(),
                );
            }
            checks.push(ValidationCheckItem {
                name: "Redaction Text Check".to_string(),
                passed: !leaked,
                detail: if !leaked {
                    "Targeted text not present in extractable PDF text streams.".to_string()
                } else {
                    "Extractable text match remained in output stream.".to_string()
                },
            });
        } else {
            warnings.push(
                "Output PDF structure verified; inspect output visually to confirm non-text graphics redactions."
                    .to_string(),
            );
        }
    }

    if op == "compress" {
        if let Some(orig_size) = request.original_size_bytes {
            let summary = if size_bytes < orig_size {
                format!("Reduced from {orig_size} bytes to {size_bytes} bytes.")
            } else {
                warnings.push(
                    "Compressed PDF is not smaller than input; original file may already be optimized."
                        .to_string(),
                );
                format!("Output size {size_bytes} bytes (input {orig_size} bytes).")
            };
            checks.push(ValidationCheckItem {
                name: "Compression Comparison".to_string(),
                passed: true,
                detail: summary,
            });
        }
    }

    let valid = header_valid && count_matches && dimensions_preserved && operation_verified;

    Ok(OutputValidationReportExtended {
        valid,
        output_path: request.output_path.clone(),
        file_size_bytes: size_bytes,
        page_count: actual_page_count,
        expected_page_count: request.expected_page_count,
        header_valid,
        structure_parseable: true,
        readable: true,
        dimensions_preserved,
        operation_verified,
        warnings,
        checks,
    })
}
