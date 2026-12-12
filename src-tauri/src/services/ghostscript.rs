use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant};

use crate::models::compression::{
    CompressionPresetId, CompressionSettings, GhostscriptStatus, ImageCompressionAlgorithm,
    MonoCompressionAlgorithm,
};

const UBUNTU_INSTALL_HELP: &str =
    "Ghostscript is required for local PDF compression. On Ubuntu/Debian, install it with:\n\nsudo apt update && sudo apt install -y ghostscript\n\nAll other PDFusion tools (Merge, Split, Organize, Redact) continue to work normally without Ghostscript.";

pub fn parse_ghostscript_version(raw: &str) -> Option<(u32, u32, u32)> {
    let token = raw
        .split_whitespace()
        .find(|part| part.chars().next().is_some_and(|c| c.is_ascii_digit()))?;
    let mut nums = token
        .split('.')
        .map(|seg| seg.trim_matches(|c: char| !c.is_ascii_digit()).parse::<u32>().ok());
    let major = nums.next()??;
    let minor = nums.next().flatten().unwrap_or(0);
    let patch = nums.next().flatten().unwrap_or(0);
    Some((major, minor, patch))
}

pub fn is_supported_ghostscript_version(major: u32, minor: u32) -> bool {
    major > 9 || (major == 9 && minor >= 50)
}

fn find_executable_in_path(binary_name: &str) -> Option<PathBuf> {
    let path_var = std::env::var_os("PATH")?;
    for dir in std::env::split_paths(&path_var) {
        let candidate = dir.join(binary_name);
        if candidate.is_file() {
            return Some(candidate);
        }
    }

    for fallback in ["/usr/bin/gs", "/usr/local/bin/gs", "/snap/bin/gs"] {
        let candidate = PathBuf::from(fallback);
        if candidate.is_file() {
            return Some(candidate);
        }
    }

    None
}

pub fn detect_ghostscript_with_binary(binary_override: Option<&Path>) -> GhostscriptStatus {
    let exe_path = match binary_override {
        Some(p) => {
            if p.is_file() {
                Some(p.to_path_buf())
            } else {
                None
            }
        }
        None => find_executable_in_path("gs"),
    };

    let candidate = exe_path
        .as_ref()
        .map(|p| p.as_os_str().to_os_string())
        .unwrap_or_else(|| "gs".into());

    let output = match Command::new(&candidate).arg("--version").output() {
        Ok(out) => out,
        Err(_) => {
            return GhostscriptStatus {
                installed: false,
                supported: false,
                version: None,
                executable_path: None,
                message: "Ghostscript ('gs') was not found on this system.".to_string(),
                install_instructions: UBUNTU_INSTALL_HELP.to_string(),
            };
        }
    };

    if !output.status.success() {
        return GhostscriptStatus {
            installed: false,
            supported: false,
            version: None,
            executable_path: exe_path.map(|p| p.to_string_lossy().into_owned()),
            message: "Ghostscript was detected, but failed to report its version.".to_string(),
            install_instructions: UBUNTU_INSTALL_HELP.to_string(),
        };
    }

    let raw_version = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let parsed = parse_ghostscript_version(&raw_version);
    let supported = parsed
        .map(|(maj, min, _)| is_supported_ghostscript_version(maj, min))
        .unwrap_or(false);

    let clean_version = if raw_version.is_empty() {
        None
    } else {
        Some(raw_version.clone())
    };

    let message = if supported {
        format!(
            "Ghostscript {} is ready for local PDF compression.",
            clean_version.as_deref().unwrap_or("detected")
        )
    } else {
        format!(
            "Installed Ghostscript version ({}) is older than the minimum recommended 9.50 release.",
            clean_version.as_deref().unwrap_or("unknown")
        )
    };

    GhostscriptStatus {
        installed: true,
        supported,
        version: clean_version,
        executable_path: exe_path.map(|p| p.to_string_lossy().into_owned()),
        message,
        install_instructions: UBUNTU_INSTALL_HELP.to_string(),
    }
}

pub fn check_ghostscript() -> GhostscriptStatus {
    detect_ghostscript_with_binary(None)
}

fn color_filter_name(alg: &ImageCompressionAlgorithm) -> &'static str {
    match alg {
        ImageCompressionAlgorithm::Jpeg => "/DCTEncode",
        ImageCompressionAlgorithm::Flate => "/FlateEncode",
        ImageCompressionAlgorithm::Auto | ImageCompressionAlgorithm::None => "/DCTEncode",
    }
}

fn mono_filter_name(alg: &MonoCompressionAlgorithm) -> &'static str {
    match alg {
        MonoCompressionAlgorithm::Ccitt4 => "/CCITTFaxEncode",
        MonoCompressionAlgorithm::Flate => "/FlateEncode",
        MonoCompressionAlgorithm::Runlength => "/RunLengthEncode",
        MonoCompressionAlgorithm::None => "/CCITTFaxEncode",
    }
}

pub fn build_ghostscript_arguments(
    settings: &CompressionSettings,
    source_path: &Path,
    temp_output_path: &Path,
    password: Option<&str>,
) -> Result<Vec<String>, String> {
    let src_str = source_path
        .to_str()
        .ok_or_else(|| "Source PDF path contains invalid UTF-8 characters.".to_string())?;
    let out_str = temp_output_path
        .to_str()
        .ok_or_else(|| "Output PDF path contains invalid UTF-8 characters.".to_string())?;

    let mut args: Vec<String> = vec![
        "-sDEVICE=pdfwrite".to_string(),
        "-dBATCH".to_string(),
        "-dNOPAUSE".to_string(),
        "-dSAFER".to_string(),
        format!(
            "-dCompatibilityLevel={}",
            settings.compatibility_level.as_str()
        ),
        format!(
            "-dDetectDuplicateImages={}",
            if settings.detect_duplicate_images {
                "true"
            } else {
                "false"
            }
        ),
        format!(
            "-dCompressPages={}",
            if settings.compress_streams {
                "true"
            } else {
                "false"
            }
        ),
        format!(
            "-dCompressFonts={}",
            if settings.compress_streams {
                "true"
            } else {
                "false"
            }
        ),
        "-dSubsetFonts=true".to_string(),
    ];

    if settings.preset_id == CompressionPresetId::Lossless {
        // Strict non-lossy configuration: never downsample or re-encode with DCT/JPEG
        args.push("-dDownsampleColorImages=false".to_string());
        args.push("-dDownsampleGrayImages=false".to_string());
        args.push("-dDownsampleMonoImages=false".to_string());
        args.push("-dAutoFilterColorImages=false".to_string());
        args.push("-dColorImageFilter=/FlateEncode".to_string());
        args.push("-dEncodeColorImages=true".to_string());
        args.push("-dAutoFilterGrayImages=false".to_string());
        args.push("-dGrayImageFilter=/FlateEncode".to_string());
        args.push("-dEncodeGrayImages=true".to_string());
        args.push("-dAutoFilterMonoImages=false".to_string());
        args.push("-dMonoImageFilter=/FlateEncode".to_string());
        args.push("-dEncodeMonoImages=true".to_string());
        args.push("-dColorConversionStrategy=/LeaveColorUnchanged".to_string());
    } else {
        // Color images
        args.push(format!(
            "-dDownsampleColorImages={}",
            if settings.downsample_color {
                "true"
            } else {
                "false"
            }
        ));
        args.push("-dColorImageDownsampleType=/Bicubic".to_string());
        args.push(format!("-dColorImageResolution={}", settings.color_dpi));
        match settings.color_compression {
            ImageCompressionAlgorithm::Auto => {
                args.push("-dAutoFilterColorImages=true".to_string());
                args.push("-dEncodeColorImages=true".to_string());
                args.push(format!("-dJPEGQ={}", settings.jpeg_quality));
            }
            ImageCompressionAlgorithm::Jpeg => {
                args.push("-dAutoFilterColorImages=false".to_string());
                args.push(format!(
                    "-dColorImageFilter={}",
                    color_filter_name(&settings.color_compression)
                ));
                args.push("-dEncodeColorImages=true".to_string());
                args.push(format!("-dJPEGQ={}", settings.jpeg_quality));
            }
            ImageCompressionAlgorithm::Flate => {
                args.push("-dAutoFilterColorImages=false".to_string());
                args.push("-dColorImageFilter=/FlateEncode".to_string());
                args.push("-dEncodeColorImages=true".to_string());
            }
            ImageCompressionAlgorithm::None => {
                args.push("-dEncodeColorImages=false".to_string());
            }
        }

        // Grayscale images
        args.push(format!(
            "-dDownsampleGrayImages={}",
            if settings.downsample_gray {
                "true"
            } else {
                "false"
            }
        ));
        args.push("-dGrayImageDownsampleType=/Bicubic".to_string());
        args.push(format!("-dGrayImageResolution={}", settings.gray_dpi));
        match settings.gray_compression {
            ImageCompressionAlgorithm::Auto => {
                args.push("-dAutoFilterGrayImages=true".to_string());
                args.push("-dEncodeGrayImages=true".to_string());
            }
            ImageCompressionAlgorithm::Jpeg => {
                args.push("-dAutoFilterGrayImages=false".to_string());
                args.push(format!(
                    "-dGrayImageFilter={}",
                    color_filter_name(&settings.gray_compression)
                ));
                args.push("-dEncodeGrayImages=true".to_string());
            }
            ImageCompressionAlgorithm::Flate => {
                args.push("-dAutoFilterGrayImages=false".to_string());
                args.push("-dGrayImageFilter=/FlateEncode".to_string());
                args.push("-dEncodeGrayImages=true".to_string());
            }
            ImageCompressionAlgorithm::None => {
                args.push("-dEncodeGrayImages=false".to_string());
            }
        }

        // Monochrome images
        args.push(format!(
            "-dDownsampleMonoImages={}",
            if settings.downsample_mono {
                "true"
            } else {
                "false"
            }
        ));
        args.push("-dMonoImageDownsampleType=/Subsample".to_string());
        args.push(format!("-dMonoImageResolution={}", settings.mono_dpi));
        match settings.mono_compression {
            MonoCompressionAlgorithm::None => {
                args.push("-dEncodeMonoImages=false".to_string());
            }
            ref alg => {
                args.push("-dAutoFilterMonoImages=false".to_string());
                args.push(format!("-dMonoImageFilter={}", mono_filter_name(alg)));
                args.push("-dEncodeMonoImages=true".to_string());
            }
        }

        if settings.preserve_color_profiles || settings.compatibility_mode {
            args.push("-dColorConversionStrategy=/LeaveColorUnchanged".to_string());
        } else {
            args.push("-dColorConversionStrategy=/sRGB".to_string());
        }
    }

    let keep_annots = settings.preserve_annotations || settings.compatibility_mode;
    args.push(format!(
        "-dPreserveAnnots={}",
        if keep_annots { "true" } else { "false" }
    ));

    if settings.preserve_bookmarks_and_links || settings.compatibility_mode {
        args.push("-dPrinted=false".to_string());
        args.push("-dPreserveMarkedContent=true".to_string());
    }

    // Security: password is never written to logs; only attached as an isolated argument
    if let Some(pwd) = password {
        if !pwd.is_empty() {
            args.push(format!("-sPDFPassword={pwd}"));
        }
    }

    args.push(format!("-sOutputFile={out_str}"));
    // Security: `-f` explicitly ends option flags so input filenames cannot be interpreted as flags
    args.push("-f".to_string());
    args.push(src_str.to_string());

    Ok(args)
}

pub fn sanitize_ghostscript_error(raw_stderr: &str, password: Option<&str>) -> String {
    let mut cleaned = raw_stderr.to_string();
    if let Some(pwd) = password {
        if !pwd.is_empty() {
            cleaned = cleaned.replace(pwd, "[REDACTED]");
        }
    }

    let lower = cleaned.to_lowercase();
    if lower.contains("password") || lower.contains("encrypted") || lower.contains("invalidfileaccess")
    {
        if lower.contains("password") {
            return "Failed to open password-protected PDF with Ghostscript. Verify the password and document permissions.".to_string();
        }
    }
    if lower.contains("no space left") || lower.contains("disk full") {
        return "Insufficient disk space while writing the compressed PDF.".to_string();
    }
    if lower.contains("permission denied") {
        return "Permission denied while accessing the input or output PDF path.".to_string();
    }
    if lower.contains("syntaxerror") || lower.contains("unrecoverable error") || lower.contains("damaged") {
        return "Ghostscript could not repair or process the corrupted PDF structure.".to_string();
    }

    let last_meaningful = cleaned
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty() && !l.starts_with("GPL Ghostscript") && !l.starts_with("Copyright"))
        .rev()
        .take(3)
        .collect::<Vec<_>>()
        .into_iter()
        .rev()
        .collect::<Vec<_>>()
        .join(" ");

    if last_meaningful.is_empty() {
        "Ghostscript compression process exited unexpectedly.".to_string()
    } else {
        format!("Ghostscript compression failed: {last_meaningful}")
    }
}

pub fn parse_page_progress_line(line: &str) -> Option<u32> {
    let trimmed = line.trim();
    if let Some(rest) = trimmed.strip_prefix("Page ") {
        let num_str = rest.split_whitespace().next()?;
        return num_str.parse::<u32>().ok();
    }
    None
}

pub fn execute_ghostscript_process<F>(
    binary_override: Option<&Path>,
    args: &[String],
    cancel_flag: Arc<AtomicBool>,
    password: Option<&str>,
    mut on_page_progress: F,
) -> Result<(), String>
where
    F: FnMut(u32),
{
    if cancel_flag.load(Ordering::SeqCst) {
        return Err("Compression cancelled by user.".to_string());
    }

    let exe: PathBuf = match binary_override {
        Some(p) => p.to_path_buf(),
        None => find_executable_in_path("gs").unwrap_or_else(|| PathBuf::from("gs")),
    };

    // Never invoke via a shell; pass each argument individually
    let mut child = Command::new(&exe)
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| {
            format!(
                "Unable to start Ghostscript process ({}): {e}",
                exe.to_string_lossy()
            )
        })?;

    let stdout_pipe = child.stdout.take();
    let stderr_pipe = child.stderr.take();

    let (page_tx, page_rx) = std::sync::mpsc::channel::<u32>();

    let stdout_handle = thread::spawn(move || {
        let mut lines = Vec::new();
        if let Some(out) = stdout_pipe {
            let reader = BufReader::new(out);
            for line in reader.lines().map_while(Result::ok) {
                if let Some(page) = parse_page_progress_line(&line) {
                    let _ = page_tx.send(page);
                }
                lines.push(line);
            }
        }
        lines.join("\n")
    });

    let stderr_handle = thread::spawn(move || {
        let mut lines = Vec::new();
        if let Some(err) = stderr_pipe {
            let reader = BufReader::new(err);
            for line in reader.lines().map_while(Result::ok) {
                lines.push(line);
            }
        }
        lines.join("\n")
    });

    let started = Instant::now();
    let status = loop {
        while let Ok(page_num) = page_rx.try_recv() {
            on_page_progress(page_num);
        }

        if cancel_flag.load(Ordering::SeqCst) {
            let _ = child.kill();
            let _ = child.wait();
            let _ = stdout_handle.join();
            let _ = stderr_handle.join();
            return Err("Compression cancelled by user.".to_string());
        }

        match child.try_wait() {
            Ok(Some(exit_status)) => break exit_status,
            Ok(None) => {
                // Guard against runaway infinite stalls (15 minutes hard cap)
                if started.elapsed() > Duration::from_secs(900) {
                    let _ = child.kill();
                    let _ = child.wait();
                    let _ = stdout_handle.join();
                    let _ = stderr_handle.join();
                    return Err("Ghostscript compression timed out.".to_string());
                }
                thread::sleep(Duration::from_millis(60));
            }
            Err(e) => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(format!("Failed while waiting on Ghostscript: {e}"));
            }
        }
    };

    while let Ok(page_num) = page_rx.try_recv() {
        on_page_progress(page_num);
    }

    let _stdout_text = stdout_handle.join().unwrap_or_default();
    let stderr_text = stderr_handle.join().unwrap_or_default();

    if cancel_flag.load(Ordering::SeqCst) {
        return Err("Compression cancelled by user.".to_string());
    }

    if !status.success() {
        return Err(sanitize_ghostscript_error(&stderr_text, password));
    }

    Ok(())
}
