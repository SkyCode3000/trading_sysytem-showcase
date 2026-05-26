use serde_json::Value;

use crate::delivery::DeliveryButton;
use crate::services::ops::OpsExecuteResponse;

use super::helpers::{is_uuid, str_value};

pub(super) fn confirmation_buttons(response: &OpsExecuteResponse) -> Vec<DeliveryButton> {
    str_value(response.result.get("confirmation_token"))
        .map(|token| {
            vec![
                callback_button("Confirm", format!("ops_confirm:{token}")),
                callback_button("Cancel", format!("ops_cancel:{token}")),
                callback_button("Menu", "tgctl:menu"),
            ]
        })
        .unwrap_or_default()
}

pub(super) fn response_buttons(
    command: &str,
    params: &Value,
    response: &OpsExecuteResponse,
) -> Vec<DeliveryButton> {
    if response.status == "confirmation_required" {
        return confirmation_buttons(response);
    }
    match command {
        "help" => menu_buttons(),
        "bots" => vec![
            callback_button(
                "Refresh",
                format!("tgctl:bots:{}", int_param(params, "limit", 10)),
            ),
            callback_button("Stats", "tgctl:stats"),
            callback_button("Menu", "tgctl:menu"),
        ],
        "strategies" => vec![
            callback_button(
                "Refresh",
                format!("tgctl:strategies:{}", int_param(params, "limit", 10)),
            ),
            callback_button("Stats", "tgctl:stats"),
            callback_button("Menu", "tgctl:menu"),
        ],
        "status" => id_param(params, "script_id")
            .map(|script_id| {
                vec![
                    callback_button("Refresh", format!("tgctl:status:{script_id}")),
                    callback_button("Scan", format!("tgctl:scan:{script_id}")),
                    callback_button("Run", format!("tgctl:scanrun:{script_id}")),
                    callback_button("Menu", "tgctl:menu"),
                ]
            })
            .unwrap_or_else(menu_buttons),
        "scan_status" => id_param(params, "script_id")
            .map(|script_id| {
                vec![
                    callback_button("Refresh", format!("tgctl:scan:{script_id}")),
                    callback_button("Run", format!("tgctl:scanrun:{script_id}")),
                    callback_button("Status", format!("tgctl:status:{script_id}")),
                    callback_button("Menu", "tgctl:menu"),
                ]
            })
            .unwrap_or_else(menu_buttons),
        "scan_run" => id_param(params, "script_id")
            .map(|script_id| {
                vec![
                    callback_button("Scan status", format!("tgctl:scan:{script_id}")),
                    callback_button("Jobs", "tgctl:jobs:10"),
                    callback_button("Menu", "tgctl:menu"),
                ]
            })
            .unwrap_or_else(menu_buttons),
        "bot_status" => id_param(params, "bot_id")
            .map(|bot_id| {
                vec![
                    callback_button("Refresh", format!("tgctl:bot:{bot_id}")),
                    callback_button("Bots", "tgctl:bots:10"),
                    callback_button("Menu", "tgctl:menu"),
                ]
            })
            .unwrap_or_else(menu_buttons),
        "stats" => vec![
            callback_button("Refresh", "tgctl:stats"),
            callback_button("Bots", "tgctl:bots:10"),
            callback_button("Jobs", "tgctl:jobs:10"),
            callback_button("Menu", "tgctl:menu"),
        ],
        "price" => str_value(params.get("symbol"))
            .map(|symbol| {
                vec![
                    callback_button("Refresh", format!("tgctl:price:{symbol}")),
                    callback_button("Quote", format!("tgctl:quote:{symbol}")),
                    callback_button("24h", format!("tgctl:ticker:{symbol}")),
                    callback_button("Menu", "tgctl:menu"),
                ]
            })
            .unwrap_or_else(menu_buttons),
        "quote" => str_value(params.get("symbol"))
            .map(|symbol| {
                vec![
                    callback_button("Refresh", format!("tgctl:quote:{symbol}")),
                    callback_button("Price", format!("tgctl:price:{symbol}")),
                    callback_button("24h", format!("tgctl:ticker:{symbol}")),
                    callback_button("Menu", "tgctl:menu"),
                ]
            })
            .unwrap_or_else(menu_buttons),
        "ticker" => str_value(params.get("symbol"))
            .map(|symbol| {
                vec![
                    callback_button("Refresh", format!("tgctl:ticker:{symbol}")),
                    callback_button("Price", format!("tgctl:price:{symbol}")),
                    callback_button("Quote", format!("tgctl:quote:{symbol}")),
                    callback_button("Stats", "tgctl:stats"),
                    callback_button("Menu", "tgctl:menu"),
                ]
            })
            .unwrap_or_else(menu_buttons),
        "jobs" => vec![
            callback_button(
                "Refresh",
                format!("tgctl:jobs:{}", int_param(params, "limit", 10)),
            ),
            callback_button("Stats", "tgctl:stats"),
            callback_button("Menu", "tgctl:menu"),
        ],
        "job" => id_param(params, "job_id")
            .map(|job_id| {
                vec![
                    callback_button("Refresh", format!("tgctl:job:{job_id}")),
                    callback_button("Jobs", "tgctl:jobs:10"),
                    callback_button("Menu", "tgctl:menu"),
                ]
            })
            .unwrap_or_else(menu_buttons),
        "events" => vec![
            callback_button(
                "Refresh",
                format!("tgctl:events:{}", int_param(params, "limit", 5)),
            ),
            callback_button("Jobs", "tgctl:jobs:10"),
            callback_button("Menu", "tgctl:menu"),
        ],
        _ => menu_buttons(),
    }
}

fn menu_buttons() -> Vec<DeliveryButton> {
    vec![
        callback_button("Bots", "tgctl:bots:10"),
        callback_button("Strategies", "tgctl:strategies:10"),
        callback_button("Stats", "tgctl:stats"),
        callback_button("Jobs", "tgctl:jobs:10"),
        callback_button("AI usage", "tgctl:ai_usage:24"),
        callback_button("Delivery", "tgctl:events:5"),
    ]
}

fn callback_button(label: impl Into<String>, callback_data: impl Into<String>) -> DeliveryButton {
    let label = label.into();
    let callback_data = callback_data.into();
    debug_assert!(
        (1..=64).contains(&callback_data.as_bytes().len()),
        "Telegram callback_data must be 1..=64 bytes"
    );
    DeliveryButton::callback(label, callback_data)
}

fn int_param(params: &Value, key: &str, default: i64) -> i64 {
    params.get(key).and_then(Value::as_i64).unwrap_or(default)
}

fn id_param<'a>(params: &'a Value, key: &str) -> Option<&'a str> {
    str_value(params.get(key)).filter(|value| is_uuid(value))
}
