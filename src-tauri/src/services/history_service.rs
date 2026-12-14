use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

use crate::models::phase9::{
    HistoryExportRequest, HistoryExportResult, HistorySearchQuery, HistorySearchResult,
    PersistedHistorySource, PersistedOperationHistoryRecord,
};
use crate::services::page_operation_service::{
    check_workspace_path_safety, ensure_not_overwriting_sources,
};
use crate::utils::pdf_validation::validate_output_destination;

const DB_FILENAME: &str = "pdfusion_history_db.json";
const CURRENT_SCHEMA_VERSION: u32 = 1;

static DB_LOCK: Mutex<()> = Mutex::new(());

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct OperationHistoryRow {
    id: String,
    operation_type: String,
    status: String,
    created_at: String,
    started_at: Option<String>,
    completed_at: Option<String>,
    duration_ms: Option<u64>,
    output_path: Option<String>,
    output_directory: Option<String>,
    output_filename: String,
    output_paths: Vec<String>,
    output_size: Option<u64>,
    original_size: Option<u64>,
    output_page_count: Option<u32>,
    validation_status: String,
    error_message: Option<String>,
    is_demo_data: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct OperationSettingsRow {
    id: String,
    history_id: String,
    settings_json: Option<String>,
}

/// Normalized local database replicating the 3 relational tables:
/// `operation_history`, `operation_sources`, and `operation_settings`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct HistoryDatabase {
    schema_version: u32,
    operation_history: Vec<OperationHistoryRow>,
    operation_sources: Vec<PersistedHistorySource>,
    operation_settings: Vec<OperationSettingsRow>,
}

impl Default for HistoryDatabase {
    fn default() -> Self {
        Self {
            schema_version: CURRENT_SCHEMA_VERSION,
            operation_history: Vec::new(),
            operation_sources: Vec::new(),
            operation_settings: Vec::new(),
        }
    }
}

pub fn history_db_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app data directory: {e}"))?;
    if !dir.exists() {
        std::fs::create_dir_all(&dir)
            .map_err(|e| format!("Failed to create app data directory: {e}"))?;
    }
    Ok(dir.join(DB_FILENAME))
}

fn load_db_from_path(path: &Path) -> Result<HistoryDatabase, String> {
    if !path.exists() {
        return Ok(HistoryDatabase::default());
    }
    let content = std::fs::read_to_string(path)
        .map_err(|e| format!("Failed to read history database: {e}"))?;
    if content.trim().is_empty() {
        return Ok(HistoryDatabase::default());
    }

    match serde_json::from_str::<HistoryDatabase>(&content) {
        Ok(mut db) => {
            if db.schema_version < CURRENT_SCHEMA_VERSION {
                db.schema_version = CURRENT_SCHEMA_VERSION;
            }
            Ok(db)
        }
        Err(_) => {
            // Preserve corrupt snapshot as backup and recover cleanly without blocking startup
            let backup = path.with_extension("corrupt.bak");
            let _ = std::fs::copy(path, &backup);
            Ok(HistoryDatabase::default())
        }
    }
}

fn save_db_atomic(path: &Path, db: &HistoryDatabase) -> Result<(), String> {
    let parent = path
        .parent()
        .ok_or_else(|| "Invalid history DB parent path.".to_string())?;
    let tmp = parent.join(format!(
        ".{}.tmp",
        path.file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("history_db")
    ));
    let payload = serde_json::to_string_pretty(db)
        .map_err(|e| format!("Failed to serialize history database: {e}"))?;
    std::fs::write(&tmp, payload)
        .map_err(|e| format!("Failed to write temporary history database: {e}"))?;
    std::fs::rename(&tmp, path)
        .map_err(|e| format!("Failed to finalize history database write: {e}"))?;
    Ok(())
}

fn join_records(db: &HistoryDatabase) -> Vec<PersistedOperationHistoryRecord> {
    let mut sources_by_id: HashMap<&str, Vec<PersistedHistorySource>> = HashMap::new();
    for src in &db.operation_sources {
        sources_by_id
            .entry(src.history_id.as_str())
            .or_default()
            .push(src.clone());
    }

    let mut settings_by_id: HashMap<&str, Option<String>> = HashMap::new();
    for st in &db.operation_settings {
        settings_by_id.insert(st.history_id.as_str(), st.settings_json.clone());
    }

    db.operation_history
        .iter()
        .map(|row| PersistedOperationHistoryRecord {
            id: row.id.clone(),
            operation_type: row.operation_type.clone(),
            status: row.status.clone(),
            created_at: row.created_at.clone(),
            started_at: row.started_at.clone(),
            completed_at: row.completed_at.clone(),
            duration_ms: row.duration_ms,
            output_path: row.output_path.clone(),
            output_directory: row.output_directory.clone(),
            output_filename: row.output_filename.clone(),
            output_paths: row.output_paths.clone(),
            output_size: row.output_size,
            original_size: row.original_size,
            output_page_count: row.output_page_count,
            validation_status: row.validation_status.clone(),
            error_message: row.error_message.clone(),
            sources: sources_by_id
                .get(row.id.as_str())
                .cloned()
                .unwrap_or_default(),
            settings_json: settings_by_id.get(row.id.as_str()).cloned().flatten(),
            is_demo_data: row.is_demo_data,
        })
        .collect()
}

pub fn save_entry_in_path(
    db_path: &Path,
    entry: PersistedOperationHistoryRecord,
) -> Result<(), String> {
    let _guard = DB_LOCK
        .lock()
        .map_err(|_| "History database lock poisoned.".to_string())?;
    let mut db = load_db_from_path(db_path)?;

    let id = entry.id.clone();
    db.operation_history.retain(|r| r.id != id);
    db.operation_sources.retain(|s| s.history_id != id);
    db.operation_settings.retain(|s| s.history_id != id);

    db.operation_history.insert(
        0,
        OperationHistoryRow {
            id: id.clone(),
            operation_type: entry.operation_type,
            status: entry.status,
            created_at: entry.created_at,
            started_at: entry.started_at,
            completed_at: entry.completed_at,
            duration_ms: entry.duration_ms,
            output_path: entry.output_path,
            output_directory: entry.output_directory,
            output_filename: entry.output_filename,
            output_paths: entry.output_paths,
            output_size: entry.output_size,
            original_size: entry.original_size,
            output_page_count: entry.output_page_count,
            validation_status: entry.validation_status,
            error_message: entry.error_message,
            is_demo_data: entry.is_demo_data,
        },
    );

    for src in entry.sources {
        db.operation_sources.push(PersistedHistorySource {
            history_id: id.clone(),
            ..src
        });
    }

    if entry.settings_json.is_some() {
        db.operation_settings.push(OperationSettingsRow {
            id: format!("set-{id}"),
            history_id: id,
            settings_json: entry.settings_json,
        });
    }

    save_db_atomic(db_path, &db)
}

pub fn query_entries_in_path(
    db_path: &Path,
    query: &HistorySearchQuery,
) -> Result<HistorySearchResult, String> {
    let _guard = DB_LOCK
        .lock()
        .map_err(|_| "History database lock poisoned.".to_string())?;
    let db = load_db_from_path(db_path)?;
    let all = join_records(&db);

    let q_lower = query
        .search_query
        .as_deref()
        .map(|s| s.trim().to_lowercase())
        .filter(|s| !s.is_empty());

    let mut filtered: Vec<PersistedOperationHistoryRecord> = all
        .into_iter()
        .filter(|item| {
            if let Some(ref op) = query.operation_type {
                if !op.is_empty() && item.operation_type != *op {
                    return false;
                }
            }
            if let Some(ref st) = query.status {
                if !st.is_empty() && item.status != *st {
                    return false;
                }
            }
            if let Some(ref d_from) = query.date_from {
                if !d_from.is_empty() && item.created_at.as_str() < d_from.as_str() {
                    return false;
                }
            }
            if let Some(ref d_to) = query.date_to {
                if !d_to.is_empty() {
                    let ceiling = format!("{d_to}T23:59:59.999Z");
                    if item.created_at.as_str() > ceiling.as_str() {
                        return false;
                    }
                }
            }
            if let Some(ref q) = q_lower {
                let matches_op = item.operation_type.to_lowercase().contains(q);
                let matches_out = item.output_filename.to_lowercase().contains(q);
                let matches_src = item
                    .sources
                    .iter()
                    .any(|s| s.source_filename.to_lowercase().contains(q));
                if !matches_op && !matches_out && !matches_src {
                    return false;
                }
            }
            true
        })
        .collect();

    match query.sort_order.as_deref().unwrap_or("newest") {
        "oldest" => filtered.sort_by(|a, b| a.created_at.cmp(&b.created_at)),
        "operation" => filtered.sort_by(|a, b| a.operation_type.cmp(&b.operation_type)),
        "size" => filtered.sort_by(|a, b| b.output_size.unwrap_or(0).cmp(&a.output_size.unwrap_or(0))),
        _ => filtered.sort_by(|a, b| b.created_at.cmp(&a.created_at)),
    }

    let total_count = filtered.len();
    let offset = query.offset.unwrap_or(0).min(total_count);
    let limit = query.limit.unwrap_or(500);
    let paged = filtered.into_iter().skip(offset).take(limit).collect();

    Ok(HistorySearchResult {
        entries: paged,
        total_count,
    })
}

pub fn delete_entry_in_path(db_path: &Path, id: &str) -> Result<(), String> {
    let _guard = DB_LOCK
        .lock()
        .map_err(|_| "History database lock poisoned.".to_string())?;
    let mut db = load_db_from_path(db_path)?;
    db.operation_history.retain(|r| r.id != id);
    db.operation_sources.retain(|s| s.history_id != id);
    db.operation_settings.retain(|s| s.history_id != id);
    save_db_atomic(db_path, &db)
}

pub fn clear_history_in_path(db_path: &Path) -> Result<(), String> {
    let _guard = DB_LOCK
        .lock()
        .map_err(|_| "History database lock poisoned.".to_string())?;
    let db = HistoryDatabase::default();
    save_db_atomic(db_path, &db)
}

pub fn count_completed_history_in_path(db_path: &Path) -> (usize, u64) {
    let db_bytes = std::fs::metadata(db_path).map(|m| m.len()).unwrap_or(0);
    let count = load_db_from_path(db_path)
        .map(|db| {
            db.operation_history
                .iter()
                .filter(|r| r.status == "Completed")
                .count()
        })
        .unwrap_or(0);
    (count, db_bytes)
}

fn csv_escape(field: &str) -> String {
    format!("\"{}\"", field.replace('"', "\"\""))
}

pub fn export_history_report_file(
    db_path: &Path,
    request: &HistoryExportRequest,
) -> Result<HistoryExportResult, String> {
    check_workspace_path_safety(&request.output_path)?;
    let out_path = Path::new(&request.output_path);

    let ext = out_path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();
    if request.format == "csv" && ext != "csv" {
        return Err("History CSV export filename must end with .csv.".to_string());
    }
    if request.format == "json" && ext != "json" {
        return Err("History JSON export filename must end with .json.".to_string());
    }

    let entries = match &request.entries {
        Some(list) => list.clone(),
        None => query_entries_in_path(
            db_path,
            &HistorySearchQuery {
                search_query: None,
                operation_type: None,
                status: None,
                date_from: None,
                date_to: None,
                sort_order: Some("newest".to_string()),
                limit: Some(5000),
                offset: Some(0),
            },
        )?
        .entries,
    };

    let parent = out_path
        .parent()
        .ok_or_else(|| "Invalid report destination directory.".to_string())?;
    if !parent.exists() {
        return Err("Report destination folder does not exist.".to_string());
    }

    // Check not overwriting any source PDF referenced
    let src_paths: Vec<&str> = entries
        .iter()
        .flat_map(|e| e.sources.iter().map(|s| s.source_path.as_str()))
        .collect();
    ensure_not_overwriting_sources(out_path, &src_paths)?;
    let _ = validate_output_destination; // keep helper scope explicit for PDF outputs

    let content = if request.format == "csv" {
        let mut lines = vec![
            "Operation Type,Date,Source Filenames,Output Filename,File Size Bytes,Duration ms,Status,Validation Status"
                .to_string(),
        ];
        for e in &entries {
            let src_names = e
                .sources
                .iter()
                .map(|s| s.source_filename.as_str())
                .collect::<Vec<_>>()
                .join("; ");
            lines.push(format!(
                "{},{},{},{},{},{},{},{}",
                csv_escape(&e.operation_type),
                csv_escape(&e.created_at),
                csv_escape(&src_names),
                csv_escape(&e.output_filename),
                e.output_size.map(|v| v.to_string()).unwrap_or_default(),
                e.duration_ms.map(|v| v.to_string()).unwrap_or_default(),
                csv_escape(&e.status),
                csv_escape(&e.validation_status),
            ));
        }
        lines.join("\n")
    } else {
        serde_json::to_string_pretty(&entries)
            .map_err(|e| format!("Failed to encode history JSON report: {e}"))?
    };

    let tmp = parent.join(format!(".history_report_{}.tmp", std::process::id()));
    std::fs::write(&tmp, content.as_bytes())
        .map_err(|e| format!("Failed to write history report: {e}"))?;
    let meta = std::fs::metadata(&tmp)
        .map_err(|e| format!("Failed to validate written history report: {e}"))?;
    if meta.len() == 0 {
        let _ = std::fs::remove_file(&tmp);
        return Err("Generated history report is empty.".to_string());
    }
    std::fs::rename(&tmp, out_path)
        .map_err(|e| format!("Failed to finalize history report file: {e}"))?;

    Ok(HistoryExportResult {
        output_path: request.output_path.clone(),
        entry_count: entries.len(),
    })
}
