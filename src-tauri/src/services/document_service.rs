use tauri::AppHandle;

use crate::models::document::RecentDocumentEntry;
use crate::utils::file_utils::recent_documents_store_path;

const MAX_RECENT_DOCUMENTS: usize = 50;

pub fn load_recent_documents(app: &AppHandle) -> Result<Vec<RecentDocumentEntry>, String> {
    let store_path = recent_documents_store_path(app)?;
    if !store_path.exists() {
        return Ok(Vec::new());
    }

    let content = std::fs::read_to_string(&store_path)
        .map_err(|e| format!("Failed to read recent documents store: {e}"))?;

    if content.trim().is_empty() {
        return Ok(Vec::new());
    }

    serde_json::from_str::<Vec<RecentDocumentEntry>>(&content)
        .map_err(|e| format!("Failed to parse recent documents store: {e}"))
}

pub fn save_recent_document(
    app: &AppHandle,
    entry: RecentDocumentEntry,
) -> Result<Vec<RecentDocumentEntry>, String> {
    let store_path = recent_documents_store_path(app)?;
    let mut docs = load_recent_documents(app).unwrap_or_default();

    docs.retain(|existing| existing.id != entry.id && existing.file_path != entry.file_path);
    docs.insert(0, entry);
    docs.truncate(MAX_RECENT_DOCUMENTS);

    let serialized = serde_json::to_string_pretty(&docs)
        .map_err(|e| format!("Failed to serialize recent documents: {e}"))?;
    std::fs::write(&store_path, serialized)
        .map_err(|e| format!("Failed to write recent documents store: {e}"))?;

    Ok(docs)
}

pub fn remove_recent_document(
    app: &AppHandle,
    id: &str,
) -> Result<Vec<RecentDocumentEntry>, String> {
    let store_path = recent_documents_store_path(app)?;
    let mut docs = load_recent_documents(app).unwrap_or_default();
    docs.retain(|existing| existing.id != id);

    let serialized = serde_json::to_string_pretty(&docs)
        .map_err(|e| format!("Failed to serialize recent documents: {e}"))?;
    std::fs::write(&store_path, serialized)
        .map_err(|e| format!("Failed to write recent documents store: {e}"))?;

    Ok(docs)
}
