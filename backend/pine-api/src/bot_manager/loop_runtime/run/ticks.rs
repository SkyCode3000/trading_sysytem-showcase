use super::*;

pub(super) fn tick_signature(time: i64, price: f64, volume: f64) -> String {
    format!("{time}:{price}:{volume}")
}

pub(super) fn accept_market_tick(
    time: i64,
    price: f64,
    volume: f64,
    last_tick_time: &mut Option<i64>,
    last_tick_signature: &mut Option<String>,
) -> bool {
    match *last_tick_time {
        None => {
            *last_tick_signature = Some(tick_signature(time, price, volume));
        }
        Some(last_time) if time > last_time => {
            *last_tick_signature = Some(tick_signature(time, price, volume));
        }
        Some(last_time) if time < last_time => return false,
        Some(_) => {
            let signature = tick_signature(time, price, volume);
            if Some(signature.clone()) == *last_tick_signature {
                return false;
            }
            *last_tick_signature = Some(signature);
        }
    }
    *last_tick_time = Some(time);
    true
}

pub(super) fn strategy_tick_signature(
    execution_mode: BotExecutionMode,
    time: i64,
    price: f64,
    tick_signature: &str,
) -> Option<String> {
    match execution_mode {
        BotExecutionMode::BarClose => None,
        BotExecutionMode::Intrabar => Some(format!("{time}:{price}")),
        BotExecutionMode::TickDriven => Some(tick_signature.to_string()),
    }
}

pub(super) fn seed_tick_aggregator(
    aggregator: Option<&mut TickAggregator>,
    last_bar: Option<&Bar>,
) {
    if let (Some(aggregator), Some(last_bar)) = (aggregator, last_bar) {
        aggregator.seed_with_bar(Bar {
            time: last_bar.time,
            open: last_bar.open,
            high: last_bar.high,
            low: last_bar.low,
            close: last_bar.close,
            close_time: last_bar.close_time,
            volume: last_bar.volume,
        });
    }
}
