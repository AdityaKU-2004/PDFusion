pub mod commands;
pub mod models;
pub mod services;
pub mod utils;

use commands::app_commands::{get_app_info, get_default_export_dir};
use commands::document_commands::{
    get_recent_documents, remove_recent_document, save_recent_document,
};
use commands::file_commands::{
    check_file_exists, get_file_metadata, get_file_size, get_pdf_file_info, read_pdf_range,
    validate_pdf_file,
};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![
            get_app_info,
            get_default_export_dir,
            validate_pdf_file,
            check_file_exists,
            get_file_size,
            get_file_metadata,
            get_pdf_file_info,
            read_pdf_range,
            get_recent_documents,
            save_recent_document,
            remove_recent_document
        ])
        .run(tauri::generate_context!())
        .expect("error while running PDFusion desktop application");
}
