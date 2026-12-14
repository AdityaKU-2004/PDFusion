use std::path::{Path, PathBuf};
use std::sync::Mutex;

use tauri::{AppHandle, Manager};

use crate::models::phase9::WorkspaceRecoverySnapshot;
use crate::services::page_operation_service::check_workspace_path_safety;

const RECOVERY_FILENAME: &str = "workspace_recovery.json";
static RECOVERY_LOCK: Mutex<()> = Mutex::new(());

pub fn workspace_recovery_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app data directory: {e}"))?;
    if !dir.exists() {
        std::fs::create_dir_all(&dir)
            .map_err(|e| format!("Failed to create app data directory: {e}"))?;
    }
    Ok(dir.join(RECOVERY_FILENAME))
}

pub fn save_snapshot_to_path(
    path: &Path,
    mut snapshot: WorkspaceRecoverySnapshot,
) -> Result<(), String> {
    let _guard = RECOVERY_LOCK
        .lock()
        .map_err(|_| "Workspace recovery lock poisoned.".to_string())?;

    if let Some(parent) = path.parent() {
        if !parent.exists() {
            std::fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create recovery folder: {e}"))?;
        }
    }

    for doc in &mut snapshot.documents {
        check_workspace_path_safety(&doc.file_path)?;
        doc.exists_on_disk = Path::new(&doc.file_path).is_file();
    }

    let tmp = path.with_extension("json.tmp");
    let encoded = serde_json::to_string_pretty(&snapshot)
        .map_err(|e| format!("Failed to serialize workspace snapshot: {e}"))?;
    std::fs::write(&tmp, encoded.as_bytes())
        .map_err(|e| format!("Failed to write temporary recovery snapshot: {e}"))?;
    std::fs::rename(&tmp, path)
        .map_err(|e| format!("Failed to finalize workspace recovery snapshot: {e}"))?;
    Ok(())
}

pub fn load_recovery_state_from_path(
    path: &Path,
) -> Result<Option<WorkspaceRecoverySnapshot>, String> {
    let _guard = RECOVERY_LOCK
        .lock()
        .map_err(|_| "Workspace recovery lock poisoned.".to_string())?;

    if !path.exists() {
        return Ok(None);
    }

    let raw = match std::fs::read_to_string(path) {
        Ok(content) => content,
        Err(_) => return Ok(None),
    };

    if raw.trim().is_empty() {
        return Ok(None);
    }

    match serde_json::from_str::<WorkspaceRecoverySnapshot>(&raw) {
        Ok(mut snapshot) => {
            for doc in &mut snapshot.documents {
                doc.exists_on_disk = Path::new(&doc.file_path).is_file();
            }
            if snapshot.documents.is_empty() && snapshot.pending_export_warning.is_none() {
                return Ok(None);
            }
            Ok(Some(snapshot))
        }
        Err(_) => {
            let backup = path.with_extension("corrupt.bak");
            let _ = std::fs::copy(path, backup);
            let _ = std::fs::remove_file(path);
            Ok(None)
        }
    }
}

pub fn discard_recovery_in_path(path: &Path) -> Result<(), String> {
    let _guard = RECOVERY_LOCK
        .lock()
        .map_err(|_| "Workspace recovery lock poisoned.".to_string())?;
    if path.exists() {
        std::fs::remove_file(path)
            .map_err(|e| format!("Failed to discard recovery state: {e}"))?;
    }
    Ok(())
}
