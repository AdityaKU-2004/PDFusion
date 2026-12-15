#[cfg(test)]
mod tests {
    use std::path::PathBuf;
    use std::time::{SystemTime, UNIX_EPOCH};

    use lopdf::{dictionary, content::{Content, Operation}, Document, Object, Stream};

    use crate::models::flatten::{FlattenEngineMode, FlattenPdfRequest};
    use crate::services::pdf::flatten_service::{flatten_pdf, inspect_flatten_targets};
    use crate::utils::validation::validate_pdf_path;

    fn temp_test_dir(prefix: &str) -> PathBuf {
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let dir = std::env::temp_dir().join(format!("pdfusion_{prefix}_{nonce}"));
        std::fs::create_dir_all(&dir).expect("create temp dir");
        dir
    }

    fn build_form_pdf(path: &PathBuf) {
        let mut doc = Document::with_version("1.5");
        let pages_id = doc.new_object_id();

        let ap_stream_id = doc.add_object(Stream::new(
            dictionary! {
                "Type" => "XObject",
                "Subtype" => "Form",
                "BBox" => vec![0.into(), 0.into(), 120.into(), 24.into()],
            },
            b"q 0 0 120 24 re f Q".to_vec(),
        ));

        let widget_id = doc.add_object(dictionary! {
            "Type" => "Annot",
            "Subtype" => "Widget",
            "FT" => "Tx",
            "T" => Object::string_literal("FullName"),
            "V" => Object::string_literal("Alice"),
            "Rect" => vec![72.into(), 650.into(), 192.into(), 674.into()],
            "AP" => dictionary! { "N" => Object::Reference(ap_stream_id) },
        });

        let content = Content {
            operations: vec![Operation::new("q", vec![]), Operation::new("Q", vec![])],
        };
        let content_id = doc.add_object(Stream::new(dictionary! {}, content.encode().unwrap()));

        let page_id = doc.add_object(dictionary! {
            "Type" => "Page",
            "Parent" => Object::Reference(pages_id),
            "MediaBox" => vec![0.into(), 0.into(), 612.into(), 792.into()],
            "Contents" => Object::Reference(content_id),
            "Annots" => vec![Object::Reference(widget_id)],
        });

        doc.objects.insert(
            pages_id,
            Object::Dictionary(dictionary! {
                "Type" => "Pages",
                "Kids" => vec![Object::Reference(page_id)],
                "Count" => 1,
            }),
        );

        let acroform_id = doc.add_object(dictionary! {
            "Fields" => vec![Object::Reference(widget_id)],
        });
        let ocg_id = doc.add_object(dictionary! { "OCGs" => Vec::<Object>::new() });

        let catalog_id = doc.add_object(dictionary! {
            "Type" => "Catalog",
            "Pages" => Object::Reference(pages_id),
            "AcroForm" => Object::Reference(acroform_id),
            "OCProperties" => Object::Reference(ocg_id),
        });
        doc.trailer.set("Root", Object::Reference(catalog_id));
        doc.save(path).expect("save form pdf");
    }

    #[test]
    fn rejects_null_bytes_in_pdf_validation() {
        let bad_path = PathBuf::from("/tmp/evil\0.pdf");
        let res = validate_pdf_path(&bad_path);
        assert!(!res.valid);
        assert_eq!(res.code.as_deref(), Some("invalid-path"));
    }

    #[test]
    fn native_flatten_bakes_acroform_and_layers() {
        let dir = temp_test_dir("flatten_test");
        let src = dir.join("input.pdf");
        let out = dir.join("flattened.pdf");
        build_form_pdf(&src);

        let inspected = inspect_flatten_targets(&src, None).expect("inspect form pdf");
        assert_eq!(inspected.page_count, 1);
        assert_eq!(inspected.form_field_count, 1);
        assert_eq!(inspected.annotation_count, 1);
        assert!(inspected.has_acroform);
        assert!(inspected.has_optional_content_layers);

        let result = flatten_pdf(
            None,
            None,
            &FlattenPdfRequest {
                source_path: src.to_string_lossy().into_owned(),
                output_path: out.to_string_lossy().into_owned(),
                password: None,
                mode: FlattenEngineMode::NativeInteractive,
                flatten_forms: true,
                flatten_annotations: true,
                preserve_links: true,
                flatten_layers: true,
                overwrite: false,
                confirm_signed_modification: false,
                job_id: Some("test-flat".to_string()),
            },
        )
        .expect("flatten pdf");

        assert_eq!(result.status, "completed");
        assert!(result.verified);
        assert!(result.layers_flattened);
        assert_eq!(result.flattened_fields_count, 1);

        let after = inspect_flatten_targets(&out, None).expect("inspect flattened output");
        assert_eq!(after.annotation_count, 0);
        assert!(!after.has_acroform);
        assert!(!after.has_optional_content_layers);

        let _ = std::fs::remove_dir_all(dir);
    }
}
