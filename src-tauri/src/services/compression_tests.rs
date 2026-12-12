use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

use lopdf::content::{Content, Operation};
use lopdf::{dictionary, Document, Object, Stream};

use crate::models::compression::{
    CompressPdfRequest, CompressionPresetId, CompressionSettings, ImageCompressionAlgorithm,
    MonoCompressionAlgorithm, PdfCompatibilityLevel,
};
use crate::services::compression_output::{calculate_size_comparison, discard_compressed_output};
use crate::services::compression_presets::{get_all_compression_presets, settings_for_preset};
use crate::services::compression_progress::CompressionProgressTracker;
use crate::services::compression_service::{
    compress_single_pdf_with_binary, get_compression_info,
};
use crate::services::compression_validation::{
    ensure_paths_distinct, validate_compressed_output_against_source,
    validate_compression_settings, validate_ghostscript_args,
};
use crate::services::ghostscript::{
    build_ghostscript_arguments, check_ghostscript, detect_ghostscript_with_binary,
    is_supported_ghostscript_version, parse_ghostscript_version, sanitize_ghostscript_error,
};

fn unique_temp_dir(label: &str) -> PathBuf {
    let nonce = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let dir = std::env::temp_dir().join(format!("pdfusion_cmp_test_{label}_{nonce}"));
    fs::create_dir_all(&dir).expect("create temp test dir");
    dir
}

fn build_synthetic_pdf(
    path: &Path,
    page_count: u32,
    include_image: bool,
    include_annots_bookmarks_forms: bool,
    include_signature: bool,
) {
    let mut doc = Document::with_version("1.5");
    let pages_id = doc.new_object_id();
    let font_id = doc.add_object(dictionary! {
        "Type" => "Font",
        "Subtype" => "Type1",
        "BaseFont" => "Helvetica",
    });

    let mut page_ids = Vec::new();
    let mut first_page_id = None;

    for p in 1..=page_count {
        let mut ops = vec![
            Operation::new("BT", vec![]),
            Operation::new("Tf", vec!["F1".into(), 12.into()]),
            Operation::new("Td", vec![72.into(), 700.into()]),
            Operation::new(
                "Tj",
                vec![Object::string_literal(format!(
                    "PDFusion Compression Test Page {p}"
                ))],
            ),
            Operation::new("ET", vec![]),
        ];

        let mut xobjects = lopdf::Dictionary::new();
        if include_image {
            // Simple uncompressed 8x8 RGB image payload
            let rgb = vec![120u8; 8 * 8 * 3];
            let img_id = doc.add_object(Stream::new(
                dictionary! {
                    "Type" => "XObject",
                    "Subtype" => "Image",
                    "Width" => 8,
                    "Height" => 8,
                    "ColorSpace" => "DeviceRGB",
                    "BitsPerComponent" => 8,
                },
                rgb,
            ));
            xobjects.set("Im1", img_id);
            ops.push(Operation::new("q", vec![]));
            ops.push(Operation::new(
                "cm",
                vec![120.into(), 0.into(), 0.into(), 120.into(), 72.into(), 500.into()],
            ));
            ops.push(Operation::new("Do", vec!["Im1".into()]));
            ops.push(Operation::new("Q", vec![]));
        }

        let content_bytes = Content { operations: ops }.encode().unwrap();
        let content_id = doc.add_object(Stream::new(dictionary! {}, content_bytes));

        let mut res_dict = dictionary! {
            "Font" => dictionary! {
                "F1" => font_id,
            },
        };
        if include_image {
            res_dict.set("XObject", xobjects);
        }

        let mut page_dict = dictionary! {
            "Type" => "Page",
            "Parent" => pages_id,
            "MediaBox" => vec![0.into(), 0.into(), 612.into(), 792.into()],
            "Resources" => res_dict,
            "Contents" => content_id,
        };

        if include_annots_bookmarks_forms && p == 1 {
            let annot_id = doc.add_object(dictionary! {
                "Type" => "Annot",
                "Subtype" => "Link",
                "Rect" => vec![72.into(), 680.into(), 200.into(), 710.into()],
            });
            page_dict.set("Annots", vec![annot_id.into()]);
        }

        let page_id = doc.add_object(page_dict);
        if first_page_id.is_none() {
            first_page_id = Some(page_id);
        }
        page_ids.push(page_id.into());
    }

    doc.objects.insert(
        pages_id,
        Object::Dictionary(dictionary! {
            "Type" => "Pages",
            "Kids" => page_ids,
            "Count" => page_count as i64,
        }),
    );

    let mut catalog = dictionary! {
        "Type" => "Catalog",
        "Pages" => pages_id,
    };

    if include_annots_bookmarks_forms {
        let outline_item_id = doc.add_object(dictionary! {
            "Title" => Object::string_literal("Chapter 1"),
        });
        let outlines_id = doc.add_object(dictionary! {
            "Type" => "Outlines",
            "First" => outline_item_id,
            "Last" => outline_item_id,
            "Count" => 1,
        });
        catalog.set("Outlines", outlines_id);

        let form_field_id = doc.add_object(dictionary! {
            "FT" => "Tx",
            "T" => Object::string_literal("ApplicantName"),
        });
        catalog.set(
            "AcroForm",
            dictionary! {
                "Fields" => vec![form_field_id.into()],
            },
        );
    }

    if include_signature {
        let sig_field_id = doc.add_object(dictionary! {
            "FT" => "Sig",
            "T" => Object::string_literal("Signature1"),
            "ByteRange" => vec![0.into(), 100.into(), 200.into(), 300.into()],
            "Contents" => Object::string_literal("DEADBEEF"),
        });
        catalog.set(
            "AcroForm",
            dictionary! {
                "Fields" => vec![sig_field_id.into()],
                "SigFlags" => 3,
            },
        );
    }

    let catalog_id = doc.add_object(catalog);
    doc.trailer.set("Root", catalog_id);
    doc.save(path).expect("save synthetic test PDF");
}

#[test]
fn test_all_five_presets_match_specification() {
    let presets = get_all_compression_presets();
    assert_eq!(presets.len(), 5);

    let lossless = settings_for_preset(&CompressionPresetId::Lossless);
    assert!(!lossless.downsample_color);
    assert!(!lossless.downsample_gray);
    assert!(!lossless.downsample_mono);
    assert_eq!(lossless.color_compression, ImageCompressionAlgorithm::Flate);
    assert!(lossless.compress_streams);
    assert!(lossless.detect_duplicate_images);

    let low = settings_for_preset(&CompressionPresetId::Low);
    assert_eq!(low.color_dpi, 300);
    assert_eq!(low.gray_dpi, 300);
    assert_eq!(low.mono_dpi, 600);
    assert!((90..=95).contains(&low.jpeg_quality));

    let balanced = settings_for_preset(&CompressionPresetId::Balanced);
    assert_eq!(balanced.color_dpi, 200);
    assert_eq!(balanced.gray_dpi, 200);
    assert_eq!(balanced.mono_dpi, 300);
    assert!((80..=85).contains(&balanced.jpeg_quality));

    let high = settings_for_preset(&CompressionPresetId::High);
    assert_eq!(high.color_dpi, 150);
    assert_eq!(high.gray_dpi, 150);
    assert_eq!(high.mono_dpi, 200);
    assert!((65..=75).contains(&high.jpeg_quality));

    let max = settings_for_preset(&CompressionPresetId::Maximum);
    assert_eq!(max.color_dpi, 96);
    assert_eq!(max.gray_dpi, 96);
    assert_eq!(max.mono_dpi, 150);
    assert!((45..=60).contains(&max.jpeg_quality));
    assert!(presets
        .iter()
        .find(|p| p.id == CompressionPresetId::Maximum)
        .and_then(|p| p.warning.as_ref())
        .is_some());
}

#[test]
fn test_custom_settings_and_argument_validation() {
    let mut bad_dpi = settings_for_preset(&CompressionPresetId::Balanced);
    bad_dpi.preset_id = CompressionPresetId::Custom;
    bad_dpi.color_dpi = 12;
    assert!(validate_compression_settings(&bad_dpi).is_err());

    let mut bad_jpeg = settings_for_preset(&CompressionPresetId::Balanced);
    bad_jpeg.preset_id = CompressionPresetId::Custom;
    bad_jpeg.jpeg_quality = 10;
    assert!(validate_compression_settings(&bad_jpeg).is_err());

    let mut invalid_lossless = settings_for_preset(&CompressionPresetId::Lossless);
    invalid_lossless.color_compression = ImageCompressionAlgorithm::Jpeg;
    assert!(validate_compression_settings(&invalid_lossless).is_err());

    let valid_custom = CompressionSettings {
        preset_id: CompressionPresetId::Custom,
        color_dpi: 180,
        gray_dpi: 180,
        mono_dpi: 300,
        downsample_color: true,
        downsample_gray: true,
        downsample_mono: true,
        color_compression: ImageCompressionAlgorithm::Jpeg,
        gray_compression: ImageCompressionAlgorithm::Auto,
        mono_compression: MonoCompressionAlgorithm::Ccitt4,
        jpeg_quality: 78,
        enable_object_streams: true,
        compress_streams: true,
        detect_duplicate_images: true,
        compatibility_level: PdfCompatibilityLevel::V16,
        preserve_color_profiles: true,
        preserve_annotations: true,
        preserve_bookmarks_and_links: true,
        compatibility_mode: true,
    };
    assert!(validate_compression_settings(&valid_custom).is_ok());

    let args = build_ghostscript_arguments(
        &valid_custom,
        Path::new("/tmp/in.pdf"),
        Path::new("/tmp/out.pdf"),
        None,
    )
    .unwrap();
    assert!(validate_ghostscript_args(&args).is_ok());

    // Ensure unsafe/unknown flags are rejected
    let unsafe_args = vec![
        "-sDEVICE=pdfwrite".to_string(),
        "-c".to_string(),
        "(whoami) pop".to_string(),
    ];
    assert!(validate_ghostscript_args(&unsafe_args).is_err());
}

#[test]
fn test_ghostscript_version_parsing_and_missing_binary() {
    assert_eq!(parse_ghostscript_version("10.02.1\n"), Some((10, 2, 1)));
    assert_eq!(parse_ghostscript_version("9.55.0"), Some((9, 55, 0)));
    assert!(is_supported_ghostscript_version(10, 2));
    assert!(is_supported_ghostscript_version(9, 50));
    assert!(!is_supported_ghostscript_version(9, 27));

    let missing = detect_ghostscript_with_binary(Some(Path::new(
        "/tmp/definitely_missing_pdfusion_gs_binary_999",
    )));
    assert!(!missing.installed);
    assert!(!missing.supported);
    assert!(missing.install_instructions.contains("sudo apt install"));

    let sanitized = sanitize_ghostscript_error(
        "GPL Ghostscript 10.0: invalid password SecretPass123!",
        Some("SecretPass123!"),
    );
    assert!(!sanitized.contains("SecretPass123!"));
}

#[test]
fn test_source_inspection_features_and_warnings() {
    let dir = unique_temp_dir("inspect");
    let rich_pdf = dir.join("rich.pdf");
    build_synthetic_pdf(&rich_pdf, 5, true, true, false);

    let info = get_compression_info(&rich_pdf.to_string_lossy(), None).unwrap();
    assert_eq!(info.page_count, 5);
    assert!(info.features.has_annotations);
    assert!(info.features.has_bookmarks);
    assert!(info.features.has_forms);
    assert!(!info.features.has_signatures);
    assert!(!info.warnings.is_empty());

    let signed_pdf = dir.join("signed.pdf");
    build_synthetic_pdf(&signed_pdf, 1, false, false, true);
    let signed_info = get_compression_info(&signed_pdf.to_string_lossy(), None).unwrap();
    assert!(signed_info.features.has_signatures);
    assert!(signed_info
        .warnings
        .iter()
        .any(|w| w.to_lowercase().contains("signature")));

    let large_pdf = dir.join("many_pages.pdf");
    build_synthetic_pdf(&large_pdf, 24, false, false, false);
    let large_info = get_compression_info(&large_pdf.to_string_lossy(), None).unwrap();
    assert_eq!(large_info.page_count, 24);

    let corrupt_pdf = dir.join("corrupt.pdf");
    fs::write(&corrupt_pdf, b"not a valid pdf header at all").unwrap();
    assert!(get_compression_info(&corrupt_pdf.to_string_lossy(), None).is_err());

    let _ = fs::remove_dir_all(dir);
}

#[test]
fn test_size_calculation_larger_output_validation_and_discard() {
    let (saved, pct, increased) = calculate_size_comparison(1000, 400);
    assert_eq!(saved, 600);
    assert_eq!(pct, 60.0);
    assert!(!increased);

    let (neg_saved, neg_pct, inc) = calculate_size_comparison(1000, 1250);
    assert_eq!(neg_saved, -250);
    assert_eq!(neg_pct, -25.0);
    assert!(inc);

    let (zero_saved, zero_pct, zero_inc) = calculate_size_comparison(0, 0);
    assert_eq!(zero_saved, 0);
    assert_eq!(zero_pct, 0.0);
    assert!(!zero_inc);

    let dir = unique_temp_dir("validate");
    let src_pdf = dir.join("source.pdf");
    let valid_out = dir.join("valid_out.pdf");
    let mismatch_out = dir.join("mismatch_out.pdf");
    let invalid_out = dir.join("invalid_out.pdf");

    build_synthetic_pdf(&src_pdf, 3, true, false, false);
    build_synthetic_pdf(&valid_out, 3, true, false, false);
    build_synthetic_pdf(&mismatch_out, 2, true, false, false);
    fs::write(&invalid_out, b"%PDF-1.5\n%%broken body").unwrap();

    // Prevent overwriting source PDF
    assert!(ensure_paths_distinct(&src_pdf, &src_pdf).is_err());

    let src_doc = Document::load(&src_pdf).unwrap();
    let ok_val = validate_compressed_output_against_source(&src_doc, &valid_out);
    assert!(ok_val.valid);
    assert!(ok_val.page_count_matches);
    assert!(ok_val.dimensions_preserved);

    let mismatch_val = validate_compressed_output_against_source(&src_doc, &mismatch_out);
    assert!(!mismatch_val.valid);
    assert!(!mismatch_val.page_count_matches);

    let bad_val = validate_compressed_output_against_source(&src_doc, &invalid_out);
    assert!(!bad_val.valid);

    // Discarding larger output removes only output, never source
    assert!(discard_compressed_output(&src_pdf, &src_pdf).is_err());
    assert!(discard_compressed_output(&src_pdf, &valid_out).unwrap());
    assert!(!valid_out.exists());
    assert!(src_pdf.exists());

    let _ = fs::remove_dir_all(dir);
}

#[cfg(unix)]
#[test]
fn test_ghostscript_process_failure_and_cancellation_with_stub_binary() {
    use std::os::unix::fs::PermissionsExt;

    let dir = unique_temp_dir("gs_stub");
    let src_pdf = dir.join("input.pdf");
    build_synthetic_pdf(&src_pdf, 2, true, false, false);
    let src_before = fs::read(&src_pdf).unwrap();

    // 1. Failing Ghostscript executable
    let fail_gs = dir.join("gs_fail");
    fs::write(
        &fail_gs,
        "#!/bin/sh\nif [ \"$1\" = \"--version\" ]; then echo \"10.02.1\"; exit 0; fi\necho \"Error: simulated gs failure\" 1>&2\nexit 1\n",
    )
    .unwrap();
    fs::set_permissions(&fail_gs, fs::Permissions::from_mode(0o755)).unwrap();

    let out_fail = dir.join("out_fail.pdf");
    let req_fail = CompressPdfRequest {
        job_id: "job-fail".to_string(),
        document_id: "doc-1".to_string(),
        source_path: src_pdf.to_string_lossy().into_owned(),
        output_path: out_fail.to_string_lossy().into_owned(),
        overwrite: false,
        password: None,
        settings: settings_for_preset(&CompressionPresetId::Balanced),
    };
    let tracker = CompressionProgressTracker::default();
    let cancel_false = Arc::new(AtomicBool::new(false));
    let fail_res = compress_single_pdf_with_binary(
        &req_fail,
        Some(&fail_gs),
        cancel_false,
        &tracker,
        0,
        1,
        |_| {},
    );
    assert!(fail_res.is_err());
    assert!(!out_fail.exists());

    // 2. Cancelled Ghostscript executable (terminates child without hanging or leaving output)
    let slow_gs = dir.join("gs_slow");
    fs::write(
        &slow_gs,
        "#!/bin/sh\nif [ \"$1\" = \"--version\" ]; then echo \"10.02.1\"; exit 0; fi\nsleep 15\nexit 0\n",
    )
    .unwrap();
    fs::set_permissions(&slow_gs, fs::Permissions::from_mode(0o755)).unwrap();

    let out_cancel = dir.join("out_cancel.pdf");
    let req_cancel = CompressPdfRequest {
        job_id: "job-cancel".to_string(),
        document_id: "doc-1".to_string(),
        source_path: src_pdf.to_string_lossy().into_owned(),
        output_path: out_cancel.to_string_lossy().into_owned(),
        overwrite: false,
        password: None,
        settings: settings_for_preset(&CompressionPresetId::Balanced),
    };

    let cancel_flag = Arc::new(AtomicBool::new(false));
    let cancel_trigger = Arc::clone(&cancel_flag);
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(120));
        cancel_trigger.store(true, Ordering::SeqCst);
    });

    let cancel_res = compress_single_pdf_with_binary(
        &req_cancel,
        Some(&slow_gs),
        cancel_flag,
        &tracker,
        0,
        1,
        |_| {},
    );
    assert!(cancel_res.is_err());
    assert!(!out_cancel.exists());

    // Verify original file remained byte-for-byte untouched
    let src_after = fs::read(&src_pdf).unwrap();
    assert_eq!(src_before, src_after);

    let _ = fs::remove_dir_all(dir);
}

#[test]
fn test_real_ghostscript_when_available_on_host() {
    let gs = check_ghostscript();
    if !gs.installed || !gs.supported {
        return;
    }

    let dir = unique_temp_dir("real_gs");
    let src_pdf = dir.join("real_src.pdf");
    let out_pdf = dir.join("real_out.pdf");
    build_synthetic_pdf(&src_pdf, 2, true, true, false);
    let src_before = fs::read(&src_pdf).unwrap();

    let req = CompressPdfRequest {
        job_id: "job-real".to_string(),
        document_id: "doc-real".to_string(),
        source_path: src_pdf.to_string_lossy().into_owned(),
        output_path: out_pdf.to_string_lossy().into_owned(),
        overwrite: false,
        password: None,
        settings: settings_for_preset(&CompressionPresetId::Balanced),
    };

    let tracker = CompressionProgressTracker::default();
    let res = compress_single_pdf_with_binary(
        &req,
        None,
        Arc::new(AtomicBool::new(false)),
        &tracker,
        0,
        1,
        |_| {},
    )
    .expect("real Ghostscript compression should succeed");

    assert_eq!(res.status, "completed");
    assert!(out_pdf.exists());
    assert!(res.validation.as_ref().is_some_and(|v| v.valid && v.page_count_matches));
    assert_eq!(fs::read(&src_pdf).unwrap(), src_before);

    let _ = fs::remove_dir_all(dir);
}
