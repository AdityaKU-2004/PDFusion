use std::path::Path;
use std::process::Command;

use tauri::AppHandle;

use crate::models::phase9::{StorageInformation, TempCleanupResult, TemporaryFileEntry};
use crate::services::history_service::{count_completed_history_in_path, history_db_path};
use crate::services::temp_file_manager::TempFileManager;

fn query_available_disk_bytes(target_dir: &Path) -> Option<u64> {
    #[cfg(target_os = "linux")]
    {
        let output = Command::new("df")
            .arg("-B1")
            .arg("--output=avail")
            .arg(target_dir)
            .output()
            .ok()?;
        if !output.status.success() {
            return None;
        }
        let stdout = String::from_utf8_lossy(&output.stdout);
        for line in stdout.lines().skip(1) {
            if let Ok(bytes) = line.trim().parse::<u64>() {
                return Some(bytes);
            }
        }
        None
    }
    #[cfg(not(target_os = "linux"))]
    {
        let _ = target_dir;
        None
    }
}

pub fn collect_storage_information(
    app: &AppHandle,
    thumbnail_cache_count: usize,
    thumbnail_cache_estimated_bytes: u64,
    export_directory: String,
) -> Result<StorageInformation, String> {
    let temp_dir = TempFileManager::app_temp_dir(None)?;
    let temp_files = TempFileManager::list_app_temp_files(None)?;
    let temp_storage_bytes: u64 = temp_files.iter().map(|f| f.size_bytes).sum();

    let db_path = history_db_path(app)?;
    let (completed_exports_tracked, history_db_bytes) = count_completed_history_in_path(&db_path);
    let available_disk_bytes = query_available_disk_bytes(&temp_dir);

    Ok(StorageInformation {
        temp_dir_path: temp_dir.to_string_lossy().to_string(),
        temp_file_count: temp_files.len(),
        temp_storage_bytes,
        history_db_path: db_path.to_string_lossy().to_string(),
        history_db_bytes,
        completed_exports_tracked,
        thumbnail_cache_count,
        thumbnail_cache_estimated_bytes,
        available_disk_bytes,
        export_directory,
    })
}

pub fn list_temporary_files() -> Result<Vec<TemporaryFileEntry>, String> {
    TempFileManager::list_app_temp_files(None)
}

pub fn cleanup_temporary_files_service(max_age_hours: u64) -> Result<TempCleanupResult, String> {
    TempFileManager::cleanup_stale_in_app_dir(None, max_age_hours)
}
