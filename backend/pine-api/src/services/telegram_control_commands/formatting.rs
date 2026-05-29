use chrono::{DateTime, Local, Utc};
use serde_json::Value;

use crate::error::ApiError;
use crate::services::telegram_control::ui_preferences::{
    load_ui_preferences, ui_preferences_payload, TelegramCurrencyUnit, TelegramDurationUnit,
    TelegramIconPreferences, TelegramLanguage, TelegramLargeNumberUnit, TelegramNumberFormat,
    TelegramPercentPrecision, TelegramPercentStyle, TelegramPositionUnit, TelegramTimeZoneMode,
    TelegramUiPreferences, ICON_ARROW_PAIR, ICON_LEVEL_GOOD, ICON_LEVEL_MIXED, ICON_LEVEL_STRONG,
    ICON_LEVEL_WEAK, ICON_NAVIGATION_SELECTED, ICON_NUMERIC_ADJUST, ICON_OPTION_SELECTED,
    ICON_PAIR_SELECTED, ICON_STATUS_ERROR, ICON_STATUS_PENDING, ICON_STATUS_RUNNING,
    ICON_STATUS_STOPPED, ICON_TIMEFRAME_SELECTED, ICON_TRADE_BUY, ICON_TRADE_SELL,
    PERCENT_COMMISSION, PERCENT_DRAWDOWN, PERCENT_PNL, PERCENT_TINY, PERCENT_WINRATE,
    UNIT_CURRENCY, UNIT_DURATION, UNIT_LARGE_NUMBER, UNIT_POSITION,
};
use crate::state::AppState;
use uuid::Uuid;

pub(super) const TELEGRAM_UI_KEY: &str = "telegram_ui";

#[derive(Debug, Clone)]
pub(super) struct TelegramFormatContext {
    has_preferences: bool,
    time_zone: TelegramTimeZoneMode,
    language: TelegramLanguage,
    number_format: TelegramNumberFormat,
    currency: TelegramCurrencyUnit,
    duration: TelegramDurationUnit,
    large_number: TelegramLargeNumberUnit,
    position: TelegramPositionUnit,
    icons: TelegramIconPreferences,
    percent_formats: std::collections::BTreeMap<String, PercentFormat>,
}

#[derive(Debug, Clone, Copy)]
struct PercentFormat {
    style: TelegramPercentStyle,
    precision: TelegramPercentPrecision,
}

impl Default for TelegramFormatContext {
    fn default() -> Self {
        Self::from_preferences_with_flag(&TelegramUiPreferences::default(), false)
    }
}

impl TelegramFormatContext {
    pub(super) fn from_preferences(preferences: &TelegramUiPreferences) -> Self {
        Self::from_preferences_with_flag(preferences, true)
    }

    pub(super) fn from_value(value: &Value) -> Self {
        value
            .get(TELEGRAM_UI_KEY)
            .map(Self::from_payload)
            .unwrap_or_default()
    }

    pub(super) fn from_values(primary: &Value, secondary: Option<&Value>) -> Self {
        primary
            .get(TELEGRAM_UI_KEY)
            .or_else(|| secondary.and_then(|value| value.get(TELEGRAM_UI_KEY)))
            .map(Self::from_payload)
            .unwrap_or_default()
    }

    pub(super) fn number(&self, value: f64) -> String {
        self.format_number(value, metric_precision(value), false)
    }

    pub(super) fn signed_number(&self, value: f64) -> String {
        self.format_signed(value, |this, value| this.number(value))
    }

    pub(super) fn integer(&self, value: i64) -> String {
        self.format_number(value as f64, 0, false)
    }

    pub(super) fn price(&self, value: f64) -> String {
        self.format_number(value, price_precision(value), false)
    }

    pub(super) fn volume(&self, value: f64) -> String {
        if !self.has_preferences {
            return legacy_large_number(value);
        }
        self.format_number(value, 2, true)
    }

    pub(super) fn money(&self, value: f64) -> String {
        let rendered = self.format_number(value, metric_precision(value), false);
        if self.has_preferences {
            self.with_currency(&rendered)
        } else {
            rendered
        }
    }

    pub(super) fn signed_money(&self, value: f64) -> String {
        self.format_signed(value, |this, value| this.money(value))
    }

    pub(super) fn position(&self, value: f64) -> String {
        let rendered = self.format_number(value, metric_precision(value), false);
        if !self.has_preferences {
            return rendered;
        }
        format!("{rendered} {}", self.position.label())
    }

    pub(super) fn percent(&self, entity: &str, value: f64) -> String {
        if !value.is_finite() {
            return "-".to_string();
        }
        if !self.has_preferences {
            return format!("{}%", trim_number(&format!("{value:.2}")));
        }
        self.configured_percent(entity, value)
    }

    pub(super) fn metric_percent(&self, entity: &str, value: f64) -> String {
        if !value.is_finite() {
            return "-".to_string();
        }
        if !self.has_preferences {
            return format!("{}%", trim_number(&format!("{value:.4}")));
        }
        self.configured_percent(entity, value)
    }

    fn configured_percent(&self, entity: &str, value: f64) -> String {
        let format = self.percent_format(entity);
        let precision = percent_precision(value, format.precision);
        let mut number = trim_number(&format!("{value:.precision$}"));
        if matches!(format.style, TelegramPercentStyle::SignedComma) {
            number = number.replace('.', ",");
        }
        let sign = if matches!(
            format.style,
            TelegramPercentStyle::Signed | TelegramPercentStyle::SignedComma
        ) && value > 0.0
        {
            "+"
        } else {
            ""
        };
        match format.style {
            TelegramPercentStyle::Signed | TelegramPercentStyle::SignedComma => {
                format!("{sign}{number}%")
            }
            TelegramPercentStyle::Spaced => format!("{number} %"),
            TelegramPercentStyle::Pct => format!("{number} pct"),
        }
    }

    pub(super) fn timestamp_ms(&self, timestamp_ms: i64) -> String {
        let Some(date) = DateTime::<Utc>::from_timestamp_millis(timestamp_ms) else {
            return "-".to_string();
        };
        self.datetime(date)
    }

    pub(super) fn datetime(&self, date: DateTime<Utc>) -> String {
        if !self.has_preferences {
            return date.format("%m-%d %H:%M UTC").to_string();
        }
        match self.time_zone {
            TelegramTimeZoneMode::Local => date
                .with_timezone(&Local)
                .format("%m-%d %H:%M local")
                .to_string(),
            TelegramTimeZoneMode::Utc => date.format("%m-%d %H:%M UTC").to_string(),
            TelegramTimeZoneMode::Exchange => date.format("%m-%d %H:%M exchange").to_string(),
        }
    }

    pub(super) fn timeframe(&self, value: &str) -> String {
        if !self.has_preferences || self.duration != TelegramDurationUnit::Russian {
            return value.to_string();
        }
        value
            .strip_suffix('m')
            .map(|number| format!("{number}\u{043C}"))
            .or_else(|| {
                value
                    .strip_suffix('h')
                    .map(|number| format!("{number}\u{0447}"))
            })
            .or_else(|| {
                value
                    .strip_suffix('d')
                    .map(|number| format!("{number}\u{0434}"))
            })
            .or_else(|| {
                value
                    .strip_suffix('w')
                    .map(|number| format!("{number}\u{043D}"))
            })
            .unwrap_or_else(|| value.to_string())
    }

    pub(super) fn text(&self, english: &'static str, russian: &'static str) -> &'static str {
        if self.has_preferences && self.language == TelegramLanguage::Russian {
            russian
        } else {
            english
        }
    }

    pub(super) fn icon(&self, key: &str) -> &str {
        self.icons.icon(key)
    }

    pub(super) fn pair_selected_icon(&self) -> &str {
        self.icon(ICON_PAIR_SELECTED)
    }

    pub(super) fn timeframe_selected_icon(&self) -> &str {
        self.icon(ICON_TIMEFRAME_SELECTED)
    }

    pub(super) fn navigation_selected_icon(&self) -> &str {
        self.icon(ICON_NAVIGATION_SELECTED)
    }

    pub(super) fn option_selected_icon(&self) -> &str {
        self.icon(ICON_OPTION_SELECTED)
    }

    pub(super) fn arrow_pair_icon(&self) -> &str {
        self.icon(ICON_ARROW_PAIR)
    }

    pub(super) fn numeric_adjust_icon(&self) -> &str {
        self.icon(ICON_NUMERIC_ADJUST)
    }

    pub(super) fn level_icon(&self, score: i32) -> &str {
        match score {
            3.. => self.icon(ICON_LEVEL_STRONG),
            1..=2 => self.icon(ICON_LEVEL_GOOD),
            -1..=0 => self.icon(ICON_LEVEL_MIXED),
            _ => self.icon(ICON_LEVEL_WEAK),
        }
    }

    pub(super) fn metric_icon(
        &self,
        value: Option<f64>,
        green: f64,
        yellow: f64,
        orange: f64,
    ) -> &str {
        match value.map(|value| metric_score(value, green, yellow, orange)) {
            Some(1) => self.icon(ICON_LEVEL_STRONG),
            Some(0) => self.icon(ICON_LEVEL_GOOD),
            Some(-1) => self.icon(ICON_LEVEL_MIXED),
            _ => self.icon(ICON_LEVEL_WEAK),
        }
    }

    pub(super) fn signed_icon(&self, value: Option<f64>) -> &str {
        match value {
            Some(value) if value > 0.0 => self.icon(ICON_LEVEL_STRONG),
            Some(value) if value < 0.0 => self.icon(ICON_LEVEL_WEAK),
            Some(_) => self.icon(ICON_LEVEL_GOOD),
            None => self.icon(ICON_STATUS_STOPPED),
        }
    }

    pub(super) fn status_icon(&self, status: &str) -> &str {
        match status.to_ascii_lowercase().as_str() {
            "running" => self.icon(ICON_STATUS_RUNNING),
            "starting" | "stopping" | "queued" | "pending" => self.icon(ICON_STATUS_PENDING),
            "error" | "failed" => self.icon(ICON_STATUS_ERROR),
            _ => self.icon(ICON_STATUS_STOPPED),
        }
    }

    pub(super) fn trade_side_icon(&self, side: &str) -> &str {
        match side.to_ascii_lowercase().as_str() {
            "buy" => self.icon(ICON_TRADE_BUY),
            "sell" => self.icon(ICON_TRADE_SELL),
            _ => self.icon(ICON_STATUS_STOPPED),
        }
    }

    fn from_preferences_with_flag(
        preferences: &TelegramUiPreferences,
        has_preferences: bool,
    ) -> Self {
        let percent_formats = preferences
            .percent_formats
            .iter()
            .map(|(key, value)| {
                (
                    key.clone(),
                    PercentFormat {
                        style: value.style,
                        precision: value.precision,
                    },
                )
            })
            .collect();
        Self {
            has_preferences,
            time_zone: preferences.time_zone,
            language: preferences.language,
            number_format: preferences.number_format,
            currency: preferences.units.currency,
            duration: preferences.units.duration,
            large_number: preferences.units.large_number,
            position: preferences.units.position,
            icons: preferences.icons.clone(),
            percent_formats,
        }
    }

    fn from_payload(payload: &Value) -> Self {
        let defaults = TelegramUiPreferences::default();
        let mut context = Self::from_preferences_with_flag(&defaults, true);
        if let Some(mode) = payload
            .get("time_zone")
            .and_then(Value::as_str)
            .and_then(TelegramTimeZoneMode::parse)
        {
            context.time_zone = mode;
        }
        if let Some(language) = payload
            .get("language")
            .and_then(Value::as_str)
            .and_then(TelegramLanguage::parse)
        {
            context.language = language;
        }
        if let Some(format) = payload
            .get("number_format")
            .and_then(Value::as_str)
            .and_then(TelegramNumberFormat::parse)
        {
            context.number_format = format;
        }
        if let Some(currency) =
            unit_value(payload, UNIT_CURRENCY).and_then(TelegramCurrencyUnit::parse)
        {
            context.currency = currency;
        }
        if let Some(duration) =
            unit_value(payload, UNIT_DURATION).and_then(TelegramDurationUnit::parse)
        {
            context.duration = duration;
        }
        if let Some(large_number) =
            unit_value(payload, UNIT_LARGE_NUMBER).and_then(TelegramLargeNumberUnit::parse)
        {
            context.large_number = large_number;
        }
        if let Some(position) =
            unit_value(payload, UNIT_POSITION).and_then(TelegramPositionUnit::parse)
        {
            context.position = position;
        }
        if let Some(formats) = payload.get("percent_formats").and_then(Value::as_object) {
            for (key, value) in formats {
                let Some(style) = value
                    .get("style")
                    .and_then(Value::as_str)
                    .and_then(TelegramPercentStyle::parse)
                else {
                    continue;
                };
                let precision = value
                    .get("precision")
                    .and_then(Value::as_str)
                    .and_then(TelegramPercentPrecision::parse)
                    .unwrap_or(TelegramPercentPrecision::Auto);
                context
                    .percent_formats
                    .insert(key.clone(), PercentFormat { style, precision });
            }
        }
        if let Some(icons) = payload.get("icons").and_then(Value::as_object) {
            for (key, value) in icons {
                let Some(icon) = value
                    .get("value")
                    .and_then(Value::as_str)
                    .or_else(|| value.as_str())
                else {
                    continue;
                };
                context.icons.values.insert(key.clone(), icon.to_string());
            }
        }
        context
    }

    fn format_signed(&self, value: f64, render_abs: impl Fn(&Self, f64) -> String) -> String {
        if !value.is_finite() {
            return "-".to_string();
        }
        if value > 0.0 {
            format!("+{}", render_abs(self, value))
        } else if value < 0.0 {
            format!("-{}", render_abs(self, value.abs()))
        } else {
            render_abs(self, 0.0)
        }
    }

    fn format_number(&self, value: f64, precision: usize, force_grouping: bool) -> String {
        if !value.is_finite() {
            return "-".to_string();
        }
        if self.has_preferences {
            match self.number_format {
                TelegramNumberFormat::Short => return self.format_compact(value, precision, false),
                TelegramNumberFormat::CompactRu => {
                    return self.format_compact(value, precision, true)
                }
                TelegramNumberFormat::Smart if value.abs() >= 1_000_000.0 => {
                    return self.format_large_number(value, 2);
                }
                _ => {}
            }
        }
        let rendered = trim_number(&format!("{value:.precision$}"));
        if self.has_preferences
            && (force_grouping || self.number_format == TelegramNumberFormat::Full)
        {
            group_number(&rendered)
        } else {
            rendered
        }
    }

    fn format_large_number(&self, value: f64, precision: usize) -> String {
        let use_ru = self.large_number == TelegramLargeNumberUnit::Russian
            || self.number_format == TelegramNumberFormat::CompactRu;
        self.format_compact(value, precision, use_ru)
    }

    fn format_compact(&self, value: f64, precision: usize, use_ru: bool) -> String {
        if !value.is_finite() {
            return "-".to_string();
        }
        let abs = value.abs();
        let units = if use_ru {
            [
                (1_000_000_000.0, "\u{043C}\u{043B}\u{0440}\u{0434}"),
                (1_000_000.0, "\u{043C}\u{043B}\u{043D}"),
                (1_000.0, "\u{0442}\u{044B}\u{0441}"),
            ]
        } else {
            [(1_000_000_000.0, "B"), (1_000_000.0, "M"), (1_000.0, "K")]
        };
        let Some((divider, suffix)) = units.iter().find(|(divider, _)| abs >= *divider) else {
            return trim_number(&format!("{value:.precision$}"));
        };
        let mut rendered = trim_number(&format!("{:.precision$}", value / *divider));
        if use_ru {
            rendered = rendered.replace('.', ",");
            format!("{rendered} {suffix}")
        } else {
            format!("{rendered}{suffix}")
        }
    }

    fn with_currency(&self, rendered: &str) -> String {
        match self.currency {
            TelegramCurrencyUnit::Usdt => format!("{rendered} USDT"),
            TelegramCurrencyUnit::Dollar => {
                if let Some(rest) = rendered.strip_prefix('-') {
                    format!("-${rest}")
                } else {
                    format!("${rendered}")
                }
            }
        }
    }

    fn percent_format(&self, entity: &str) -> PercentFormat {
        self.percent_formats
            .get(entity)
            .copied()
            .or_else(|| self.percent_formats.get(PERCENT_PNL).copied())
            .unwrap_or(PercentFormat {
                style: TelegramPercentStyle::Signed,
                precision: TelegramPercentPrecision::Digits(2),
            })
    }
}

fn metric_score(value: f64, green: f64, yellow: f64, orange: f64) -> i32 {
    if value >= green {
        1
    } else if value >= yellow {
        0
    } else if value >= orange {
        -1
    } else {
        -2
    }
}

pub(super) async fn telegram_ui_payload(
    state: &AppState,
    user_id: Uuid,
    chat_id: &str,
) -> Result<Value, ApiError> {
    load_ui_preferences(state, user_id, chat_id)
        .await
        .map(|preferences| ui_preferences_payload(&preferences))
}

pub(super) fn attach_telegram_ui(result: &mut Value, payload: Value) {
    if let Some(object) = result.as_object_mut() {
        object.insert(TELEGRAM_UI_KEY.to_string(), payload);
    }
}

pub(super) fn percent_entity_for_key(key: &str) -> &'static str {
    let key = key.to_ascii_lowercase();
    if key.contains("win") {
        PERCENT_WINRATE
    } else if key.contains("drawdown") || key.ends_with("_dd") || key.contains("dd_") {
        PERCENT_DRAWDOWN
    } else if key.contains("commission") || key.contains("fee") {
        PERCENT_COMMISSION
    } else if key.contains("spread") || key.contains("tiny") {
        PERCENT_TINY
    } else {
        PERCENT_PNL
    }
}

fn unit_value<'a>(payload: &'a Value, key: &str) -> Option<&'a str> {
    payload
        .pointer(&format!("/units/{key}/value"))
        .and_then(Value::as_str)
}

fn metric_precision(value: f64) -> usize {
    let abs = value.abs();
    if abs >= 100.0 {
        2
    } else if abs >= 1.0 {
        4
    } else {
        6
    }
}

fn price_precision(value: f64) -> usize {
    let abs = value.abs();
    if abs >= 1000.0 {
        2
    } else if abs >= 1.0 {
        4
    } else if abs >= 0.01 {
        6
    } else {
        8
    }
}

fn percent_precision(value: f64, precision: TelegramPercentPrecision) -> usize {
    match precision {
        TelegramPercentPrecision::Digits(value) => value.min(3) as usize,
        TelegramPercentPrecision::Auto => {
            let abs = value.abs();
            if abs > 0.0 && abs < 0.01 {
                4
            } else if abs < 0.1 {
                3
            } else if abs < 1.0 {
                2
            } else {
                2
            }
        }
    }
}

fn legacy_large_number(value: f64) -> String {
    if value.abs() >= 1_000_000_000.0 {
        format!(
            "{}B",
            trim_number(&format!("{:.2}", value / 1_000_000_000.0))
        )
    } else if value.abs() >= 1_000_000.0 {
        format!("{}M", trim_number(&format!("{:.2}", value / 1_000_000.0)))
    } else if value.abs() >= 1_000.0 {
        format!("{}K", trim_number(&format!("{:.2}", value / 1_000.0)))
    } else {
        trim_number(&format!("{value:.2}"))
    }
}

fn group_number(value: &str) -> String {
    let (sign, unsigned) = value
        .strip_prefix('-')
        .map_or(("", value), |rest| ("-", rest));
    let (integer, decimal) = unsigned.split_once('.').unwrap_or((unsigned, ""));
    let mut grouped = String::new();
    for (index, ch) in integer.chars().rev().enumerate() {
        if index > 0 && index % 3 == 0 {
            grouped.push(' ');
        }
        grouped.push(ch);
    }
    let integer = grouped.chars().rev().collect::<String>();
    if decimal.is_empty() {
        format!("{sign}{integer}")
    } else {
        format!("{sign}{integer}.{decimal}")
    }
}

fn trim_number(value: &str) -> String {
    if !value.contains('.') {
        return value.to_string();
    }
    let trimmed = value
        .trim_end_matches('0')
        .trim_end_matches('.')
        .to_string();
    if trimmed.is_empty() || trimmed == "-" {
        "0".to_string()
    } else {
        trimmed
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn formats_configured_numbers_percent_units_and_time() {
        let ctx = TelegramFormatContext::from_payload(&json!({
            "time_zone": "utc",
            "number_format": "compact_ru",
            "percent_formats": {
                "pnl": { "style": "signed_comma", "precision": "2" },
                "tiny": { "style": "spaced", "precision": "auto" }
            },
            "units": {
                "currency": { "value": "usdt" },
                "duration": { "value": "ru" },
                "large_number": { "value": "ru" },
                "position": { "value": "coins" }
            }
        }));

        assert_eq!(ctx.money(1_250_000.0), "1,25 \u{043C}\u{043B}\u{043D} USDT");
        assert_eq!(ctx.signed_money(2.45), "+2.45 USDT");
        assert_eq!(ctx.position(0.25), "0.25 Coins");
        assert_eq!(ctx.percent(PERCENT_PNL, 2.45), "+2,45%");
        assert_eq!(ctx.percent(PERCENT_TINY, 0.0034), "0.0034 %");
        assert_eq!(ctx.timeframe("15m"), "15\u{043C}");
        assert!(ctx.timestamp_ms(1_764_288_000_000).ends_with("UTC"));

        let full_ctx = TelegramFormatContext::from_payload(&json!({
            "number_format": "full"
        }));
        assert_eq!(full_ctx.volume(1_250_000.0), "1 250 000");

        let short_ctx = TelegramFormatContext::from_payload(&json!({
            "number_format": "short"
        }));
        assert_eq!(short_ctx.volume(1_250_000.0), "1.25M");
    }

    #[test]
    fn default_context_keeps_legacy_shape() {
        let ctx = TelegramFormatContext::default();
        assert_eq!(ctx.money(12.345), "12.345");
        assert_eq!(ctx.position(0.25), "0.25");
        assert_eq!(ctx.percent(PERCENT_PNL, 2.45), "2.45%");
    }
}
