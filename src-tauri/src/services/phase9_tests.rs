#[cfg(test)]
mod tests {
    use std::path::PathBuf;
    use std::time::{SystemTime, UNIX_EPOCH};

    use lopdf::{dictionary, Document, Object, Stream};

    use crate::errors::{sanitize_error_text, StructuredAppError};
    use crate::models::phase9::{
        ExportJobRequest, HistoryExportRequest, HistorySearchQuery, PersistedHistorySource,
        PersistedOperationHistoryRecord, ValidatePdfOutputRequest, WorkspaceRecoveryDocEntry,
        WorkspaceRecoveryPageRef, WorkspaceRecoverySnapshot,
    };
    use crate::services::export_queue::ExportQueueManager;
    use crate::services::history_service::{
        clear_history_in_path, delete_entry_in_path, export_history_report_file,
        query_entries_in_path, save_entry_in_path,
    };
    use crate::services::output_validation::validate_pdf_output;
    use crate::services::temp_file_manager::{is_pdfusion_owned_temp_filename, TempFileManager};
    use crate::services::workspace_recovery::{
        discard_recovery_in_path, load_recovery_state_from_path, save_snapshot_to_path,
    };

    fn make_temp_test_dir(prefix: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("pdfusion_p9_{prefix}_{nanos}"));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn build_minimal_pdf(path: &PathBuf, page_count: u32, rotate_deg: Option<i64>) {
        let mut doc = Document::with_version("1.5");
        let pages_id = doc.new_object_id();
        let mut kids = Vec::new();

        for _ in 0..page_count {
            let content_id = doc.add_object(Stream::new(dictionary! {}, b"BT /F1 12 Tf 72 720 Td (Hello PDFusion) Tj ET".to_vec()));
            let mut page_dict = dictionary! {
                "Type" => "Page",
                "Parent" => pages_id,
                "MediaBox" => vec![0.into(), 0.into(), 612.into(), 792.into()],
                "Contents" => content_id,
            };
            if let Some(rot) = rotate_deg {
                page_dict.set("Rotate", Object::Integer(rot));
            }
            let page_id = doc.add_object(page_dict);
            kids.push(page_id.into());
        }

        let pages = dictionary! {
            "Type" => "Pages",
            "Kids" => kids,
            "Count" => page_count as i64,
        };
        doc.objects.insert(pages_id, Object::Dictionary(pages));
        let catalog_id = doc.add_object(dictionary! {
            "Type" => "Catalog",
            "Pages" => pages_id,
        });
        doc.trailer.set("Root", catalog_id);
        doc.save(path).unwrap();
    }

    #[test]
    fn test_output_validation_valid_and_corrupt_and_rotations() {
        let dir = make_temp_test_dir("val");
        let valid_pdf = dir.join("valid_2pages.pdf");
        build_minimal_pdf(&valid_pdf, 2, Some(90));

        let report = validate_pdf_output(&ValidatePdfOutputRequest {
            output_path: valid_pdf.to_string_lossy().to_string(),
            operation_type: Some("organize".to_string()),
            expected_page_count: Some(2),
            original_size_bytes: None,
            expected_rotations: Some(vec![(1, 90), (2, 90)]),
            removed_metadata_keys: None,
            disallowed_text_snippets: None,
        })
        .unwrap();
        assert!(report.valid);
        assert_eq!(report.page_count, 2);
        assert!(report.dimensions_preserved);

        // Wrong page count fails
        let wrong_pages = validate_pdf_output(&ValidatePdfOutputRequest {
            output_path: valid_pdf.to_string_lossy().to_string(),
            operation_type: Some("merge".to_string()),
            expected_page_count: Some(5),
            original_size_bytes: None,
            expected_rotations: None,
            removed_metadata_keys: None,
            disallowed_text_snippets: None,
        })
        .unwrap();
        assert!(!wrong_pages.valid);

        // Corrupt file fails
        let corrupt = dir.join("corrupt.pdf");
        std::fs::write(&corrupt, b"not-a-pdf-at-all").unwrap();
        let corrupt_rep = validate_pdf_output(&ValidatePdfOutputRequest {
            output_path: corrupt.to_string_lossy().to_string(),
            operation_type: None,
            expected_page_count: None,
            original_size_bytes: None,
            expected_rotations: None,
            removed_metadata_keys: None,
            disallowed_text_snippets: None,
        })
        .unwrap();
        assert!(!corrupt_rep.valid);
        assert!(!corrupt_rep.header_valid);

        // Missing file returns invalid report
        let missing = dir.join("missing.pdf");
        let missing_rep = validate_pdf_output(&ValidatePdfOutputRequest {
            output_path: missing.to_string_lossy().to_string(),
            operation_type: None,
            expected_page_count: None,
            original_size_bytes: None,
            expected_rotations: None,
            removed_metadata_keys: None,
            disallowed_text_snippets: None,
        })
        .unwrap();
        assert!(!missing_rep.valid);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_temp_file_manager_lifecycle_and_safety() {
        let dir = make_temp_test_dir("tmp");
        let manager = TempFileManager::default();
        let tmp1 = manager
            .allocate_temp_file_in(Some(&dir), "op1", "merge")
            .unwrap();
        let tmp2 = manager
            .allocate_temp_file_in(Some(&dir), "op1", "merge")
            .unwrap();
        assert_ne!(tmp1, tmp2);
        assert!(tmp1.exists());
        assert!(is_pdfusion_owned_temp_filename(
            tmp1.file_name().unwrap().to_str().unwrap()
        ));

        // Simulate user output PDF in same parent test folder — must NOT be removed
        let user_pdf = dir.join("important_user_output.pdf");
        std::fs::write(&user_pdf, b"%PDF-1.5\n").unwrap();

        let cleaned = manager.cleanup_operation("op1");
        assert_eq!(cleaned.removed_count, 2);
        assert!(!tmp1.exists());
        assert!(!tmp2.exists());
        assert!(user_pdf.exists());

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_history_database_crud_search_filter_and_export() {
        let dir = make_temp_test_dir("hist");
        let db_path = dir.join("pdfusion_history_db.json");

        let entry1 = PersistedOperationHistoryRecord {
            id: "h1".to_string(),
            operation_type: "merge".to_string(),
            status: "Completed".to_string(),
            created_at: "2026-03-01T10:00:00Z".to_string(),
            started_at: Some("2026-03-01T10:00:00Z".to_string()),
            completed_at: Some("2026-03-01T10:00:02Z".to_string()),
            duration_ms: Some(2000),
            output_path: Some(dir.join("out1.pdf").to_string_lossy().to_string()),
            output_directory: Some(dir.to_string_lossy().to_string()),
            output_filename: "merged_invoice.pdf".to_string(),
            output_paths: vec![dir.join("out1.pdf").to_string_lossy().to_string()],
            output_size: Some(4096),
            original_size: Some(5000),
            output_page_count: Some(4),
            validation_status: "verified".to_string(),
            error_message: None,
            sources: vec![PersistedHistorySource {
                id: "s1".to_string(),
                history_id: "h1".to_string(),
                source_path: dir.join("in1.pdf").to_string_lossy().to_string(),
                source_filename: "in1.pdf".to_string(),
                source_size: Some(2500),
            }],
            settings_json: Some("{\"overwrite\":false}".to_string()),
            is_demo_data: Some(false),
        };
        save_entry_in_path(&db_path, entry1).unwrap();

        let res = query_entries_in_path(
            &db_path,
            &HistorySearchQuery {
                search_query: Some("invoice".to_string()),
                operation_type: Some("merge".to_string()),
                status: Some("Completed".to_string()),
                date_from: None,
                date_to: None,
                sort_order: Some("newest".to_string()),
                limit: Some(50),
                offset: Some(0),
            },
        )
        .unwrap();
        assert_eq!(res.total_count, 1);

        let csv_out = dir.join("history_report.csv");
        let export_res = export_history_report_file(
            &db_path,
            &HistoryExportRequest {
                format: "csv".to_string(),
                output_path: csv_out.to_string_lossy().to_string(),
                entries: None,
            },
        )
        .unwrap();
        assert_eq!(export_res.entry_count, 1);
        assert!(csv_out.exists());

        delete_entry_in_path(&db_path, "h1").unwrap();
        let after_del = query_entries_in_path(
            &db_path,
            &HistorySearchQuery {
                search_query: None,
                operation_type: None,
                status: None,
                date_from: None,
                date_to: None,
                sort_order: None,
                limit: None,
                offset: None,
            },
        )
        .unwrap();
        assert_eq!(after_del.total_count, 0);

        clear_history_in_path(&db_path).unwrap();
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_workspace_recovery_and_corrupt_handling() {
        let dir = make_temp_test_dir("rec");
        let rec_path = dir.join("workspace_recovery.json");
        let existing_pdf = dir.join("doc_a.pdf");
        build_minimal_pdf(&existing_pdf, 1, None);
        let missing_pdf = dir.join("doc_b_deleted.pdf");

        let snap = WorkspaceRecoverySnapshot {
            version: 1,
            saved_at: "2026-03-01T12:00:00Z".to_string(),
            active_document_id: Some("doc1".to_string()),
            view_mode: "continuous".to_string(),
            thumbnail_size: "medium".to_string(),
            pending_export_warning: Some("1 export was interrupted".to_string()),
            documents: vec![
                WorkspaceRecoveryDocEntry {
                    id: "doc1".to_string(),
                    name: "doc_a.pdf".to_string(),
                    custom_label: None,
                    file_path: existing_pdf.to_string_lossy().to_string(),
                    size_bytes: 500,
                    original_page_count: 1,
                    modified: true,
                    exists_on_disk: false,
                    pages: vec![WorkspaceRecoveryPageRef {
                        id: "p1".to_string(),
                        source_document_id: "doc1".to_string(),
                        source_file_path: existing_pdf.to_string_lossy().to_string(),
                        source_file_name: "doc_a.pdf".to_string(),
                        source_page_number: 1,
                        base_rotation: 0,
                        rotation_delta: 90,
                        width_pt: 612.0,
                        height_pt: 792.0,
                        is_duplicate: false,
                        is_cross_document: false,
                    }],
                },
                WorkspaceRecoveryDocEntry {
                    id: "doc2".to_string(),
                    name: "doc_b_deleted.pdf".to_string(),
                    custom_label: None,
                    file_path: missing_pdf.to_string_lossy().to_string(),
                    size_bytes: 500,
                    original_page_count: 1,
                    modified: false,
                    exists_on_disk: false,
                    pages: vec![],
                },
            ],
            selected_page_ids: vec!["p1".to_string()],
        };

        save_snapshot_to_path(&rec_path, snap).unwrap();
        let loaded = load_recovery_state_from_path(&rec_path).unwrap().unwrap();
        assert!(loaded.documents[0].exists_on_disk);
        assert!(!loaded.documents[1].exists_on_disk);

        // Corrupt JSON gracefully returns None without crashing
        std::fs::write(&rec_path, b"{ broken json").unwrap();
        let corrupt_res = load_recovery_state_from_path(&rec_path).unwrap();
        assert!(corrupt_res.is_none());

        discard_recovery_in_path(&rec_path).unwrap();
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_export_queue_and_error_redaction() {
        let queue = ExportQueueManager::default();
        let job = queue
            .create_job(ExportJobRequest {
                id: Some("job-test-1".to_string()),
                operation: "merge".to_string(),
                source_names: vec!["a.pdf".to_string()],
                source_paths: vec!["/tmp/a.pdf".to_string()],
                output_file_name: "merged.pdf".to_string(),
                output_directory: "/tmp".to_string(),
                output_path: "/tmp/merged.pdf".to_string(),
                estimated_size_bytes: Some(1024),
                overwrite: false,
                payload: serde_json::json!({}),
            })
            .unwrap();
        assert_eq!(job.status, "pending");

        queue.cancel_job(&job.id).unwrap();
        let cancelled = queue.get_job(&job.id).unwrap();
        assert_eq!(cancelled.status, "cancelled");

        let retried = queue.retry_job(&job.id).unwrap();
        assert_eq!(retried.status, "pending");

        let sanitized = sanitize_error_text("Decrypt failed password=mySecret123 on file");
        assert!(!sanitized.contains("mySecret123"));
        assert!(sanitized.contains("[REDACTED]"));

        let structured = StructuredAppError::from_message("Permission denied on /root/out.pdf");
        assert!(structured.recoverable);
    }
}
