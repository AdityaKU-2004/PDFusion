use lopdf::{Dictionary, Document, Object, ObjectId};

use crate::utils::pdf_validation::{extract_effective_page_rotation, normalize_pdf_rotation};

/// Applies a clockwise rotation delta (in degrees) on top of a page's effective source rotation
/// (direct or inherited `/Rotate`), normalizing the resulting `/Rotate` entry strictly into
/// `{0, 90, 180, 270}` so repeated rotations never accumulate non-standard angles.
pub fn apply_page_rotation_delta(
    source_doc: &Document,
    source_page_id: ObjectId,
    target_page_dict: &mut Dictionary,
    rotation_delta: i32,
) -> i64 {
    let base_rotation = extract_effective_page_rotation(source_doc, source_page_id);
    let final_rotation = normalize_pdf_rotation(base_rotation as i32 + rotation_delta);
    target_page_dict.set("Rotate", Object::Integer(final_rotation));
    final_rotation
}

#[cfg(test)]
mod tests {
    use super::*;
    use lopdf::dictionary;

    #[test]
    fn test_rotation_normalization_respects_base_and_delta() {
        let mut doc = Document::with_version("1.5");
        let pages_id = doc.new_object_id();
        let page_id = doc.add_object(dictionary! {
            "Type" => "Page",
            "Parent" => pages_id,
            "Rotate" => 90,
        });
        doc.objects.insert(
            pages_id,
            Object::Dictionary(dictionary! {
                "Type" => "Pages",
                "Kids" => vec![page_id.into()],
                "Count" => 1,
            }),
        );

        let mut cloned = doc.get_dictionary(page_id).unwrap().clone();
        let r1 = apply_page_rotation_delta(&doc, page_id, &mut cloned, 90);
        assert_eq!(r1, 180);

        let r2 = apply_page_rotation_delta(&doc, page_id, &mut cloned, 270);
        assert_eq!(r2, 0);

        let r3 = apply_page_rotation_delta(&doc, page_id, &mut cloned, -90);
        assert_eq!(r3, 0);
    }
}
