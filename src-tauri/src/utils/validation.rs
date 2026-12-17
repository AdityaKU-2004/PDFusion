use std::fs::File;
use std::io::Read;
use std::path::Path;

use crate::models::document::PdfValidationResult;

const MAX_HEADER_SCAN_BYTES: usize = 1024;
const MIN_PDF_BYTE_SIZE: u64 = 64;

pub fn has_pdf_extension(path: &Path) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .map(|ext| ext.eq_ignore_ascii_case("pdf"))
        .unwrap_or(false)
}

pub fn has_pdf_magic_header(bytes: &[u8]) -> bool {
    bytes.windows(5).any(|window| window == b"%PDF-")
}

pub fn validate_pdf_path(path: &Path) -> PdfValidationResult {
    validate_pdf_file_inner(path, true)
}

/// Validates that a generated/temporary file exists, is a regular non-empty file of at least
/// `MIN_PDF_BYTE_SIZE` bytes, and begins with the `%PDF-` header signature, without requiring a
/// `.pdf` filename extension.
pub fn validate_pdf_content_file(path: &Path) -> PdfValidationResult {
    validate_pdf_file_inner(path, false)
}

fn validate_pdf_file_inner(path: &Path, require_pdf_extension: bool) -> PdfValidationResult {
    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("unknown")
        .to_string();

    if path.to_string_lossy().contains('\0') {
        return PdfValidationResult {
            valid: false,
            code: Some("invalid-path".to_string()),
            reason: Some("Invalid file path containing null bytes.".to_string()),
            file_name,
            size_bytes: 0,
        };
    }

    if require_pdf_extension && !has_pdf_extension(path) {
        return PdfValidationResult {
            valid: false,
            code: Some("invalid-extension".to_string()),
            reason: Some("Unsupported file type. Only .pdf documents can be imported.".to_string()),
            file_name,
            size_bytes: 0,
        };
    }

    let metadata = match std::fs::metadata(path) {
        Ok(meta) => meta,
        Err(_) => {
            return PdfValidationResult {
                valid: false,
                code: Some("missing-file".to_string()),
                reason: Some("The selected PDF file does not exist or cannot be accessed.".to_string()),
                file_name,
                size_bytes: 0,
            };
        }
    };

    if !metadata.is_file() {
        return PdfValidationResult {
            valid: false,
            code: Some("unsupported".to_string()),
            reason: Some("Selected path is not a regular PDF file.".to_string()),
            file_name,
            size_bytes: 0,
        };
    }

    let size_bytes = metadata.len();
    if size_bytes == 0 {
        return PdfValidationResult {
            valid: false,
            code: Some("empty-file".to_string()),
            reason: Some("This file is empty (0 bytes) and does not contain a valid PDF.".to_string()),
            file_name,
            size_bytes,
        };
    }

    if size_bytes < MIN_PDF_BYTE_SIZE {
        return PdfValidationResult {
            valid: false,
            code: Some("corrupted".to_string()),
            reason: Some("This file is too small to be a valid PDF document.".to_string()),
            file_name,
            size_bytes,
        };
    }

    let mut file = match File::open(path) {
        Ok(f) => f,
        Err(_) => {
            return PdfValidationResult {
                valid: false,
                code: Some("unreadable".to_string()),
                reason: Some("Permission denied or unable to open the PDF file for reading.".to_string()),
                file_name,
                size_bytes,
            };
        }
    };

    let mut buffer = [0u8; MAX_HEADER_SCAN_BYTES];
    let bytes_read = match file.read(&mut buffer) {
        Ok(n) => n,
        Err(_) => {
            return PdfValidationResult {
                valid: false,
                code: Some("unreadable".to_string()),
                reason: Some("Failed while reading the PDF file header.".to_string()),
                file_name,
                size_bytes,
            };
        }
    };

    if !has_pdf_magic_header(&buffer[..bytes_read]) {
        return PdfValidationResult {
            valid: false,
            code: Some("invalid-header".to_string()),
            reason: Some("Missing %PDF- header signature. The file may be corrupted or misnamed.".to_string()),
            file_name,
            size_bytes,
        };
    }

    PdfValidationResult {
        valid: true,
        code: None,
        reason: None,
        file_name,
        size_bytes,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn make_temp_dir(label: &str) -> std::path::PathBuf {
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let dir = std::env::temp_dir().join(format!("pdfusion_val_test_{label}_{nonce}"));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn strict_import_requires_pdf_extension_while_content_validator_accepts_temp_files() {
        let dir = make_temp_dir("ext_vs_content");
        let tmp_path = dir.join(".staging.123.pdfusion.tmp");
        let valid_payload = b"%PDF-1.5\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n";
        std::fs::write(&tmp_path, valid_payload).unwrap();

        let import_check = validate_pdf_path(&tmp_path);
        assert!(!import_check.valid);
        assert_eq!(import_check.code.as_deref(), Some("invalid-extension"));

        let content_check = validate_pdf_content_file(&tmp_path);
        assert!(content_check.valid);
        assert_eq!(content_check.size_bytes, valid_payload.len() as u64);

        let pdf_path = dir.join("final.pdf");
        std::fs::write(&pdf_path, valid_payload).unwrap();
        assert!(validate_pdf_path(&pdf_path).valid);

        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn rejects_empty_tiny_and_missing_magic_header_files() {
        let dir = make_temp_dir("bad_payloads");

        let empty_path = dir.join("empty.pdf");
        std::fs::write(&empty_path, b"").unwrap();
        let empty_res = validate_pdf_content_file(&empty_path);
        assert!(!empty_res.valid);
        assert_eq!(empty_res.code.as_deref(), Some("empty-file"));

        let tiny_path = dir.join("tiny.pdf");
        std::fs::write(&tiny_path, b"%PDF-1.5\n%%EOF").unwrap();
        let tiny_res = validate_pdf_content_file(&tiny_path);
        assert!(!tiny_res.valid);
        assert_eq!(tiny_res.code.as_deref(), Some("corrupted"));

        let no_magic = dir.join("not_pdf.tmp");
        std::fs::write(&no_magic, vec![b'A'; 128]).unwrap();
        let magic_res = validate_pdf_content_file(&no_magic);
        assert!(!magic_res.valid);
        assert_eq!(magic_res.code.as_deref(), Some("invalid-header"));

        let _ = std::fs::remove_dir_all(dir);
    }
}
