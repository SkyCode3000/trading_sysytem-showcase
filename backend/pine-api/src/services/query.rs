use crate::error::ApiError;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct BoundedPagination {
    pub(crate) limit: i64,
    pub(crate) offset: i64,
}

impl BoundedPagination {
    pub(crate) fn from_query(
        limit: Option<i64>,
        offset: Option<i64>,
        default_limit: i64,
        max_limit: i64,
    ) -> Self {
        Self {
            limit: bounded_limit(limit, default_limit, max_limit),
            offset: non_negative_offset(offset),
        }
    }
}

pub(crate) fn bounded_limit(value: Option<i64>, default: i64, max: i64) -> i64 {
    bounded_i64(value, default, 1, max)
}

pub(crate) fn bounded_days(value: Option<i64>, default: i64, max: i64) -> i64 {
    bounded_i64(value, default, 1, max)
}

pub(crate) fn non_negative_offset(value: Option<i64>) -> i64 {
    value.unwrap_or(0).max(0)
}

pub(crate) fn optional_trimmed(value: Option<&str>) -> Option<&str> {
    value.map(str::trim).filter(|value| !value.is_empty())
}

pub(crate) fn has_trimmed_value(value: Option<&str>) -> bool {
    optional_trimmed(value).is_some()
}

pub(crate) fn optional_trimmed_owned(value: Option<&str>) -> Option<String> {
    optional_trimmed(value).map(ToOwned::to_owned)
}

pub(crate) fn optional_trimmed_ascii_lowercase(value: Option<&str>) -> Option<String> {
    optional_trimmed(value).map(str::to_ascii_lowercase)
}

pub(crate) fn required_trimmed(field: &str, value: &str) -> Result<String, ApiError> {
    optional_trimmed_owned(Some(value))
        .ok_or_else(|| ApiError::invalid_request(format!("{field} cannot be empty.")))
}

fn bounded_i64(value: Option<i64>, default: i64, min: i64, max: i64) -> i64 {
    debug_assert!(min <= max);
    value.unwrap_or(default).clamp(min, max)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bounded_limit_uses_default_and_clamps_to_range() {
        assert_eq!(bounded_limit(None, 25, 100), 25);
        assert_eq!(bounded_limit(Some(-10), 25, 100), 1);
        assert_eq!(bounded_limit(Some(0), 25, 100), 1);
        assert_eq!(bounded_limit(Some(75), 25, 100), 75);
        assert_eq!(bounded_limit(Some(250), 25, 100), 100);
    }

    #[test]
    fn bounded_days_uses_same_clamp_policy_for_time_windows() {
        assert_eq!(bounded_days(None, 14, 365), 14);
        assert_eq!(bounded_days(Some(-3), 14, 365), 1);
        assert_eq!(bounded_days(Some(400), 14, 365), 365);
    }

    #[test]
    fn pagination_normalizes_limit_and_offset_together() {
        let pagination = BoundedPagination::from_query(Some(500), Some(-20), 50, 200);

        assert_eq!(
            pagination,
            BoundedPagination {
                limit: 200,
                offset: 0,
            }
        );
    }

    #[test]
    fn optional_trimmed_filters_blank_values_without_allocating() {
        assert_eq!(optional_trimmed(None), None);
        assert_eq!(optional_trimmed(Some("   ")), None);
        assert_eq!(optional_trimmed(Some("  failed  ")), Some("failed"));
    }

    #[test]
    fn has_trimmed_value_matches_optional_trimmed_presence() {
        assert!(!has_trimmed_value(None));
        assert!(!has_trimmed_value(Some(" \t ")));
        assert!(has_trimmed_value(Some(" value ")));
    }

    #[test]
    fn optional_trimmed_ascii_lowercase_filters_blank_values() {
        assert_eq!(optional_trimmed_ascii_lowercase(None), None);
        assert_eq!(optional_trimmed_ascii_lowercase(Some("   ")), None);
        assert_eq!(
            optional_trimmed_ascii_lowercase(Some("  TrUe  ")),
            Some("true".to_string())
        );
    }

    #[test]
    fn required_trimmed_returns_owned_values_or_api_errors() {
        assert_eq!(
            required_trimmed("label", "  Primary  ").expect("valid label"),
            "Primary"
        );

        let err = required_trimmed("label", "  ").expect_err("blank label");
        assert_eq!(err.message, "label cannot be empty.");
    }
}
