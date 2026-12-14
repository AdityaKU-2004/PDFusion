use serde::{Deserialize, Serialize};
use std::fmt;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum AppErrorCategory {
    InvalidInput,
    InvalidPdf,
    FileNotFound,
    PermissionDenied,
    InsufficientStorage,
    ProcessingFailed,
    ValidationFailed,
    Cancelled,
    UnsupportedFeature,
    InternalError,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StructuredAppError {
    pub category: AppErrorCategory,
    pub user_message: String,
    pub technical_detail: String,
    pub recoverable: bool,
}

impl StructuredAppError {
    pub fn new(
        category: AppErrorCategory,
        user_message: impl Into<String>,
        technical_detail: impl Into<String>,
    ) -> Self {
        let user_msg = sanitize_error_text(&user_message.into());
        let tech_msg = sanitize_error_text(&technical_detail.into());
        Self {
            category,
            user_message: user_msg,
            technical_detail: tech_msg,
            recoverable: !matches!(category, AppErrorCategory::InternalError),
        }
    }

    pub fn from_message(raw: &str) -> Self {
        let sanitized = sanitize_error_text(raw);
        let lower = sanitized.to_lowercase();
        let category = if lower.contains("cancel") {
            AppErrorCategory::Cancelled
        } else if lower.contains("permission denied") || lower.contains("read-only") {
            AppErrorCategory::PermissionDenied
        } else if lower.contains("no space") || lower.contains("disk full") {
            AppErrorCategory::InsufficientStorage
        } else if lower.contains("not found") || lower.contains("does not exist") {
            AppErrorCategory::FileNotFound
        } else if lower.contains("validation failed") || lower.contains("mismatch") {
            AppErrorCategory::ValidationFailed
        } else if lower.contains("corrupt")
            || lower.contains("invalid pdf")
            || lower.contains("%pdf-")
            || lower.contains("encrypted")
        {
            AppErrorCategory::InvalidPdf
        } else if lower.contains("invalid") || lower.contains("cannot overwrite") {
            AppErrorCategory::InvalidInput
        } else {
            AppErrorCategory::ProcessingFailed
        };

        Self {
            category,
            user_message: sanitized.clone(),
            technical_detail: sanitized,
            recoverable: true,
        }
    }
}

impl fmt::Display for StructuredAppError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.user_message)
    }
}

pub fn sanitize_error_text(raw: &str) -> String {
    let mut cleaned = raw.replace('\0', "");
    if let Some(idx) = cleaned.to_lowercase().find("password=") {
        let end = cleaned[idx..]
            .find(|c: char| c.is_whitespace() || c == ',' || c == ';')
            .map(|o| idx + o)
            .unwrap_or(cleaned.len());
        cleaned.replace_range(idx..end, "password=[REDACTED]");
    }
    cleaned
}
