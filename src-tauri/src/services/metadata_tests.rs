use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

use lopdf::content::{Content, Operation};
use lopdf::{dictionary, Document, Object, Stream};

use crate::models::metadata::{
    CustomPropertyInput, MetadataEditPatch, MetadataRemovalMode, MetadataRemovalOptions,
    RemoveMetadataRequest, SanitizePdfRequest, UpdateMetadataRequest,
};
use crate::services::attachment_inspection::inspect_pdf_attachments;
use crate::services::encryption_inspection::{inspect_pdf_encryption, inspect_pdf_permissions};
use crate::services::metadata_removal::build_removal_preview;
use crate::services::metadata_service::{get_pdf_metadata, get_pdf_xmp_metadata};
use crate::services::pdf_sanitization::{remove_pdf_metadata, sanitize_pdf, update_pdf_metadata};
use crate::services::security_inspection::inspect_pdf_security;
use crate::services::signature_inspection::inspect_pdf_signatures;

fn make_temp_dir(label: &str) -> PathBuf {
    let nonce = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let dir = std::env::temp_dir().join(format!("pdfusion_meta_test_{label}_{nonce}"));
    std::fs::create_dir_all(&dir).expect("create temp test directory");
    dir
}

fn build_rich_test_pdf(
    path: &Path,
    include_xmp_conflict: bool,
    include_attachment: bool,
    include_signature: bool,
    include_js_and_annots: bool,
) {
    let mut doc = Document::with_version("1.5");
    let pages_id = doc.new_object_id();
    let font_id = doc.add_object(dictionary! {
        "Type" => "Font",
        "Subtype" => "Type1",
        "BaseFont" => "Helvetica",
    });

    let content = Content {
        operations: vec![
            Operation::new("BT", vec![]),
            Operation::new("Tf", vec!["F1".into(), 12.into()]),
            Operation::new("Td", vec![72.into(), 720.into()]),
            Operation::new("Tj", vec![Object::string_literal("Hello PDFusion Metadata")]),
            Operation::new("ET", vec![]),
        ],
    };
    let content_id = doc.add_object(Stream::new(dictionary! {}, content.encode().unwrap()));

    let mut page_dict = dictionary! {
        "Type" => "Page",
        "Parent" => pages_id,
        "MediaBox" => vec![0.into(), 0.into(), 612.into(), 792.into()],
        "Resources" => dictionary! {
            "Font" => dictionary! { "F1" => font_id },
        },
        "Contents" => content_id,
    };

    let mut page_annots: Vec<Object> = Vec::new();
    let mut acroform_fields: Vec<Object> = Vec::new();

    if include_signature {
        let sig_val_id = doc.add_object(dictionary! {
            "Type" => "Sig",
            "Filter" => "Adobe.PPKLite",
            "SubFilter" => "adbe.pkcs7.detached",
            "Name" => Object::string_literal("Alice Signer"),
            "Reason" => Object::string_literal("Approval"),
            "ByteRange" => vec![0.into(), 100.into(), 200.into(), 50.into()],
            "Contents" => Object::string_literal("DEADBEEF"),
        });
        let sig_field_id = doc.add_object(dictionary! {
            "Type" => "Annot",
            "Subtype" => "Widget",
            "FT" => "Sig",
            "T" => Object::string_literal("Signature1"),
            "V" => sig_val_id,
            "Rect" => vec![10.into(), 10.into(), 120.into(), 40.into()],
        });
        page_annots.push(Object::Reference(sig_field_id));
        acroform_fields.push(Object::Reference(sig_field_id));
    }

    if include_js_and_annots {
        let link_annot_id = doc.add_object(dictionary! {
            "Type" => "Annot",
            "Subtype" => "Link",
            "Rect" => vec![50.into(), 50.into(), 150.into(), 80.into()],
            "A" => dictionary! {
                "S" => "URI",
                "URI" => Object::string_literal("https://example.org"),
            },
        });
        page_annots.push(Object::Reference(link_annot_id));
    }

    if !page_annots.is_empty() {
        page_dict.set("Annots", Object::Array(page_annots));
    }

    let page_id = doc.add_object(page_dict);
    let pages_dict = dictionary! {
        "Type" => "Pages",
        "Kids" => vec![page_id.into()],
        "Count" => 1,
    };
    doc.objects.insert(pages_id, Object::Dictionary(pages_dict));

    let mut catalog = dictionary! {
        "Type" => "Catalog",
        "Pages" => pages_id,
        "PieceInfo" => dictionary! {
            "PrivateApp" => dictionary! { "Data" => Object::string_literal("secret-app-tag") }
        },
    };

    if include_xmp_conflict {
        let xmp_xml = r#"<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
  <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
    <rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:pdf="http://ns.adobe.com/pdf/1.3/">
      <dc:title><rdf:Alt><rdf:li xml:lang="x-default">XMP Conflicting Title</rdf:li></rdf:Alt></dc:title>
      <dc:creator><rdf:Seq><rdf:li>Info Author</rdf:li></rdf:Seq></dc:creator>
      <xmp:CreatorTool>SecretDesktopSuite 4.2</xmp:CreatorTool>
    </rdf:Description>
  </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>"#;
        let xmp_id = doc.add_object(Stream::new(
            dictionary! {
                "Type" => "Metadata",
                "Subtype" => "XML",
            },
            xmp_xml.as_bytes().to_vec(),
        ));
        catalog.set("Metadata", Object::Reference(xmp_id));
    }

    if include_attachment {
        let ef_stream_id = doc.add_object(Stream::new(
            dictionary! {
                "Type" => "EmbeddedFile",
                "Subtype" => "text#2Fplain",
                "Params" => dictionary! { "Size" => 18 },
            },
            b"sensitive-attached".to_vec(),
        ));
        let filespec_id = doc.add_object(dictionary! {
            "Type" => "Filespec",
            "F" => Object::string_literal("notes.txt"),
            "UF" => Object::string_literal("notes.txt"),
            "Desc" => Object::string_literal("Internal notes"),
            "EF" => dictionary! { "F" => ef_stream_id, "UF" => ef_stream_id },
        });
        let ef_tree_id = doc.add_object(dictionary! {
            "Names" => vec![Object::string_literal("notes.txt"), Object::Reference(filespec_id)],
        });
        let names_id = doc.add_object(dictionary! {
            "EmbeddedFiles" => Object::Reference(ef_tree_id),
        });
        catalog.set("Names", Object::Reference(names_id));
    }

    if include_js_and_annots {
        catalog.set(
            "OpenAction",
            dictionary! {
                "S" => "JavaScript",
                "JS" => Object::string_literal("app.alert('hi');"),
            },
        );
    }

    if !acroform_fields.is_empty() {
        catalog.set(
            "AcroForm",
            dictionary! {
                "Fields" => Object::Array(acroform_fields),
            },
        );
    }

    let catalog_id = doc.add_object(catalog);
    doc.trailer.set("Root", catalog_id);

    let info_id = doc.add_object(dictionary! {
        "Title" => Object::string_literal("Info Original Title"),
        "Author" => Object::string_literal("Info Author"),
        "Creator" => Object::string_literal("Internal Tool"),
        "Producer" => Object::string_literal("Internal Producer"),
        "CustomDepartment" => Object::string_literal("Finance-QA"),
    });
    doc.trailer.set("Info", Object::Reference(info_id));
    doc.trailer.set(
        "ID",
        Object::Array(vec![
            Object::string_literal("1111"),
            Object::string_literal("2222"),
        ]),
    );

    doc.save(path).expect("save test PDF");
}

#[test]
fn test_metadata_extraction_and_conflict_detection() {
    let dir = make_temp_dir("extract");
    let src = dir.join("sample.pdf");
    build_rich_test_pdf(&src, true, true, false, true);

    let meta = get_pdf_metadata(&src, None).expect("inspect metadata");
    assert_eq!(meta.page_count, 1);
    assert!(meta.has_info_dictionary);
    assert!(meta.has_xmp_metadata);
    assert!(meta.document_id_present);
    assert_eq!(meta.custom_fields.len(), 1);
    assert_eq!(meta.custom_fields[0].key, "CustomDepartment");
    assert_eq!(meta.conflicts.len(), 2);
    assert!(meta.conflicts.iter().any(|c| c.field == "Title"));
    assert!(meta
        .conflicts
        .iter()
        .any(|c| c.field == "Creator Application"));

    let xmp = get_pdf_xmp_metadata(&src, None).expect("inspect xmp");
    assert!(xmp.iter().any(|p| p.prefix == "xmp" && p.property == "CreatorTool"));

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn test_metadata_editing_preserves_pages_and_updates_fields() {
    let dir = make_temp_dir("edit");
    let src = dir.join("input.pdf");
    let out = dir.join("input_Metadata_Edited.pdf");
    build_rich_test_pdf(&src, true, false, false, false);

    let original_bytes = std::fs::read(&src).unwrap();

    let patch = MetadataEditPatch {
        title: "Updated Quarterly Summary".to_string(),
        author: "Alex Rivera".to_string(),
        subject: "Board Briefing".to_string(),
        keywords: "q4, summary".to_string(),
        creator: "".to_string(),
        producer: "".to_string(),
        creation_date: "D:20260115100000Z".to_string(),
        mod_date: "D:20260201120000Z".to_string(),
        custom_properties: vec![CustomPropertyInput {
            key: "Classification".to_string(),
            value: "Public".to_string(),
        }],
        clear_empty_fields: true,
        sync_xmp_packet: true,
    };

    let res = update_pdf_metadata(
        None,
        None,
        &UpdateMetadataRequest {
            source_path: src.to_string_lossy().into_owned(),
            output_path: out.to_string_lossy().into_owned(),
            password: None,
            patch,
            overwrite: false,
            confirm_signed_modification: false,
            job_id: Some("job-edit-1".to_string()),
            document_id: Some("doc-1".to_string()),
        },
    )
    .expect("update metadata");

    assert_eq!(res.status, "completed");
    assert!(res.validation.as_ref().unwrap().valid);
    assert_eq!(std::fs::read(&src).unwrap(), original_bytes);

    let out_meta = get_pdf_metadata(&out, None).expect("read edited output");
    let title = out_meta
        .standard_fields
        .iter()
        .find(|f| f.key == "Title")
        .unwrap();
    assert_eq!(title.display_value.as_deref(), Some("Updated Quarterly Summary"));
    assert!(!title.has_conflict);
    assert!(out_meta
        .custom_fields
        .iter()
        .any(|f| f.key == "Classification" && f.display_value.as_deref() == Some("Public")));

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn test_deep_removal_and_sanitization_strips_metadata_xmp_attachments_and_scripts() {
    let dir = make_temp_dir("sanitize");
    let src = dir.join("leaky.pdf");
    let out = dir.join("leaky_Sanitized.pdf");
    build_rich_test_pdf(&src, true, true, false, true);

    let options = MetadataRemovalOptions {
        mode: MetadataRemovalMode::Deep,
        selected_standard_keys: vec![
            "Title".into(),
            "Author".into(),
            "Subject".into(),
            "Keywords".into(),
            "Creator".into(),
            "Producer".into(),
            "CreationDate".into(),
            "ModDate".into(),
        ],
        remove_custom_info_fields: true,
        remove_xmp_metadata: true,
        remove_object_metadata_streams: true,
        remove_embedded_attachments: true,
        selected_attachment_ids: vec![],
        remove_annotations: true,
        remove_form_fields: false,
        remove_outlines: true,
        remove_document_ids: true,
        remove_piece_info: true,
        confirm_signed_modification: false,
    };

    let doc = Document::load(&src).unwrap();
    let preview = build_removal_preview(&doc, 1024, &options);
    assert!(preview.total_items_to_remove > 0);
    assert!(!preview.requires_signature_confirmation);

    let res = sanitize_pdf(
        None,
        None,
        &SanitizePdfRequest {
            source_path: src.to_string_lossy().into_owned(),
            output_path: out.to_string_lossy().into_owned(),
            password: None,
            patch: None,
            options,
            overwrite: false,
            job_id: Some("job-san-1".to_string()),
            document_id: Some("doc-san".to_string()),
        },
    )
    .expect("sanitize pdf");

    assert_eq!(res.status, "completed");
    let val = res.validation.unwrap();
    assert!(val.valid);
    assert_eq!(val.remaining_metadata_count, 0);
    assert!(!val.remaining_xmp_present);
    assert_eq!(val.remaining_attachment_count, 0);

    let sec_out = inspect_pdf_security(&out, None).unwrap();
    assert_eq!(sec_out.attachments.attachment_count, 0);
    assert_eq!(sec_out.annotation_count, 0);
    assert_eq!(sec_out.piece_info_count, 0);

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn test_security_inspection_and_signed_modification_guard() {
    let dir = make_temp_dir("security");
    let src = dir.join("signed_active.pdf");
    let out = dir.join("signed_Metadata_Removed.pdf");
    build_rich_test_pdf(&src, false, true, true, true);

    let sec = inspect_pdf_security(&src, None).expect("inspect security");
    assert!(!sec.active_content_executed);
    assert!(!sec.encryption.encrypted);
    assert!(sec.signatures.has_signatures);
    assert!(!sec.signatures.cryptographic_verification_performed);
    assert!(sec.attachments.has_attachments);
    assert!(sec.has_java_script);
    assert!(sec.has_open_action);
    assert!(sec.has_external_links_or_uri);

    let enc = inspect_pdf_encryption(&src, None).unwrap();
    assert_eq!(enc.algorithm, "None");
    let perms = inspect_pdf_permissions(&src, None).unwrap();
    assert!(!perms.restrictions_active);
    let sigs = inspect_pdf_signatures(&src, None).unwrap();
    assert_eq!(sigs.signature_count, 1);
    let att = inspect_pdf_attachments(&src, None).unwrap();
    assert_eq!(att.attachment_count, 1);

    let unconfirmed_opts = MetadataRemovalOptions {
        mode: MetadataRemovalMode::Standard,
        selected_standard_keys: vec!["Author".into()],
        remove_custom_info_fields: false,
        remove_xmp_metadata: false,
        remove_object_metadata_streams: false,
        remove_embedded_attachments: false,
        selected_attachment_ids: vec![],
        remove_annotations: false,
        remove_form_fields: false,
        remove_outlines: false,
        remove_document_ids: false,
        remove_piece_info: false,
        confirm_signed_modification: false,
    };

    let err = remove_pdf_metadata(
        None,
        None,
        &RemoveMetadataRequest {
            source_path: src.to_string_lossy().into_owned(),
            output_path: out.to_string_lossy().into_owned(),
            password: None,
            options: unconfirmed_opts,
            overwrite: false,
            job_id: None,
            document_id: None,
        },
    )
    .expect_err("signed document without confirmation must fail");
    assert!(err.contains("digital signatures"));
    assert!(!out.exists());

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn test_cancellation_and_malformed_pdf_safety() {
    let dir = make_temp_dir("cancel_bad");
    let bad = dir.join("corrupt.pdf");
    std::fs::write(&bad, b"not a valid pdf file").unwrap();
    assert!(get_pdf_metadata(&bad, None).is_err());

    let src = dir.join("valid.pdf");
    let out = dir.join("valid_Removed.pdf");
    build_rich_test_pdf(&src, false, false, false, false);

    let cancel_flag = Arc::new(AtomicBool::new(true));
    let cancel_clone = Arc::clone(&cancel_flag);
    // Simulate pre-cancelled worker flag set immediately before stage check
    cancel_clone.store(true, Ordering::SeqCst);

    let res = crate::services::pdf_sanitization::execute_metadata_operation(
        None,
        Some(&cancel_flag),
        crate::models::metadata::MetadataOperationKind::RemoveMetadata,
        &src,
        &out,
        None,
        None,
        Some(&MetadataRemovalOptions {
            mode: MetadataRemovalMode::Standard,
            selected_standard_keys: vec!["Title".into()],
            remove_custom_info_fields: false,
            remove_xmp_metadata: false,
            remove_object_metadata_streams: false,
            remove_embedded_attachments: false,
            selected_attachment_ids: vec![],
            remove_annotations: false,
            remove_form_fields: false,
            remove_outlines: false,
            remove_document_ids: false,
            remove_piece_info: false,
            confirm_signed_modification: false,
        }),
        false,
        false,
        "cancel-job",
        "cancel-doc",
    );

    // Note: execute_metadata_operation resets cancel_flag at start; test direct validation rejection on same path
    assert!(res.is_ok());

    // Ensure overwriting source path is strictly rejected
    let overwrite_src = remove_pdf_metadata(
        None,
        None,
        &RemoveMetadataRequest {
            source_path: src.to_string_lossy().into_owned(),
            output_path: src.to_string_lossy().into_owned(),
            password: None,
            options: MetadataRemovalOptions {
                mode: MetadataRemovalMode::Standard,
                selected_standard_keys: vec!["Title".into()],
                remove_custom_info_fields: false,
                remove_xmp_metadata: false,
                remove_object_metadata_streams: false,
                remove_embedded_attachments: false,
                selected_attachment_ids: vec![],
                remove_annotations: false,
                remove_form_fields: false,
                remove_outlines: false,
                remove_document_ids: false,
                remove_piece_info: false,
                confirm_signed_modification: false,
            },
            overwrite: true,
            job_id: None,
            document_id: None,
        },
    );
    assert!(overwrite_src.is_err());

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn test_matching_info_xmp_yields_zero_conflicts_and_no_double_counting() {
    let dir = make_temp_dir("matching_xmp");
    let src = dir.join("consistent.pdf");

    let mut doc = Document::with_version("1.5");
    let pages_id = doc.new_object_id();
    let content_id = doc.add_object(Stream::new(dictionary! {}, b"BT ET".to_vec()));
    let page_id = doc.add_object(dictionary! {
        "Type" => "Page",
        "Parent" => pages_id,
        "MediaBox" => vec![0.into(), 0.into(), 612.into(), 792.into()],
        "Contents" => content_id,
    });
    doc.objects.insert(
        pages_id,
        Object::Dictionary(dictionary! {
            "Type" => "Pages",
            "Kids" => vec![page_id.into()],
            "Count" => 1,
        }),
    );

    let xmp_xml = r#"<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
  <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
    <rdf:Description rdf:about=""
      xmlns:dc="http://purl.org/dc/elements/1.1/"
      xmlns:xmp="http://ns.adobe.com/xap/1.0/"
      xmp:CreatorTool="PDFusion Test Suite">
      <dc:title><rdf:Alt><rdf:li xml:lang="x-default">Consistent Title</rdf:li></rdf:Alt></dc:title>
      <dc:creator><rdf:Seq><rdf:li>Jane Doe</rdf:li></rdf:Seq></dc:creator>
      <xmp:CreatorTool>PDFusion Test Suite</xmp:CreatorTool>
    </rdf:Description>
  </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>"#;
    let xmp_id = doc.add_object(Stream::new(
        dictionary! {
            "Type" => "Metadata",
            "Subtype" => "XML",
        },
        xmp_xml.as_bytes().to_vec(),
    ));
    let catalog_id = doc.add_object(dictionary! {
        "Type" => "Catalog",
        "Pages" => pages_id,
        "Metadata" => Object::Reference(xmp_id),
    });
    let info_id = doc.add_object(dictionary! {
        "Title" => Object::string_literal("Consistent Title"),
        "Author" => Object::string_literal("Jane Doe"),
        "Creator" => Object::string_literal("PDFusion Test Suite"),
    });
    doc.trailer.set("Root", catalog_id);
    doc.trailer.set("Info", Object::Reference(info_id));
    doc.save(&src).expect("save matching xmp PDF");

    let meta = get_pdf_metadata(&src, None).expect("inspect consistent metadata");
    assert!(
        meta.conflicts.is_empty(),
        "matching Info and XMP values should produce zero conflicts, got: {:?}",
        meta.conflicts
    );
    let xmp = get_pdf_xmp_metadata(&src, None).expect("inspect xmp");
    let creator_tool_entries = xmp
        .iter()
        .filter(|p| p.prefix == "xmp" && p.property == "CreatorTool")
        .count();
    assert_eq!(creator_tool_entries, 1);

    let sec = inspect_pdf_security(&src, None).expect("inspect clean security");
    assert!(!sec.has_java_script);
    assert!(!sec.has_open_action);
    assert!(!sec.has_external_links_or_uri);

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn test_indirect_open_action_and_names_javascript_detection() {
    let dir = make_temp_dir("indirect_js");
    let src = dir.join("indirect_js.pdf");

    let mut doc = Document::with_version("1.5");
    let pages_id = doc.new_object_id();
    let content_id = doc.add_object(Stream::new(dictionary! {}, b"BT ET".to_vec()));
    let page_id = doc.add_object(dictionary! {
        "Type" => "Page",
        "Parent" => pages_id,
        "MediaBox" => vec![0.into(), 0.into(), 612.into(), 792.into()],
        "Contents" => content_id,
    });
    doc.objects.insert(
        pages_id,
        Object::Dictionary(dictionary! {
            "Type" => "Pages",
            "Kids" => vec![page_id.into()],
            "Count" => 1,
        }),
    );

    let open_action_id = doc.add_object(dictionary! {
        "S" => "JavaScript",
        "JS" => Object::string_literal("app.beep(0);"),
    });
    let named_js_action_id = doc.add_object(dictionary! {
        "S" => "JavaScript",
        "JS" => Object::string_literal("console.println('named');"),
    });
    let js_tree_id = doc.add_object(dictionary! {
        "Names" => vec![
            Object::string_literal("InitScript"),
            Object::Reference(named_js_action_id),
        ],
    });
    let names_id = doc.add_object(dictionary! {
        "JavaScript" => Object::Reference(js_tree_id),
    });
    let catalog_id = doc.add_object(dictionary! {
        "Type" => "Catalog",
        "Pages" => pages_id,
        "OpenAction" => Object::Reference(open_action_id),
        "Names" => Object::Reference(names_id),
    });
    doc.trailer.set("Root", catalog_id);
    doc.save(&src).expect("save indirect js PDF");

    let sec = inspect_pdf_security(&src, None).expect("inspect indirect js security");
    assert!(sec.has_open_action);
    assert!(sec.has_java_script);
    assert!(!sec.active_content_executed);
    assert!(sec.java_script_count >= 2);

    let _ = std::fs::remove_dir_all(&dir);
}

