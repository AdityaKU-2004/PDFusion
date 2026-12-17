use std::time::{SystemTime, UNIX_EPOCH};

/// Formats a Unix timestamp in seconds as an ISO 8601 UTC timestamp (`YYYY-MM-DDTHH:MM:SSZ`).
pub fn format_unix_timestamp_iso(unix_secs: u64) -> String {
    let secs_of_day = unix_secs % 86_400;
    let days = (unix_secs / 86_400) as i64;

    // Howard Hinnant's civil-from-days algorithm for proleptic Gregorian dates
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = y + if month <= 2 { 1 } else { 0 };

    let hour = secs_of_day / 3_600;
    let minute = (secs_of_day % 3_600) / 60;
    let second = secs_of_day % 60;

    format!("{year:04}-{month:02}-{day:02}T{hour:02}:{minute:02}:{second:02}Z")
}

/// Returns the current UTC timestamp formatted as an ISO 8601 string (`YYYY-MM-DDTHH:MM:SSZ`).
pub fn current_iso_timestamp() -> String {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    format_unix_timestamp_iso(secs)
}

#[cfg(test)]
mod tests {
    use super::{current_iso_timestamp, format_unix_timestamp_iso};

    #[test]
    fn formats_known_unix_timestamps_as_iso8601_utc() {
        assert_eq!(format_unix_timestamp_iso(0), "1970-01-01T00:00:00Z");
        assert_eq!(
            format_unix_timestamp_iso(951_825_600),
            "2000-02-29T12:00:00Z"
        );
        assert_eq!(
            format_unix_timestamp_iso(1_709_208_000),
            "2024-02-29T12:00:00Z"
        );
        assert_eq!(
            format_unix_timestamp_iso(4_107_542_400),
            "2100-03-01T00:00:00Z"
        );
    }

    #[test]
    fn current_timestamp_has_iso8601_utc_shape() {
        let ts = current_iso_timestamp();
        assert_eq!(ts.len(), 20);
        assert!(ts.ends_with('Z'));
        assert_eq!(&ts[10..11], "T");
    }
}
