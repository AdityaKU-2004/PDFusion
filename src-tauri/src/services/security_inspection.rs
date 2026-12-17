use std::path::Path;

use lopdf::{Document, Object};

use crate::models::metadata::{SecurityIndicatorItem, SecurityInspectionReport};
use crate::services::attachment_inspection::inspect_attachments_from_doc;
use crate::services::encryption_inspection::{
    inspect_encryption_from_doc, inspect_permissions_from_doc, load_document_maybe_encrypted,
    resolve_dict,
};
use crate::services::metadata_service::extract_catalog_xmp_xml;
use crate::services::signature_inspection::{decode_pdf_string, inspect_signatures_from_doc};
use crate::utils::file_utils::normalize_file_path;

pub fn inspect_security_from_doc(
    doc: &Document,
    file_path: &Path,
    file_size_bytes: u64,
    encrypted: bool,
    unlocked: bool,
    requires_password: bool,
) -> SecurityInspectionReport {
    let encryption =
        inspect_encryption_from_doc(doc, encrypted, unlocked, requires_password);
    let permissions = inspect_permissions_from_doc(doc, encrypted);
    let signatures = if unlocked {
        inspect_signatures_from_doc(doc, file_size_bytes)
    } else {
        crate::models::metadata::SignaturesInspectionReport {
            has_signatures: false,
            signature_count: 0,
            signatures: Vec::new(),
            cryptographic_verification_performed: false,
            warning_message:
                "Unlock encrypted PDF to inspect digital signature structures.".to_string(),
        }
    };
    let attachments = if unlocked {
        inspect_attachments_from_doc(doc)
    } else {
        crate::models::metadata::AttachmentsInspectionReport {
            has_attachments: false,
            attachment_count: 0,
            attachments: Vec::new(),
        }
    };

    let mut java_script_count = 0u32;
    let mut has_open_action = false;
    let mut open_action_summary: Option<String> = None;
    let mut additional_actions_count = 0u32;
    let mut external_uri_count = 0u32;
    let mut launch_action_count = 0u32;
    let mut ocg_layer_count = 0u32;
    let mut has_acro_form = false;
    let mut form_field_count = 0u32;
    let mut annotation_count = 0u32;
    let mut outline_count = 0u32;
    let mut piece_info_count = 0u32;
    let has_xmp_metadata = if unlocked {
        extract_catalog_xmp_xml(doc).is_some()
    } else {
        false
    };

    if unlocked {
        if let Ok(catalog_id) = doc.trailer.get(b"Root").and_then(|o| o.as_reference()) {
            if let Ok(catalog) = doc.get_dictionary(catalog_id) {
                if let Ok(oa) = catalog.get(b"OpenAction") {
                    has_open_action = true;
                    if let Some(oa_dict) = resolve_dict(doc, oa) {
                        let s_type = oa_dict
                            .get(b"S")
                            .ok()
                            .and_then(decode_pdf_string)
                            .unwrap_or_else(|| "Action".to_string());
                        open_action_summary = Some(format!("Catalog /OpenAction ({s_type})"));
                    } else {
                        open_action_summary =
                            Some("Catalog /OpenAction destination trigger".to_string());
                    }
                }

                if catalog.has(b"AcroForm") {
                    has_acro_form = true;
                    if let Some(af_dict) =
                        catalog.get(b"AcroForm").ok().and_then(|o| resolve_dict(doc, o))
                    {
                        if let Ok(Object::Array(fields)) = af_dict.get(b"Fields") {
                            form_field_count = fields.len() as u32;
                        }
                    }
                }

                if let Some(ocp) = catalog
                    .get(b"OCProperties")
                    .ok()
                    .and_then(|o| resolve_dict(doc, o))
                {
                    if let Ok(Object::Array(ocgs)) = ocp.get(b"OCGs") {
                        ocg_layer_count = ocgs.len() as u32;
                    } else {
                        ocg_layer_count = 1;
                    }
                }

                if let Some(outlines) = catalog
                    .get(b"Outlines")
                    .ok()
                    .and_then(|o| resolve_dict(doc, o))
                {
                    outline_count = outlines
                        .get(b"Count")
                        .and_then(|o| o.as_i64())
                        .map(|c| c.unsigned_abs() as u32)
                        .unwrap_or(1)
                        .max(1);
                }

            }
        }

        // Scan top-level and inline nested dictionaries passively without executing active content
        fn scan_inline_dict(
            dict: &lopdf::Dictionary,
            java_script_count: &mut u32,
            external_uri_count: &mut u32,
            launch_action_count: &mut u32,
            additional_actions_count: &mut u32,
            piece_info_count: &mut u32,
        ) {
            let is_js_action = dict
                .get(b"S")
                .and_then(|o| o.as_name_str())
                .map(|s| s == "JavaScript")
                .unwrap_or(false);
            if dict.has(b"JS") || dict.has(b"JavaScript") || is_js_action {
                *java_script_count = java_script_count.saturating_add(1);
            }
            if let Ok(s_name) = dict.get(b"S").and_then(|o| o.as_name_str()) {
                match s_name {
                    "URI" => *external_uri_count = external_uri_count.saturating_add(1),
                    "Launch" => *launch_action_count = launch_action_count.saturating_add(1),
                    _ => {}
                }
            }
            if dict.has(b"AA") {
                *additional_actions_count = additional_actions_count.saturating_add(1);
            }
            if dict.has(b"PieceInfo") {
                *piece_info_count = piece_info_count.saturating_add(1);
            }

            for (_, val) in dict.iter() {
                scan_inline_object(
                    val,
                    java_script_count,
                    external_uri_count,
                    launch_action_count,
                    additional_actions_count,
                    piece_info_count,
                );
            }
        }

        fn scan_inline_object(
            obj: &Object,
            java_script_count: &mut u32,
            external_uri_count: &mut u32,
            launch_action_count: &mut u32,
            additional_actions_count: &mut u32,
            piece_info_count: &mut u32,
        ) {
            match obj {
                Object::Dictionary(d) => scan_inline_dict(
                    d,
                    java_script_count,
                    external_uri_count,
                    launch_action_count,
                    additional_actions_count,
                    piece_info_count,
                ),
                Object::Stream(s) => scan_inline_dict(
                    &s.dict,
                    java_script_count,
                    external_uri_count,
                    launch_action_count,
                    additional_actions_count,
                    piece_info_count,
                ),
                Object::Array(items) => {
                    for item in items {
                        scan_inline_object(
                            item,
                            java_script_count,
                            external_uri_count,
                            launch_action_count,
                            additional_actions_count,
                            piece_info_count,
                        );
                    }
                }
                _ => {}
            }
        }

        for (_, obj) in &doc.objects {
            scan_inline_object(
                obj,
                &mut java_script_count,
                &mut external_uri_count,
                &mut launch_action_count,
                &mut additional_actions_count,
                &mut piece_info_count,
            );
        }

        for (_, page_id) in doc.get_pages() {
            if let Ok(page_dict) = doc.get_dictionary(page_id) {
                if let Ok(annots) = page_dict.get(b"Annots") {
                    let count = match annots {
                        Object::Array(a) => a.len() as u32,
                        Object::Reference(id) => doc
                            .get_object(*id)
                            .and_then(|o| o.as_array())
                            .map(|a| a.len() as u32)
                            .unwrap_or(1),
                        _ => 0,
                    };
                    annotation_count = annotation_count.saturating_add(count);
                }
            }
        }
    }

    let indicators = vec![
        SecurityIndicatorItem {
            id: "javascript".to_string(),
            label: "Embedded JavaScript".to_string(),
            severity: if java_script_count > 0 { "warning" } else { "info" }.to_string(),
            detected: java_script_count > 0,
            count: java_script_count,
            summary: if java_script_count > 0 {
                format!("{java_script_count} JavaScript action or script reference(s) detected (not executed).")
            } else {
                "No embedded JavaScript references found.".to_string()
            },
        },
        SecurityIndicatorItem {
            id: "open_action".to_string(),
            label: "OpenAction Triggers".to_string(),
            severity: if has_open_action { "caution" } else { "info" }.to_string(),
            detected: has_open_action,
            count: u32::from(has_open_action),
            summary: open_action_summary
                .clone()
                .unwrap_or_else(|| "No automatic /OpenAction trigger configured.".to_string()),
        },
        SecurityIndicatorItem {
            id: "additional_actions".to_string(),
            label: "Additional Actions (/AA)".to_string(),
            severity: if additional_actions_count > 0 { "caution" } else { "info" }.to_string(),
            detected: additional_actions_count > 0,
            count: additional_actions_count,
            summary: if additional_actions_count > 0 {
                format!("{additional_actions_count} object(s) define triggerable /AA actions.")
            } else {
                "No additional /AA trigger dictionaries found.".to_string()
            },
        },
        SecurityIndicatorItem {
            id: "external_uri".to_string(),
            label: "External URI Links & Launch Actions".to_string(),
            severity: if launch_action_count > 0 {
                "warning"
            } else if external_uri_count > 0 {
                "caution"
            } else {
                "info"
            }
            .to_string(),
            detected: external_uri_count > 0 || launch_action_count > 0,
            count: external_uri_count + launch_action_count,
            summary: if launch_action_count > 0 {
                format!(
                    "{launch_action_count} /Launch action(s) and {external_uri_count} /URI action(s) detected."
                )
            } else if external_uri_count > 0 {
                format!("{external_uri_count} external /URI link action(s) detected.")
            } else {
                "No external /URI or /Launch actions detected.".to_string()
            },
        },
        SecurityIndicatorItem {
            id: "attachments".to_string(),
            label: "Embedded Files & Attachments".to_string(),
            severity: if attachments.has_attachments { "caution" } else { "info" }.to_string(),
            detected: attachments.has_attachments,
            count: attachments.attachment_count,
            summary: if attachments.has_attachments {
                format!("{} embedded attachment(s) present.", attachments.attachment_count)
            } else {
                "No embedded files or attachment annotations found.".to_string()
            },
        },
        SecurityIndicatorItem {
            id: "signatures".to_string(),
            label: "Digital Signatures".to_string(),
            severity: if signatures.has_signatures { "caution" } else { "info" }.to_string(),
            detected: signatures.has_signatures,
            count: signatures.signature_count,
            summary: if signatures.has_signatures {
                format!(
                    "{} digital signature structure(s) detected; edits will invalidate signatures.",
                    signatures.signature_count
                )
            } else {
                "No digital signatures detected.".to_string()
            },
        },
        SecurityIndicatorItem {
            id: "ocg_layers".to_string(),
            label: "Optional Content Layers (OCG)".to_string(),
            severity: if ocg_layer_count > 0 { "caution" } else { "info" }.to_string(),
            detected: ocg_layer_count > 0,
            count: ocg_layer_count,
            summary: if ocg_layer_count > 0 {
                format!("{ocg_layer_count} optional content layer(s) may hold toggleable content.")
            } else {
                "No optional content layers detected.".to_string()
            },
        },
        SecurityIndicatorItem {
            id: "acro_form".to_string(),
            label: "Interactive AcroForm & Annotations".to_string(),
            severity: if has_acro_form || annotation_count > 0 {
                "caution"
            } else {
                "info"
            }
            .to_string(),
            detected: has_acro_form || annotation_count > 0,
            count: form_field_count + annotation_count,
            summary: if has_acro_form || annotation_count > 0 {
                format!("{form_field_count} form field(s) and {annotation_count} page annotation(s).")
            } else {
                "No interactive form fields or annotations found.".to_string()
            },
        },
    ];

    let overall_note = if encrypted && !unlocked {
        "Document is password-protected. Unlock it in this session to inspect internal security indicators, attachments, and signatures."
            .to_string()
    } else {
        "Passive structural inspection completed offline without executing JavaScript, actions, or external references."
            .to_string()
    };

    SecurityInspectionReport {
        file_path: normalize_file_path(file_path),
        encrypted,
        unlocked,
        encryption,
        permissions,
        signatures,
        attachments,
        has_java_script: java_script_count > 0,
        java_script_count,
        has_open_action,
        open_action_summary,
        has_additional_actions: additional_actions_count > 0,
        additional_actions_count,
        has_external_links_or_uri: external_uri_count > 0 || launch_action_count > 0,
        external_uri_count,
        has_launch_actions: launch_action_count > 0,
        launch_action_count,
        has_hidden_layers_ocg: ocg_layer_count > 0,
        ocg_layer_count,
        has_acro_form,
        form_field_count,
        annotation_count,
        outline_count,
        piece_info_count,
        has_xmp_metadata,
        active_content_executed: false,
        indicators,
        overall_note,
    }
}

pub fn inspect_pdf_security(
    path: &Path,
    password: Option<&str>,
) -> Result<SecurityInspectionReport, String> {
    let size_bytes = std::fs::metadata(path).map(|m| m.len()).unwrap_or(0);
    let (doc, encrypted, unlocked, requires_password) =
        load_document_maybe_encrypted(path, password)?;
    Ok(inspect_security_from_doc(
        &doc,
        path,
        size_bytes,
        encrypted,
        unlocked,
        requires_password,
    ))
}
