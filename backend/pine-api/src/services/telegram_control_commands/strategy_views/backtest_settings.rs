use serde_json::{json, Value};
use uuid::Uuid;

use crate::error::ApiError;
use crate::handlers::StrategySettingsPatch;
use crate::repositories::telegram_control_user_settings_repo::{
    empty_telegram_control_user_settings, TelegramControlUserSettingsRepository,
};
use crate::state::AppState;

use super::super::buttons::response_buttons;
use super::super::formatting::{attach_telegram_ui, TELEGRAM_UI_KEY};
use super::super::renderers::render_strategy_backtest_settings_result;
use super::super::strategy_chart::execute_strategy_chart_command;
use super::super::types::{ParamAdjustDirection, TelegramControlCommandPreview};
use super::common::{load_param_context, missing_strategy_command, valid_script_id};

const STRATEGY_BACKTEST_SETTINGS_KEY: &str = "strategy_backtest";

pub(in crate::services::telegram_control_commands) async fn execute_strategy_backtest_settings_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message_id: i64,
    script_id: Option<String>,
    symbol: Option<String>,
    timeframe: Option<String>,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let Some(script_id) = valid_script_id(script_id) else {
        return Ok(missing_strategy_command("backtest"));
    };
    let (settings, custom) =
        load_strategy_backtest_settings_value(state, user_id, chat_id, &script_id).await?;
    let mut preview = execute_strategy_chart_command(
        state,
        user_id,
        update_id,
        chat_id,
        message_id,
        Some(script_id.clone()),
        symbol,
        timeframe,
        None,
    )
    .await?;
    let Some(ops) = preview.ops.clone() else {
        return Ok(preview);
    };
    if preview
        .params
        .get("script_id")
        .and_then(Value::as_str)
        .is_none()
    {
        preview.params["script_id"] = json!(script_id);
    }
    let telegram_ui = crate::services::telegram_control::ui_preferences::load_ui_preferences(
        state, user_id, chat_id,
    )
    .await
    .map(|preferences| {
        crate::services::telegram_control::ui_preferences::ui_preferences_payload(&preferences)
    })?;
    let mut ops = ops;
    attach_telegram_ui(&mut ops.result, telegram_ui.clone());
    preview.params[TELEGRAM_UI_KEY] = telegram_ui;
    preview.params["strategy_settings"] = settings;
    preview.params["strategy_settings_custom"] = json!(custom);
    let symbol = preview.params.get("symbol").and_then(Value::as_str);
    let timeframe = preview.params.get("timeframe").and_then(Value::as_str);
    let reply_text = render_strategy_backtest_settings_result(
        &ops,
        symbol,
        timeframe,
        preview.params.get("backtest_summary"),
    );
    preview.command = "backtest_settings".to_string();
    preview.status = ops.status.clone();
    preview.capability_id = Some("strategy.status".to_string());
    preview.reply_text = reply_text;
    preview.buttons = response_buttons("backtest_settings", &preview.params, &ops);
    preview.ops = Some(ops);
    Ok(preview)
}

pub(in crate::services::telegram_control_commands) async fn execute_strategy_backtest_setting_adjust_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message_id: i64,
    key: &str,
    direction: ParamAdjustDirection,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let ctx = load_param_context(state, user_id, chat_id).await?;
    let mut settings = effective_strategy_backtest_settings(
        &load_stored_strategy_backtest_settings(state, user_id, chat_id, &ctx.script_id).await?,
    );
    adjust_numeric_setting(&mut settings, key, direction);
    save_strategy_backtest_settings(state, user_id, chat_id, &ctx.script_id, &settings).await?;
    execute_strategy_backtest_settings_command(
        state,
        user_id,
        update_id,
        chat_id,
        message_id,
        Some(ctx.script_id),
        ctx.symbol,
        ctx.timeframe,
    )
    .await
}

pub(in crate::services::telegram_control_commands) async fn execute_strategy_backtest_setting_toggle_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message_id: i64,
    key: &str,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let ctx = load_param_context(state, user_id, chat_id).await?;
    let mut settings = effective_strategy_backtest_settings(
        &load_stored_strategy_backtest_settings(state, user_id, chat_id, &ctx.script_id).await?,
    );
    let current = settings.get(key).and_then(Value::as_bool).unwrap_or(false);
    settings[key] = json!(!current);
    save_strategy_backtest_settings(state, user_id, chat_id, &ctx.script_id, &settings).await?;
    execute_strategy_backtest_settings_command(
        state,
        user_id,
        update_id,
        chat_id,
        message_id,
        Some(ctx.script_id),
        ctx.symbol,
        ctx.timeframe,
    )
    .await
}

pub(in crate::services::telegram_control_commands) async fn execute_strategy_backtest_setting_cycle_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message_id: i64,
    key: &str,
    direction: ParamAdjustDirection,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let ctx = load_param_context(state, user_id, chat_id).await?;
    let mut settings = effective_strategy_backtest_settings(
        &load_stored_strategy_backtest_settings(state, user_id, chat_id, &ctx.script_id).await?,
    );
    cycle_select_setting(&mut settings, key, direction);
    save_strategy_backtest_settings(state, user_id, chat_id, &ctx.script_id, &settings).await?;
    execute_strategy_backtest_settings_command(
        state,
        user_id,
        update_id,
        chat_id,
        message_id,
        Some(ctx.script_id),
        ctx.symbol,
        ctx.timeframe,
    )
    .await
}

pub(in crate::services::telegram_control_commands) async fn execute_strategy_backtest_settings_reset_command(
    state: &AppState,
    user_id: Uuid,
    update_id: i64,
    chat_id: &str,
    message_id: i64,
) -> Result<TelegramControlCommandPreview, ApiError> {
    let ctx = load_param_context(state, user_id, chat_id).await?;
    clear_strategy_backtest_settings(state, user_id, chat_id, &ctx.script_id).await?;
    execute_strategy_backtest_settings_command(
        state,
        user_id,
        update_id,
        chat_id,
        message_id,
        Some(ctx.script_id),
        ctx.symbol,
        ctx.timeframe,
    )
    .await
}

pub(in crate::services::telegram_control_commands) async fn load_strategy_backtest_settings_patch(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    script_id: &str,
) -> Result<Option<StrategySettingsPatch>, ApiError> {
    let Some(settings) =
        load_stored_strategy_backtest_settings(state, user_id, chat_id, script_id).await?
    else {
        return Ok(None);
    };
    serde_json::from_value(settings)
        .map(Some)
        .map_err(|error| ApiError::internal(format!("Invalid Telegram backtest settings: {error}")))
}

async fn load_strategy_backtest_settings_value(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    script_id: &str,
) -> Result<(Value, bool), ApiError> {
    let stored = load_stored_strategy_backtest_settings(state, user_id, chat_id, script_id).await?;
    let custom = stored.is_some();
    Ok((effective_strategy_backtest_settings(&stored), custom))
}

async fn load_stored_strategy_backtest_settings(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    script_id: &str,
) -> Result<Option<Value>, ApiError> {
    let settings = TelegramControlUserSettingsRepository::new(state.db().pool().clone())
        .get(user_id, chat_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .map(|record| record.settings);
    Ok(settings
        .as_ref()
        .and_then(|settings| settings.get(STRATEGY_BACKTEST_SETTINGS_KEY))
        .and_then(|settings| settings.get(script_id))
        .and_then(|settings| settings.get("settings"))
        .filter(|value| value.is_object())
        .cloned())
}

async fn save_strategy_backtest_settings(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    script_id: &str,
    settings: &Value,
) -> Result<(), ApiError> {
    let repo = TelegramControlUserSettingsRepository::new(state.db().pool().clone());
    let mut root = repo
        .get(user_id, chat_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .map(|record| record.settings)
        .unwrap_or_else(empty_telegram_control_user_settings);
    if !root.is_object() {
        root = json!({});
    }
    let Some(object) = root.as_object_mut() else {
        return Ok(());
    };
    let strategies = object
        .entry(STRATEGY_BACKTEST_SETTINGS_KEY)
        .or_insert_with(|| json!({}));
    if !strategies.is_object() {
        *strategies = json!({});
    }
    if let Some(strategies) = strategies.as_object_mut() {
        strategies.insert(script_id.to_string(), json!({ "settings": settings }));
    }
    repo.upsert(user_id, chat_id, root)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    Ok(())
}

async fn clear_strategy_backtest_settings(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
    script_id: &str,
) -> Result<(), ApiError> {
    let repo = TelegramControlUserSettingsRepository::new(state.db().pool().clone());
    let mut root = repo
        .get(user_id, chat_id)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?
        .map(|record| record.settings)
        .unwrap_or_else(empty_telegram_control_user_settings);
    if let Some(strategies) = root
        .get_mut(STRATEGY_BACKTEST_SETTINGS_KEY)
        .and_then(Value::as_object_mut)
    {
        strategies.remove(script_id);
    }
    repo.upsert(user_id, chat_id, root)
        .await
        .map_err(|error| ApiError::internal(error.to_string()))?;
    Ok(())
}

fn effective_strategy_backtest_settings(stored: &Option<Value>) -> Value {
    let mut settings = default_strategy_backtest_settings();
    if let Some(stored) = stored.as_ref().and_then(Value::as_object) {
        for key in [
            "initial_capital",
            "currency",
            "default_qty_value",
            "default_qty_type",
            "pyramiding",
            "commission_value",
            "commission_type",
            "backtest_fill_limits_assumption",
            "slippage",
            "margin_long",
            "margin_short",
            "calc_on_order_fills",
            "calc_on_every_tick",
            "use_bar_magnifier",
            "process_orders_on_close",
            "fill_orders_on_standard_ohlc",
        ] {
            if let Some(value) = stored.get(key).cloned() {
                settings[key] = value;
            }
        }
    }
    settings
}

fn default_strategy_backtest_settings() -> Value {
    json!({
        "initial_capital": 1_000_000.0,
        "currency": "Default",
        "default_qty_value": 1.0,
        "default_qty_type": "contracts",
        "pyramiding": 0,
        "commission_value": 0.05,
        "commission_type": "percent",
        "backtest_fill_limits_assumption": 0.0,
        "slippage": 0,
        "margin_long": 0.0,
        "margin_short": 0.0,
        "calc_on_order_fills": false,
        "calc_on_every_tick": false,
        "use_bar_magnifier": false,
        "process_orders_on_close": false,
        "fill_orders_on_standard_ohlc": false,
    })
}

fn adjust_numeric_setting(settings: &mut Value, key: &str, direction: ParamAdjustDirection) {
    let Some((step, min, max)) = numeric_setting_bounds(key) else {
        return;
    };
    let current = settings.get(key).and_then(Value::as_f64).unwrap_or(min);
    let delta = match direction {
        ParamAdjustDirection::Decrease => -step,
        ParamAdjustDirection::Increase => step,
    };
    let next = (current + delta).clamp(min, max);
    settings[key] = if matches!(key, "pyramiding" | "slippage") {
        json!(next.round() as u32)
    } else {
        json!(round_setting_value(next, step))
    };
}

fn numeric_setting_bounds(key: &str) -> Option<(f64, f64, f64)> {
    match key {
        "initial_capital" => Some((10_000.0, 0.0, 100_000_000.0)),
        "default_qty_value" => Some((1.0, 0.0, 1_000_000.0)),
        "pyramiding" => Some((1.0, 0.0, 100.0)),
        "commission_value" => Some((0.01, 0.0, 100.0)),
        "backtest_fill_limits_assumption" => Some((1.0, 0.0, 10_000.0)),
        "slippage" => Some((1.0, 0.0, 10_000.0)),
        "margin_long" | "margin_short" => Some((1.0, 0.0, 1000.0)),
        _ => None,
    }
}

fn round_setting_value(value: f64, step: f64) -> f64 {
    if step >= 1.0 {
        value.round()
    } else {
        (value * 100.0).round() / 100.0
    }
}

fn cycle_select_setting(settings: &mut Value, key: &str, direction: ParamAdjustDirection) {
    let Some(options) = select_setting_options(key) else {
        return;
    };
    let current = settings
        .get(key)
        .and_then(Value::as_str)
        .unwrap_or(options[0]);
    let index = options
        .iter()
        .position(|value| value.eq_ignore_ascii_case(current))
        .unwrap_or(0);
    let next = match direction {
        ParamAdjustDirection::Decrease => {
            if index == 0 {
                options.len() - 1
            } else {
                index - 1
            }
        }
        ParamAdjustDirection::Increase => (index + 1) % options.len(),
    };
    settings[key] = json!(options[next]);
}

fn select_setting_options(key: &str) -> Option<&'static [&'static str]> {
    match key {
        "currency" => Some(&["Default", "USD", "EUR", "GBP", "JPY"]),
        "default_qty_type" => Some(&["contracts", "percent_of_equity", "cash"]),
        "commission_type" => Some(&["percent", "cash_per_order", "cash_per_contract"]),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn backtest_settings_adjust_and_cycle_values() {
        let mut settings = default_strategy_backtest_settings();
        adjust_numeric_setting(
            &mut settings,
            "commission_value",
            ParamAdjustDirection::Increase,
        );
        assert_eq!(settings["commission_value"], json!(0.06));
        cycle_select_setting(
            &mut settings,
            "default_qty_type",
            ParamAdjustDirection::Increase,
        );
        assert_eq!(settings["default_qty_type"], json!("percent_of_equity"));
    }
}
