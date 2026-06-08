use chrono::{DateTime, Utc};
use serde_json::{json, Value};
use uuid::Uuid;

use crate::data::normalize_binance_symbol;
use crate::data::BarData;
use crate::delivery::DeliveryPhoto;
use crate::error::ApiError;
use crate::handlers::{
    backtest_cache_key, build_run_hash, cache_backtest_response, execute_backtest_response,
    BacktestExecutionOptions, BacktestOutputOptions, BacktestRequest, BacktestResponse,
    TradeResponse,
};
use crate::services::chart_snapshots;
use crate::services::compile::{compile_script, CompileRequest};
use crate::services::ops::{self as ops_service, OpsExecuteRequest};
use crate::services::query::{has_trimmed_value, optional_trimmed, optional_trimmed_owned};
use crate::services::telegram_control::ui_preferences::{
    load_ui_preferences, ui_preferences_payload, TelegramChartTheme,
};
use crate::state::AppState;

use super::buttons::response_buttons;
use super::formatting::{attach_telegram_ui, TELEGRAM_UI_KEY};
use super::helpers::{command_request_id, is_uuid, str_value};
use super::market_preferences::apply_chart_preferences_from_storage;
use super::renderers::render_strategy_chart_result;
use super::strategy_views::load_strategy_backtest_settings_patch;
use super::types::TelegramControlCommandPreview;

pub(super) const CHART_BAR_LIMIT: u32 = 500;
const DEFAULT_CHART_SYMBOLS: &[&str] = &[
    "BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT", "DOGEUSDT",
];
const DEFAULT_CHART_TIMEFRAMES: &[&str] = &["5m", "15m", "1h", "4h", "1d", "1w"];
const CHART_THEME_PREVIEW_TTL_SECS: u64 = 24 * 60 * 60;
const CHART_THEME_PREVIEW_CACHE_VERSION: &str = "v2";
const CHART_THEME_SETTINGS_PREVIEW_CACHE_VERSION: &str = "v1";

pub(in crate::services::telegram_control_commands) async fn execute_strategy_chart_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message_id: i64,
    script_id: Option<String>,
    symbol: Option<String>,
    timeframe: Option<String>,
    input_overrides: Option<Value>,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let Some(script_id) = script_id.filter(|value| is_uuid(value)) else {
        return Ok(static_chart_command(
            "missing_params",
            json!({}),
            "Command 'chart' needs a strategy script_id. Use: /chart <script_id> [symbol] [timeframe]",
        ));
    };

    let mut ops = ops_service::execute(
        state,
        user_id,
        OpsExecuteRequest {
            capability_id: "strategy.status".to_string(),
            surface: Some("telegram".to_string()),
            request_id: Some(command_request_id(update_id, message_id, "chart")),
            confirmation_token: None,
            confirmation_chat_id: None,
            params: json!({ "script_id": script_id.clone() }),
        },
    )
    .await?;

    let mut params = json!({ "script_id": script_id.clone() });
    if let Some(input_overrides) = input_overrides.filter(|value| !value.is_null()) {
        params["input_overrides"] = input_overrides;
    }
    apply_chart_preferences_from_storage(state, user_id, chat_id, &mut params).await?;
    let preferences = load_ui_preferences(state, user_id, chat_id).await?;
    let chart_theme = preferences.chart_theme;
    let telegram_ui = ui_preferences_payload(&preferences);
    attach_telegram_ui(&mut ops.result, telegram_ui.clone());
    params[TELEGRAM_UI_KEY] = telegram_ui.clone();
    params["chart_theme"] = json!(chart_theme.as_str());

    let selected = resolve_strategy_chart_market(
        &ops.result,
        symbol,
        timeframe,
        preferred_market_values(&params, "market_symbols"),
        preferred_market_values(&params, "market_timeframes"),
    );
    params["script_id"] = Value::String(selected.script_id.clone());
    if let Some(symbol) = selected.symbol.as_deref() {
        params["symbol"] = Value::String(symbol.to_string());
    }
    if let Some(timeframe) = selected.timeframe.as_deref() {
        params["timeframe"] = Value::String(timeframe.to_string());
    }

    let mut range_label = None;
    let mut render_error = None;
    let mut backtest_summary = None;
    let mut current_market = None;
    let mut photo = None;
    if let (Some(symbol), Some(timeframe)) =
        (selected.symbol.as_deref(), selected.timeframe.as_deref())
    {
        current_market = current_market_snapshot(state, symbol).await;
        let strategy_settings =
            load_strategy_backtest_settings_patch(state, user_id, chat_id, &selected.script_id)
                .await?;
        if let Some(settings) = strategy_settings.as_ref() {
            params["strategy_settings"] = serde_json::to_value(settings)
                .map_err(|error| ApiError::internal(error.to_string()))?;
        }
        match state
            .data_provider()
            .get_ohlcv(symbol, timeframe, None, None, Some(CHART_BAR_LIMIT))
            .await
        {
            Ok(bars) if !bars.is_empty() => {
                range_label = chart_range_label(&bars);
                match render_strategy_visual_chart(
                    state,
                    user_id,
                    &selected.script_id,
                    symbol,
                    timeframe,
                    &bars,
                    &ops.result,
                    params.get("input_overrides").cloned(),
                    strategy_settings,
                    None,
                    chart_theme,
                )
                .await
                {
                    Ok(rendered) => {
                        backtest_summary = rendered.backtest_summary;
                        if let Some(summary) = backtest_summary.as_mut() {
                            summary[TELEGRAM_UI_KEY] = telegram_ui.clone();
                        }
                        let bytes_base64 = rendered.bytes_base64;
                        cache_chart_theme_preview(
                            state,
                            user_id,
                            chat_id,
                            chart_theme,
                            &bytes_base64,
                        )
                        .await;
                        photo = Some(DeliveryPhoto {
                            bytes_base64,
                            filename: format!(
                                "stratix-chart-{}-{}.png",
                                symbol.to_ascii_lowercase(),
                                timeframe.to_ascii_lowercase()
                            ),
                        });
                    }
                    Err(error) => {
                        let strategy_error = error.message;
                        match chart_snapshots::render_market_chart_base64_with_theme(
                            symbol,
                            timeframe,
                            &bars,
                            chart_theme.render_theme_id(),
                        )
                        .await
                        {
                            Ok(bytes_base64) => {
                                cache_chart_theme_preview(
                                    state,
                                    user_id,
                                    chat_id,
                                    chart_theme,
                                    &bytes_base64,
                                )
                                .await;
                                render_error = Some(format!(
                                    "Strategy visuals are unavailable: {strategy_error}"
                                ));
                                photo = Some(DeliveryPhoto {
                                    bytes_base64,
                                    filename: format!(
                                        "stratix-chart-{}-{}.png",
                                        symbol.to_ascii_lowercase(),
                                        timeframe.to_ascii_lowercase()
                                    ),
                                });
                            }
                            Err(error) => {
                                render_error = Some(format!(
                                    "Strategy visuals are unavailable: {strategy_error}. Market fallback failed: {}",
                                    error.message
                                ));
                            }
                        }
                    }
                }
            }
            Ok(_) => {
                render_error = Some("No OHLCV bars were returned for this market.".to_string());
            }
            Err(error) => {
                render_error = Some(error.to_string());
            }
        }
    }

    let reply_text = render_strategy_chart_result(
        &ops,
        selected.symbol.as_deref(),
        selected.timeframe.as_deref(),
        range_label.as_deref(),
        backtest_summary.as_ref(),
        current_market.as_ref(),
        render_error.as_deref(),
    );
    if let Some(summary) = backtest_summary.clone() {
        params["backtest_summary"] = summary;
    }
    if let Some(market) = current_market {
        params["current_market"] = market;
    }
    let buttons = response_buttons("chart", &params, &ops);
    Ok(TelegramControlCommandPreview {
        command: "chart".to_string(),
        status: ops.status.clone(),
        capability_id: Some("strategy.status".to_string()),
        params,
        reply_text,
        buttons,
        photo,
        ops: Some(ops),
    })
}

pub(super) async fn current_market_snapshot(state: &AppState, symbol: &str) -> Option<Value> {
    let normalized = normalize_binance_symbol(symbol);
    let stat = state
        .data_provider()
        .get_symbol_market_stats()
        .await
        .ok()?
        .into_iter()
        .find(|stat| normalize_binance_symbol(&stat.symbol) == normalized)?;
    Some(json!({
        "symbol": stat.symbol,
        "price": stat.last_price,
        "bid": stat.bid_price,
        "ask": stat.ask_price,
        "spread_percent": stat.spread_percent,
        "change_percent_24h": stat.price_change_percent,
        "high_24h": stat.high_price,
        "low_24h": stat.low_price,
        "quote_volume_24h": stat.quote_volume,
        "volatility_percent_24h": stat.volatility_percent,
    }))
}

pub(super) async fn cache_chart_theme_preview(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    theme: TelegramChartTheme,
    bytes_base64: &str,
) {
    if bytes_base64.trim().is_empty() {
        return;
    }
    state
        .cache()
        .set_json(
            &chart_theme_preview_cache_key(Some((user_id, chat_id)), theme),
            &bytes_base64.to_string(),
            CHART_THEME_PREVIEW_TTL_SECS,
        )
        .await;
    state
        .cache()
        .set_json(
            &chart_theme_preview_cache_key(None, theme),
            &bytes_base64.to_string(),
            CHART_THEME_PREVIEW_TTL_SECS,
        )
        .await;
}

pub(super) async fn cached_chart_theme_preview_photo(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    theme: TelegramChartTheme,
) -> Option<DeliveryPhoto> {
    let bytes_base64 = if let Some(bytes_base64) = state
        .cache()
        .get_json::<String>(
            &chart_theme_preview_cache_key(Some((user_id, chat_id)), theme),
            CHART_THEME_PREVIEW_TTL_SECS,
        )
        .await
    {
        bytes_base64
    } else {
        state
            .cache()
            .get_json::<String>(
                &chart_theme_preview_cache_key(None, theme),
                CHART_THEME_PREVIEW_TTL_SECS,
            )
            .await?
    };
    Some(DeliveryPhoto {
        bytes_base64,
        filename: format!("stratix-chart-theme-{}.png", theme.as_str()),
    })
}

pub(super) async fn chart_theme_settings_preview_photo(
    state: &AppState,
    _user_id: Uuid,
    _chat_id: &str,
    selected_theme: TelegramChartTheme,
) -> Option<DeliveryPhoto> {
    let cache_key = chart_theme_settings_preview_cache_key(selected_theme);
    if let Some(bytes_base64) = state
        .cache()
        .get_json::<String>(&cache_key, CHART_THEME_PREVIEW_TTL_SECS)
        .await
        .and_then(|value| optional_trimmed_owned(Some(&value)))
    {
        return Some(DeliveryPhoto {
            bytes_base64,
            filename: format!("stratix-chart-theme-{}.png", selected_theme.as_str()),
        });
    }

    let bytes_base64 =
        match chart_snapshots::render_chart_theme_preview_base64(selected_theme.render_theme_id())
            .await
        {
            Ok(bytes_base64) => match optional_trimmed_owned(Some(&bytes_base64)) {
                Some(bytes_base64) => bytes_base64,
                None => {
                    tracing::warn!("Chart theme preview renderer returned an empty image");
                    return None;
                }
            },
            Err(error) => {
                tracing::warn!(?error, "Failed to render chart theme settings preview");
                return None;
            }
        };
    state
        .cache()
        .set_json(&cache_key, &bytes_base64, CHART_THEME_PREVIEW_TTL_SECS)
        .await;
    Some(DeliveryPhoto {
        bytes_base64,
        filename: format!("stratix-chart-theme-{}.png", selected_theme.as_str()),
    })
}

pub(crate) fn warm_chart_theme_preview_cache(state: AppState) {
    tokio::spawn(async move {
        for theme in [TelegramChartTheme::Dark, TelegramChartTheme::Light] {
            let cache_key = chart_theme_settings_preview_cache_key(theme);
            if state
                .cache()
                .get_json::<String>(&cache_key, CHART_THEME_PREVIEW_TTL_SECS)
                .await
                .is_some_and(|value| has_trimmed_value(Some(&value)))
            {
                continue;
            }
            match chart_snapshots::render_chart_theme_preview_base64(theme.render_theme_id()).await
            {
                Ok(bytes_base64) if has_trimmed_value(Some(&bytes_base64)) => {
                    state
                        .cache()
                        .set_json(&cache_key, &bytes_base64, CHART_THEME_PREVIEW_TTL_SECS)
                        .await;
                }
                Ok(_) => {
                    tracing::warn!(
                        theme = theme.as_str(),
                        "Chart theme preview renderer returned an empty image"
                    );
                }
                Err(error) => {
                    tracing::warn!(
                        ?error,
                        theme = theme.as_str(),
                        "Failed to warm chart theme preview cache"
                    );
                }
            }
        }
    });
}

fn chart_theme_settings_preview_cache_key(theme: TelegramChartTheme) -> String {
    format!(
        "telegram_control:chart_theme_settings_preview:{CHART_THEME_SETTINGS_PREVIEW_CACHE_VERSION}:{}",
        theme.as_str()
    )
}

fn chart_theme_preview_cache_key(
    target: Option<(Uuid, &str)>,
    theme: TelegramChartTheme,
) -> String {
    match target {
        Some((user_id, chat_id)) => {
            format!(
                "telegram_control:chart_theme_preview:{CHART_THEME_PREVIEW_CACHE_VERSION}:{user_id}:{chat_id}:{}",
                theme.as_str()
            )
        }
        None => format!(
            "telegram_control:chart_theme_preview:{CHART_THEME_PREVIEW_CACHE_VERSION}:global:{}",
            theme.as_str()
        ),
    }
}

pub(super) async fn render_strategy_visual_chart(
    state: &AppState,
    user_id: Uuid,
    script_id: &str,
    symbol: &str,
    timeframe: &str,
    bars: &[pine_runtime::interpreter::Bar],
    status: &Value,
    input_overrides: Option<Value>,
    strategy_settings: Option<crate::handlers::StrategySettingsPatch>,
    bot_overlays: Option<Value>,
    chart_theme: TelegramChartTheme,
) -> Result<StrategyChartRender, ApiError> {
    let script_uuid = Uuid::parse_str(script_id)
        .map_err(|error| ApiError::invalid_request(format!("Invalid script_id: {error}")))?;
    let script = state
        .script_repo()
        .get(script_uuid)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .ok_or_else(|| ApiError::not_found("Strategy script not found"))?;
    if script.script.owner_id != user_id {
        return Err(ApiError::not_found("Strategy script not found"));
    }

    let compiled = compile_script(
        state,
        CompileRequest {
            code: script.code.clone(),
            pine_version: None,
            compiler_flags: None,
            library_paths: None,
            source_path: Some(format!("telegram-control:{}", script.script.id)),
        },
    )
    .await?;
    let ir_id = compiled.response.ir_id.clone();
    let script_metadata = serde_json::to_value(&compiled.response.script_metadata)
        .map_err(|error| ApiError::internal(error.to_string()))?;
    let mut program = state
        .get_ir(&ir_id)
        .await
        .ok_or_else(|| ApiError::internal(format!("IR with id {ir_id} not found after compile")))?;
    let req = BacktestRequest {
        client_run_id: Some(format!("telegram-chart-{script_id}-{symbol}-{timeframe}")),
        ir_id,
        symbol: symbol.to_string(),
        timeframe: timeframe.to_string(),
        range: None,
        bars: Some(bars.iter().map(BarData::from).collect()),
        bar_index_offset: None,
        engine: Some("cpu".to_string()),
        inputs: input_overrides.or_else(|| strategy_best_inputs(status)),
        strategy_settings,
        execution_model: None,
        realtime: false,
        external_data: Some(true),
        external_bars: None,
        output: Some(BacktestOutputOptions {
            include_alerts: false,
            include_logs: false,
            include_visuals: true,
        }),
    };
    req.apply_strategy_settings_patch(&mut program);
    let run_hash = build_run_hash(&req, &program, "cpu");
    let backtest = if let Some(backtest) = load_cached_backtest(state, &run_hash).await {
        backtest
    } else {
        let execution_options = BacktestExecutionOptions::new(
            req.output_selection(),
            Uuid::new_v4().to_string(),
            run_hash,
        );
        let backtest = execute_backtest_response(state, &req, program, execution_options).await?;
        cache_backtest_response(state.clone(), backtest.run_hash.clone(), backtest.clone());
        backtest
    };
    let backtest_summary = chart_backtest_summary(&backtest);
    let mut result =
        serde_json::to_value(backtest).map_err(|error| ApiError::internal(error.to_string()))?;
    if let Some(boundary_time) = bot_overlays
        .as_ref()
        .and_then(|overlays| overlays.get("bot_session_divider_time"))
        .and_then(Value::as_i64)
    {
        filter_backtest_trades_before_boundary(&mut result, boundary_time);
    }
    let bytes_base64 = match bot_overlays {
        Some(overlays) => {
            chart_snapshots::render_strategy_bot_chart_base64_with_theme(
                symbol,
                timeframe,
                bars,
                result.clone(),
                script_metadata.clone(),
                overlays,
                chart_theme.render_theme_id(),
            )
            .await?
        }
        None => {
            chart_snapshots::render_strategy_chart_base64_with_theme(
                symbol,
                timeframe,
                bars,
                result.clone(),
                script_metadata.clone(),
                chart_theme.render_theme_id(),
            )
            .await?
        }
    };
    Ok(StrategyChartRender {
        bytes_base64,
        backtest_summary,
        result,
        script_metadata,
    })
}

async fn load_cached_backtest(state: &AppState, run_hash: &str) -> Option<BacktestResponse> {
    let ttl = state.cache_config().backtest_ttl_secs;
    if ttl == 0 {
        return None;
    }
    state
        .cache()
        .get_json::<BacktestResponse>(&backtest_cache_key(run_hash), ttl)
        .await
}

fn filter_backtest_trades_before_boundary(result: &mut Value, boundary_time: i64) {
    let Some(trades) = result.get_mut("trades").and_then(Value::as_array_mut) else {
        return;
    };
    trades.retain(|trade| {
        let entry_time = trade
            .get("entryTime")
            .or_else(|| trade.get("entry_time"))
            .and_then(Value::as_i64);
        let exit_time = trade
            .get("exitTime")
            .or_else(|| trade.get("exit_time"))
            .and_then(Value::as_i64);
        entry_time
            .into_iter()
            .chain(exit_time)
            .max()
            .is_none_or(|latest_trade_time| latest_trade_time < boundary_time)
    });
}

#[derive(Debug)]
pub(super) struct StrategyChartRender {
    pub(super) bytes_base64: String,
    pub(super) backtest_summary: Option<Value>,
    pub(super) result: Value,
    pub(super) script_metadata: Value,
}

fn chart_backtest_summary(backtest: &BacktestResponse) -> Option<Value> {
    let metrics = backtest.metrics.as_ref()?;
    let trade_stats = chart_trade_stats(backtest);
    Some(json!({
        "net_profit": finite_metric_value(metrics.net_profit),
        "net_profit_percent": finite_metric_value(metrics.net_profit_percent),
        "total_trades": metrics.total_trades,
        "win_rate": finite_metric_value(metrics.win_rate),
        "profit_factor": finite_metric_value(metrics.profit_factor),
        "max_drawdown": finite_metric_value(metrics.max_drawdown),
        "max_drawdown_percent": finite_metric_value(metrics.max_drawdown_percent),
        "sharpe_ratio": finite_metric_value(metrics.sharpe_ratio),
        "winning_trades": metrics.winning_trades,
        "losing_trades": metrics.losing_trades,
        "open_trades": backtest.open_trades.len(),
        "gross_profit": finite_metric_value(metrics.gross_profit),
        "gross_loss": finite_metric_value(metrics.gross_loss),
        "commission_paid": finite_metric_value(trade_stats.commission_paid),
        "avg_trade": finite_metric_value(trade_stats.avg_trade),
        "avg_winning_trade": finite_metric_value(trade_stats.avg_winning_trade),
        "avg_losing_trade": finite_metric_value(trade_stats.avg_losing_trade),
        "avg_win_loss_ratio": finite_metric_value(trade_stats.avg_win_loss_ratio),
        "recovery_factor": finite_metric_value(trade_stats.recovery_factor),
        "avg_bars_in_trade": finite_metric_value(trade_stats.avg_bars_in_trade),
        "largest_winning_trade": finite_metric_value(trade_stats.largest_winning_trade),
        "largest_losing_trade": finite_metric_value(trade_stats.largest_losing_trade),
        "largest_trade_runup_percent": finite_metric_value(trade_stats.largest_trade_runup_percent),
        "largest_trade_drawdown_percent": finite_metric_value(trade_stats.largest_trade_drawdown_percent),
        "trades": backtest.trades.iter().rev().map(trade_summary_value).collect::<Vec<_>>(),
    }))
}

fn trade_summary_value(trade: &TradeResponse) -> Value {
    json!({
        "direction": trade.direction,
        "entry_price": finite_metric_value(trade.entry_price),
        "exit_price": finite_metric_value(trade.exit_price),
        "pnl": finite_metric_value(trade.pnl),
        "commission": finite_metric_value(trade.commission),
        "max_drawdown_percent": finite_metric_value(trade.max_drawdown_percent),
        "max_runup_percent": finite_metric_value(trade.max_runup_percent),
        "bars": trade.exit_bar.saturating_sub(trade.entry_bar),
        "entry_time": trade.entry_time,
        "exit_time": trade.exit_time,
        "entry_time_label": timestamp_label(trade.entry_time),
        "exit_time_label": timestamp_label(trade.exit_time),
        "entry_id": trade.entry_id,
        "exit_id": trade.exit_id,
        "entry_comment": trade.entry_comment,
        "exit_comment": trade.exit_comment,
    })
}

#[derive(Debug, Default)]
struct ChartTradeStats {
    commission_paid: f64,
    avg_trade: f64,
    avg_winning_trade: f64,
    avg_losing_trade: f64,
    avg_win_loss_ratio: f64,
    recovery_factor: f64,
    avg_bars_in_trade: f64,
    largest_winning_trade: f64,
    largest_losing_trade: f64,
    largest_trade_runup_percent: f64,
    largest_trade_drawdown_percent: f64,
}

fn chart_trade_stats(backtest: &BacktestResponse) -> ChartTradeStats {
    let max_drawdown = backtest
        .metrics
        .as_ref()
        .map(|metrics| metrics.max_drawdown)
        .unwrap_or(f64::NAN);
    let mut total = 0.0;
    let mut commission_paid = 0.0;
    let mut bars_in_trades = Vec::new();
    let mut wins = Vec::new();
    let mut losses = Vec::new();
    let mut runups = Vec::new();
    let mut drawdowns = Vec::new();
    for trade in &backtest.trades {
        total += trade.pnl;
        commission_paid += trade.commission;
        bars_in_trades.push(trade.exit_bar.saturating_sub(trade.entry_bar) as f64);
        runups.push(trade.max_runup_percent);
        drawdowns.push(trade.max_drawdown_percent);
        if trade.pnl > 0.0 {
            wins.push(trade.pnl);
        } else if trade.pnl < 0.0 {
            losses.push(trade.pnl);
        }
    }
    let total_trades = backtest.trades.len() as f64;
    let avg_trade = if total_trades > 0.0 {
        total / total_trades
    } else {
        f64::NAN
    };
    let avg_winning_trade = average(&wins);
    let avg_losing_trade = average(&losses);
    let avg_win_loss_ratio =
        if avg_winning_trade.is_finite() && avg_losing_trade.is_finite() && avg_losing_trade != 0.0
        {
            avg_winning_trade / avg_losing_trade.abs()
        } else {
            f64::NAN
        };
    let recovery_factor = if max_drawdown.is_finite() && max_drawdown != 0.0 {
        total / max_drawdown.abs()
    } else {
        f64::NAN
    };
    ChartTradeStats {
        commission_paid,
        avg_trade,
        avg_winning_trade,
        avg_losing_trade,
        avg_win_loss_ratio,
        recovery_factor,
        avg_bars_in_trade: average(&bars_in_trades),
        largest_winning_trade: wins.into_iter().reduce(f64::max).unwrap_or(f64::NAN),
        largest_losing_trade: losses.into_iter().reduce(f64::min).unwrap_or(f64::NAN),
        largest_trade_runup_percent: runups.into_iter().reduce(f64::max).unwrap_or(f64::NAN),
        largest_trade_drawdown_percent: drawdowns.into_iter().reduce(f64::max).unwrap_or(f64::NAN),
    }
}

fn average(values: &[f64]) -> f64 {
    if values.is_empty() {
        return f64::NAN;
    }
    values.iter().sum::<f64>() / values.len() as f64
}

fn finite_metric_value(value: f64) -> Value {
    if value.is_finite() {
        json!(value)
    } else {
        Value::Null
    }
}

fn timestamp_label(timestamp_ms: i64) -> String {
    DateTime::<Utc>::from_timestamp_millis(timestamp_ms)
        .map(|value| value.format("%Y-%m-%d %H:%M").to_string())
        .unwrap_or_else(|| "-".to_string())
}

fn strategy_best_inputs(status: &Value) -> Option<Value> {
    let inputs = status
        .pointer("/opportunity_radar/best_opportunity/inputs")
        .and_then(Value::as_array)?;
    let mut map = serde_json::Map::new();
    for input in inputs {
        let Some(id) = input
            .get("id")
            .and_then(Value::as_str)
            .and_then(|value| optional_trimmed(Some(value)))
        else {
            continue;
        };
        let value = input.get("value").cloned().unwrap_or(Value::Null);
        if !value.is_null() {
            map.insert(id.to_string(), value);
        }
    }
    (!map.is_empty()).then(|| Value::Object(map))
}

pub(super) fn chart_range_label(bars: &[pine_runtime::interpreter::Bar]) -> Option<String> {
    let first = bars.first()?;
    let last = bars.last()?;
    let start = DateTime::<Utc>::from_timestamp_millis(first.time)?;
    let end_ms = last.close_time.unwrap_or(last.time);
    let end = DateTime::<Utc>::from_timestamp_millis(end_ms)?;
    let start_date = start.format("%Y-%m-%d").to_string();
    let end_date = end.format("%Y-%m-%d").to_string();
    if start_date == end_date {
        Some(format!(
            "{} {}-{} UTC",
            start_date,
            start.format("%H:%M"),
            end.format("%H:%M")
        ))
    } else {
        Some(format!(
            "{} - {} UTC",
            start.format("%Y-%m-%d %H:%M"),
            end.format("%Y-%m-%d %H:%M")
        ))
    }
}

#[derive(Debug)]
struct StrategyChartMarketSelection {
    script_id: String,
    symbol: Option<String>,
    timeframe: Option<String>,
}

fn resolve_strategy_chart_market(
    result: &Value,
    requested_symbol: Option<String>,
    requested_timeframe: Option<String>,
    preferred_symbols: Vec<String>,
    preferred_timeframes: Vec<String>,
) -> StrategyChartMarketSelection {
    let script_id = result
        .get("script")
        .and_then(|value| str_value(value.get("id")))
        .unwrap_or("-")
        .to_string();
    let symbols = strategy_chart_symbols(result, preferred_symbols);
    let timeframes = strategy_chart_timeframes(result, preferred_timeframes);
    let symbol = requested_symbol
        .as_deref()
        .and_then(normalized_chart_symbol)
        .or_else(|| symbols.first().cloned());
    let timeframe = requested_timeframe
        .as_deref()
        .and_then(normalized_chart_timeframe)
        .or_else(|| timeframes.first().cloned());

    StrategyChartMarketSelection {
        script_id,
        symbol,
        timeframe,
    }
}

fn strategy_chart_symbols(result: &Value, preferred: Vec<String>) -> Vec<String> {
    let mut values = Vec::new();
    push_string_array(
        &mut values,
        result.pointer("/passport/evidence/symbols"),
        normalized_chart_symbol,
    );
    push_string_array(
        &mut values,
        result.pointer("/latest_optimizer_run/request/symbols"),
        normalized_chart_symbol,
    );
    if let Some(symbol) = result
        .pointer("/opportunity_radar/best_opportunity/symbol")
        .and_then(Value::as_str)
        .and_then(normalized_chart_symbol)
    {
        values.push(symbol);
    }
    if let Some(bots) = result.get("bots").and_then(Value::as_array) {
        for bot in bots {
            if let Some(symbol) = str_value(bot.get("symbol")).and_then(normalized_chart_symbol) {
                values.push(symbol);
            }
        }
    }
    values.extend(preferred);
    values.extend(DEFAULT_CHART_SYMBOLS.iter().map(|value| value.to_string()));
    dedupe_keep_order(values)
}

fn strategy_chart_timeframes(result: &Value, preferred: Vec<String>) -> Vec<String> {
    let mut values = Vec::new();
    push_string_array(
        &mut values,
        result.pointer("/passport/evidence/timeframes"),
        normalized_chart_timeframe,
    );
    push_string_array(
        &mut values,
        result.pointer("/latest_optimizer_run/request/timeframes"),
        normalized_chart_timeframe,
    );
    if let Some(timeframe) = result
        .pointer("/opportunity_radar/best_opportunity/timeframe")
        .and_then(Value::as_str)
        .and_then(normalized_chart_timeframe)
    {
        values.push(timeframe);
    }
    if let Some(bots) = result.get("bots").and_then(Value::as_array) {
        for bot in bots {
            if let Some(timeframe) =
                str_value(bot.get("timeframe")).and_then(normalized_chart_timeframe)
            {
                values.push(timeframe);
            }
        }
    }
    values.extend(preferred);
    values.extend(
        DEFAULT_CHART_TIMEFRAMES
            .iter()
            .map(|value| value.to_string()),
    );
    dedupe_keep_order(values)
}

fn preferred_market_values(params: &Value, key: &str) -> Vec<String> {
    params
        .get(key)
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .filter_map(Value::as_str)
                .filter_map(|value| optional_trimmed_owned(Some(value)))
                .collect()
        })
        .unwrap_or_default()
}

fn push_string_array<F>(target: &mut Vec<String>, value: Option<&Value>, normalize: F)
where
    F: Fn(&str) -> Option<String>,
{
    if let Some(items) = value.and_then(Value::as_array) {
        target.extend(items.iter().filter_map(Value::as_str).filter_map(normalize));
    }
}

fn normalized_chart_symbol(value: &str) -> Option<String> {
    let symbol = normalize_binance_symbol(value);
    (!symbol.is_empty()).then_some(symbol)
}

fn normalized_chart_timeframe(value: &str) -> Option<String> {
    optional_trimmed_owned(Some(value))
}

fn dedupe_keep_order(values: Vec<String>) -> Vec<String> {
    let mut result = Vec::new();
    for value in values {
        if !result.iter().any(|item| item == &value) {
            result.push(value);
        }
    }
    result
}

fn static_chart_command(
    status: impl Into<String>,
    params: Value,
    reply_text: impl Into<String>,
) -> TelegramControlCommandPreview {
    TelegramControlCommandPreview {
        command: "chart".to_string(),
        status: status.into(),
        capability_id: Some("strategy.status".to_string()),
        params,
        reply_text: reply_text.into(),
        buttons: Vec::new(),
        photo: None,
        ops: None,
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::resolve_strategy_chart_market;

    #[test]
    fn chart_market_selection_falls_back_to_default_market() {
        let selected = resolve_strategy_chart_market(
            &json!({ "script": { "id": "script-1" } }),
            None,
            None,
            vec![],
            vec![],
        );

        assert_eq!(selected.symbol.as_deref(), Some("BTCUSDT"));
        assert_eq!(selected.timeframe.as_deref(), Some("5m"));
    }

    #[test]
    fn chart_market_selection_uses_preferences_when_strategy_has_no_scope() {
        let selected = resolve_strategy_chart_market(
            &json!({ "script": { "id": "script-1" } }),
            None,
            None,
            vec!["DOGEUSDT".to_string()],
            vec!["4h".to_string()],
        );

        assert_eq!(selected.symbol.as_deref(), Some("DOGEUSDT"));
        assert_eq!(selected.timeframe.as_deref(), Some("4h"));
    }
}
