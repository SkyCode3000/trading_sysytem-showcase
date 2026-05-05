//! Service-layer orchestration shared by HTTP handlers and background flows.

pub mod ai;
pub mod auth;
pub mod compile;
pub mod data;
pub(crate) mod input_schema;
pub mod notifications;
pub mod profile;
pub(crate) mod syminfo;
pub mod telegram;
