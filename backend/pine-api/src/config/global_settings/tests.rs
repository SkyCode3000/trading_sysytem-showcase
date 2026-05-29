use super::*;

#[test]
fn global_settings_catalog_includes_env_file_and_core_defaults() {
    let config = AppConfig::default();
    let items = global_setting_specs(&config);

    assert!(items.iter().any(|item| item.key == "server.port"));
    assert!(items.iter().any(|item| item.key == "frontend.api_url"));
    assert!(items
        .iter()
        .any(|item| item.key == "deploy.ssh_password" && item.secret));
    assert!(items.iter().any(|item| {
        item.key == "oauth.google_client_secret"
            && item.secret
            && item
                .env_vars
                .contains(&"PINE_GOOGLE_OAUTH_CLIENT_SECRET".to_string())
    }));
    assert!(items.iter().any(|item| item.key == "render.worker_script"));
    assert!(items.iter().any(|item| {
        item.key == "collector.port" && item.env_vars.contains(&"TV_COLLECTOR_PORT".to_string())
    }));
    assert!(items
        .iter()
        .any(|item| item.key == "runtime.compile_isolate"));
    assert!(items
        .iter()
        .any(|item| item.key == "control.green_launch_symbols"));
    assert!(items
        .iter()
        .any(|item| item.key == "diagnostics.cpu_strategy_trace"));
    assert!(items.iter().any(|item| item.key == "logging.rust_log"));
    assert!(items
        .iter()
        .any(|item| item.key == "observability.server_log_history_limit"));
    assert!(items
        .iter()
        .any(|item| item.key == "observability.sql_query_history_limit"));
    assert!(items.iter().any(|item| {
        item.key == "ai.openrouter_token"
            && item.secret
            && item.env_vars.contains(&"PINE_OPENROUTER_TOKEN".to_string())
    }));
    assert!(items
        .iter()
        .any(|item| item.key == "ai.openrouter_model" && !item.secret));
    assert!(items.iter().any(|item| {
        item.key == "telegram.bot_token"
            && item.secret
            && item
                .env_vars
                .contains(&"PINE_TELEGRAM_BOT_TOKEN".to_string())
    }));
    assert!(items.iter().any(|item| item.key == "speech_sidecar.port"));
    assert!(items
        .iter()
        .any(|item| item.key == "gpu.cuda_arch" && item.default_value == json!("compute_52")));
    assert!(items
        .iter()
        .any(|item| item.key == "deploy.postgres_password" && item.secret));
}

#[test]
fn normalizes_string_list_from_comma_or_newline_text() {
    let config = AppConfig::default();
    let spec = find_global_setting_spec("data.binance_api_fallback_urls", &config).unwrap();

    let value = normalize_global_setting_value(&spec, json!("https://a.test\nhttps://b.test"))
        .expect("valid list");

    assert_eq!(value, json!(["https://a.test", "https://b.test"]));
}

#[test]
fn rejects_out_of_range_integer_values() {
    let config = AppConfig::default();
    let spec = find_global_setting_spec("server.port", &config).unwrap();

    let error = normalize_global_setting_value(&spec, json!(80_000)).unwrap_err();

    assert!(error.contains("at most"));
}
