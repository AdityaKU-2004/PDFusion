use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

use flate2::read::ZlibDecoder;
use flate2::write::ZlibEncoder;
use flate2::Compression;
use lopdf::content::{Content, Operation};
use lopdf::{dictionary, Document, Object, Stream};

use crate::models::redaction::{
    ApplyPdfRedactionsRequest, RasterizedPageInput, RedactionRegionInput, SearchPdfTextRequest,
    ValidateRedactionRegionsRequest, VerifyRedactedPdfRequest,
};
use crate::services::pdf::redaction::redaction_service::{
    apply_pdf_redactions_with_progress, search_pdf_text, validate_redaction_regions,
    verify_redacted_pdf,
};

fn temp_dir(label: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!(
        "pdfusion_redaction_test_{label}_{}",
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

fn encode_base64(bytes: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(((bytes.len() + 2) / 3) * 4);
    for chunk in bytes.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let triple = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((triple >> 18) & 0x3f) as usize] as char);
        out.push(TABLE[((triple >> 12) & 0x3f) as usize] as char);
        out.push(if chunk.len() > 1 {
            TABLE[((triple >> 6) & 0x3f) as usize] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            TABLE[(triple & 0x3f) as usize] as char
        } else {
            '='
        });
    }
    out
}

fn create_sensitive_test_pdf(path: &Path) {
    let mut doc = Document::with_version("1.5");
    let pages_id = doc.new_object_id();
    let font_id = doc.add_object(dictionary! {
        "Type" => "Font",
        "Subtype" => "Type1",
        "BaseFont" => "Helvetica",
    });

    // Embed a synthetic FlateDecode 40x20 RGB image with non-black sensitive pixel values (210, 45, 30)
    let mut raw_img = Vec::with_capacity(40 * 20 * 3);
    for _ in 0..(40 * 20) {
        raw_img.extend_from_slice(&[210, 45, 30]);
    }
    let mut enc = ZlibEncoder::new(Vec::new(), Compression::default());
    enc.write_all(&raw_img).unwrap();
    let img_compressed = enc.finish().unwrap();

    let img_id = doc.add_object(Stream::new(
        dictionary! {
            "Type" => "XObject",
            "Subtype" => "Image",
            "Width" => 40,
            "Height" => 20,
            "BitsPerComponent" => 8,
            "ColorSpace" => "DeviceRGB",
            "Filter" => "FlateDecode",
            "Alternates" => vec![Object::Integer(1)],
        },
        img_compressed,
    ));

    // Page 1: 600x800, 0°, visible text + partial text + hidden Tr 3 text + vector box + image
    let ops_p1 = vec![
        Operation::new("BT", vec![]),
        Operation::new("Tf", vec!["F1".into(), 12.into()]),
        Operation::new("Tm", vec![1.into(), 0.into(), 0.into(), 1.into(), 100.into(), 700.into()]),
        Operation::new("Tj", vec![Object::string_literal("CONFIDENTIAL_SSN_9988")]),
        Operation::new("Tm", vec![1.into(), 0.into(), 0.into(), 1.into(), 100.into(), 650.into()]),
        Operation::new("TJ", vec![Object::Array(vec![
            Object::string_literal("Public Prefix "),
            Object::string_literal("SECRET_TOKEN_ABC"),
            Object::string_literal(" Public Suffix"),
        ])]),
        Operation::new("Tr", vec![3.into()]),
        Operation::new("Tm", vec![1.into(), 0.into(), 0.into(), 1.into(), 100.into(), 600.into()]),
        Operation::new("Tj", vec![Object::string_literal("HIDDEN_TEXT_TRAP")]),
        Operation::new("Tr", vec![0.into()]),
        Operation::new("ET", vec![]),
        // Vector rectangle enclosed at x=100..220, y=450..500 (visual y=300..350)
        Operation::new("re", vec![100.into(), 450.into(), 120.into(), 50.into()]),
        Operation::new("f", vec![]),
        // Image placed at x=100..260, y=200..280 (visual y=520..600)
        Operation::new("q", vec![]),
        Operation::new("cm", vec![160.into(), 0.into(), 0.into(), 80.into(), 100.into(), 200.into()]),
        Operation::new("Do", vec!["Im1".into()]),
        Operation::new("Q", vec![]),
    ];
    let stream_p1 = doc.add_object(Stream::new(dictionary! {}, Content { operations: ops_p1 }.encode().unwrap()));
    let page1_id = doc.add_object(dictionary! {
        "Type" => "Page",
        "Parent" => pages_id,
        "MediaBox" => vec![0.into(), 0.into(), 600.into(), 800.into()],
        "Rotate" => 0,
        "Contents" => stream_p1,
        "Resources" => dictionary! {
            "Font" => dictionary! { "F1" => font_id },
            "XObject" => dictionary! { "Im1" => img_id },
        },
    });

    // Page 2: Rotated 90° with different dimensions (500x700 -> visual 700x500) + email search target
    let ops_p2 = vec![
        Operation::new("BT", vec![]),
        Operation::new("Tf", vec!["F1".into(), 12.into()]),
        Operation::new("Tm", vec![1.into(), 0.into(), 0.into(), 1.into(), 120.into(), 200.into()]),
        Operation::new("Tj", vec![Object::string_literal("Contact alice.secret@corp.example immediately")]),
        Operation::new("ET", vec![]),
    ];
    let stream_p2 = doc.add_object(Stream::new(dictionary! {}, Content { operations: ops_p2 }.encode().unwrap()));
    let page2_id = doc.add_object(dictionary! {
        "Type" => "Page",
        "Parent" => pages_id,
        "MediaBox" => vec![0.into(), 0.into(), 500.into(), 700.into()],
        "Rotate" => 90,
        "Contents" => stream_p2,
        "Resources" => dictionary! {
            "Font" => dictionary! { "F1" => font_id },
        },
    });

    // Embedded attachment + incremental Prev marker to verify sanitization strips them
    let attached_id = doc.add_object(Stream::new(dictionary! {}, b"SECRET ATTACHMENT PAYLOAD".to_vec()));
    doc.objects.insert(
        pages_id,
        Object::Dictionary(dictionary! {
            "Type" => "Pages",
            "Kids" => vec![page1_id.into(), page2_id.into()],
            "Count" => 2,
        }),
    );
    let catalog_id = doc.add_object(dictionary! {
        "Type" => "Catalog",
        "Pages" => pages_id,
        "Names" => dictionary! {
            "EmbeddedFiles" => dictionary! {
                "Names" => vec![Object::string_literal("secret.txt"), attached_id.into()],
            },
        },
    });
    doc.trailer.set("Root", catalog_id);
    let next_obj_num = doc.max_id + 1;
    doc.save(path).unwrap();
    append_valid_incremental_revision(path, catalog_id.0, catalog_id.1, next_obj_num);
}

fn append_valid_incremental_revision(
    path: &Path,
    catalog_num: u32,
    catalog_gen: u16,
    new_obj_num: u32,
) {
    let mut bytes = std::fs::read(path).unwrap();
    let startxref_marker = b"startxref";
    let marker_pos = bytes
        .windows(startxref_marker.len())
        .rposition(|w| w == startxref_marker)
        .expect("saved PDF must contain startxref");
    let after_marker = &bytes[marker_pos + startxref_marker.len()..];
    let prev_xref_offset: usize = std::str::from_utf8(after_marker)
        .unwrap()
        .lines()
        .map(str::trim)
        .find(|line| !line.is_empty() && line.bytes().all(|b| b.is_ascii_digit()))
        .expect("startxref offset line")
        .parse()
        .expect("parse startxref integer");

    if !bytes.ends_with(b"\n") {
        bytes.push(b'\n');
    }
    let obj_offset = bytes.len();
    let info_obj = format!(
        "{new_obj_num} 0 obj\n<<\n/Creator (PDFusionIncrementalTest)\n>>\nendobj\n"
    );
    bytes.extend_from_slice(info_obj.as_bytes());
    let new_xref_offset = bytes.len();
    let incremental_tail = format!(
        "xref\n{new_obj_num} 1\n{obj_offset:010} 00000 n \ntrailer\n<<\n/Info {new_obj_num} 0 R\n/Prev {prev_xref_offset}\n/Root {catalog_num} {catalog_gen} R\n/Size {}\n>>\nstartxref\n{new_xref_offset}\n%%EOF\n",
        new_obj_num + 1
    );
    bytes.extend_from_slice(incremental_tail.as_bytes());
    std::fs::write(path, bytes).unwrap();
}

#[test]
fn test_search_permanent_text_partial_image_vector_hidden_rotated_and_verification() {
    let dir = temp_dir("core");
    let src = dir.join("Sensitive.pdf");
    create_sensitive_test_pdf(&src);
    let original_bytes = std::fs::read(&src).unwrap();

    // 1. Search case-sensitive & case-insensitive
    let matches = search_pdf_text(&SearchPdfTextRequest {
        source_path: src.to_string_lossy().into_owned(),
        query: "ALICE.SECRET@CORP.EXAMPLE".into(),
        case_sensitive: false,
        password: None,
    })
    .unwrap();
    assert_eq!(matches.len(), 1);
    assert_eq!(matches[0].page_number, 2);

    let cs_miss = search_pdf_text(&SearchPdfTextRequest {
        source_path: src.to_string_lossy().into_owned(),
        query: "ALICE.SECRET@CORP.EXAMPLE".into(),
        case_sensitive: true,
        password: None,
    })
    .unwrap();
    assert!(cs_miss.is_empty());

    // 2. Gather visual regions:
    // - Full text on p1 (PDF y=700 -> visual y ~85..106)
    // - Partial text "SECRET_TOKEN_ABC" in TJ at p1 (via search!)
    // - Hidden Tr 3 text on p1 (PDF y=600 -> visual y ~185..206)
    // - Enclosed vector box on p1 (PDF y=450..500 -> visual y=300..350)
    // - Partial right half of image on p1 (image x=100..260, y=200..280 -> visual y=520..600)
    // - Matched email on rotated page 2
    let partial_matches = search_pdf_text(&SearchPdfTextRequest {
        source_path: src.to_string_lossy().into_owned(),
        query: "SECRET_TOKEN_ABC".into(),
        case_sensitive: true,
        password: None,
    })
    .unwrap();
    assert_eq!(partial_matches.len(), 1);

    let out = dir.join("Redacted.pdf");
    let regions = vec![
        RedactionRegionInput {
            page_number: 1,
            x: 96.0,
            y: 84.0,
            width: 240.0,
            height: 24.0,
            fill_color: "#000000".into(),
            border_color: None,
            border_width: None,
            label: Some("REDACTED".into()),
            selected_text: Some("CONFIDENTIAL_SSN_9988".into()),
            source_type: Some("text".into()),
        },
        RedactionRegionInput {
            page_number: 1,
            x: partial_matches[0].x - 1.0,
            y: partial_matches[0].y - 1.0,
            width: partial_matches[0].width + 2.0,
            height: partial_matches[0].height + 2.0,
            fill_color: "#000000".into(),
            border_color: None,
            border_width: None,
            label: None,
            selected_text: Some("SECRET_TOKEN_ABC".into()),
            source_type: Some("search".into()),
        },
        RedactionRegionInput {
            page_number: 1,
            x: 96.0,
            y: 184.0,
            width: 200.0,
            height: 24.0,
            fill_color: "#000000".into(),
            border_color: None,
            border_width: None,
            label: None,
            selected_text: Some("HIDDEN_TEXT_TRAP".into()),
            source_type: Some("text".into()),
        },
        RedactionRegionInput {
            page_number: 1,
            x: 98.0,
            y: 298.0,
            width: 124.0,
            height: 54.0,
            fill_color: "#000000".into(),
            border_color: None,
            border_width: None,
            label: None,
            selected_text: None,
            source_type: Some("rectangle".into()),
        },
        // Partially overlapping image (right half only: x=180..265, visual y=518..602)
        RedactionRegionInput {
            page_number: 1,
            x: 180.0,
            y: 518.0,
            width: 85.0,
            height: 84.0,
            fill_color: "#111111".into(),
            border_color: None,
            border_width: None,
            label: None,
            selected_text: None,
            source_type: Some("image".into()),
        },
        // Email on rotated page 2
        RedactionRegionInput {
            page_number: 2,
            x: matches[0].x - 1.0,
            y: matches[0].y - 1.0,
            width: matches[0].width + 2.0,
            height: matches[0].height + 2.0,
            fill_color: "#000000".into(),
            border_color: None,
            border_width: None,
            label: None,
            selected_text: Some("alice.secret@corp.example".into()),
            source_type: Some("search".into()),
        },
    ];

    let result = apply_pdf_redactions_with_progress(
        &ApplyPdfRedactionsRequest {
            source_path: src.to_string_lossy().into_owned(),
            output_path: out.to_string_lossy().into_owned(),
            overwrite: true,
            password: None,
            regions: regions.clone(),
            raster_preference: Some("auto".into()),
            rasterized_pages: None,
        },
        Arc::new(AtomicBool::new(false)),
        |_| {},
    )
    .unwrap();

    assert!(result.verification.passed);
    assert!(result.verification.text_verified);
    assert!(result.verification.structure_verified);
    assert!(result.verification.incremental_updates_removed);
    assert!(result.verification.attachments_removed);
    assert_eq!(result.verification.orphaned_object_count, 0);

    // Raw bytes inspection: ensure deleted text and secret attachment payload cannot be recovered
    let out_raw = std::fs::read(&out).unwrap();
    let out_doc = Document::load_mem(&out_raw).unwrap();
    let p1_content = String::from_utf8_lossy(&out_doc.get_page_content(*out_doc.get_pages().get(&1).unwrap()).unwrap()).into_owned();
    assert!(!p1_content.contains("CONFIDENTIAL_SSN_9988"));
    assert!(!p1_content.contains("SECRET_TOKEN_ABC"));
    assert!(!p1_content.contains("HIDDEN_TEXT_TRAP"));
    // Unredacted surrounding prefix & suffix survived!
    assert!(p1_content.contains("Public Prefix"));
    assert!(p1_content.contains("Public Suffix"));

    // Verify rotated page 2 removed the email while preserving surrounding text
    let p2_content = String::from_utf8_lossy(
        &out_doc
            .get_page_content(*out_doc.get_pages().get(&2).unwrap())
            .unwrap(),
    )
    .into_owned();
    assert!(!p2_content.contains("alice.secret@corp.example"));
    assert!(p2_content.contains("Contact"));
    assert!(p2_content.contains("immediately"));

    // Verify partial image pixel masking actually zeroed/painted right half of image to #111111 (17, 17, 17)
    let (res_opt, _) = out_doc.get_page_resources(*out_doc.get_pages().get(&1).unwrap()).unwrap();
    let xobjs = res_opt.unwrap().get(b"XObject").unwrap().as_dict().unwrap();
    let (_, masked_ref) = xobjs.iter().next().unwrap();
    let masked_stream = out_doc.get_object(masked_ref.as_reference().unwrap()).unwrap().as_stream().unwrap();
    assert!(!masked_stream.dict.has(b"Alternates"));
    let mut dec = ZlibDecoder::new(masked_stream.content.as_slice());
    let mut decoded_pixels = Vec::new();
    dec.read_to_end(&mut decoded_pixels).unwrap();
    // Pixel (0, 0) on left stays original (210, 45, 30); pixel (35, 10) on right was scrubbed to (17, 17, 17)
    assert_eq!(&decoded_pixels[0..3], &[210, 45, 30]);
    let right_off = (10 * 40 + 35) * 3;
    assert_eq!(&decoded_pixels[right_off..right_off + 3], &[17, 17, 17]);

    // Original source unchanged
    assert_eq!(std::fs::read(&src).unwrap(), original_bytes);
    let _ = std::fs::remove_dir_all(dir);
}

#[test]
fn test_rasterization_fallback_and_verification_failure_rejection() {
    let dir = temp_dir("raster_and_fail");
    let src = dir.join("Source.pdf");
    create_sensitive_test_pdf(&src);

    // 1. Rasterization fallback removes ALL streams/text/fonts/images on page 1 and paints redaction box
    let out_raster = dir.join("Rasterized.pdf");
    let px_w = 120usize;
    let px_h = 160usize;
    let white_rgb = vec![255u8; px_w * px_h * 3];
    let region = RedactionRegionInput {
        page_number: 1,
        x: 100.0,
        y: 100.0,
        width: 200.0,
        height: 40.0,
        fill_color: "#000000".into(),
        border_color: None,
        border_width: None,
        label: None,
        selected_text: Some("CONFIDENTIAL_SSN_9988".into()),
        source_type: Some("rectangle".into()),
    };

    let res = apply_pdf_redactions_with_progress(
        &ApplyPdfRedactionsRequest {
            source_path: src.to_string_lossy().into_owned(),
            output_path: out_raster.to_string_lossy().into_owned(),
            overwrite: true,
            password: None,
            regions: vec![region.clone()],
            raster_preference: Some("rasterize-affected".into()),
            rasterized_pages: Some(vec![RasterizedPageInput {
                page_number: 1,
                pixel_width: px_w as u32,
                pixel_height: px_h as u32,
                rgb_base64: encode_base64(&white_rgb),
            }]),
        },
        Arc::new(AtomicBool::new(false)),
        |_| {},
    )
    .unwrap();

    assert!(res.rasterized_used);
    assert_eq!(res.rasterized_pages, vec![1]);
    assert!(res.verification.passed);
    assert!(res.verification.image_verified);

    // 2. Missing source & empty regions rejected cleanly
    let empty_val = validate_redaction_regions(&ValidateRedactionRegionsRequest {
        source_path: src.to_string_lossy().into_owned(),
        regions: vec![],
        password: None,
    });
    assert!(!empty_val.valid);

    let missing_err = apply_pdf_redactions_with_progress(
        &ApplyPdfRedactionsRequest {
            source_path: dir.join("DoesNotExist.pdf").to_string_lossy().into_owned(),
            output_path: dir.join("Never.pdf").to_string_lossy().into_owned(),
            overwrite: true,
            password: None,
            regions: vec![region.clone()],
            raster_preference: None,
            rasterized_pages: None,
        },
        Arc::new(AtomicBool::new(false)),
        |_| {},
    );
    assert!(missing_err.is_err());

    // 3. Running verify_redacted_pdf on the UNREDACTED source file MUST FAIL verification!
    let verify_unredacted = verify_redacted_pdf(&VerifyRedactedPdfRequest {
        output_path: src.to_string_lossy().into_owned(),
        regions: vec![RedactionRegionInput {
            page_number: 1,
            x: 96.0,
            y: 84.0,
            width: 240.0,
            height: 24.0,
            fill_color: "#000000".into(),
            border_color: None,
            border_width: None,
            label: None,
            selected_text: Some("CONFIDENTIAL_SSN_9988".into()),
            source_type: Some("text".into()),
        }],
        expected_pages: Some(2),
        rasterized_pages: None,
    })
    .unwrap();

    assert!(!verify_unredacted.passed);
    assert!(!verify_unredacted.text_verified);
    assert!(verify_unredacted.remaining_sensitive_matches >= 1);

    let _ = std::fs::remove_dir_all(dir);
}

#[test]
fn test_valid_incremental_revision_loads_and_corrupt_prev_trailer_fails() {
    let dir = temp_dir("incremental_trailer");
    let valid_pdf = dir.join("Incremental.pdf");
    create_sensitive_test_pdf(&valid_pdf);

    let loaded = Document::load(&valid_pdf).expect("valid incremental PDF must load cleanly");
    assert!(loaded.trailer.has(b"Prev"));
    let raw = std::fs::read(&valid_pdf).unwrap();
    let eof_count = raw.windows(5).filter(|w| *w == b"%%EOF").count();
    assert_eq!(eof_count, 2);

    // Corrupting /Prev to a non-xref byte offset must still return a clean parse error
    let corrupt_pdf = dir.join("CorruptPrev.pdf");
    let mut corrupt_doc = Document::with_version("1.5");
    let pages_id = corrupt_doc.new_object_id();
    let content_id = corrupt_doc.add_object(Stream::new(dictionary! {}, b"BT ET".to_vec()));
    let page_id = corrupt_doc.add_object(dictionary! {
        "Type" => "Page",
        "Parent" => pages_id,
        "MediaBox" => vec![0.into(), 0.into(), 612.into(), 792.into()],
        "Contents" => content_id,
    });
    corrupt_doc.objects.insert(
        pages_id,
        Object::Dictionary(dictionary! {
            "Type" => "Pages",
            "Kids" => vec![page_id.into()],
            "Count" => 1,
        }),
    );
    let catalog_id = corrupt_doc.add_object(dictionary! {
        "Type" => "Catalog",
        "Pages" => pages_id,
    });
    corrupt_doc.trailer.set("Root", catalog_id);
    corrupt_doc.trailer.set("Prev", 123);
    corrupt_doc.save(&corrupt_pdf).unwrap();

    assert!(Document::load(&corrupt_pdf).is_err());

    let _ = std::fs::remove_dir_all(dir);
}

#[test]
fn test_spoofed_redaction_label_marked_content_fails_verification() {
    let dir = temp_dir("spoofed_label");
    let pdf_path = dir.join("Spoofed.pdf");

    let mut doc = Document::with_version("1.5");
    let pages_id = doc.new_object_id();
    let label_font_id = doc.add_object(dictionary! {
        "Type" => "Font",
        "Subtype" => "Type1",
        "BaseFont" => "Helvetica-Bold",
    });

    // Craft a page that wraps the real secret inside /PDFusionRedactionLabel BMC with PdfusionRedFont
    // after a filled rect, attempting to disguise sensitive text as an authorized label.
    let ops = vec![
        Operation::new("q", vec![]),
        Operation::new("rg", vec![0.into(), 0.into(), 0.into()]),
        Operation::new("re", vec![96.into(), 692.into(), 240.into(), 24.into()]),
        Operation::new("f", vec![]),
        Operation::new(
            "BMC",
            vec![Object::Name(b"PDFusionRedactionLabel".to_vec())],
        ),
        Operation::new("BT", vec![]),
        Operation::new(
            "Tf",
            vec![Object::Name(b"PdfusionRedFont".to_vec()), 10.into()],
        ),
        Operation::new("Td", vec![100.into(), 700.into()]),
        Operation::new("Tj", vec![Object::string_literal("CONFIDENTIAL_SSN_9988")]),
        Operation::new("ET", vec![]),
        Operation::new("EMC", vec![]),
        Operation::new("Q", vec![]),
    ];
    let stream_id = doc.add_object(Stream::new(
        dictionary! {},
        Content { operations: ops }.encode().unwrap(),
    ));
    let page_id = doc.add_object(dictionary! {
        "Type" => "Page",
        "Parent" => pages_id,
        "MediaBox" => vec![0.into(), 0.into(), 600.into(), 800.into()],
        "Contents" => stream_id,
        "Resources" => dictionary! {
            "Font" => dictionary! { "PdfusionRedFont" => label_font_id },
        },
    });
    doc.objects.insert(
        pages_id,
        Object::Dictionary(dictionary! {
            "Type" => "Pages",
            "Kids" => vec![page_id.into()],
            "Count" => 1,
        }),
    );
    let catalog_id = doc.add_object(dictionary! {
        "Type" => "Catalog",
        "Pages" => pages_id,
    });
    doc.trailer.set("Root", catalog_id);
    doc.save(&pdf_path).unwrap();

    // Case A: mismatched label ("REDACTED" configured vs secret stamped inside label BMC)
    let mismatch_report = verify_redacted_pdf(&VerifyRedactedPdfRequest {
        output_path: pdf_path.to_string_lossy().into_owned(),
        regions: vec![RedactionRegionInput {
            page_number: 1,
            x: 96.0,
            y: 84.0,
            width: 240.0,
            height: 24.0,
            fill_color: "#000000".into(),
            border_color: None,
            border_width: None,
            label: Some("REDACTED".into()),
            selected_text: Some("CONFIDENTIAL_SSN_9988".into()),
            source_type: Some("text".into()),
        }],
        expected_pages: Some(1),
        rasterized_pages: None,
    })
    .unwrap();
    assert!(!mismatch_report.passed);
    assert!(!mismatch_report.text_verified);
    assert!(mismatch_report.remaining_sensitive_matches >= 1);

    // Case B: attacker sets label equal to the secret itself — MUST still be rejected
    let echoed_secret_report = verify_redacted_pdf(&VerifyRedactedPdfRequest {
        output_path: pdf_path.to_string_lossy().into_owned(),
        regions: vec![RedactionRegionInput {
            page_number: 1,
            x: 96.0,
            y: 84.0,
            width: 240.0,
            height: 24.0,
            fill_color: "#000000".into(),
            border_color: None,
            border_width: None,
            label: Some("CONFIDENTIAL_SSN_9988".into()),
            selected_text: Some("CONFIDENTIAL_SSN_9988".into()),
            source_type: Some("text".into()),
        }],
        expected_pages: Some(1),
        rasterized_pages: None,
    })
    .unwrap();
    assert!(!echoed_secret_report.passed);
    assert!(!echoed_secret_report.text_verified);
    assert!(echoed_secret_report.remaining_sensitive_matches >= 1);

    let _ = std::fs::remove_dir_all(dir);
}

