use std::path::PathBuf;

pub fn resolve_default_export_dir() -> String {
    if let Ok(home) = std::env::var("HOME").or_else(|_| std::env::var("USERPROFILE")) {
        let export_path = PathBuf::from(home).join("Documents").join("PDFusion Exports");
        return export_path.to_string_lossy().into_owned();
    }
    String::from("~/Documents/PDFusion Exports")
}
