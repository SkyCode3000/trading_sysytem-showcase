//! Sandbox execution handlers: Python script runner, web fetch, web search.

use axum::{extract::State, http::StatusCode, Json};
use serde::{Deserialize, Serialize};
use tokio::process::Command;

use crate::auth::AuthUser;
use crate::handlers::common::ErrorResponse;
use crate::state::AppState;

mod html;
mod python;
mod shared;
mod web_fetch;
mod web_search;

pub use python::{execute_python, run_python, RunPythonRequest, RunPythonResponse, TableData};
pub use web_fetch::{execute_web_fetch, web_fetch, WebFetchRequest, WebFetchResponse};
pub use web_search::{
    execute_web_search, web_search, SearchResult, WebSearchRequest, WebSearchResponse,
};
