pub(crate) const ALLOW_INLINE_REALTIME_ENV: &str = "PINE_ALLOW_INLINE_REALTIME";
pub(crate) const ALLOW_INLINE_BOTS_ENV: &str = "PINE_ALLOW_INLINE_BOTS";
pub(crate) const ALLOW_INLINE_OPTIMIZER_ENV: &str = "PINE_ALLOW_INLINE_OPTIMIZER";
pub(crate) const REALTIME_ISOLATE_ENV: &str = "PINE_REALTIME_ISOLATE";
pub(crate) const REALTIME_WORKER_CHILD_ENV: &str = "PINE_REALTIME_WORKER_CHILD";

fn parse_env_flag(value: &str) -> Option<bool> {
    match value.trim().to_ascii_lowercase().as_str() {
        "1" | "true" | "yes" | "on" => Some(true),
        "0" | "false" | "no" | "off" => Some(false),
        _ => None,
    }
}

pub(crate) fn env_flag_override(name: &str) -> Option<bool> {
    std::env::var(name)
        .ok()
        .and_then(|value| parse_env_flag(&value))
}

fn env_flag_enabled(name: &str) -> bool {
    env_flag_override(name).unwrap_or(false)
}

pub(crate) fn inline_realtime_allowed() -> bool {
    env_flag_enabled(ALLOW_INLINE_REALTIME_ENV)
}

pub(crate) fn inline_bots_allowed() -> bool {
    env_flag_enabled(ALLOW_INLINE_BOTS_ENV)
}

pub(crate) fn inline_optimizer_allowed() -> bool {
    env_flag_enabled(ALLOW_INLINE_OPTIMIZER_ENV)
}

pub(crate) fn realtime_isolated() -> bool {
    if std::env::var_os(REALTIME_WORKER_CHILD_ENV).is_some() {
        return false;
    }
    env_flag_override(REALTIME_ISOLATE_ENV).unwrap_or(true)
}

pub(crate) fn inline_runtime_disabled_message(feature: &str, env_var: &str) -> String {
    format!(
        "{feature} is disabled because it executes Pine inside the server process. The default path is isolated worker execution; set {env_var}=1 only for trusted local fallback."
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_explicit_env_flag_values() {
        assert_eq!(parse_env_flag("1"), Some(true));
        assert_eq!(parse_env_flag("yes"), Some(true));
        assert_eq!(parse_env_flag("off"), Some(false));
        assert_eq!(parse_env_flag("0"), Some(false));
        assert_eq!(parse_env_flag("maybe"), None);
    }

    #[test]
    fn inline_runtime_is_blocked_by_default() {
        assert!(!env_flag_enabled("PINE_TEST_UNSET_INLINE_FLAG"));
    }

    #[test]
    fn realtime_isolation_is_enabled_by_default() {
        assert!(env_flag_override("PINE_TEST_UNSET_REALTIME_ISOLATE").is_none());
    }
}
