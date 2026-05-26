use serde_json::{json, Value};

use super::constants::DEFAULT_TEMPLATE_KIND;
use super::types::{TelegramTemplateMacro, TemplateDefinition};
pub(super) const DELIVERY_NOTICE: &str = "Signal delivered, not trade executed.";

pub(super) fn sample_data(template_kind: &str) -> Value {
    match template_kind {
        "bot_status" => json!({
            "bot_name": "BTC Trend Bot",
            "bot_status": "running",
            "symbol": "BTCUSDT",
            "timeframe": "15m",
            "mode": "paper",
            "delivery_notice": DELIVERY_NOTICE,
        }),
        "optimizer" => json!({
            "strategy_name": "Breakout v12",
            "optimizer_status": "completed",
            "best_score": "1.42",
            "run_id": "opt_01J",
            "delivery_notice": DELIVERY_NOTICE,
        }),
        _ => json!({
            "symbol": "BTCUSDT",
            "timeframe": "15m",
            "signal": "LONG",
            "strategy_name": "Breakout v12",
            "price": "68120.5",
            "signal_time": "2026-05-25 10:40 UTC",
            "mode": "paper",
            "confidence": "0.82",
            "confidence_percent": "82.0%",
            "notes": "Momentum confirmed",
            "signal_id": "sig_01J",
            "delivery_notice": DELIVERY_NOTICE,
        }),
    }
}

pub(super) fn builtin_presets() -> Vec<TemplateDefinition> {
    vec![
        TemplateDefinition {
            preset_key: Some("signal_compact"),
            name: "Signal compact".to_string(),
            description: "HTML formatted signal caption for chart-first Telegram posts."
                .to_string(),
            template_kind: DEFAULT_TEMPLATE_KIND.to_string(),
            body: [
                "📈 <b>{{symbol}} / {{timeframe}}</b>",
                "🎯 <b>Signal:</b> <code>{{signal}}</code>",
                "<b>Strategy:</b> {{strategy_name}}",
                "<b>Price:</b> <code>{{price}}</code>",
                "<b>Signal ID:</b> <code>{{signal_id}}</code>",
                "",
                "{{delivery_notice}}",
            ]
            .join("\n"),
            parse_mode: "html".to_string(),
            buttons: vec![],
            settings: json!({"preset": true, "include_chart_snapshot": true}),
            is_default: true,
            is_enabled: true,
            is_builtin: true,
        },
        TemplateDefinition {
            preset_key: Some("signal_detailed"),
            name: "Signal detailed".to_string(),
            description: "HTML formatted channel post with strategy context, mode and notes."
                .to_string(),
            template_kind: DEFAULT_TEMPLATE_KIND.to_string(),
            body: [
                "📊 <b>{{symbol}} / {{timeframe}}</b>",
                "🎯 <b>Signal:</b> <code>{{signal}}</code>",
                "<b>Strategy:</b> {{strategy_name}}",
                "<b>Price:</b> <code>{{price}}</code>",
                "<b>Time:</b> {{signal_time}}",
                "<b>Mode:</b> <i>{{mode}}</i>",
                "<b>Confidence:</b> <code>{{confidence_percent}}</code>",
                "<b>Notes:</b> <i>{{notes}}</i>",
                "<b>Signal ID:</b> <code>{{signal_id}}</code>",
                "",
                "{{delivery_notice}}",
            ]
            .join("\n"),
            parse_mode: "html".to_string(),
            buttons: vec![],
            settings: json!({"preset": true, "include_chart_snapshot": true}),
            is_default: false,
            is_enabled: true,
            is_builtin: true,
        },
        TemplateDefinition {
            preset_key: Some("signal_urgent"),
            name: "Signal urgent".to_string(),
            description: "HTML formatted high visibility card for critical destinations."
                .to_string(),
            template_kind: DEFAULT_TEMPLATE_KIND.to_string(),
            body: [
                "⚡ <b>URGENT SIGNAL</b>",
                "<b>{{symbol}} / {{timeframe}}</b>",
                "🎯 <b>Signal:</b> <code>{{signal}}</code>",
                "<b>Strategy:</b> {{strategy_name}}",
                "<b>Price:</b> <code>{{price}}</code>",
                "<b>Time:</b> {{signal_time}}",
                "",
                "{{delivery_notice}}",
            ]
            .join("\n"),
            parse_mode: "html".to_string(),
            buttons: vec![],
            settings: json!({"preset": true, "severity": "critical", "include_chart_snapshot": true}),
            is_default: false,
            is_enabled: true,
            is_builtin: true,
        },
    ]
}

pub(super) fn default_custom_body() -> &'static str {
    "{{symbol}} / {{timeframe}}\nSignal: {{signal}}\nStrategy: {{strategy_name}}\nPrice: {{price}}\nSignal ID: {{signal_id}}\nDelivery: sent\n{{delivery_notice}}"
}

pub(super) fn supported_macros() -> Vec<TelegramTemplateMacro> {
    [
        ("symbol", "Symbol", "BTCUSDT"),
        ("timeframe", "Timeframe", "15m"),
        ("signal", "Signal direction", "LONG"),
        ("strategy_name", "Strategy name", "Breakout v12"),
        ("price", "Signal price", "68120.5"),
        ("signal_time", "Signal time", "2026-05-25 10:40 UTC"),
        ("mode", "Mode", "paper"),
        ("confidence_percent", "Confidence", "82.0%"),
        ("notes", "Notes", "Momentum confirmed"),
        ("signal_id", "Signal ID", "sig_01J"),
        ("delivery_notice", "Delivery notice", DELIVERY_NOTICE),
    ]
    .into_iter()
    .map(|(key, label, sample)| TelegramTemplateMacro {
        key: key.to_string(),
        label: label.to_string(),
        sample: sample.to_string(),
    })
    .collect()
}
