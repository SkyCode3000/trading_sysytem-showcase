use super::*;

pub(super) fn content_type_for_file(file_name: &str) -> &'static str {
    if file_name.ends_with(".json") {
        "application/json"
    } else if file_name.ends_with(".cu") {
        "text/plain; charset=utf-8"
    } else if file_name.ends_with(".ptx") {
        "text/plain; charset=utf-8"
    } else {
        "application/octet-stream"
    }
}

pub(super) struct NativeCudaExportSummary {
    pub(super) artifacts: Vec<StrategyCompileArtifact>,
    pub(super) exact_ready: bool,
    pub(super) exact_error: Option<String>,
    pub(super) fast_ready: bool,
    pub(super) fast_error: Option<String>,
}

pub(super) fn build_cuda_artifacts(
    strategy_id: Uuid,
    export: &pine_gpu::ExportedNativeCudaArtifact,
    cu_file_name: String,
    ptx_file_name: String,
    cu_size: u64,
    ptx_size: u64,
) -> Vec<StrategyCompileArtifact> {
    let (cu_id, ptx_id, flavor_label) = match export.kernel_flavor.as_str() {
        "fast" => ("fast-native-cu", "fast-native-ptx", "fast"),
        _ => ("native-cu", "native-ptx", "exact"),
    };

    vec![
        StrategyCompileArtifact {
            id: cu_id.to_string(),
            label: format!("{flavor_label} CUDA source"),
            kind: "cu".to_string(),
            file_name: cu_file_name,
            download_url: artifact_download_url(strategy_id, cu_id),
            size_bytes: cu_size,
            kernel_flavor: Some(export.kernel_flavor.clone()),
            entry_point: Some(export.entry_point.clone()),
            register_count: Some(export.register_count),
            max_threads_per_block: Some(export.max_threads_per_block),
            variable_count: Some(export.variable_count),
            hist_depth: Some(export.hist_depth),
            hist_slot_count: Some(export.hist_slot_count),
            ta_state_doubles: Some(export.ta_state_doubles),
            metric_count: Some(export.metric_count),
        },
        StrategyCompileArtifact {
            id: ptx_id.to_string(),
            label: format!("{flavor_label} PTX"),
            kind: "ptx".to_string(),
            file_name: ptx_file_name,
            download_url: artifact_download_url(strategy_id, ptx_id),
            size_bytes: ptx_size,
            kernel_flavor: Some(export.kernel_flavor.clone()),
            entry_point: Some(export.entry_point.clone()),
            register_count: Some(export.register_count),
            max_threads_per_block: Some(export.max_threads_per_block),
            variable_count: Some(export.variable_count),
            hist_depth: Some(export.hist_depth),
            hist_slot_count: Some(export.hist_slot_count),
            ta_state_doubles: Some(export.ta_state_doubles),
            metric_count: Some(export.metric_count),
        },
    ]
}

pub(super) fn build_ir_summary_artifact(
    strategy_id: Uuid,
    strategy_name: &str,
    file_name: &str,
    size_bytes: u64,
) -> StrategyCompileArtifact {
    StrategyCompileArtifact {
        id: "ir-summary".to_string(),
        label: format!("{strategy_name} IR summary"),
        kind: "ir-summary".to_string(),
        file_name: file_name.to_string(),
        download_url: artifact_download_url(strategy_id, "ir-summary"),
        size_bytes,
        kernel_flavor: None,
        entry_point: None,
        register_count: None,
        max_threads_per_block: None,
        variable_count: None,
        hist_depth: None,
        hist_slot_count: None,
        ta_state_doubles: None,
        metric_count: None,
    }
}
