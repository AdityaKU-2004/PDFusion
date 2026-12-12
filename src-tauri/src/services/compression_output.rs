use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use crate::services::compression_validation::ensure_paths_distinct;

pub fn build_temp_output_path(final_output_path: &Path) -> PathBuf {
    let parent = final_output_path.parent().unwrap_or_else(|| Path::new("."));
    let stem = final_output_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("PDFusion_Compressed");
    let nonce = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    parent.join(format!(".{stem}.{nonce}.pdfusion-cmp.tmp.pdf"))
}

pub fn cleanup_temp_file(temp_path: &Path) {
    if temp_path.exists() {
        let _ = std::fs::remove_file(temp_path);
    }
}

pub fn calculate_size_comparison(
    original_size_bytes: u64,
    compressed_size_bytes: u64,
) -> (i64, f64, bool) {
    if original_size_bytes == 0 {
        return (
            -(compressed_size_bytes as i64),
            0.0,
            compressed_size_bytes > 0,
        );
    }

    let diff = (original_size_bytes as i128) - (compressed_size_bytes as i128);
    let clamped_diff = diff.clamp(i64::MIN as i128, i64::MAX as i128) as i64;
    let raw_pct = (diff as f64 / original_size_bytes as f64) * 100.0;
    let rounded_pct = (raw_pct * 10.0).round() / 10.0;
    let size_increased = compressed_size_bytes >= original_size_bytes;

    (clamped_diff, rounded_pct, size_increased)
}

pub fn commit_validated_temp_file(
    source_path: &Path,
    temp_path: &Path,
    final_output_path: &Path,
    overwrite: bool,
) -> Result<(), String> {
    ensure_paths_distinct(source_path, final_output_path)?;

    if !temp_path.exists() {
        return Err("Temporary compressed PDF file is missing prior to finalization.".to_string());
    }

    if final_output_path.exists() {
        if !overwrite {
            return Err(format!(
                "Output file already exists at {}.",
                final_output_path.to_string_lossy()
            ));
        }
        std::fs::remove_file(final_output_path)
            .map_err(|e| format!("Failed to replace existing output file: {e}"))?;
    }

    match std::fs::rename(temp_path, final_output_path) {
        Ok(()) => Ok(()),
        Err(rename_err) => {
            // Fallback across mount points/filesystems
            std::fs::copy(temp_path, final_output_path).map_err(|copy_err| {
                format!(
                    "Failed to move compressed PDF to destination (rename: {rename_err}; copy: {copy_err})."
                )
            })?;
            let _ = std::fs::remove_file(temp_path);
            Ok(())
        }
    }
}

pub fn discard_compressed_output(source_path: &Path, output_path: &Path) -> Result<bool, String> {
    ensure_paths_distinct(source_path, output_path)?;
    let is_pdf = output_path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.eq_ignore_ascii_case("pdf"))
        .unwrap_or(false);
    if !is_pdf {
        return Err("Refused to remove non-PDF path.".to_string());
    }
    if output_path.exists() {
        std::fs::remove_file(output_path)
            .map_err(|e| format!("Failed to discard compressed output file: {e}"))?;
        return Ok(true);
    }
    Ok(false)
}
