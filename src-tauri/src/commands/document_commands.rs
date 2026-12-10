use tauri::AppHandle;

use crate::models::document::RecentDocumentEntry;
use crate::services::document_service;

#[tauri::command]
pub fn get_recent_documents(app: AppHandle) -> Result<Vec<RecentDocumentEntry>, String> {
    document_service::load_recent_documents(&app)
}

#[tauri::command]
pub fn save_recent_document(
    app: AppHandle,
    document: RecentDocumentEntry,
) -> Result<Vec<RecentDocumentEntry>, String> {
    document_service::save_recent_document(&app, document)
}

#[tauri::command]
pub fn remove_recent_document(
    app: AppHandle,
    id: String,
) -> Result<Vec<RecentDocumentEntry>, String> {
    document_service::remove_recent_document(&app, &id)
}
