use base64::Engine;
use serde_json::{json, Value};

use crate::error::ApiError;
use crate::services::chart_render::{render_chart_to_bytes, RenderChartRequest};

const DEFAULT_WIDTH: u32 = 1200;
const DEFAULT_HEIGHT: u32 = 675;
const DEFAULT_DEVICE_SCALE: f64 = 1.0;
const DEFAULT_WAIT_MS: u64 = 80;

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
    Ok(base64::engine::general_purpose::STANDARD.encode(bytes))
}

pub async fn render_sample_signal_chart_base64(sample: &Value) -> Result<String, ApiError> {
    render_chart_payload_base64(sample_signal_chart_payload(sample)).await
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
