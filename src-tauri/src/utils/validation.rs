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

    if !has_pdf_extension(path) {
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
