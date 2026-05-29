use super::*;
use serde_json::json;

#[path = "tests/confirmation_flow.rs"]
mod confirmation_flow;
#[path = "tests/context_refresh.rs"]
mod context_refresh;
#[path = "tests/parser_commands.rs"]
mod parser_commands;
#[path = "tests/render_bot_scan.rs"]
mod render_bot_scan;
#[path = "tests/render_market_stats.rs"]
mod render_market_stats;
#[path = "tests/render_navigation.rs"]
mod render_navigation;
#[path = "tests/render_settings.rs"]
mod render_settings;
#[path = "tests/render_strategy.rs"]
mod render_strategy;
