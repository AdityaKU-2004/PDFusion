use std::path::Path;

use lopdf::{Dictionary, Document, Object};

use crate::models::metadata::{EncryptionInspectionReport, PermissionsInspectionReport};
use crate::utils::validation::validate_pdf_path;

pub fn resolve_dict<'a>(doc: &'a Document, obj: &'a Object) -> Option<&'a Dictionary> {
    match obj {
        Object::Dictionary(d) => Some(d),
        Object::Reference(id) => doc.get_dictionary(*id).ok(),
        _ => None,
    }
}

pub fn load_document_maybe_encrypted(
    path: &Path,
    password: Option<&str>,
) -> Result<(Document, bool, bool, bool), String> {
    let precheck = validate_pdf_path(path);
    if !precheck.valid {
        return Err(precheck
            .reason
            .unwrap_or_else(|| "Invalid PDF file.".to_string()));
    }

    let mut doc = Document::load(path)
        .map_err(|e| format!("Failed to parse PDF '{}': {e}", precheck.file_name))?;

    let encrypted = doc.is_encrypted();
    if !encrypted {
        return Ok((doc, false, true, false));
    }

    if let Some(pwd) = password {
        doc.decrypt(pwd).map_err(|_| {
            format!(
                "Incorrect password for encrypted PDF '{}'.",
                precheck.file_name
            )
        })?;
        return Ok((doc, true, true, !pwd.is_empty()));
    }

    // Try empty user password: PDFs with owner-only permission restrictions open with ""
    if doc.decrypt("").is_ok() {
        return Ok((doc, true, true, false));
    }

    Ok((doc, true, false, true))
}

fn describe_encryption_algorithm(
    version: Option<i64>,
    revision: Option<i64>,
    key_bits: Option<i64>,
    stream_filter: Option<&str>,
) -> String {
    if let Some(sf) = stream_filter {
        let lower = sf.to_ascii_lowercase();
        if lower.contains("aesv3") {
            return "AES-256".to_string();
        }
        if lower.contains("aesv2") {
            return "AES-128".to_string();
        }
        if lower.contains("v2") {
            return format!("RC4-{}", key_bits.unwrap_or(128));
        }
    }

    match (version, revision, key_bits) {
        (Some(5), _, _) => "AES-256".to_string(),
        (Some(4), _, Some(128)) => "AES-128 / RC4-128".to_string(),
        (Some(4), _, Some(256)) => "AES-256".to_string(),
        (Some(4), _, _) => "AES-128 / CryptFilter".to_string(),
        (Some(2 | 3), _, Some(bits)) => format!("RC4-{bits}"),
        (Some(2 | 3), _, None) => "RC4-128".to_string(),
        (Some(1), _, _) => "RC4-40".to_string(),
        _ => "Standard PDF Encryption".to_string(),
    }
}

pub fn inspect_encryption_from_doc(
    doc: &Document,
    encrypted: bool,
    unlocked: bool,
    requires_password: bool,
) -> EncryptionInspectionReport {
    if !encrypted {
        return EncryptionInspectionReport {
            encrypted: false,
            requires_password_to_open: false,
            unlocked_in_session: true,
            algorithm: "None".to_string(),
            version: None,
            revision: None,
            key_length_bits: None,
            filter: None,
            stream_filter: None,
            string_filter: None,
            backend_capability: "Unencrypted PDF; full metadata editing and sanitization supported."
                .to_string(),
        };
    }

    let enc_dict = doc
        .trailer
        .get(b"Encrypt")
        .ok()
        .and_then(|obj| resolve_dict(doc, obj));

    let filter = enc_dict
        .and_then(|d| d.get(b"Filter").ok())
        .and_then(|o| o.as_name_str().ok())
        .map(|s| s.to_string());
    let version = enc_dict
        .and_then(|d| d.get(b"V").ok())
        .and_then(|o| o.as_i64().ok());
    let revision = enc_dict
        .and_then(|d| d.get(b"R").ok())
        .and_then(|o| o.as_i64().ok());
    let mut key_length_bits = enc_dict
        .and_then(|d| d.get(b"Length").ok())
        .and_then(|o| o.as_i64().ok());

    if key_length_bits.is_none() {
        key_length_bits = match version {
            Some(1) => Some(40),
            Some(2 | 3 | 4) => Some(128),
            Some(5) => Some(256),
            _ => None,
        };
    }

    let stmf_name = enc_dict
        .and_then(|d| d.get(b"StmF").ok())
        .and_then(|o| o.as_name_str().ok())
        .map(|s| s.to_string());
    let strf_name = enc_dict
        .and_then(|d| d.get(b"StrF").ok())
        .and_then(|o| o.as_name_str().ok())
        .map(|s| s.to_string());

    let cf_method = enc_dict
        .and_then(|d| d.get(b"CF").ok())
        .and_then(|o| resolve_dict(doc, o))
        .and_then(|cf| {
            let key = stmf_name.as_deref().unwrap_or("StdCF");
            cf.get(key.as_bytes()).ok()
        })
        .and_then(|o| resolve_dict(doc, o))
        .and_then(|std_cf| std_cf.get(b"CFM").ok())
        .and_then(|o| o.as_name_str().ok())
        .map(|s| s.to_string());

    let algorithm = describe_encryption_algorithm(
        version,
        revision,
        key_length_bits,
        cf_method.as_deref().or(stmf_name.as_deref()),
    );

    let backend_capability = if unlocked {
        "Unlocked in memory for this session. Exported edited/sanitized copies are saved without encryption unless protected externally."
            .to_string()
    } else {
        "Document requires a user open password before encrypted metadata/content can be inspected or modified."
            .to_string()
    };

    EncryptionInspectionReport {
        encrypted: true,
        requires_password_to_open: requires_password,
        unlocked_in_session: unlocked,
        algorithm,
        version,
        revision,
        key_length_bits,
        filter,
        stream_filter: cf_method.or(stmf_name),
        string_filter: strf_name,
        backend_capability,
    }
}

pub fn inspect_permissions_from_doc(
    doc: &Document,
    encrypted: bool,
) -> PermissionsInspectionReport {
    if !encrypted {
        return PermissionsInspectionReport {
            restrictions_active: false,
            p_flag_raw: None,
            print_allowed: Some(true),
            print_high_quality_allowed: Some(true),
            modify_contents_allowed: Some(true),
            copy_content_allowed: Some(true),
            modify_annotations_allowed: Some(true),
            fill_forms_allowed: Some(true),
            accessibility_extract_allowed: Some(true),
            assemble_document_allowed: Some(true),
            note: "No PDF permission restrictions declared (unencrypted document).".to_string(),
        };
    }

    let p_flag = doc
        .trailer
        .get(b"Encrypt")
        .ok()
        .and_then(|obj| resolve_dict(doc, obj))
        .and_then(|d| d.get(b"P").ok())
        .and_then(|o| o.as_i64().ok());

    let Some(p) = p_flag else {
        return PermissionsInspectionReport {
            restrictions_active: true,
            p_flag_raw: None,
            print_allowed: None,
            print_high_quality_allowed: None,
            modify_contents_allowed: None,
            copy_content_allowed: None,
            modify_annotations_allowed: None,
            fill_forms_allowed: None,
            accessibility_extract_allowed: None,
            assemble_document_allowed: None,
            note: "Encryption dictionary present without a readable /P permissions bitmask."
                .to_string(),
        };
    };

    // ISO 32000-1 Table 22 (1-indexed bits -> 0-indexed bit positions)
    let bits = p as i32 as u32;
    let print_allowed = (bits & (1 << 2)) != 0; // bit 3
    let modify_contents_allowed = (bits & (1 << 3)) != 0; // bit 4
    let copy_content_allowed = (bits & (1 << 4)) != 0; // bit 5
    let modify_annotations_allowed = (bits & (1 << 5)) != 0; // bit 6
    let fill_forms_allowed = (bits & (1 << 8)) != 0; // bit 9
    let accessibility_extract_allowed = (bits & (1 << 9)) != 0; // bit 10
    let assemble_document_allowed = (bits & (1 << 10)) != 0; // bit 11
    let print_high_quality_allowed = print_allowed && ((bits & (1 << 11)) != 0); // bit 12

    let any_restricted = !(print_allowed
        && print_high_quality_allowed
        && modify_contents_allowed
        && copy_content_allowed
        && modify_annotations_allowed
        && fill_forms_allowed
        && accessibility_extract_allowed
        && assemble_document_allowed);

    PermissionsInspectionReport {
        restrictions_active: any_restricted,
        p_flag_raw: Some(p),
        print_allowed: Some(print_allowed),
        print_high_quality_allowed: Some(print_high_quality_allowed),
        modify_contents_allowed: Some(modify_contents_allowed),
        copy_content_allowed: Some(copy_content_allowed),
        modify_annotations_allowed: Some(modify_annotations_allowed),
        fill_forms_allowed: Some(fill_forms_allowed),
        accessibility_extract_allowed: Some(accessibility_extract_allowed),
        assemble_document_allowed: Some(assemble_document_allowed),
        note: "PDF permission flags declare reader-enforced restrictions (ISO 32000 /P bitmask). Non-compliant tools can ignore declared flags once a PDF can be opened."
            .to_string(),
    }
}

pub fn inspect_pdf_encryption(
    path: &Path,
    password: Option<&str>,
) -> Result<EncryptionInspectionReport, String> {
    let (doc, encrypted, unlocked, requires_password) =
        load_document_maybe_encrypted(path, password)?;
    Ok(inspect_encryption_from_doc(
        &doc,
        encrypted,
        unlocked,
        requires_password,
    ))
}

pub fn inspect_pdf_permissions(
    path: &Path,
    password: Option<&str>,
) -> Result<PermissionsInspectionReport, String> {
    let (doc, encrypted, _unlocked, _requires_password) =
        load_document_maybe_encrypted(path, password)?;
    Ok(inspect_permissions_from_doc(&doc, encrypted))
}
