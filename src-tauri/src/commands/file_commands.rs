use crate::models::document::{PdfFileInfo, PdfValidationResult};
use crate::models::metadata::FileMetadataInfo;
use crate::services::file_service;

#[tauri::command]
pub fn validate_pdf_file(path: String) -> PdfValidationResult {
    file_service::validate_pdf_file(&path)
}

#[tauri::command]
pub fn check_file_exists(path: String) -> bool {
    file_service::check_file_exists(&path)
}

#[tauri::command]
pub fn get_file_size(path: String) -> Result<u64, String> {
    file_service::get_file_size(&path)
}

#[tauri::command]
pub fn get_file_metadata(path: String) -> Result<FileMetadataInfo, String> {
    file_service::get_file_metadata(&path)
}

#[tauri::command]
pub fn get_pdf_file_info(path: String) -> Result<PdfFileInfo, String> {
    file_service::get_pdf_file_info(&path)
}

#[tauri::command]
pub fn read_pdf_range(path: String, begin: u64, length: usize) -> Result<Vec<u8>, String> {
    file_service::read_pdf_range(&path, begin, length)
}
