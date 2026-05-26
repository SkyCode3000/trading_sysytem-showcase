use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::ops::OpsCapability;

#[derive(Debug, Serialize)]
pub struct OpsCapabilitiesResponse {
    pub capabilities: Vec<OpsCapability>,
}

#[derive(Debug, Deserialize)]
pub struct OpsExecuteRequest {
    pub capability_id: String,
    pub surface: Option<String>,
    pub request_id: Option<String>,
    pub confirmation_token: Option<String>,
    pub confirmation_chat_id: Option<String>,
    #[serde(default)]
    pub params: Value,
}

#[derive(Debug, Clone, Serialize)]
pub struct OpsExecuteResponse {
    pub execution_id: String,
    pub capability_id: String,
    pub status: String,
    pub result: Value,
}
