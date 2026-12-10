use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;

use crate::models::document::{PdfFileInfo, PdfValidationResult};
use crate::models::metadata::FileMetadataInfo;
use crate::utils::file_utils::{normalize_file_path, system_time_to_ms};
use crate::utils::validation::validate_pdf_path;

const MAX_RANGE_READ_BYTES: usize = 2 * 1024 * 1024; // 2 MB cap per IPC range chunk

pub fn validate_pdf_file(path_str: &str) -> PdfValidationResult {
    let path = Path::new(path_str);
    validate_pdf_path(path)
}

pub fn check_file_exists(path_str: &str) -> bool {
    let path = Path::new(path_str);
    match std::fs::metadata(path) {
        Ok(meta) => meta.is_file(),
        Err(_) => false,
    }
}

pub fn get_file_size(path_str: &str) -> Result<u64, String> {
    let path = Path::new(path_str);
    let validation = validate_pdf_path(path);
    if !validation.valid {
        return Err(validation
            .reason
            .unwrap_or_else(|| "Invalid PDF file.".to_string()));
    }
    Ok(validation.size_bytes)
}

pub fn get_file_metadata(path_str: &str) -> Result<FileMetadataInfo, String> {
    let path = Path::new(path_str);
    let validation = validate_pdf_path(path);
    if !validation.valid {
        return Err(validation
            .reason
            .unwrap_or_else(|| "Invalid PDF file.".to_string()));
    }

    let meta = std::fs::metadata(path)
        .map_err(|e| format!("Failed to read file metadata: {e}"))?;

    Ok(FileMetadataInfo {
        file_name: validation.file_name,
        file_path: normalize_file_path(path),
        size_bytes: meta.len(),
        is_file: meta.is_file(),
        readonly: meta.permissions().readonly(),
        modified_timestamp_ms: system_time_to_ms(meta.modified()),
    })
}

pub fn get_pdf_file_info(path_str: &str) -> Result<PdfFileInfo, String> {
    let path = Path::new(path_str);
    let validation = validate_pdf_path(path);
    if !validation.valid {
        return Err(validation
            .reason
            .unwrap_or_else(|| "Invalid PDF file.".to_string()));
    }

    let meta = std::fs::metadata(path)
        .map_err(|e| format!("Failed to read PDF file attributes: {e}"))?;

    Ok(PdfFileInfo {
        file_name: validation.file_name,
        file_path: normalize_file_path(path),
        size_bytes: meta.len(),
        modified_timestamp_ms: system_time_to_ms(meta.modified()),
    })
}

pub fn read_pdf_range(path_str: &str, begin: u64, length: usize) -> Result<Vec<u8>, String> {
    let path = Path::new(path_str);
    let validation = validate_pdf_path(path);
    if !validation.valid {
        return Err(validation
            .reason
            .unwrap_or_else(|| "Access denied: target is not a valid PDF.".to_string()));
    }

    if begin >= validation.size_bytes {
        return Ok(Vec::new());
    }

    let clamped_len = length
        .min(MAX_RANGE_READ_BYTES)
        .min((validation.size_bytes - begin) as usize);

    if clamped_len == 0 {
        return Ok(Vec::new());
    }

    let mut file = File::open(path).map_err(|e| format!("Failed to open PDF file: {e}"))?;
    file.seek(SeekFrom::Start(begin))
        .map_err(|e| format!("Failed to seek within PDF file: {e}"))?;

    let mut buffer = vec![0u8; clamped_len];
    let mut total_read = 0;
    while total_read < clamped_len {
        let n = file
            .read(&mut buffer[total_read..])
            .map_err(|e| format!("Failed to read PDF range: {e}"))?;
        if n == 0 {
            break;
        }
        total_read += n;
    }
    buffer.truncate(total_read);
    Ok(buffer)
}
