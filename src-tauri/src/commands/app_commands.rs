use tauri::AppHandle;

use crate::models::app_info::AppInfo;
use crate::utils::paths::resolve_default_export_dir;

#[tauri::command]
pub fn get_app_info(app: AppHandle) -> AppInfo {
    let package = app.package_info();
    AppInfo {
        name: package.name.clone(),
        version: package.version.to_string(),
        identifier: app.config().identifier.clone(),
        platform: std::env::consts::OS.to_string(),
    }
}

#[tauri::command]
pub fn get_default_export_dir() -> String {
    resolve_default_export_dir()
}
