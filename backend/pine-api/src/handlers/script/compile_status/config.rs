use super::*;

pub(in crate::handlers::script) fn compiler_config_from_state(state: &AppState) -> CompilerConfig {
    CompilerConfig {
        pine_version: PineVersion::V1,
        strict_mode: state.compiler_config().strict_mode,
        dynamic_requests: false,
        max_lookback: state.compiler_config().max_lookback as u32,
        library_paths: state.compiler_config().library_paths.clone(),
        library_sources: Default::default(),
        source_path: None,
        specialize_default_inputs: false,
    }
}
