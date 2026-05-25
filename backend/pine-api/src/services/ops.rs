use serde::Serialize;

use crate::ops::{capability_catalog, OpsCapability};

#[derive(Debug, Serialize)]
pub struct OpsCapabilitiesResponse {
    pub capabilities: Vec<OpsCapability>,
}

pub async fn list_capabilities() -> OpsCapabilitiesResponse {
    OpsCapabilitiesResponse {
        capabilities: capability_catalog(),
    }
}
