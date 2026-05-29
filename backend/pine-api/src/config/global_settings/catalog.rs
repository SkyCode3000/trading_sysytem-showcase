use super::*;

#[path = "catalog/core.rs"]
mod core;
#[path = "catalog/runtime.rs"]
mod runtime;

pub(super) fn append_global_setting_specs(
    items: &mut Vec<GlobalSettingSpec>,
    defaults: &AppConfig,
    config: &AppConfig,
) {
    core::append_core_settings(items, defaults, config);
    runtime::append_runtime_settings(items, defaults, config);
}
