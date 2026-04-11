use super::timeframes::{
    is_price_based_timeframe, parse_tick_count, parse_timeframe_spec, TimeframeSpec,
};
use super::*;

#[derive(Debug, Clone)]
pub struct TickAggregation {
    pub bar: Bar,
    pub is_new_bar: bool,
    pub confirmed_bar: Option<Bar>,
    pub is_confirmed: bool,
    pub bar_close_time: Option<i64>,
    pub confirmed_close_time: Option<i64>,
}

#[derive(Debug, Clone)]
enum TickAggregationMode {
    TimeBased {
        spec: TimeframeSpec,
        current_start: Option<i64>,
        current_bar: Option<Bar>,
    },
    TickBased {
        ticks_per_bar: u64,
        ticks_in_bar: u64,
        current_bar: Option<Bar>,
    },
    PriceBased,
}

#[derive(Debug, Clone)]
pub struct TickAggregator {
    mode: TickAggregationMode,
}

impl TickAggregator {
    pub fn new(timeframe: &str) -> Result<Self, String> {
        if is_price_based_timeframe(timeframe) {
            return Ok(Self {
                mode: TickAggregationMode::PriceBased,
            });
        }
        if timeframe.trim().to_uppercase().ends_with('T') {
            let ticks_per_bar = parse_tick_count(timeframe)?;
            return Ok(Self {
                mode: TickAggregationMode::TickBased {
                    ticks_per_bar,
                    ticks_in_bar: 0,
                    current_bar: None,
                },
            });
        }
        let spec = parse_timeframe_spec(timeframe)?;
        Ok(Self {
            mode: TickAggregationMode::TimeBased {
                spec,
                current_start: None,
                current_bar: None,
            },
        })
    }

    pub fn update_tick(
        &mut self,
        time_ms: i64,
        price: f64,
        volume: f64,
    ) -> Result<TickAggregation, String> {
        match &mut self.mode {
            TickAggregationMode::PriceBased => {
                let bar = Bar {
                    time: time_ms,
                    open: price,
                    high: price,
                    low: price,
                    close: price,
                    close_time: None,
                    volume,
                };
                Ok(TickAggregation {
                    bar,
                    is_new_bar: true,
                    confirmed_bar: None,
                    is_confirmed: false,
                    bar_close_time: None,
                    confirmed_close_time: None,
                })
            }
            TickAggregationMode::TickBased {
                ticks_per_bar,
                ticks_in_bar,
                current_bar,
            } => {
                let mut is_new_bar = false;
                if *ticks_in_bar >= *ticks_per_bar {
                    *ticks_in_bar = 0;
                    *current_bar = None;
                }

                let mut bar = current_bar.clone().unwrap_or_else(|| {
                    is_new_bar = true;
                    Bar {
                        time: time_ms,
                        open: price,
                        high: price,
                        low: price,
                        close: price,
                        close_time: None,
                        volume: 0.0,
                    }
                });

                if is_new_bar {
                    bar.time = time_ms;
                    bar.open = price;
                    bar.high = price;
                    bar.low = price;
                    bar.close = price;
                    bar.volume = 0.0;
                } else {
                    bar.high = bar.high.max(price);
                    bar.low = bar.low.min(price);
                    bar.close = price;
                }
                bar.volume += volume;

                *ticks_in_bar = ticks_in_bar.saturating_add(1);
                let is_confirmed = *ticks_in_bar >= *ticks_per_bar;
                *current_bar = Some(bar.clone());

                Ok(TickAggregation {
                    bar,
                    is_new_bar,
                    confirmed_bar: None,
                    is_confirmed,
                    bar_close_time: is_confirmed.then_some(time_ms),
                    confirmed_close_time: None,
                })
            }
            TickAggregationMode::TimeBased {
                spec,
                current_start,
                current_bar,
            } => {
                let start = spec
                    .align_start(time_ms)
                    .ok_or_else(|| "Failed to align timeframe".to_string())?;
                match *current_start {
                    None => {
                        let bar = Bar {
                            time: start,
                            open: price,
                            high: price,
                            low: price,
                            close: price,
                            close_time: None,
                            volume,
                        };
                        *current_start = Some(start);
                        *current_bar = Some(bar.clone());
                        Ok(TickAggregation {
                            bar,
                            is_new_bar: true,
                            confirmed_bar: None,
                            is_confirmed: false,
                            bar_close_time: None,
                            confirmed_close_time: None,
                        })
                    }
                    Some(curr_start) if start == curr_start => {
                        let mut bar = current_bar.clone().unwrap_or(Bar {
                            time: start,
                            open: price,
                            high: price,
                            low: price,
                            close: price,
                            close_time: None,
                            volume: 0.0,
                        });
                        if bar.time != start {
                            bar.time = start;
                            bar.open = price;
                            bar.high = price;
                            bar.low = price;
                            bar.close = price;
                            bar.volume = 0.0;
                        }
                        bar.high = bar.high.max(price);
                        bar.low = bar.low.min(price);
                        bar.close = price;
                        bar.volume += volume;
                        *current_bar = Some(bar.clone());
                        Ok(TickAggregation {
                            bar,
                            is_new_bar: false,
                            confirmed_bar: None,
                            is_confirmed: false,
                            bar_close_time: None,
                            confirmed_close_time: None,
                        })
                    }
                    Some(curr_start) if start > curr_start => {
                        let confirmed = current_bar.clone();
                        let bar = Bar {
                            time: start,
                            open: price,
                            high: price,
                            low: price,
                            close: price,
                            close_time: None,
                            volume,
                        };
                        *current_start = Some(start);
                        *current_bar = Some(bar.clone());
                        Ok(TickAggregation {
                            bar,
                            is_new_bar: true,
                            confirmed_bar: confirmed,
                            is_confirmed: false,
                            bar_close_time: None,
                            confirmed_close_time: Some(start),
                        })
                    }
                    Some(_) => Err("Tick time is older than current bar".to_string()),
                }
            }
        }
    }

    pub fn current_bar(&self) -> Option<&Bar> {
        match &self.mode {
            TickAggregationMode::TimeBased { current_bar, .. } => current_bar.as_ref(),
            TickAggregationMode::TickBased { current_bar, .. } => current_bar.as_ref(),
            TickAggregationMode::PriceBased => None,
        }
    }

    /// Seed the aggregator with an existing bar (e.g., last historical bar)
    /// so that incoming ticks continue updating that bar instead of creating a new one
    pub fn seed_with_bar(&mut self, bar: Bar) {
        match &mut self.mode {
            TickAggregationMode::TimeBased {
                current_start,
                current_bar,
                ..
            } => {
                *current_start = Some(bar.time);
                *current_bar = Some(bar);
            }
            TickAggregationMode::TickBased {
                current_bar,
                ticks_in_bar,
                ..
            } => {
                *current_bar = Some(bar);
                // Assume 1 tick already in the bar
                *ticks_in_bar = 1;
            }
            TickAggregationMode::PriceBased => {
                // Price-based doesn't maintain state
            }
        }
    }
}
