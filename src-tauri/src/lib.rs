pub mod commands;
pub mod errors;
pub mod models;
pub mod services;
pub mod utils;

use commands::app_commands::{get_app_info, get_default_export_dir};
use commands::compression_commands::{
    cancel_compression, check_ghostscript, compress_multiple_pdfs, compress_pdf,
    discard_compressed_file, export_compressed_copy, get_compression_info,
    get_compression_presets, get_compression_progress, validate_compressed_pdf,
    CompressionCancelState,
};
use commands::document_commands::{
    get_recent_documents, remove_recent_document, save_recent_document,
};
use commands::file_commands::{
    check_file_exists, get_file_metadata, get_file_size, get_pdf_file_info, read_pdf_range,
    validate_pdf_file,
};
use commands::flatten_commands::{
    cancel_flatten_operation, flatten_pdf, inspect_flatten_targets, FlattenCancelState,
};
use commands::merge_commands::{
    cancel_merge_operation, get_merge_preview_info, get_pdf_page_count, merge_pdfs,
    show_in_folder, validate_merge_sources, validate_output_pdf, MergeCancelState,
};
use commands::metadata_commands::{
    cancel_sanitization, get_metadata_removal_preview, get_pdf_metadata, get_pdf_xmp_metadata,
    inspect_pdf_attachments, inspect_pdf_encryption, inspect_pdf_permissions,
    inspect_pdf_security, inspect_pdf_signatures, remove_pdf_metadata, sanitize_pdf,
    update_pdf_metadata, validate_sanitized_pdf, MetadataCancelState,
};
use commands::organize_commands::{
    cancel_organize_operation, delete_pdf_pages, duplicate_pdf_pages, get_pdf_page_rotations,
    organize_pdf_pages, rotate_pdf_pages, OrganizeCancelState,
};
use commands::phase9_commands::{
    cancel_export_job, cleanup_temporary_files, clear_completed_export_jobs,
    clear_operation_history, clear_thumbnail_cache, create_export_job, delete_history_entry,
    discard_workspace_recovery, export_operation_history, filter_operation_history,
    generate_diagnostic_report, get_export_progress, get_export_queue, get_operation_history,
    get_output_validation_report, get_storage_information, get_temporary_file_information,
    get_workspace_recovery_state, remove_export_job, restore_workspace, retry_export_job,
    save_operation_history_entry, save_workspace_snapshot, search_operation_history,
    start_export_job, validate_pdf_output,
};
use commands::redaction_commands::{
    apply_pdf_redactions, cancel_redaction_operation, get_pdf_text_positions,
    get_redaction_preview_info, prepare_redaction, search_pdf_text, validate_redaction_regions,
    verify_redacted_pdf, RedactionCancelState,
};
use commands::split_commands::{
    cancel_split_operation, extract_pdf_pages, split_pdf_by_interval, split_pdf_by_ranges,
    split_pdf_equal_groups, split_pdf_every_page, validate_generated_pdfs,
    validate_split_configuration, SplitCancelState,
};
use commands::workspace_commands::{
    apply_workspace_page_operations, cancel_workspace_operation, copy_pages_between_pdfs,
    export_workspace_document, export_workspace_pages, get_workspace_document_info,
    get_workspace_page_references, move_pages_between_pdfs, validate_workspace_export,
    validate_workspace_operation, WorkspaceCancelState,
};
use services::export_queue::ExportQueueManager;
use services::temp_file_manager::TempFileManager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(MergeCancelState::default())
        .manage(SplitCancelState::default())
        .manage(OrganizeCancelState::default())
        .manage(RedactionCancelState::default())
        .manage(CompressionCancelState::default())
        .manage(MetadataCancelState::default())
        .manage(WorkspaceCancelState::default())
        .manage(FlattenCancelState::default())
        .manage(ExportQueueManager::default())
        .manage(TempFileManager::default())
        .setup(|_app| {
            std::thread::spawn(|| {
                let _ = TempFileManager::cleanup_stale_in_app_dir(None, 24);
            });
            Ok(())
        })
        .on_window_event(|window, event| {
            if matches!(
                event,
                tauri::WindowEvent::CloseRequested { .. } | tauri::WindowEvent::Destroyed
            ) {
                use std::sync::atomic::Ordering;
                use tauri::Manager;
                let app = window.app_handle();
                app.state::<MergeCancelState>().cancel_flag.store(true, Ordering::SeqCst);
                app.state::<SplitCancelState>().cancel_flag.store(true, Ordering::SeqCst);
                app.state::<OrganizeCancelState>().cancel_flag.store(true, Ordering::SeqCst);
                app.state::<RedactionCancelState>().cancel_flag.store(true, Ordering::SeqCst);
                app.state::<CompressionCancelState>().cancel_flag.store(true, Ordering::SeqCst);
                app.state::<MetadataCancelState>().cancel_flag.store(true, Ordering::SeqCst);
                app.state::<WorkspaceCancelState>().cancel_flag.store(true, Ordering::SeqCst);
                app.state::<FlattenCancelState>().cancel_flag.store(true, Ordering::SeqCst);
                let _ = TempFileManager::cleanup_stale_in_app_dir(None, 0);
            }
        })
        .plugin(tauri_plugin_dialog::init())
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
            remove_recent_document,
            merge_pdfs,
            validate_merge_sources,
            get_merge_preview_info,
            cancel_merge_operation,
            get_pdf_page_count,
            validate_output_pdf,
            show_in_folder,
            extract_pdf_pages,
            split_pdf_by_ranges,
            split_pdf_every_page,
            split_pdf_by_interval,
            split_pdf_equal_groups,
            validate_split_configuration,
            validate_generated_pdfs,
            cancel_split_operation,
            organize_pdf_pages,
            rotate_pdf_pages,
            delete_pdf_pages,
            duplicate_pdf_pages,
            get_pdf_page_rotations,
            cancel_organize_operation,
            get_pdf_text_positions,
            search_pdf_text,
            prepare_redaction,
            validate_redaction_regions,
            apply_pdf_redactions,
            verify_redacted_pdf,
            get_redaction_preview_info,
            cancel_redaction_operation,
            check_ghostscript,
            get_compression_info,
            get_compression_presets,
            compress_pdf,
            compress_multiple_pdfs,
            cancel_compression,
            validate_compressed_pdf,
            get_compression_progress,
            discard_compressed_file,
            export_compressed_copy,
            get_pdf_metadata,
            get_pdf_xmp_metadata,
            update_pdf_metadata,
            remove_pdf_metadata,
            get_metadata_removal_preview,
            inspect_pdf_security,
            inspect_pdf_encryption,
            inspect_pdf_permissions,
            inspect_pdf_signatures,
            inspect_pdf_attachments,
            sanitize_pdf,
            validate_sanitized_pdf,
            cancel_sanitization,
            get_workspace_document_info,
            get_workspace_page_references,
            validate_workspace_operation,
            apply_workspace_page_operations,
            copy_pages_between_pdfs,
            move_pages_between_pdfs,
            export_workspace_pages,
            export_workspace_document,
            validate_workspace_export,
            cancel_workspace_operation,
            inspect_flatten_targets,
            flatten_pdf,
            cancel_flatten_operation,
            create_export_job,
            get_export_queue,
            start_export_job,
            cancel_export_job,
            retry_export_job,
            remove_export_job,
            clear_completed_export_jobs,
            get_export_progress,
            validate_pdf_output,
            get_output_validation_report,
            get_operation_history,
            search_operation_history,
            filter_operation_history,
            save_operation_history_entry,
            delete_history_entry,
            clear_operation_history,
            export_operation_history,
            get_workspace_recovery_state,
            restore_workspace,
            discard_workspace_recovery,
            save_workspace_snapshot,
            get_storage_information,
            clear_thumbnail_cache,
            cleanup_temporary_files,
            get_temporary_file_information,
            generate_diagnostic_report
        ])
        .run(tauri::generate_context!())
        .expect("error while running PDFusion desktop application");
}
