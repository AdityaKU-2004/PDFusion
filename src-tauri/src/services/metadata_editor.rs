use std::collections::HashSet;

use lopdf::{dictionary, Document, Object, ObjectId, Stream, StringFormat};

use crate::models::metadata::MetadataEditPatch;
use crate::services::encryption_inspection::resolve_dict;
use crate::services::metadata_service::STANDARD_METADATA_DEFS;

const MAX_METADATA_VALUE_BYTES: usize = 8192;
const MAX_CUSTOM_KEY_BYTES: usize = 128;

pub fn validate_metadata_text(value: &str, field_name: &str) -> Result<String, String> {
    if value.len() > MAX_METADATA_VALUE_BYTES {
        return Err(format!(
            "{field_name} exceeds maximum allowed length of {MAX_METADATA_VALUE_BYTES} bytes."
        ));
    }
    if value.contains('\0') {
        return Err(format!("{field_name} contains an invalid null character."));
    }
    for ch in value.chars() {
        if ch.is_control() && ch != '\n' && ch != '\r' && ch != '\t' {
            return Err(format!(
                "{field_name} contains unsupported control characters."
            ));
        }
    }
    Ok(value.trim().to_string())
}

pub fn validate_custom_metadata_key(key: &str) -> Result<String, String> {
    let trimmed = key.trim();
    if trimmed.is_empty() {
        return Err("Custom property key cannot be empty.".to_string());
    }
    if trimmed.len() > MAX_CUSTOM_KEY_BYTES {
        return Err(format!(
            "Custom property key '{trimmed}' exceeds {MAX_CUSTOM_KEY_BYTES} characters."
        ));
    }
    if !trimmed
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '.'))
    {
        return Err(format!(
            "Custom property key '{trimmed}' may only contain ASCII letters, digits, '_', '-', and '.'."
        ));
    }
    let reserved = [
        "Type", "Subtype", "Length", "Filter", "Root", "Parent", "Kids", "Encrypt",
    ];
    if reserved.iter().any(|r| r.eq_ignore_ascii_case(trimmed)) {
        return Err(format!(
            "'{trimmed}' is a reserved PDF dictionary key and cannot be used as a custom property."
        ));
    }
    Ok(trimmed.to_string())
}

pub fn encode_pdf_text(value: &str) -> Object {
    if value.is_ascii() {
        return Object::string_literal(value);
    }
    let mut bytes = Vec::with_capacity(2 + value.len() * 2);
    bytes.push(0xFE);
    bytes.push(0xFF);
    for unit in value.encode_utf16() {
        bytes.extend_from_slice(&unit.to_be_bytes());
    }
    Object::String(bytes, StringFormat::Literal)
}

fn escape_xml(raw: &str) -> String {
    raw.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
}

pub fn build_xmp_packet_bytes(patch: &MetadataEditPatch) -> Vec<u8> {
    let mut blocks: Vec<String> = Vec::new();
    let title = patch.title.trim();
    let author = patch.author.trim();
    let subject = patch.subject.trim();
    let keywords = patch.keywords.trim();
    let creator = patch.creator.trim();
    let producer = patch.producer.trim();
    let creation_date = patch.creation_date.trim();
    let mod_date = patch.mod_date.trim();

    if !title.is_empty() {
        blocks.push(format!(
            "      <dc:title><rdf:Alt><rdf:li xml:lang=\"x-default\">{}</rdf:li></rdf:Alt></dc:title>",
            escape_xml(title)
        ));
    }
    if !author.is_empty() {
        blocks.push(format!(
            "      <dc:creator><rdf:Seq><rdf:li>{}</rdf:li></rdf:Seq></dc:creator>",
            escape_xml(author)
        ));
    }
    if !subject.is_empty() {
        blocks.push(format!(
            "      <dc:description><rdf:Alt><rdf:li xml:lang=\"x-default\">{}</rdf:li></rdf:Alt></dc:description>",
            escape_xml(subject)
        ));
    }
    if !keywords.is_empty() {
        blocks.push(format!(
            "      <pdf:Keywords>{}</pdf:Keywords>",
            escape_xml(keywords)
        ));
    }
    if !creator.is_empty() {
        blocks.push(format!(
            "      <xmp:CreatorTool>{}</xmp:CreatorTool>",
            escape_xml(creator)
        ));
    }
    if !producer.is_empty() {
        blocks.push(format!(
            "      <pdf:Producer>{}</pdf:Producer>",
            escape_xml(producer)
        ));
    }
    if !creation_date.is_empty() {
        blocks.push(format!(
            "      <xmp:CreateDate>{}</xmp:CreateDate>",
            escape_xml(creation_date)
        ));
    }
    if !mod_date.is_empty() {
        blocks.push(format!(
            "      <xmp:ModifyDate>{}</xmp:ModifyDate>",
            escape_xml(mod_date)
        ));
    }

    let body = if blocks.is_empty() {
        String::new()
    } else {
        format!("\n{}\n    ", blocks.join("\n"))
    };

    let xml = format!(
        "<?xpacket begin=\"\u{FEFF}\" id=\"W5M0MpCehiHzreSzNTczkc9d\"?>\n\
<x:xmpmeta xmlns:x=\"adobe:ns:meta/\">\n\
  <rdf:RDF xmlns:rdf=\"http://www.w3.org/1999/02/22-rdf-syntax-ns#\">\n\
    <rdf:Description rdf:about=\"\"\n\
      xmlns:dc=\"http://purl.org/dc/elements/1.1/\"\n\
      xmlns:xmp=\"http://ns.adobe.com/xap/1.0/\"\n\
      xmlns:pdf=\"http://ns.adobe.com/pdf/1.3/\">{body}</rdf:Description>\n\
  </rdf:RDF>\n\
</x:xmpmeta>\n\
<?xpacket end=\"w\"?>\n"
    );

    xml.into_bytes()
}

pub fn apply_metadata_edits(
    doc: &mut Document,
    patch: &MetadataEditPatch,
) -> Result<Vec<String>, String> {
    let title = validate_metadata_text(&patch.title, "Title")?;
    let author = validate_metadata_text(&patch.author, "Author")?;
    let subject = validate_metadata_text(&patch.subject, "Subject")?;
    let keywords = validate_metadata_text(&patch.keywords, "Keywords")?;
    let creator = validate_metadata_text(&patch.creator, "Creator")?;
    let producer = validate_metadata_text(&patch.producer, "Producer")?;
    let creation_date = validate_metadata_text(&patch.creation_date, "CreationDate")?;
    let mod_date = validate_metadata_text(&patch.mod_date, "ModDate")?;

    let mut validated_custom: Vec<(String, String)> = Vec::new();
    let standard_keys: HashSet<&str> = STANDARD_METADATA_DEFS
        .iter()
        .map(|(k, _, _, _, _)| *k)
        .collect();

    for entry in &patch.custom_properties {
        if entry.key.trim().is_empty() && entry.value.trim().is_empty() {
            continue;
        }
        let clean_key = validate_custom_metadata_key(&entry.key)?;
        if standard_keys.contains(clean_key.as_str()) {
            return Err(format!(
                "'{clean_key}' is a standard metadata field; edit it in the standard metadata form."
            ));
        }
        let clean_val = validate_metadata_text(&entry.value, &clean_key)?;
        validated_custom.push((clean_key, clean_val));
    }

    let mut info_dict = doc
        .trailer
        .get(b"Info")
        .ok()
        .and_then(|o| resolve_dict(doc, o).cloned())
        .unwrap_or_default();

    let existing_info_id: Option<ObjectId> = doc
        .trailer
        .get(b"Info")
        .ok()
        .and_then(|o| o.as_reference().ok());

    let mut modified_fields: Vec<String> = Vec::new();
    let pairs = [
        ("Title", title),
        ("Author", author),
        ("Subject", subject),
        ("Keywords", keywords),
        ("Creator", creator),
        ("Producer", producer),
        ("CreationDate", creation_date),
        ("ModDate", mod_date),
    ];

    for (key, value) in &pairs {
        let prev = info_dict
            .get(key.as_bytes())
            .ok()
            .and_then(crate::services::signature_inspection::decode_pdf_string)
            .unwrap_or_default();
        if prev.trim() != value.as_str() {
            modified_fields.push((*key).to_string());
        }

        if value.is_empty() {
            if patch.clear_empty_fields {
                info_dict.remove(key.as_bytes());
            }
        } else {
            info_dict.set(*key, encode_pdf_text(value));
        }
    }

    // Remove previous custom keys and re-apply validated custom properties
    let existing_custom_keys: Vec<Vec<u8>> = info_dict
        .iter()
        .map(|(k, _)| k.clone())
        .filter(|k| {
            let ks = String::from_utf8_lossy(k);
            !standard_keys.contains(ks.as_ref())
        })
        .collect();

    for old_k in existing_custom_keys {
        let old_key_str = String::from_utf8_lossy(&old_k).into_owned();
        if !validated_custom.iter().any(|(ck, _)| ck == &old_key_str) {
            modified_fields.push(old_key_str);
        }
        info_dict.remove(&old_k);
    }

    for (ck, cv) in &validated_custom {
        if cv.is_empty() && patch.clear_empty_fields {
            continue;
        }
        info_dict.set(ck.as_str(), encode_pdf_text(cv));
        if !modified_fields.contains(ck) {
            modified_fields.push(ck.clone());
        }
    }

    if info_dict.is_empty() {
        doc.trailer.remove(b"Info");
    } else if let Some(info_id) = existing_info_id {
        doc.objects.insert(info_id, Object::Dictionary(info_dict));
        doc.trailer.set("Info", Object::Reference(info_id));
    } else {
        let new_info_id = doc.add_object(Object::Dictionary(info_dict));
        doc.trailer.set("Info", Object::Reference(new_info_id));
    }

    // Sync catalog XMP stream when enabled or when an existing XMP packet is present
    let catalog_id = doc
        .trailer
        .get(b"Root")
        .ok()
        .and_then(|o| o.as_reference().ok());

    if let Some(cid) = catalog_id {
        let existing_meta_id = doc
            .get_dictionary(cid)
            .ok()
            .and_then(|c| c.get(b"Metadata").ok())
            .and_then(|o| o.as_reference().ok());

        if patch.sync_xmp_packet || existing_meta_id.is_some() {
            let xmp_bytes = build_xmp_packet_bytes(patch);
            let xmp_stream = Stream::new(
                dictionary! {
                    "Type" => "Metadata",
                    "Subtype" => "XML",
                },
                xmp_bytes,
            );
            if let Some(mid) = existing_meta_id {
                doc.objects.insert(mid, Object::Stream(xmp_stream));
            } else {
                let new_mid = doc.add_object(Object::Stream(xmp_stream));
                if let Ok(catalog_mut) = doc.get_object_mut(cid).and_then(|o| o.as_dict_mut()) {
                    catalog_mut.set("Metadata", Object::Reference(new_mid));
                }
            }
        }
    }

    Ok(modified_fields)
}
