use base64::Engine;
use pine_runtime::interpreter::Bar;
use serde_json::{json, Value};

use crate::error::ApiError;
use crate::services::chart_render::{render_chart_to_bytes, RenderChartRequest};

const DEFAULT_WIDTH: u32 = 1600;
const DEFAULT_HEIGHT: u32 = 900;
const DEFAULT_DEVICE_SCALE: f64 = 2.0;
const DEFAULT_WAIT_MS: u64 = 120;
const THEME_PREVIEW_WIDTH: u32 = 900;
const THEME_PREVIEW_HEIGHT: u32 = 506;
const THEME_PREVIEW_DEVICE_SCALE: f64 = 1.0;

pub async fn render_chart_payload_base64(payload: Value) -> Result<String, ApiError> {
    let bytes = render_chart_to_bytes(&RenderChartRequest {
        payload,
        width: Some(DEFAULT_WIDTH),
        height: Some(DEFAULT_HEIGHT),
        device_scale: Some(DEFAULT_DEVICE_SCALE),
        timeout_ms: Some(20_000),
        wait_ms: Some(DEFAULT_WAIT_MS),
    })
    .await?;
    encode_png_base64(bytes)
}

pub async fn render_sample_signal_chart_base64(sample: &Value) -> Result<String, ApiError> {
    render_chart_payload_base64(sample_signal_chart_payload(sample)).await
}

pub async fn render_chart_theme_preview_base64(theme_id: &str) -> Result<String, ApiError> {
    let bytes = render_chart_to_bytes(&RenderChartRequest {
        payload: chart_theme_preview_payload_with_theme(theme_id),
        width: Some(THEME_PREVIEW_WIDTH),
        height: Some(THEME_PREVIEW_HEIGHT),
        device_scale: Some(THEME_PREVIEW_DEVICE_SCALE),
        timeout_ms: Some(20_000),
        wait_ms: Some(DEFAULT_WAIT_MS),
    })
    .await?;
    encode_png_base64(bytes)
}

pub async fn render_market_chart_base64(
    symbol: &str,
    timeframe: &str,
    bars: &[Bar],
) -> Result<String, ApiError> {
    render_market_chart_base64_with_theme(symbol, timeframe, bars, "dark-pro").await
}

pub async fn render_market_chart_base64_with_theme(
    symbol: &str,
    timeframe: &str,
    bars: &[Bar],
    theme_id: &str,
) -> Result<String, ApiError> {
    render_chart_payload_base64(market_chart_payload_with_theme(
        symbol, timeframe, bars, theme_id,
    ))
    .await
}

pub async fn render_strategy_chart_base64(
    symbol: &str,
    timeframe: &str,
    bars: &[Bar],
    result: Value,
    script_metadata: Value,
) -> Result<String, ApiError> {
    render_strategy_chart_base64_with_theme(
        symbol,
        timeframe,
        bars,
        result,
        script_metadata,
        "dark-pro",
    )
    .await
}

pub async fn render_strategy_chart_base64_with_theme(
    symbol: &str,
    timeframe: &str,
    bars: &[Bar],
    result: Value,
    script_metadata: Value,
    theme_id: &str,
) -> Result<String, ApiError> {
    render_chart_payload_base64(strategy_chart_payload_with_theme(
        symbol,
        timeframe,
        bars,
        result,
        script_metadata,
        theme_id,
    ))
    .await
}

pub async fn render_strategy_bot_chart_base64(
    symbol: &str,
    timeframe: &str,
    bars: &[Bar],
    result: Value,
    script_metadata: Value,
    bot_overlays: Value,
) -> Result<String, ApiError> {
    render_strategy_bot_chart_base64_with_theme(
        symbol,
        timeframe,
        bars,
        result,
        script_metadata,
        bot_overlays,
        "dark-pro",
    )
    .await
}

pub async fn render_strategy_bot_chart_base64_with_theme(
    symbol: &str,
    timeframe: &str,
    bars: &[Bar],
    result: Value,
    script_metadata: Value,
    bot_overlays: Value,
    theme_id: &str,
) -> Result<String, ApiError> {
    let mut payload = strategy_chart_payload_with_theme(
        symbol,
        timeframe,
        bars,
        result,
        script_metadata,
        theme_id,
    );
    apply_bot_overlays(&mut payload, bot_overlays);
    render_chart_payload_base64(payload).await
}

pub async fn render_market_bot_chart_base64(
    symbol: &str,
    timeframe: &str,
    bars: &[Bar],
    bot_overlays: Value,
) -> Result<String, ApiError> {
    render_market_bot_chart_base64_with_theme(symbol, timeframe, bars, bot_overlays, "dark-pro")
        .await
}

pub async fn render_market_bot_chart_base64_with_theme(
    symbol: &str,
    timeframe: &str,
    bars: &[Bar],
    bot_overlays: Value,
    theme_id: &str,
) -> Result<String, ApiError> {
    let mut payload = market_chart_payload_with_theme(symbol, timeframe, bars, theme_id);
    apply_bot_overlays(&mut payload, bot_overlays);
    render_chart_payload_base64(payload).await
}

pub fn market_chart_payload(symbol: &str, timeframe: &str, bars: &[Bar]) -> Value {
    market_chart_payload_with_theme(symbol, timeframe, bars, "dark-pro")
}

pub fn market_chart_payload_with_theme(
    symbol: &str,
    timeframe: &str,
    bars: &[Bar],
    theme_id: &str,
) -> Value {
    let len = bars.len();
    let from_index = len.saturating_sub(96);
    let to_index = len.saturating_sub(1);
    let palette = chart_snapshot_palette(theme_id);
    json!({
        "themeId": palette.theme_id,
        "symbol": symbol,
        "timeframe": timeframe,
        "showVolume": true,
        "hideLabels": false,
        "backgroundTopColor": palette.background_top,
        "backgroundBottomColor": palette.background_bottom,
        "gridColor": palette.grid,
        "bars": bars.iter().map(|bar| json!({
            "time": bar.time,
            "open": bar.open,
            "high": bar.high,
            "low": bar.low,
            "close": bar.close,
            "volume": bar.volume,
        })).collect::<Vec<_>>(),
        "result": null,
        "scriptMetadata": {
            "overlay": true
        },
        "viewRange": {
            "fromIndex": from_index,
            "toIndex": to_index,
            "rightOffset": 3,
            "barSpacing": 10
        },
        "priceScaleMargins": {
            "top": 0.08,
            "bottom": 0.22
        }
    })
}

fn encode_png_base64(bytes: Vec<u8>) -> Result<String, ApiError> {
    if !bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        return Err(ApiError::internal(
            "Chart renderer did not produce a valid PNG image",
        ));
    }
    Ok(base64::engine::general_purpose::STANDARD.encode(bytes))
}

pub fn chart_theme_preview_payload_with_theme(theme_id: &str) -> Value {
    let bars = theme_preview_bars();
    let len = bars.as_array().map(Vec::len).unwrap_or(0);
    let from_index = len.saturating_sub(96);
    let to_index = len.saturating_sub(1);
    let palette = chart_snapshot_palette(theme_id);
    json!({
        "themeId": palette.theme_id,
        "symbol": "BTCUSDT",
        "timeframe": "15m",
        "showVolume": true,
        "hideLabels": false,
        "backgroundTopColor": palette.background_top,
        "backgroundBottomColor": palette.background_bottom,
        "gridColor": palette.grid,
        "bars": bars,
        "result": null,
        "scriptMetadata": {
            "overlay": true
        },
        "viewRange": {
            "fromIndex": from_index,
            "toIndex": to_index,
            "rightOffset": 2,
            "barSpacing": 7
        },
        "priceScaleMargins": {
            "top": 0.08,
            "bottom": 0.22
        }
    })
}

fn theme_preview_bars() -> Value {
    let mut bars = Vec::with_capacity(96);
    let mut price = 73_640.0_f64;
    let base_time = 1_710_000_000_000_i64;

    for index in 0..96 {
        let index_f = index as f64;
        let wave = (index_f * 0.39).sin() * 96.0 + (index_f * 0.17).cos() * 54.0;
        let drift = match index {
            0..=18 => -10.0,
            19..=42 => 18.0,
            43..=61 => -14.0,
            62..=77 => 21.0,
            _ => 6.0,
        };
        let shock = match index {
            6 => -430.0,
            7 => -240.0,
            24 => 260.0,
            38 => -280.0,
            57 => -360.0,
            63 => 520.0,
            64 => -390.0,
            82 => 230.0,
            _ => 0.0,
        };
        let open = round_preview_price(price);
        let close =
            round_preview_price((open + drift + wave * 0.24 + shock).clamp(72_100.0, 74_720.0));
        let high_noise = 70.0 + ((index * 37) % 11) as f64 * 12.0 + wave.abs() * 0.20;
        let low_noise = 70.0 + ((index * 29) % 9) as f64 * 14.0 + wave.abs() * 0.16;
        let high = round_preview_price(open.max(close) + high_noise);
        let low = round_preview_price(open.min(close) - low_noise);
        let volume = round_preview_price(
            22.0 + ((index * 17) % 13) as f64 * 5.0 + shock.abs() * 0.08 + wave.abs() * 0.04,
        );

        bars.push(json!({
            "time": base_time + index as i64 * 900_000,
            "open": open,
            "high": high,
            "low": low,
            "close": close,
            "volume": volume,
        }));
        price = round_preview_price(close + ((index % 5) as f64 - 2.0) * 11.0);
    }

    Value::Array(bars)
}

fn round_preview_price(value: f64) -> f64 {
    (value * 100.0).round() / 100.0
}

pub fn strategy_chart_payload(
    symbol: &str,
    timeframe: &str,
    bars: &[Bar],
    result: Value,
    script_metadata: Value,
) -> Value {
    strategy_chart_payload_with_theme(symbol, timeframe, bars, result, script_metadata, "dark-pro")
}

pub fn strategy_chart_payload_with_theme(
    symbol: &str,
    timeframe: &str,
    bars: &[Bar],
    result: Value,
    script_metadata: Value,
    theme_id: &str,
) -> Value {
    let len = bars.len();
    let from_index = len.saturating_sub(96);
    let to_index = len.saturating_sub(1);
    let palette = chart_snapshot_palette(theme_id);
    json!({
        "themeId": palette.theme_id,
        "symbol": symbol,
        "timeframe": timeframe,
        "showVolume": true,
        "hideLabels": false,
        "backgroundTopColor": palette.background_top,
        "backgroundBottomColor": palette.background_bottom,
        "gridColor": palette.grid,
        "bars": bars.iter().map(|bar| json!({
            "time": bar.time,
            "open": bar.open,
            "high": bar.high,
            "low": bar.low,
            "close": bar.close,
            "volume": bar.volume,
        })).collect::<Vec<_>>(),
        "result": result,
        "scriptMetadata": script_metadata,
        "viewRange": {
            "fromIndex": from_index,
            "toIndex": to_index,
            "rightOffset": 4,
            "barSpacing": 10
        },
        "priceScaleMargins": {
            "top": 0.08,
            "bottom": 0.22
        }
    })
}

struct ChartSnapshotPalette {
    theme_id: &'static str,
    background_top: &'static str,
    background_bottom: &'static str,
    grid: &'static str,
}

fn chart_snapshot_palette(theme_id: &str) -> ChartSnapshotPalette {
    match theme_id.trim().to_ascii_lowercase().as_str() {
        "light" | "light-pro" | "day" => ChartSnapshotPalette {
            theme_id: "light-pro",
            background_top: "#FFFFFF",
            background_bottom: "#F3F4F7",
            grid: "#E5E7EB",
        },
        _ => ChartSnapshotPalette {
            theme_id: "dark-pro",
            background_top: "#101827",
            background_bottom: "#071018",
            grid: "rgba(148, 163, 184, 0.16)",
        },
    }
}

fn apply_bot_overlays(payload: &mut Value, bot_overlays: Value) {
    let Some(object) = payload.as_object_mut() else {
        return;
    };
    if let Some(value) = bot_overlays.get("bot_session_divider_time").cloned() {
        object.insert("botSessionDividerTime".to_string(), value);
    }
    if let Some(value) = bot_overlays.get("bot_trade_markers").cloned() {
        object.insert("botTradeMarkers".to_string(), value);
    }
    if let Some(value) = bot_overlays.get("bot_order_levels").cloned() {
        object.insert("botOrderLevels".to_string(), value);
    }
}

pub fn sample_signal_chart_payload(sample: &Value) -> Value {
    let symbol = sample
        .get("symbol")
        .and_then(Value::as_str)
        .unwrap_or("BTCUSDT");
    let timeframe = sample
        .get("timeframe")
        .and_then(Value::as_str)
        .unwrap_or("15m");

    json!({
        "symbol": symbol,
        "timeframe": timeframe,
        "showVolume": true,
        "hideLabels": false,
        "backgroundTopColor": "#101827",
        "backgroundBottomColor": "#071018",
        "gridColor": "rgba(148, 163, 184, 0.16)",
        "bars": sample_signal_bars(),
        "result": null,
        "scriptMetadata": {
            "overlay": true
        },
        "viewRange": {
            "fromIndex": 6,
            "toIndex": 25,
            "rightOffset": 2,
            "barSpacing": 26
        },
        "priceScaleMargins": {
            "top": 0.08,
            "bottom": 0.22
        }
    })
}

fn sample_signal_bars() -> Value {
    let bars = [
        (
            1710000000000_i64,
            67640.0,
            67780.0,
            67510.0,
            67690.0,
            1280.0,
        ),
        (1710000900000, 67690.0, 67820.0, 67580.0, 67760.0, 1320.0),
        (1710001800000, 67760.0, 67840.0, 67490.0, 67540.0, 1550.0),
        (1710002700000, 67540.0, 67620.0, 67290.0, 67330.0, 1840.0),
        (1710003600000, 67330.0, 67580.0, 67220.0, 67510.0, 1680.0),
        (1710004500000, 67510.0, 67690.0, 67380.0, 67420.0, 1420.0),
        (1710005400000, 67420.0, 67610.0, 67310.0, 67590.0, 1610.0),
        (1710006300000, 67590.0, 67920.0, 67520.0, 67880.0, 2120.0),
        (1710007200000, 67880.0, 68140.0, 67820.0, 68090.0, 2380.0),
        (1710008100000, 68090.0, 68240.0, 67940.0, 68020.0, 1960.0),
        (1710009000000, 68020.0, 68320.0, 67990.0, 68280.0, 2520.0),
        (1710009900000, 68280.0, 68460.0, 68130.0, 68340.0, 2190.0),
        (1710010800000, 68340.0, 68510.0, 68220.0, 68280.0, 2050.0),
        (1710011700000, 68280.0, 68660.0, 68230.0, 68590.0, 2780.0),
        (1710012600000, 68590.0, 68720.0, 68420.0, 68680.0, 2620.0),
        (1710013500000, 68680.0, 68890.0, 68580.0, 68740.0, 2410.0),
        (1710014400000, 68740.0, 68980.0, 68660.0, 68910.0, 2920.0),
        (1710015300000, 68910.0, 69060.0, 68720.0, 68800.0, 2330.0),
        (1710016200000, 68800.0, 69180.0, 68760.0, 69120.0, 3150.0),
        (1710017100000, 69120.0, 69290.0, 69010.0, 69220.0, 2860.0),
        (1710018000000, 69220.0, 69380.0, 69060.0, 69110.0, 2570.0),
        (1710018900000, 69110.0, 69430.0, 69090.0, 69370.0, 3010.0),
        (1710019800000, 69370.0, 69520.0, 69200.0, 69460.0, 2740.0),
        (1710020700000, 69460.0, 69640.0, 69360.0, 69570.0, 2960.0),
        (1710021600000, 69570.0, 69840.0, 69510.0, 69790.0, 3440.0),
        (1710022500000, 69790.0, 69920.0, 69660.0, 69830.0, 3180.0),
    ];

    Value::Array(
        bars.into_iter()
            .map(|(time, open, high, low, close, volume)| {
                json!({
                    "time": time,
                    "open": open,
                    "high": high,
                    "low": low,
                    "close": close,
                    "volume": volume,
                })
            })
            .collect(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn market_chart_payload_uses_real_bars_and_view_range() {
        let bars = (0_i64..120)
            .map(|index| Bar {
                time: 1_710_000_000_000 + index * 60_000,
                open: 100.0,
                high: 101.0,
                low: 99.0,
                close: 100.5,
                close_time: None,
                volume: 10.0,
            })
            .collect::<Vec<_>>();

        let payload = market_chart_payload("SOLUSDT", "15m", &bars);

        assert_eq!(payload["symbol"], "SOLUSDT");
        assert_eq!(payload["timeframe"], "15m");
        assert_eq!(payload["themeId"], "dark-pro");
        assert_eq!(payload["bars"].as_array().unwrap().len(), 120);
        assert_eq!(payload["viewRange"]["fromIndex"], 24);
        assert_eq!(payload["viewRange"]["toIndex"], 119);
    }

    #[test]
    fn strategy_chart_payload_includes_runtime_visuals() {
        let bars = (0_i64..120)
            .map(|index| Bar {
                time: 1_710_000_000_000 + index * 60_000,
                open: 100.0,
                high: 101.0,
                low: 99.0,
                close: 100.5,
                close_time: None,
                volume: 10.0,
            })
            .collect::<Vec<_>>();

        let payload = strategy_chart_payload(
            "SOLUSDT",
            "15m",
            &bars,
            json!({"run_id": "run-1", "plot_definitions": [{"id": "p1"}]}),
            json!({"overlay": true, "title": "Mean Reversion"}),
        );

        assert_eq!(payload["result"]["run_id"], "run-1");
        assert_eq!(payload["scriptMetadata"]["title"], "Mean Reversion");
        assert_eq!(payload["hideLabels"], false);
        assert_eq!(payload["viewRange"]["fromIndex"], 24);
    }

    #[test]
    fn chart_payload_can_use_light_theme() {
        let bars = vec![Bar {
            time: 1_710_000_000_000,
            open: 100.0,
            high: 101.0,
            low: 99.0,
            close: 100.5,
            close_time: None,
            volume: 10.0,
        }];

        let payload = market_chart_payload_with_theme("BTCUSDT", "1h", &bars, "light");

        assert_eq!(payload["themeId"], "light-pro");
        assert_eq!(payload["backgroundTopColor"], "#FFFFFF");
        assert_eq!(payload["gridColor"], "#E5E7EB");
    }

    #[test]
    fn chart_theme_preview_payload_uses_regular_chart_shape() {
        let payload = chart_theme_preview_payload_with_theme("light-pro");

        assert_eq!(payload["themeId"], "light-pro");
        assert_eq!(payload["symbol"], "BTCUSDT");
        assert_eq!(payload["timeframe"], "15m");
        assert!(payload["themePreviewCards"].is_null());
        assert!(payload["bars"]
            .as_array()
            .is_some_and(|bars| bars.len() == 96));
        assert!(payload["result"].is_null());
        assert_eq!(payload["viewRange"]["fromIndex"], 0);
        assert_eq!(payload["backgroundTopColor"], "#FFFFFF");
    }

    #[test]
    fn chart_theme_preview_themes_share_the_same_bars() {
        let dark = chart_theme_preview_payload_with_theme("dark-pro");
        let light = chart_theme_preview_payload_with_theme("light-pro");

        assert_eq!(dark["bars"], light["bars"]);
        assert_ne!(dark["backgroundTopColor"], light["backgroundTopColor"]);
        assert_ne!(dark["themeId"], light["themeId"]);
    }
}
