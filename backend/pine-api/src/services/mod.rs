//! Service-layer orchestration shared by HTTP handlers and background flows.

pub mod ai;
pub(crate) mod ai_context_budget;
pub mod auth;
pub mod chart_render;
pub mod chart_snapshots;
pub mod compile;
pub mod control_input;
pub mod data;
pub mod delivery_audit;
pub mod delivery_destinations;
pub mod delivery_retries;
pub mod delivery_routes;
pub(crate) mod input_schema;
pub mod integration_events;
pub mod notifications;
pub mod ops;
pub mod profile;
pub mod speech_transcription;
pub(crate) mod syminfo;
pub mod telegram;
pub mod telegram_control;
pub mod telegram_control_commands;
pub mod telegram_message_templates;
pub mod telegram_signal_cards;
pub mod telegram_signal_lifecycle;
