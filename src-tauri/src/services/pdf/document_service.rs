use std::path::Path;

use crate::utils::pdf_validation::load_validated_lopdf_document;

pub fn get_pdf_page_count(path_str: &str, password: Option<&str>) -> Result<u32, String> {
    let path = Path::new(path_str);
    let doc = load_validated_lopdf_document(path, password)?;
    Ok(doc.get_pages().len() as u32)
}
