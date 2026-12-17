use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

use crate::models::phase9::{TempCleanupResult, TemporaryFileEntry};

const APP_TEMP_FOLDER_NAME: &str = "pdfusion_app_tmp";
const TEMP_FILE_SUFFIX: &str = ".pdfusion_work.tmp";

static TEMP_COUNTER: AtomicU64 = AtomicU64::new(1);

#[derive(Debug, Clone)]
pub struct TrackedTempFile {
    pub path: PathBuf,
    pub operation_tag: String,
    pub created_unix_secs: u64,
}

#[derive(Clone, Default)]
pub struct TempFileManager {
    tracked: Arc<Mutex<HashMap<String, Vec<TrackedTempFile>>>>,
}

impl TempFileManager {
    pub fn app_temp_dir(base_dir: Option<&Path>) -> Result<PathBuf, String> {
        let root = base_dir
            .map(Path::to_path_buf)
            .unwrap_or_else(std::env::temp_dir);
        let dir = root.join(APP_TEMP_FOLDER_NAME);
        if !dir.exists() {
            std::fs::create_dir_all(&dir)
                .map_err(|e| format!("Failed to create PDFusion temp directory: {e}"))?;
        }

        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(&dir, std::fs::Permissions::from_mode(0o700));
        }

        Ok(dir)
    }

    pub fn allocate_temp_file_in(
        &self,
        base_dir: Option<&Path>,
        operation_id: &str,
        operation_tag: &str,
    ) -> Result<PathBuf, String> {
        let dir = Self::app_temp_dir(base_dir)?;
        let seq = TEMP_COUNTER.fetch_add(1, Ordering::Relaxed);
        let pid = std::process::id();
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default();
        let clean_tag: String = operation_tag
            .chars()
            .filter(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-')
            .take(24)
            .collect();
        let tag = if clean_tag.is_empty() {
            "op".to_string()
        } else {
            clean_tag
        };

        let file_name = format!(
            "{tag}_{pid}_{}_{seq}{TEMP_FILE_SUFFIX}",
            now.as_nanos()
        );
        let path = dir.join(file_name);

        let file = std::fs::OpenOptions::new()
            .create_new(true)
            .write(true)
            .open(&path)
            .map_err(|e| format!("Failed to allocate unique temporary file: {e}"))?;
        drop(file);

        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600));
        }

        if let Ok(mut map) = self.tracked.lock() {
            map.entry(operation_id.to_string())
                .or_default()
                .push(TrackedTempFile {
                    path: path.clone(),
                    operation_tag: tag,
                    created_unix_secs: now.as_secs(),
                });
        }

        Ok(path)
    }

    pub fn cleanup_operation(&self, operation_id: &str) -> TempCleanupResult {
        let mut entries = Vec::new();
        if let Ok(mut map) = self.tracked.lock() {
            if let Some(list) = map.remove(operation_id) {
                entries = list;
            }
        }
        Self::remove_safe_temp_paths(&entries.into_iter().map(|e| e.path).collect::<Vec<_>>())
    }

    pub fn list_app_temp_files(base_dir: Option<&Path>) -> Result<Vec<TemporaryFileEntry>, String> {
        let dir = Self::app_temp_dir(base_dir)?;
        let now_secs = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs();

        let mut list = Vec::new();
        let read_dir = std::fs::read_dir(&dir)
            .map_err(|e| format!("Failed to inspect temp directory: {e}"))?;

        for entry in read_dir.flatten() {
            let path = entry.path();
            if !path.is_file() {
                continue;
            }
            let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
                continue;
            };
            if !is_pdfusion_owned_temp_filename(name) {
                continue;
            }
            if let Ok(meta) = entry.metadata() {
                let modified_secs = meta
                    .modified()
                    .ok()
                    .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                    .map(|d| d.as_secs())
                    .unwrap_or(now_secs);
                let tag = name.split('_').next().unwrap_or("op").to_string();
                list.push(TemporaryFileEntry {
                    file_name: name.to_string(),
                    file_path: path.to_string_lossy().to_string(),
                    size_bytes: meta.len(),
                    age_seconds: now_secs.saturating_sub(modified_secs),
                    operation_tag: tag,
                });
            }
        }
        Ok(list)
    }

    pub fn cleanup_stale_in_app_dir(
        base_dir: Option<&Path>,
        max_age_hours: u64,
    ) -> Result<TempCleanupResult, String> {
        let max_age_secs = max_age_hours.saturating_mul(3600);
        let files = Self::list_app_temp_files(base_dir)?;
        let targets: Vec<PathBuf> = files
            .into_iter()
            .filter(|f| max_age_hours == 0 || f.age_seconds >= max_age_secs)
            .map(|f| PathBuf::from(f.file_path))
            .collect();
        Ok(Self::remove_safe_temp_paths(&targets))
    }

    fn remove_safe_temp_paths(paths: &[PathBuf]) -> TempCleanupResult {
        let mut removed_count = 0usize;
        let mut freed_bytes = 0u64;

        for path in paths {
            let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
                continue;
            };
            // Strictly refuse deleting any file not explicitly marked as a PDFusion app temp file
            if !is_pdfusion_owned_temp_filename(name) {
                continue;
            }
            if let Ok(meta) = std::fs::metadata(path) {
                if meta.is_file() && std::fs::remove_file(path).is_ok() {
                    removed_count += 1;
                    freed_bytes = freed_bytes.saturating_add(meta.len());
                }
            }
        }

        TempCleanupResult {
            removed_count,
            freed_bytes,
        }
    }
}

pub fn is_pdfusion_owned_temp_filename(name: &str) -> bool {
    name.ends_with(TEMP_FILE_SUFFIX)
        || (name.starts_with('.')
            && (name.ends_with(".pdfusion.tmp")
                || name.ends_with(".pdfusion.tmp.pdf")
                || name.ends_with(".pdfusion-meta.tmp.pdf")
                || name.ends_with(".pdfusion-cmp.tmp.pdf")))
}
