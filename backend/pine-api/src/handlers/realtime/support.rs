use super::*;

#[derive(Debug, Deserialize)]
pub(super) struct RealtimeUpdateInput {
    pub(super) bar: BarData,
    pub(super) is_new_bar: bool,
    pub(super) is_confirmed: bool,
    pub(super) bid: Option<f64>,
    pub(super) ask: Option<f64>,
    pub(super) chart_left_visible_bar_time: Option<i64>,
    pub(super) chart_right_visible_bar_time: Option<i64>,
    pub(super) include_snapshot: bool,
}

#[derive(Debug, Deserialize)]
pub(super) struct RealtimeTickInput {
    pub(super) time: i64,
    pub(super) price: f64,
    pub(super) volume: f64,
    pub(super) bid: Option<f64>,
    pub(super) ask: Option<f64>,
    pub(super) is_confirmed: bool,
    pub(super) chart_left_visible_bar_time: Option<i64>,
    pub(super) chart_right_visible_bar_time: Option<i64>,
    pub(super) include_snapshot: bool,
}

#[derive(Debug, Clone)]
pub(super) struct BarUpdate {
    pub(super) bar: BarData,
    pub(super) is_new_bar: bool,
    pub(super) is_confirmed: bool,
    pub(super) confirmed_bar: Option<BarData>,
}

#[derive(Debug, Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub(super) enum RealtimeWsEvent {
    Delta {
        session_id: String,
        delta: RealtimeDelta,
    },
    Snapshot {
        session_id: String,
        snapshot: serde_json::Value,
    },
    Bar {
        session_id: String,
        bar: BarData,
        is_new_bar: bool,
        is_confirmed: bool,
        #[serde(skip_serializing_if = "Option::is_none")]
        confirmed_bar: Option<BarData>,
    },
    Pong,
    Error {
        message: String,
    },
}

#[derive(Debug, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub(super) enum RealtimeWsRequest {
    Update {
        bar: BarData,
        is_new_bar: bool,
        is_confirmed: bool,
        #[serde(default)]
        bid: Option<f64>,
        #[serde(default)]
        ask: Option<f64>,
        #[serde(default)]
        chart_left_visible_bar_time: Option<i64>,
        #[serde(default)]
        chart_right_visible_bar_time: Option<i64>,
        #[serde(default)]
        include_snapshot: bool,
    },
    Tick {
        time: i64,
        price: f64,
        #[serde(default)]
        volume: Option<f64>,
        #[serde(default)]
        bid: Option<f64>,
        #[serde(default)]
        ask: Option<f64>,
        #[serde(default)]
        is_confirmed: Option<bool>,
        #[serde(default)]
        chart_left_visible_bar_time: Option<i64>,
        #[serde(default)]
        chart_right_visible_bar_time: Option<i64>,
        #[serde(default)]
        include_snapshot: bool,
    },
    Snapshot,
    Ping,
}

#[derive(Debug)]
pub(super) struct UpdateResult {
    pub(super) delta: RealtimeDelta,
    pub(super) snapshot: Option<RealtimeSnapshot>,
    pub(super) events: Vec<serde_json::Value>,
    pub(super) broadcaster: broadcast::Sender<serde_json::Value>,
    pub(super) rate_limit: Option<RateLimitInfo>,
}

mod bars;
mod history_state;
mod rate_limit;
mod runtime_state;
mod snapshot;
mod viewport;

pub(super) use bars::{apply_execution_model, bar_from_data, bar_to_data};
pub(super) use history_state::{
    merge_history_bars, update_history_with_bar, update_history_with_confirmed_bar,
};
pub(super) use rate_limit::{
    handler_error_to_response, insert_rate_limit_headers, touch_and_check_rate_limit,
};
pub(super) use runtime_state::{rebuild_interpreter, update_runtime_performance};
pub(super) use snapshot::update_from_snapshot;
pub(super) use viewport::apply_viewport_update;
