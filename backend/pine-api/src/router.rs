use axum::{
    routing::{delete, get, patch, post, put},
    Router,
};
use tower_http::compression::CompressionLayer;
use tower_http::cors::{Any, CorsLayer};
use tower_http::limit::RequestBodyLimitLayer;

use crate::handlers;
use crate::metrics::{metrics_handler, metrics_middleware};
use crate::permission_gate::permission_gate_middleware;
use crate::state::AppState;
use crate::user_action_logging::user_action_middleware;

pub(crate) fn build_router(state: AppState, max_body_bytes: usize) -> Router {
    let action_log_state = state.clone();
    let permission_gate_state = state.clone();
    let cors = CorsLayer::new()
        .allow_origin(Any)
        .allow_methods(Any)
        .allow_headers(Any);

    Router::new()
        .merge(system_routes())
        .merge(auth_routes())
        .merge(admin_routes())
        .merge(profile_routes())
        .merge(notification_routes())
        .merge(delivery_routes())
        .merge(ops_routes())
        .merge(control_routes())
        .merge(backtest_and_realtime_routes())
        .merge(market_data_routes())
        .merge(paper_routes())
        .merge(bot_routes())
        .merge(script_routes())
        .merge(tradingview_routes())
        .merge(optimizer_routes())
        .merge(ai_routes())
        .merge(speech_routes())
        .merge(sandbox_routes())
        .layer(RequestBodyLimitLayer::new(max_body_bytes))
        .layer(CompressionLayer::new())
        .layer(axum::middleware::from_fn(metrics_middleware))
        .layer(axum::middleware::from_fn_with_state(
            action_log_state,
            user_action_middleware,
        ))
        .layer(axum::middleware::from_fn_with_state(
            permission_gate_state,
            permission_gate_middleware,
        ))
        .layer(cors)
        .with_state(state)
}

fn system_routes() -> Router<AppState> {
    Router::new()
        .route("/health", get(handlers::health))
        .route("/ready", get(handlers::ready))
        .route("/metrics", get(metrics_handler))
        .route("/v1/events/stream", get(handlers::events_stream))
        .route("/v1/extract-inputs", post(handlers::extract_inputs))
}

fn auth_routes() -> Router<AppState> {
    Router::new()
        .route("/v1/auth/register", post(handlers::register))
        .route("/v1/auth/bootstrap/status", get(handlers::bootstrap_status))
        .route(
            "/v1/auth/bootstrap/super-admin",
            post(handlers::bootstrap_super_admin),
        )
        .route("/v1/auth/login", post(handlers::login))
        .route("/v1/auth/refresh", post(handlers::refresh))
        .route("/v1/auth/me", get(handlers::me))
        .route("/v1/auth/sessions", get(handlers::list_own_sessions))
        .route(
            "/v1/auth/sessions/:id",
            delete(handlers::revoke_own_session),
        )
        .route("/v1/auth/logout-all", post(handlers::revoke_own_sessions))
        .route(
            "/v1/auth/login-history",
            get(handlers::list_own_login_history),
        )
        .route("/v1/auth/invites/accept", post(handlers::accept_invite))
        .route(
            "/v1/auth/password-reset/request",
            post(handlers::request_password_reset),
        )
        .route(
            "/v1/auth/password-reset/complete",
            post(handlers::complete_password_reset),
        )
        .route(
            "/v1/auth/email-verification/verify",
            post(handlers::verify_email),
        )
        .route("/v1/auth/oauth/google", get(handlers::oauth_google_start))
        .route(
            "/v1/auth/oauth/google/callback",
            get(handlers::oauth_google_callback),
        )
}

fn admin_routes() -> Router<AppState> {
    Router::new()
        .route(
            "/v1/admin/users",
            get(handlers::admin_list_users).post(handlers::admin_create_user),
        )
        .route(
            "/v1/admin/users/:id",
            get(handlers::admin_get_user)
                .patch(handlers::admin_update_user)
                .delete(handlers::admin_delete_user),
        )
        .route(
            "/v1/admin/users/:id/roles",
            put(handlers::admin_update_user_roles),
        )
        .route(
            "/v1/admin/users/:id/status",
            patch(handlers::admin_update_user_status),
        )
        .route(
            "/v1/admin/users/:id/sessions",
            get(handlers::admin_list_user_sessions).delete(handlers::admin_revoke_user_sessions),
        )
        .route(
            "/v1/admin/users/:id/sessions/:session_id",
            delete(handlers::admin_revoke_user_session),
        )
        .route(
            "/v1/admin/users/:id/login-history",
            get(handlers::admin_list_user_login_history),
        )
        .route(
            "/v1/admin/users/:id/password-reset",
            post(handlers::admin_create_password_reset),
        )
        .route(
            "/v1/admin/users/:id/email-verification",
            post(handlers::admin_create_email_verification),
        )
        .route(
            "/v1/admin/invites",
            get(handlers::admin_list_invites).post(handlers::admin_create_invite),
        )
        .route(
            "/v1/admin/invites/:id",
            delete(handlers::admin_revoke_invite),
        )
        .route(
            "/v1/admin/roles",
            get(handlers::admin_list_roles).post(handlers::admin_create_role),
        )
        .route(
            "/v1/admin/roles/:name",
            patch(handlers::admin_update_role).delete(handlers::admin_delete_role),
        )
        .route(
            "/v1/admin/permissions",
            get(handlers::admin_list_permissions),
        )
        .route(
            "/v1/admin/audit/events",
            get(handlers::admin_list_user_action_events),
        )
        .route(
            "/v1/admin/audit/summary",
            get(handlers::admin_user_action_summary),
        )
        .route(
            "/v1/admin/audit/analytics",
            get(handlers::admin_user_action_analytics),
        )
        .route(
            "/v1/admin/ai/settings",
            get(handlers::get_admin_ai_settings).put(handlers::update_admin_ai_settings),
        )
        .route(
            "/v1/admin/telegram/settings",
            get(handlers::get_admin_telegram_settings)
                .put(handlers::update_admin_telegram_settings),
        )
        .route(
            "/v1/admin/database/tables",
            get(crate::admin_database::admin_database_tables),
        )
        .route(
            "/v1/admin/database/tables/:schema/:table/rows",
            get(crate::admin_database::admin_database_rows)
                .post(crate::admin_database::admin_database_create_row)
                .patch(crate::admin_database::admin_database_update_cell)
                .delete(crate::admin_database::admin_database_delete_row),
        )
        .route(
            "/v1/admin/settings",
            get(handlers::admin_list_global_settings),
        )
        .route(
            "/v1/admin/resources",
            get(crate::admin_resources::admin_resource_snapshot),
        )
        .route(
            "/v1/admin/observability/logs",
            get(crate::admin_observability::admin_server_logs),
        )
        .route(
            "/v1/admin/observability/sql",
            get(crate::admin_observability::admin_sql_queries),
        )
        .route(
            "/v1/admin/terminal/ws",
            get(crate::admin_terminal::admin_terminal_ws),
        )
        .route(
            "/v1/admin/settings/:key",
            patch(handlers::admin_update_global_setting)
                .delete(handlers::admin_reset_global_setting),
        )
}

fn profile_routes() -> Router<AppState> {
    Router::new().route(
        "/v1/profile",
        get(handlers::get_profile).patch(handlers::update_profile),
    )
}

fn notification_routes() -> Router<AppState> {
    Router::new()
        .route("/v1/notifications", get(handlers::list_notifications))
        .route(
            "/v1/notifications/settings",
            get(handlers::get_notification_settings).put(handlers::update_notification_settings),
        )
        .route(
            "/v1/notifications/read-all",
            post(handlers::mark_all_notifications_read),
        )
        .route(
            "/v1/notifications/:id/read",
            post(handlers::mark_notification_read),
        )
        .route(
            "/v1/notifications/test-telegram",
            post(handlers::send_test_telegram_notification),
        )
        .route(
            "/v1/telegram/settings",
            get(handlers::get_telegram_settings).put(handlers::update_telegram_settings),
        )
        .route(
            "/v1/telegram/setup",
            get(handlers::get_telegram_setup_status).post(handlers::check_telegram_setup),
        )
        .route(
            "/v1/telegram/bot-link",
            get(handlers::get_telegram_bot_link).post(handlers::complete_telegram_bot_link),
        )
        .route(
            "/v1/telegram/bot-link/refresh",
            post(handlers::refresh_telegram_bot_link),
        )
        .route(
            "/v1/telegram/control/ai/preview",
            post(handlers::preview_telegram_control_ai),
        )
        .route(
            "/v1/telegram/control/ai/runs",
            get(handlers::list_telegram_control_ai_runs),
        )
        .route(
            "/v1/telegram/control/settings",
            get(handlers::get_telegram_control_settings)
                .put(handlers::update_telegram_control_settings),
        )
        .route(
            "/v1/telegram/control/context/clear",
            post(handlers::clear_telegram_control_context),
        )
        .route(
            "/v1/telegram/control/inbound/preview",
            post(handlers::preview_telegram_control_inbound),
        )
        .route(
            "/v1/telegram/control/inbound/events",
            get(handlers::list_telegram_control_inbound_events),
        )
        .route(
            "/v1/telegram/control/inbound/events/:id",
            get(handlers::get_telegram_control_inbound_event),
        )
        .route(
            "/v1/telegram/control/webhook",
            post(handlers::telegram_control_webhook),
        )
        .route(
            "/v1/telegram/message-templates",
            get(handlers::list_telegram_message_templates)
                .post(handlers::create_telegram_message_template),
        )
        .route(
            "/v1/telegram/message-templates/preview",
            post(handlers::preview_telegram_message_template),
        )
        .route(
            "/v1/telegram/message-templates/test-send",
            post(handlers::send_telegram_message_template_test),
        )
        .route(
            "/v1/telegram/message-templates/:id",
            patch(handlers::update_telegram_message_template)
                .delete(handlers::delete_telegram_message_template),
        )
        .route(
            "/v1/telegram/signals/preview",
            post(handlers::preview_telegram_signal_card),
        )
        .route(
            "/v1/telegram/signals/send",
            post(handlers::send_telegram_signal_card),
        )
        .route(
            "/v1/telegram/signals/lifecycle",
            post(handlers::update_telegram_signal_lifecycle),
        )
}

fn delivery_routes() -> Router<AppState> {
    Router::new()
        .route(
            "/v1/delivery/destinations",
            get(handlers::list_delivery_destinations).post(handlers::create_delivery_destination),
        )
        .route(
            "/v1/delivery/destinations/:id",
            patch(handlers::update_delivery_destination)
                .delete(handlers::delete_delivery_destination),
        )
        .route(
            "/v1/delivery/routes",
            get(handlers::list_delivery_routes).post(handlers::create_delivery_route),
        )
        .route(
            "/v1/delivery/routes/preview",
            post(handlers::preview_delivery_route),
        )
        .route(
            "/v1/delivery/routes/:id",
            patch(handlers::update_delivery_route).delete(handlers::delete_delivery_route),
        )
        .route(
            "/v1/delivery/retries/process",
            post(handlers::process_due_delivery_retries),
        )
        .route("/v1/delivery/events", get(handlers::list_delivery_events))
        .route("/v1/delivery/events/:id", get(handlers::get_delivery_event))
        .route(
            "/v1/delivery/events/:id/retry",
            post(handlers::retry_delivery_event_now),
        )
        .route(
            "/v1/delivery/events/:id/cancel-retry",
            post(handlers::cancel_delivery_retry),
        )
}

fn ops_routes() -> Router<AppState> {
    Router::new()
        .route("/v1/ops/capabilities", get(handlers::ops_capabilities))
        .route("/v1/ops/execute", post(handlers::ops_execute))
}

fn control_routes() -> Router<AppState> {
    Router::new()
        .route(
            "/v1/control/autopilot/dry-run",
            get(handlers::autopilot_dry_run_status),
        )
        .route(
            "/v1/control/autopilot/dry-run/scan",
            post(handlers::autopilot_dry_run_scan),
        )
        .route("/v1/control/strategy-scout", get(handlers::strategy_scout))
        .route(
            "/v1/control/strategies/status",
            post(handlers::strategy_control_status_batch),
        )
        .route(
            "/v1/control/strategies/:script_id/status",
            get(handlers::strategy_control_status),
        )
        .route(
            "/v1/control/strategies/:script_id/certification",
            get(handlers::strategy_certification_status)
                .post(handlers::start_strategy_certification),
        )
        .route(
            "/v1/control/strategies/:script_id/passport-artifacts",
            get(handlers::list_strategy_passport_artifacts),
        )
        .route(
            "/v1/control/strategies/:script_id/passport-artifacts/:artifact_id",
            get(handlers::strategy_passport_artifact_detail),
        )
        .route(
            "/v1/control/strategies/:script_id/actions",
            post(handlers::strategy_control_action),
        )
}

fn backtest_and_realtime_routes() -> Router<AppState> {
    Router::new()
        .route("/v1/compile", post(handlers::compile_handler))
        .route("/v1/backtest", post(handlers::backtest))
        .route("/v1/backtest/cancel", post(handlers::cancel_backtest))
        .route("/v1/realtime/start", post(handlers::realtime_start))
        .route("/v1/realtime/update", post(handlers::realtime_update))
        .route("/v1/realtime/tick", post(handlers::realtime_tick))
        .route(
            "/v1/realtime/stream/:session_id",
            get(handlers::realtime_stream),
        )
        .route("/v1/realtime/history", post(handlers::realtime_history))
        .route("/v1/realtime/stop", post(handlers::realtime_stop))
        .route("/v1/ws", get(handlers::ws_gateway))
        .route("/v1/engine/compat", post(handlers::engine_compat))
}

fn market_data_routes() -> Router<AppState> {
    Router::new()
        .route("/v1/symbols", get(handlers::get_symbols))
        .route(
            "/v1/symbols/market-stats",
            get(handlers::get_symbol_market_stats),
        )
        .route("/v1/timeframes", get(handlers::get_timeframes))
        .route("/v1/data/:symbol/:timeframe", get(handlers::get_data))
        .route("/v1/market/ticks/:symbol", get(handlers::get_market_ticks))
        .route("/v1/render/chart", post(handlers::render_chart))
}

fn paper_routes() -> Router<AppState> {
    Router::new()
        .route("/v1/paper/accounts", post(handlers::paper_upsert_account))
        .route(
            "/v1/paper/accounts/:account_id",
            get(handlers::paper_get_account).patch(handlers::paper_set_account_mode),
        )
        .route("/v1/paper/funding", post(handlers::paper_apply_funding))
        .route(
            "/v1/paper/symbol-execution-rules",
            post(handlers::paper_set_symbol_execution_rules),
        )
        .route(
            "/v1/paper/symbol-rules/binance",
            post(handlers::paper_sync_binance_symbol_rules),
        )
        .route(
            "/v1/paper/snapshot/:account_id",
            get(handlers::paper_snapshot),
        )
        .route(
            "/v1/paper/orders",
            post(handlers::paper_submit_order).get(handlers::paper_list_orders),
        )
        .route(
            "/v1/paper/orders/:order_id/cancel",
            post(handlers::paper_cancel_order),
        )
        .route(
            "/v1/paper/orders/:order_id",
            patch(handlers::paper_replace_order),
        )
        .route("/v1/paper/positions", get(handlers::paper_list_positions))
        .route("/v1/paper/fills", get(handlers::paper_list_fills))
        .route("/v1/paper/metrics", get(handlers::paper_metrics))
        .route("/v1/paper/market/bar", post(handlers::paper_process_bar))
        .route("/v1/paper/market/tick", post(handlers::paper_process_tick))
        .route(
            "/v1/paper/market/stream",
            get(handlers::paper_list_market_stream).post(handlers::paper_process_stream_event),
        )
        .route(
            "/v1/paper/market/replay",
            post(handlers::paper_replay_market_stream),
        )
        .route(
            "/v1/paper/market/gaps",
            get(handlers::paper_list_market_gaps),
        )
}

fn bot_routes() -> Router<AppState> {
    Router::new()
        .route(
            "/v1/bots",
            post(handlers::create_bot).get(handlers::list_bots),
        )
        .route("/v1/bots/:id", delete(handlers::delete_bot))
        .route("/v1/bots/:id/start", post(handlers::start_bot))
        .route("/v1/bots/:id/stop", post(handlers::stop_bot))
        .route("/v1/bots/:id/orders", get(handlers::list_bot_orders))
        .route("/v1/bots/:id/logs", get(handlers::list_bot_logs))
        .route(
            "/v1/bots/:id/orders/:order_id/cancel",
            post(handlers::cancel_bot_order),
        )
        .route(
            "/v1/bots/:id/orders/:order_id",
            patch(handlers::modify_bot_order),
        )
        .route("/v1/bots/:id/fills", get(handlers::list_bot_fills))
        .route(
            "/v1/bots/:id/positions/close",
            post(handlers::close_bot_position),
        )
}

fn script_routes() -> Router<AppState> {
    Router::new()
        .route(
            "/v1/scripts",
            get(handlers::list_scripts).post(handlers::save_script),
        )
        .route(
            "/v1/scripts/:id",
            get(handlers::get_script).delete(handlers::delete_script),
        )
        .route(
            "/v1/scripts/:id/import",
            post(handlers::import_library_script),
        )
        .route(
            "/v1/scripts/:id/compile",
            get(handlers::get_script_compile_status).post(handlers::queue_script_compile),
        )
        .route(
            "/v1/scripts/:id/artifacts/:artifact_id",
            get(handlers::download_script_artifact),
        )
}

fn tradingview_routes() -> Router<AppState> {
    Router::new()
        .route("/v1/tradingview/search", post(handlers::tradingview_search))
        .route("/v1/tradingview/import", post(handlers::tradingview_import))
        .route(
            "/v1/tradingview/collector-service/status",
            get(handlers::tradingview_collector_service_status),
        )
        .route(
            "/v1/tradingview/collector-service/start",
            post(handlers::tradingview_collector_service_start),
        )
        .route(
            "/v1/tradingview/collector-service/stop",
            post(handlers::tradingview_collector_service_stop),
        )
        .route(
            "/v1/tradingview/collector/status",
            get(handlers::tradingview_collector_status),
        )
        .route(
            "/v1/tradingview/collector/start",
            post(handlers::tradingview_collector_start),
        )
        .route(
            "/v1/tradingview/collector/stop",
            post(handlers::tradingview_collector_stop),
        )
        .route(
            "/v1/tradingview/run/status",
            get(handlers::tradingview_run_status),
        )
        .route(
            "/v1/tradingview/run/start",
            post(handlers::tradingview_run_start),
        )
        .route(
            "/v1/tradingview/run/stop",
            post(handlers::tradingview_run_stop),
        )
        .route(
            "/v1/tradingview/run/artifacts/:kind",
            get(handlers::download_tradingview_run_artifact),
        )
        .route(
            "/v1/tradingview/imports",
            get(handlers::list_tradingview_imports),
        )
        .route(
            "/v1/tradingview/imports/updates",
            get(handlers::list_tradingview_import_updates),
        )
        .route(
            "/v1/tradingview/ignored",
            get(handlers::list_tradingview_ignored_attempts),
        )
        .route(
            "/v1/tradingview/imports/recheck",
            post(handlers::recheck_tradingview_imports),
        )
        .route(
            "/v1/tradingview/imports/:script_id/comments",
            get(handlers::list_tradingview_import_comments),
        )
        .route(
            "/v1/tradingview/imports/:script_id/artifacts/:kind",
            get(handlers::download_tradingview_import_artifact),
        )
        .route(
            "/v1/tradingview/preview",
            get(handlers::tradingview_preview),
        )
}

fn optimizer_routes() -> Router<AppState> {
    Router::new()
        .route("/v1/optimizer/run", post(handlers::optimizer_run))
        .route(
            "/v1/optimizer/presets",
            get(handlers::optimizer_list_presets).post(handlers::optimizer_create_preset),
        )
        .route(
            "/v1/optimizer/presets/:id",
            patch(handlers::optimizer_update_preset).delete(handlers::optimizer_delete_preset),
        )
        .route(
            "/v1/optimizer/schedules",
            get(handlers::optimizer_list_schedules).post(handlers::optimizer_create_schedule),
        )
        .route(
            "/v1/optimizer/schedules/:id",
            patch(handlers::optimizer_update_schedule).delete(handlers::optimizer_delete_schedule),
        )
        .route(
            "/v1/optimizer/schedules/:id/run",
            post(handlers::optimizer_run_schedule_now),
        )
        .route(
            "/v1/optimizer/health/snapshots",
            get(handlers::optimizer_health_snapshots),
        )
        .route(
            "/v1/optimizer/health/policies",
            get(handlers::optimizer_health_policies).post(handlers::optimizer_health_policy_upsert),
        )
        .route("/v1/optimizer/runs", get(handlers::optimizer_list))
        .route(
            "/v1/optimizer/runs/:id",
            get(handlers::optimizer_get).delete(handlers::optimizer_delete),
        )
        .route(
            "/v1/optimizer/runs/:id/repeat",
            post(handlers::optimizer_repeat),
        )
        .route(
            "/v1/optimizer/runs/:id/cancel",
            post(handlers::optimizer_cancel),
        )
}

fn ai_routes() -> Router<AppState> {
    Router::new()
        .route(
            "/v1/ai/settings",
            get(handlers::get_ai_settings).put(handlers::update_ai_settings),
        )
        .route("/v1/ai/models", get(handlers::list_ai_models))
        .route(
            "/v1/ai/conversations",
            get(handlers::list_conversations).post(handlers::create_conversation),
        )
        .route(
            "/v1/ai/conversations/:id",
            patch(handlers::update_conversation).delete(handlers::delete_conversation),
        )
        .route(
            "/v1/ai/conversations/:id/messages",
            get(handlers::list_messages).post(handlers::add_message),
        )
        .route("/v1/ai/chat", post(handlers::ai_chat))
}

fn speech_routes() -> Router<AppState> {
    Router::new().route("/v1/speech/transcribe", post(handlers::transcribe_speech))
}

fn sandbox_routes() -> Router<AppState> {
    Router::new()
        .route("/v1/sandbox/run-python", post(handlers::run_python))
        .route("/v1/sandbox/web-fetch", post(handlers::web_fetch))
        .route("/v1/sandbox/web-search", post(handlers::web_search))
}
