pub(crate) const ALLOW_INLINE_REALTIME_ENV: &str = "PINE_ALLOW_INLINE_REALTIME";
pub(crate) const ALLOW_INLINE_BOTS_ENV: &str = "PINE_ALLOW_INLINE_BOTS";
pub(crate) const ALLOW_INLINE_OPTIMIZER_ENV: &str = "PINE_ALLOW_INLINE_OPTIMIZER";

fn env_flag_enabled(name: &str) -> bool {
    matches!(
        std::env::var(name)
            .ok()
            .as_deref()
            .map(str::trim)
            .map(str::to_ascii_lowercase),
        Some(value) if matches!(value.as_str(), "1" | "true" | "yes" | "on")
    )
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

pub(crate) fn inline_runtime_disabled_message(feature: &str, env_var: &str) -> String {
    format!(
        "{feature} is disabled because it executes Pine inside the server process and is not isolated yet. Set {env_var}=1 only for trusted local development."
    )
}
