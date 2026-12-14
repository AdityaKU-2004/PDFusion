use std::path::Path;
use std::sync::atomic::AtomicBool;
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

use lopdf::{dictionary, Document, Object, Stream};
use lopdf::content::{Content, Operation};

use crate::models::workspace::{
    WorkspaceApplyPagesRequest, WorkspaceBulkExportRequest, WorkspaceCrossDocCopyMoveRequest,
    WorkspaceExportGroupInput, WorkspaceOperationValidationRequest, WorkspacePageReferenceInput,
};
use crate::services::page_operation_service::validate_workspace_operation_request;
use crate::services::page_reference::inspect_workspace_document;
use crate::services::workspace_export::execute_bulk_workspace_export;
use crate::services::workspace_service::{
    execute_apply_workspace_pages, execute_copy_pages_between_pdfs,
    execute_move_pages_between_pdfs,
};
use crate::utils::pdf_validation::extract_effective_page_rotation;

fn temp_test_dir(tag: &str) -> std::path::PathBuf {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let dir = std::env::temp_dir().join(format!("pdfusion_ws_test_{tag}_{nanos}"));
    std::fs::create_dir_all(&dir).expect("create workspace test temp dir");
    dir
}

fn create_synthetic_workspace_pdf(path: &Path, page_count: u32, prefix: &str) {
    let mut doc = Document::with_version("1.5");
    let pages_id = doc.new_object_id();
    let font_id = doc.add_object(dictionary! {
        "Type" => "Font",
        "Subtype" => "Type1",
        "BaseFont" => "Helvetica",
    });
    let resources_id = doc.add_object(dictionary! {
        "Font" => dictionary! { "F1" => font_id },
    });

    let mut kids = Vec::new();
    for p in 1..=page_count {
        let label = format!("{prefix}-P{p}");
        let content = Content {
            operations: vec![
                Operation::new("BT", vec![]),
                Operation::new("Tf", vec!["F1".into(), 14.into()]),
                Operation::new("Td", vec![72.into(), 700.into()]),
                Operation::new("Tj", vec![Object::string_literal(label)]),
                Operation::new("ET", vec![]),
            ],
        };
        let content_id = doc.add_object(Stream::new(
            dictionary! {},
            content.encode().expect("encode content stream"),
        ));
        let w = if p % 2 == 0 { 792 } else { 612 };
        let h = if p % 2 == 0 { 612 } else { 792 };
        let page_id = doc.add_object(dictionary! {
            "Type" => "Page",
            "Parent" => pages_id,
            "MediaBox" => vec![0.into(), 0.into(), w.into(), h.into()],
            "Contents" => content_id,
            "Resources" => resources_id,
        });
        kids.push(page_id.into());
    }

    doc.objects.insert(
        pages_id,
        Object::Dictionary(dictionary! {
            "Type" => "Pages",
            "Kids" => kids,
            "Count" => page_count as i64,
        }),
    );
    let catalog_id = doc.add_object(dictionary! {
        "Type" => "Catalog",
        "Pages" => pages_id,
    });
    doc.trailer.set("Root", catalog_id);
    doc.save(path).expect("save synthetic workspace pdf");
}

#[test]
fn test_workspace_document_inspection_returns_dimensions_and_rotations() {
    let dir = temp_test_dir("inspect");
    let src = dir.join("doc_a.pdf");
    create_synthetic_workspace_pdf(&src, 3, "DocA");

    let info = inspect_workspace_document(&src, None).expect("inspect workspace pdf");
    assert_eq!(info.page_count, 3);
    assert_eq!(info.pages.len(), 3);
    assert_eq!(info.pages[0].width_pt as i32, 612);
    assert_eq!(info.pages[1].width_pt as i32, 792);
    assert!(!info.encrypted);

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn test_workspace_cross_document_assembly_and_rotation_without_modifying_originals() {
    let dir = temp_test_dir("cross_doc");
    let src_a = dir.join("source_a.pdf");
    let src_b = dir.join("source_b.pdf");
    let output = dir.join("combined_workspace.pdf");
    create_synthetic_workspace_pdf(&src_a, 2, "A");
    create_synthetic_workspace_pdf(&src_b, 3, "B");

    let before_a = std::fs::read(&src_a).expect("read src_a before");
    let before_b = std::fs::read(&src_b).expect("read src_b before");

    let request = WorkspaceApplyPagesRequest {
        pages: vec![
            WorkspacePageReferenceInput {
                source_path: src_a.to_string_lossy().to_string(),
                source_page_number: 2,
                rotation_delta: 90,
                password: None,
            },
            WorkspacePageReferenceInput {
                source_path: src_b.to_string_lossy().to_string(),
                source_page_number: 1,
                rotation_delta: 180,
                password: None,
            },
            WorkspacePageReferenceInput {
                source_path: src_a.to_string_lossy().to_string(),
                source_page_number: 1,
                rotation_delta: 0,
                password: None,
            },
        ],
        output_path: output.to_string_lossy().to_string(),
        overwrite: false,
    };

    let summary = execute_apply_workspace_pages(request, Arc::new(AtomicBool::new(false)), |_| {})
        .expect("apply cross-document workspace ops");
    assert_eq!(summary.total_pages, 3);
    assert_eq!(summary.source_document_count, 2);
    assert!(summary.verified);

    let out_doc = Document::load(&output).expect("load generated output");
    let out_pages = out_doc.get_pages();
    assert_eq!(out_pages.len(), 3);
    assert_eq!(extract_effective_page_rotation(&out_doc, out_pages[&1]), 90);
    assert_eq!(extract_effective_page_rotation(&out_doc, out_pages[&2]), 180);
    assert_eq!(extract_effective_page_rotation(&out_doc, out_pages[&3]), 0);

    // Originals must remain byte-for-byte unchanged
    assert_eq!(before_a, std::fs::read(&src_a).expect("read src_a after"));
    assert_eq!(before_b, std::fs::read(&src_b).expect("read src_b after"));

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn test_workspace_copy_and_move_between_pdfs_preserve_originals() {
    let dir = temp_test_dir("copy_move");
    let src = dir.join("src.pdf");
    let target = dir.join("target.pdf");
    let out_target = dir.join("target_with_copied.pdf");
    let out_src = dir.join("src_remaining.pdf");
    create_synthetic_workspace_pdf(&src, 3, "Src");
    create_synthetic_workspace_pdf(&target, 2, "Tgt");

    let copy_res = execute_copy_pages_between_pdfs(
        WorkspaceCrossDocCopyMoveRequest {
            source_pages: vec![WorkspacePageReferenceInput {
                source_path: src.to_string_lossy().to_string(),
                source_page_number: 2,
                rotation_delta: 0,
                password: None,
            }],
            target_base_path: target.to_string_lossy().to_string(),
            target_password: None,
            insert_index: Some(1),
            target_output_path: out_target.to_string_lossy().to_string(),
            remaining_source_pages: None,
            source_output_path: None,
            overwrite: true,
        },
        Arc::new(AtomicBool::new(false)),
        |_| {},
    )
    .expect("copy pages between pdfs");

    assert_eq!(copy_res.target_summary.total_pages, 3);
    assert!(copy_res.source_summary.is_none());

    let move_res = execute_move_pages_between_pdfs(
        WorkspaceCrossDocCopyMoveRequest {
            source_pages: vec![WorkspacePageReferenceInput {
                source_path: src.to_string_lossy().to_string(),
                source_page_number: 1,
                rotation_delta: 90,
                password: None,
            }],
            target_base_path: target.to_string_lossy().to_string(),
            target_password: None,
            insert_index: Some(0),
            target_output_path: out_target.to_string_lossy().to_string(),
            remaining_source_pages: Some(vec![
                WorkspacePageReferenceInput {
                    source_path: src.to_string_lossy().to_string(),
                    source_page_number: 2,
                    rotation_delta: 0,
                    password: None,
                },
                WorkspacePageReferenceInput {
                    source_path: src.to_string_lossy().to_string(),
                    source_page_number: 3,
                    rotation_delta: 0,
                    password: None,
                },
            ]),
            source_output_path: Some(out_src.to_string_lossy().to_string()),
            overwrite: true,
        },
        Arc::new(AtomicBool::new(false)),
        |_| {},
    )
    .expect("move pages between pdfs");

    assert_eq!(move_res.target_summary.total_pages, 3);
    assert_eq!(
        move_res.source_summary.expect("source summary").total_pages,
        2
    );

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn test_workspace_validation_blocks_source_overwrite_and_supports_bulk_export() {
    let dir = temp_test_dir("validate_bulk");
    let src = dir.join("doc.pdf");
    create_synthetic_workspace_pdf(&src, 4, "Main");

    let invalid = validate_workspace_operation_request(&WorkspaceOperationValidationRequest {
        pages: vec![WorkspacePageReferenceInput {
            source_path: src.to_string_lossy().to_string(),
            source_page_number: 1,
            rotation_delta: 0,
            password: None,
        }],
        output_path: Some(src.to_string_lossy().to_string()),
        overwrite: true,
    });
    assert!(!invalid.valid);
    assert!(invalid
        .reason
        .unwrap_or_default()
        .contains("cannot overwrite a source PDF"));

    let out_dir = dir.join("exports");
    std::fs::create_dir_all(&out_dir).expect("create exports dir");

    let bulk = execute_bulk_workspace_export(
        WorkspaceBulkExportRequest {
            output_directory: out_dir.to_string_lossy().to_string(),
            groups: vec![
                WorkspaceExportGroupInput {
                    output_name: "doc_Selected_Pages.pdf".to_string(),
                    pages: vec![WorkspacePageReferenceInput {
                        source_path: src.to_string_lossy().to_string(),
                        source_page_number: 1,
                        rotation_delta: 0,
                        password: None,
                    }],
                },
                WorkspaceExportGroupInput {
                    output_name: "doc_Extracted.pdf".to_string(),
                    pages: vec![
                        WorkspacePageReferenceInput {
                            source_path: src.to_string_lossy().to_string(),
                            source_page_number: 3,
                            rotation_delta: 0,
                            password: None,
                        },
                        WorkspacePageReferenceInput {
                            source_path: src.to_string_lossy().to_string(),
                            source_page_number: 4,
                            rotation_delta: 90,
                            password: None,
                        },
                    ],
                },
            ],
            overwrite: false,
        },
        Arc::new(AtomicBool::new(false)),
        |_| {},
    )
    .expect("bulk export succeeds");

    assert_eq!(bulk.outputs.len(), 2);
    assert_eq!(bulk.total_pages, 3);
    assert!(bulk.verified);

    let _ = std::fs::remove_dir_all(&dir);
}
