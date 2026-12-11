use std::collections::BTreeSet;

/// Represents parsed 1-based page groups and their explicit 0-based conversion helper.
///
/// Page Numbering Convention:
/// - All user-facing ranges and `groups_one_based` use 1-based indexing (`1..=total_pages`).
/// - Internal array/index consumers can convert via `to_zero_based_index(page_one_based)`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedPageRanges {
    /// Each inner `Vec<u32>` represents a comma-separated range/page token in 1-based page numbers.
    pub groups_one_based: Vec<Vec<u32>>,
    /// Any 1-based page numbers referenced more than once across the full expression.
    pub duplicates_one_based: Vec<u32>,
}

impl ParsedPageRanges {
    /// Converts a validated 1-based page number to a zero-based index (`page - 1`).
    pub fn to_zero_based_index(page_one_based: u32) -> Option<usize> {
        page_one_based.checked_sub(1).map(|v| v as usize)
    }

    pub fn flattened_one_based(&self) -> Vec<u32> {
        self.groups_one_based
            .iter()
            .flat_map(|g| g.iter().copied())
            .collect()
    }
}

pub fn parse_page_ranges(
    input: &str,
    total_pages: u32,
    preserve_input_order: bool,
) -> Result<ParsedPageRanges, String> {
    if total_pages == 0 {
        return Err("Source document contains 0 pages.".to_string());
    }

    let trimmed = input.trim();
    if trimmed.is_empty() {
        return Err(
            "Page range expression is empty. Enter pages such as 1-5, 8-12, 15.".to_string(),
        );
    }

    let tokens: Vec<&str> = trimmed.split(',').map(|t| t.trim()).collect();
    if tokens.iter().any(|t| t.is_empty()) {
        return Err("Malformed range list: found an empty comma-separated segment.".to_string());
    }

    let mut seen = BTreeSet::new();
    let mut duplicates = BTreeSet::new();
    let mut groups: Vec<Vec<u32>> = Vec::with_capacity(tokens.len());

    for token in tokens {
        if token.contains('-') {
            let parts: Vec<&str> = token.split('-').map(|p| p.trim()).collect();
            if parts.len() != 2 || parts[0].is_empty() || parts[1].is_empty() {
                return Err(format!(
                    "Malformed range '{token}'. Expected format like start-end (for example, 1-5)."
                ));
            }

            let start = parts[0].parse::<i64>().map_err(|_| {
                format!("Invalid start page '{}' in range '{token}'.", parts[0])
            })?;
            let end = parts[1].parse::<i64>().map_err(|_| {
                format!("Invalid end page '{}' in range '{token}'.", parts[1])
            })?;

            if start <= 0 || end <= 0 {
                return Err(format!(
                    "Page numbers must be 1 or greater (invalid range '{token}')."
                ));
            }

            if start > end {
                return Err(format!(
                    "Reversed range '{token}': start page ({start}) is greater than end page ({end})."
                ));
            }

            if end > total_pages as i64 {
                return Err(format!(
                    "Range '{token}' is out of bounds for a {total_pages}-page document."
                ));
            }

            let mut group_pages = Vec::with_capacity((end - start + 1) as usize);
            for p in (start as u32)..=(end as u32) {
                if !seen.insert(p) {
                    duplicates.insert(p);
                }
                group_pages.push(p);
            }
            groups.push(group_pages);
        } else {
            let page = token.parse::<i64>().map_err(|_| {
                format!("Invalid page token '{token}'. Use positive integers or ranges like 1-5.")
            })?;

            if page <= 0 {
                return Err(format!(
                    "Page numbers must start at 1; '{token}' is not allowed."
                ));
            }

            if page > total_pages as i64 {
                return Err(format!(
                    "Page {page} is out of range for a {total_pages}-page document."
                ));
            }

            let p = page as u32;
            if !seen.insert(p) {
                duplicates.insert(p);
            }
            groups.push(vec![p]);
        }
    }

    if !preserve_input_order {
        groups.sort_by_key(|g| g.first().copied().unwrap_or(u32::MAX));
    }

    Ok(ParsedPageRanges {
        groups_one_based: groups,
        duplicates_one_based: duplicates.into_iter().collect(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_single_range_and_comma_list() {
        let parsed = parse_page_ranges("1-5", 10, true).expect("1-5 valid");
        assert_eq!(parsed.groups_one_based, vec![vec![1, 2, 3, 4, 5]]);
        assert!(parsed.duplicates_one_based.is_empty());
        assert_eq!(ParsedPageRanges::to_zero_based_index(1), Some(0));

        let multi = parse_page_ranges("1, 3-5, 8, 12-15", 20, true).expect("multi valid");
        assert_eq!(
            multi.groups_one_based,
            vec![vec![1], vec![3, 4, 5], vec![8], vec![12, 13, 14, 15]]
        );
        assert_eq!(multi.flattened_one_based(), vec![1, 3, 4, 5, 8, 12, 13, 14, 15]);
    }

    #[test]
    fn test_duplicate_detection_and_order_sorting() {
        let parsed = parse_page_ranges("8-10, 1-3, 2", 12, false).expect("duplicates detected");
        assert_eq!(parsed.duplicates_one_based, vec![2]);
        // preserve_input_order = false sorts groups by starting page
        assert_eq!(
            parsed.groups_one_based,
            vec![vec![1, 2, 3], vec![2], vec![8, 9, 10]]
        );
    }

    #[test]
    fn test_rejects_zero_negative_reversed_malformed_and_oob() {
        assert!(parse_page_ranges("", 10, true).is_err());
        assert!(parse_page_ranges("0", 10, true).is_err());
        assert!(parse_page_ranges("0-3", 10, true).is_err());
        assert!(parse_page_ranges("-2", 10, true).is_err());
        assert!(parse_page_ranges("7-3", 10, true).is_err());
        assert!(parse_page_ranges("1,,3", 10, true).is_err());
        assert!(parse_page_ranges("1-3-5", 10, true).is_err());
        assert!(parse_page_ranges("abc", 10, true).is_err());
        assert!(parse_page_ranges("1-11", 10, true).is_err());
        assert!(parse_page_ranges("15", 10, true).is_err());
    }
}
