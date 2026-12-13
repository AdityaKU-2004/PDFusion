use std::collections::HashMap;
use std::path::Path;

use lopdf::{Document, Object, ObjectId};

use crate::models::metadata::{DigitalSignatureInfo, SignaturesInspectionReport};
use crate::services::encryption_inspection::{load_document_maybe_encrypted, resolve_dict};

pub fn decode_pdf_string(obj: &Object) -> Option<String> {
    let bytes = match obj {
        Object::String(b, _) => b.as_slice(),
        Object::Name(b) => return Some(String::from_utf8_lossy(b).into_owned()),
        _ => return None,
    };

    if bytes.starts_with(&[0xFE, 0xFF]) {
        let units: Vec<u16> = bytes[2..]
            .chunks_exact(2)
            .map(|c| u16::from_be_bytes([c[0], c[1]]))
            .collect();
        return Some(String::from_utf16_lossy(&units));
    }

    if bytes.starts_with(&[0xFF, 0xFE]) {
        let units: Vec<u16> = bytes[2..]
            .chunks_exact(2)
            .map(|c| u16::from_le_bytes([c[0], c[1]]))
            .collect();
        return Some(String::from_utf16_lossy(&units));
    }

    match std::str::from_utf8(bytes) {
        Ok(s) => Some(s.to_string()),
        Err(_) => Some(bytes.iter().map(|&b| b as char).collect()),
    }
}

fn check_byte_range_covers_file(sig_dict: &lopdf::Dictionary, file_size: u64) -> Option<bool> {
    let arr = sig_dict.get(b"ByteRange").ok()?.as_array().ok()?;
    if arr.len() != 4 {
        return None;
    }
    let offset2 = arr[2].as_i64().ok()?;
    let len2 = arr[3].as_i64().ok()?;
    if offset2 < 0 || len2 < 0 {
        return Some(false);
    }
    let covered_end = (offset2 as u64).saturating_add(len2 as u64);
    Some(covered_end == file_size)
}

pub fn inspect_signatures_from_doc(
    doc: &Document,
    file_size_bytes: u64,
) -> SignaturesInspectionReport {
    let mut annot_page_map: HashMap<ObjectId, u32> = HashMap::new();
    for (page_num, page_id) in doc.get_pages() {
        if let Ok(page_dict) = doc.get_dictionary(page_id) {
            if let Ok(annots) = page_dict.get(b"Annots") {
                let items = match annots {
                    Object::Array(a) => Some(a.clone()),
                    Object::Reference(id) => doc
                        .get_object(*id)
                        .and_then(|o| o.as_array())
                        .ok()
                        .cloned(),
                    _ => None,
                };
                if let Some(arr) = items {
                    for item in arr {
                        if let Object::Reference(id) = item {
                            annot_page_map.insert(id, page_num);
                        }
                    }
                }
            }
        }
    }

    let mut signatures: Vec<DigitalSignatureInfo> = Vec::new();
    let mut seen_sig_dicts: HashMap<ObjectId, usize> = HashMap::new();

    // First look for AcroForm / Signature fields (FT == Sig)
    for (&obj_id, obj) in &doc.objects {
        let Object::Dictionary(dict) = obj else {
            continue;
        };

        let is_sig_field = dict
            .get(b"FT")
            .and_then(|o| o.as_name_str())
            .map(|n| n == "Sig")
            .unwrap_or(false);

        let is_sig_value = dict.has(b"ByteRange") && dict.has(b"Contents");

        if !is_sig_field && !is_sig_value {
            continue;
        }

        if is_sig_field {
            let field_name = dict
                .get(b"T")
                .ok()
                .and_then(decode_pdf_string)
                .unwrap_or_else(|| format!("SignatureField_{}", obj_id.0));
            let page_number = annot_page_map.get(&obj_id).copied();

            let v_obj = dict.get(b"V").ok();
            let v_ref_id = v_obj.and_then(|o| o.as_reference().ok());
            let sig_dict = v_obj.and_then(|o| resolve_dict(doc, o));

            if let Some(id) = v_ref_id {
                seen_sig_dicts.insert(id, signatures.len());
            }

            let (sub_filter, signer_name, reason, location, signing_time, byte_range_ok) =
                if let Some(sd) = sig_dict {
                    (
                        sd.get(b"SubFilter").ok().and_then(decode_pdf_string),
                        sd.get(b"Name").ok().and_then(decode_pdf_string),
                        sd.get(b"Reason").ok().and_then(decode_pdf_string),
                        sd.get(b"Location").ok().and_then(decode_pdf_string),
                        sd.get(b"M").ok().and_then(decode_pdf_string),
                        check_byte_range_covers_file(sd, file_size_bytes),
                    )
                } else {
                    (None, None, None, None, None, None)
                };

            signatures.push(DigitalSignatureInfo {
                field_name,
                page_number,
                sub_filter,
                signer_name,
                reason,
                location,
                signing_time,
                byte_range_covers_full_file: byte_range_ok,
            });
        }
    }

    // Also include standalone /ByteRange + /Contents signature dictionaries not linked from an FT/Sig above
    for (&obj_id, obj) in &doc.objects {
        if seen_sig_dicts.contains_key(&obj_id) {
            continue;
        }
        let Object::Dictionary(dict) = obj else {
            continue;
        };
        if !(dict.has(b"ByteRange") && dict.has(b"Contents")) {
            continue;
        }
        signatures.push(DigitalSignatureInfo {
            field_name: dict
                .get(b"Name")
                .ok()
                .and_then(decode_pdf_string)
                .unwrap_or_else(|| format!("Signature_{}", obj_id.0)),
            page_number: None,
            sub_filter: dict.get(b"SubFilter").ok().and_then(decode_pdf_string),
            signer_name: dict.get(b"Name").ok().and_then(decode_pdf_string),
            reason: dict.get(b"Reason").ok().and_then(decode_pdf_string),
            location: dict.get(b"Location").ok().and_then(decode_pdf_string),
            signing_time: dict.get(b"M").ok().and_then(decode_pdf_string),
            byte_range_covers_full_file: check_byte_range_covers_file(dict, file_size_bytes),
        });
    }

    let has_signatures = !signatures.is_empty();
    let count = signatures.len() as u32;

    let warning_message = if has_signatures {
        "Digital signature structures were detected. Cryptographic certificate validation is not performed offline by PDFusion; modifying, editing metadata, or sanitizing this PDF will invalidate existing signatures on the exported copy."
            .to_string()
    } else {
        "No digital signature fields or signature dictionaries detected.".to_string()
    };

    SignaturesInspectionReport {
        has_signatures,
        signature_count: count,
        signatures,
        cryptographic_verification_performed: false,
        warning_message,
    }
}

pub fn inspect_pdf_signatures(
    path: &Path,
    password: Option<&str>,
) -> Result<SignaturesInspectionReport, String> {
    let size_bytes = std::fs::metadata(path).map(|m| m.len()).unwrap_or(0);
    let (doc, encrypted, unlocked, _) = load_document_maybe_encrypted(path, password)?;
    if encrypted && !unlocked {
        return Err("PDF is password-protected. Unlock it before inspecting signatures.".to_string());
    }
    Ok(inspect_signatures_from_doc(&doc, size_bytes))
}
