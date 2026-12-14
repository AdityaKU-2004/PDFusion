use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use lopdf::{dictionary, Document, Object, ObjectId};

use crate::models::workspace::{
    WorkspaceOperationValidationRequest, WorkspaceOperationValidationResult,
    WorkspacePageReferenceInput, WorkspaceProgressPayload,
};
use crate::services::pdf::page_extraction::{build_extracted_document, PageExtractionSpec};
use crate::services::pdf::page_rotation::apply_page_rotation_delta;
use crate::utils::pdf_validation::{
    load_validated_lopdf_document, resolve_inherited_attribute, validate_output_destination,
};
use crate::utils::validation::validate_pdf_path;

pub struct CachedWorkspaceSource {
    pub doc: Document,
    pub pages_by_number: BTreeMap<u32, ObjectId>,
    pub file_name: String,
}

pub fn normalize_workspace_path(path: &Path) -> String {
    std::fs::canonicalize(path)
        .unwrap_or_else(|_| path.to_path_buf())
        .to_string_lossy()
        .to_string()
}

pub fn check_workspace_path_safety(path_str: &str) -> Result<(), String> {
    if path_str.trim().is_empty() {
        return Err("File path cannot be empty.".to_string());
    }
    if path_str.contains('\0') {
        return Err("Invalid file path containing null bytes.".to_string());
    }
    Ok(())
}

pub fn ensure_not_overwriting_sources(
    output_path: &Path,
    source_paths: &[&str],
) -> Result<(), String> {
    let normalized_out = normalize_workspace_path(output_path);
    for src in source_paths {
        let normalized_src = normalize_workspace_path(Path::new(src));
        if normalized_out == normalized_src {
            return Err(
                "Output path cannot overwrite a source PDF document. Choose a new output filename."
                    .to_string(),
            );
        }
    }
    Ok(())
}

pub fn validate_workspace_operation_request(
    request: &WorkspaceOperationValidationRequest,
) -> WorkspaceOperationValidationResult {
    let mut warnings = Vec::new();

    if request.pages.is_empty() {
        return WorkspaceOperationValidationResult {
            valid: false,
            reason: Some("At least one page reference is required.".to_string()),
            warnings,
        };
    }

    let mut seen_sources: HashSet<String> = HashSet::new();
    let mut source_page_counts: HashMap<String, u32> = HashMap::new();

    for page_ref in &request.pages {
        if let Err(err) = check_workspace_path_safety(&page_ref.source_path) {
            return WorkspaceOperationValidationResult {
                valid: false,
                reason: Some(err),
                warnings,
            };
        }
        if page_ref.source_page_number == 0 {
            return WorkspaceOperationValidationResult {
                valid: false,
                reason: Some("Page numbers must be 1-based (>= 1).".to_string()),
                warnings,
            };
        }

        let canonical = normalize_workspace_path(Path::new(&page_ref.source_path));
        if !seen_sources.contains(&canonical) {
            let src_path = Path::new(&page_ref.source_path);
            let precheck = validate_pdf_path(src_path);
            if !precheck.valid {
                return WorkspaceOperationValidationResult {
                    valid: false,
                    reason: precheck.reason,
                    warnings,
                };
            }

            match load_validated_lopdf_document(src_path, page_ref.password.as_deref()) {
                Ok(doc) => {
                    let count = doc.get_pages().len() as u32;
                    source_page_counts.insert(canonical.clone(), count);
                    seen_sources.insert(canonical.clone());
                }
                Err(err) => {
                    return WorkspaceOperationValidationResult {
                        valid: false,
                        reason: Some(err),
                        warnings,
                    };
                }
            }
        }

        if let Some(&total) = source_page_counts.get(&canonical) {
            if page_ref.source_page_number > total {
                return WorkspaceOperationValidationResult {
                    valid: false,
                    reason: Some(format!(
                        "Page {} is out of range for '{}' ({} pages).",
                        page_ref.source_page_number, page_ref.source_path, total
                    )),
                    warnings,
                };
            }
        }
    }

    if let Some(ref output_path_str) = request.output_path {
        if let Err(err) = check_workspace_path_safety(output_path_str) {
            return WorkspaceOperationValidationResult {
                valid: false,
                reason: Some(err),
                warnings,
            };
        }

        let out_path = Path::new(output_path_str);
        let source_slice: Vec<&str> = request
            .pages
            .iter()
            .map(|p| p.source_path.as_str())
            .collect();
        if let Err(err) = ensure_not_overwriting_sources(out_path, &source_slice) {
            return WorkspaceOperationValidationResult {
                valid: false,
                reason: Some(err),
                warnings,
            };
        }

        if let Err(err) = validate_output_destination(out_path, request.overwrite) {
            return WorkspaceOperationValidationResult {
                valid: false,
                reason: Some(err),
                warnings,
            };
        }
    }

    if seen_sources.len() > 1 {
        warnings.push(
            "Cross-document export preserves all page content, dimensions, and rotations while omitting top-level bookmarks and form trees."
                .to_string(),
        );
    }

    WorkspaceOperationValidationResult {
        valid: true,
        reason: None,
        warnings,
    }
}

pub fn build_document_from_page_references<F>(
    pages: &[WorkspacePageReferenceInput],
    cancel_flag: &Arc<AtomicBool>,
    mut on_progress: F,
) -> Result<(Document, u32, Vec<String>), String>
where
    F: FnMut(WorkspaceProgressPayload),
{
    if pages.is_empty() {
        return Err("Cannot assemble a PDF with 0 pages.".to_string());
    }

    for p in pages {
        check_workspace_path_safety(&p.source_path)?;
        if p.source_page_number == 0 {
            return Err("Page numbers must be 1-based (>= 1).".to_string());
        }
    }

    if cancel_flag.load(Ordering::SeqCst) {
        return Err("Workspace operation cancelled by user.".to_string());
    }

    let unique_keys: HashSet<String> = pages
        .iter()
        .map(|p| normalize_workspace_path(Path::new(&p.source_path)))
        .collect();

    // Single-source fast path reuses exact page_extraction::build_extracted_document
    if unique_keys.len() == 1 {
        let first = &pages[0];
        let src_path = Path::new(&first.source_path);
        on_progress(WorkspaceProgressPayload {
            stage: "reading".to_string(),
            percent: 25,
            message: "Loading source PDF document...".to_string(),
            current_page: Some(0),
            total_pages: Some(pages.len() as u32),
            current_group: None,
            total_groups: None,
        });

        let src_doc = load_validated_lopdf_document(src_path, first.password.as_deref())?;
        let pages_map = src_doc.get_pages();
        let specs: Vec<PageExtractionSpec> = pages
            .iter()
            .map(|p| PageExtractionSpec {
                original_page_number: p.source_page_number,
                rotation_delta: p.rotation_delta,
            })
            .collect();

        if cancel_flag.load(Ordering::SeqCst) {
            return Err("Workspace operation cancelled by user.".to_string());
        }

        on_progress(WorkspaceProgressPayload {
            stage: "transforming".to_string(),
            percent: 65,
            message: format!("Assembling {} pages...", specs.len()),
            current_page: Some(specs.len() as u32),
            total_pages: Some(specs.len() as u32),
            current_group: None,
            total_groups: None,
        });

        let out_doc = build_extracted_document(&src_doc, &pages_map, &specs)?;
        return Ok((out_doc, 1, Vec::new()));
    }

    // Multi-source path with object ID remapping + rotation deltas
    let mut result_doc = Document::with_version("1.5");
    let mut next_object_id: u32 = 1;
    let mut cache: HashMap<String, CachedWorkspaceSource> = HashMap::new();
    let mut warnings = Vec::new();
    let mut has_forms_or_outlines = false;

    for p in pages {
        if cancel_flag.load(Ordering::SeqCst) {
            return Err("Workspace operation cancelled by user.".to_string());
        }
        let src_path = Path::new(&p.source_path);
        let key = normalize_workspace_path(src_path);
        if cache.contains_key(&key) {
            continue;
        }

        let mut src_doc = load_validated_lopdf_document(src_path, p.password.as_deref())?;
        if let Ok(catalog) = src_doc.catalog() {
            if catalog.has(b"AcroForm") || catalog.has(b"Outlines") {
                has_forms_or_outlines = true;
            }
        }

        src_doc.renumber_objects_with(next_object_id);
        next_object_id = src_doc.max_id.saturating_add(1);
        let pages_by_number = src_doc.get_pages();
        let file_name = src_path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("source.pdf")
            .to_string();

        for (obj_id, obj) in &src_doc.objects {
            result_doc.objects.insert(*obj_id, obj.clone());
        }

        cache.insert(
            key,
            CachedWorkspaceSource {
                doc: src_doc,
                pages_by_number,
                file_name,
            },
        );
    }

    if has_forms_or_outlines {
        warnings.push(
            "Bookmarks (Outlines) and interactive AcroForm trees were omitted during cross-document export to prevent object conflicts."
                .to_string(),
        );
    }

    result_doc.max_id = next_object_id;
    let root_pages_id = result_doc.new_object_id();
    let total_pages = pages.len() as u32;
    let mut all_kids: Vec<Object> = Vec::with_capacity(pages.len());

    for (idx, p) in pages.iter().enumerate() {
        if cancel_flag.load(Ordering::SeqCst) {
            return Err("Workspace operation cancelled by user.".to_string());
        }

        let key = normalize_workspace_path(Path::new(&p.source_path));
        let cached = cache
            .get(&key)
            .ok_or_else(|| format!("Source document cache miss for '{}'.", p.source_path))?;

        let &page_id = cached
            .pages_by_number
            .get(&p.source_page_number)
            .ok_or_else(|| {
                format!(
                    "Invalid 1-based page {} for '{}' ({} pages).",
                    p.source_page_number,
                    cached.file_name,
                    cached.pages_by_number.len()
                )
            })?;

        let original_dict = cached.doc.get_dictionary(page_id).map_err(|_| {
            format!(
                "Page {} dictionary in '{}' could not be read.",
                p.source_page_number, cached.file_name
            )
        })?;

        let mut cloned_dict = original_dict.clone();
        cloned_dict.set("Type", "Page");
        cloned_dict.set("Parent", Object::Reference(root_pages_id));
        cloned_dict.remove(b"StructParents");

        for inherited_key in [b"Resources".as_slice(), b"MediaBox", b"CropBox", b"Rotate"] {
            if !cloned_dict.has(inherited_key) {
                if let Some(val) =
                    resolve_inherited_attribute(&cached.doc, page_id, inherited_key)
                {
                    cloned_dict.set(inherited_key, val);
                }
            }
        }

        if p.rotation_delta != 0 {
            apply_page_rotation_delta(&cached.doc, page_id, &mut cloned_dict, p.rotation_delta);
        }

        let cloned_page_id = result_doc.add_object(Object::Dictionary(cloned_dict));
        all_kids.push(Object::Reference(cloned_page_id));

        let current = (idx + 1) as u32;
        let pct = 25 + ((current as f32 / total_pages as f32) * 50.0) as u8;
        on_progress(WorkspaceProgressPayload {
            stage: "transforming".to_string(),
            percent: pct.min(75),
            message: format!("Assembling page {} of {}...", current, total_pages),
            current_page: Some(current),
            total_pages: Some(total_pages),
            current_group: None,
            total_groups: None,
        });
    }

    let pages_dict = dictionary! {
        "Type" => "Pages",
        "Kids" => all_kids,
        "Count" => total_pages as i64,
    };
    result_doc
        .objects
        .insert(root_pages_id, Object::Dictionary(pages_dict));

    let catalog_id = result_doc.add_object(dictionary! {
        "Type" => "Catalog",
        "Pages" => root_pages_id,
    });
    result_doc.trailer.set("Root", catalog_id);
    result_doc.renumber_objects();

    Ok((result_doc, cache.len() as u32, warnings))
}
