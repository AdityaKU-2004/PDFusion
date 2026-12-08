pub mod commands;
pub mod models;
pub mod services;
pub mod utils;

use commands::app_commands::{get_app_info, get_default_export_dir};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            get_app_info,
            get_default_export_dir
        ])
        .run(tauri::generate_context!())
        .expect("error while running PDFusion desktop application");
}
