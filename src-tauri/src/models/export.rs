use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

pub fn current_timestamp_label() -> String {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    format!("unix:{secs}")
}

pub fn sanitize_pdf_filename(raw: &str, fallback: &str) -> String {
    let sanitized: String = raw
        .trim()
        .chars()
        .map(|c| match c {
            '\\' | '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '_',
            _ => c,
        })
        .collect();
    let base = if sanitized.is_empty() {
        fallback.to_string()
    } else {
        sanitized
    };
    if base.to_lowercase().ends_with(".pdf") {
        base
    } else {
        format!("{base}.pdf")
    }
}

pub fn build_temp_pdf_path(target_output_path: &Path) -> PathBuf {
    let parent = target_output_path.parent().unwrap_or_else(|| Path::new("."));
    let stem = target_output_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("PDFusion_Temp");
    let nonce = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    parent.join(format!(".{stem}.{nonce}.pdfusion.tmp.pdf"))
}
