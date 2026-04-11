use super::shared::*;
use super::*;

#[derive(Deserialize)]
pub struct WebFetchRequest {
    pub url: String,
    #[serde(default)]
    pub max_bytes: Option<usize>,
}

#[derive(Serialize)]
pub struct WebFetchResponse {
    pub content: String,
    pub status: u16,
    pub content_type: Option<String>,
    pub error: Option<String>,
}

pub async fn execute_web_fetch(url: &str, max_bytes: Option<usize>) -> WebFetchResponse {
    let max = max_bytes.unwrap_or(MAX_FETCH_BYTES).min(MAX_FETCH_BYTES);
    let client = match reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .user_agent("Mozilla/5.0 (compatible; PineTerminal/1.0)")
        .build()
    {
        Ok(c) => c,
        Err(e) => {
            return WebFetchResponse {
                content: String::new(),
                status: 0,
                content_type: None,
                error: Some(e.to_string()),
            }
        }
    };
    match client.get(url).send().await {
        Ok(resp) => {
            let status = resp.status().as_u16();
            let ct = resp
                .headers()
                .get("content-type")
                .and_then(|v| v.to_str().ok())
                .map(String::from);
            let body = resp.text().await.unwrap_or_default();
            WebFetchResponse {
                content: truncate_str(&body, max),
                status,
                content_type: ct,
                error: None,
            }
        }
        Err(e) => WebFetchResponse {
            content: String::new(),
            status: 0,
            content_type: None,
            error: Some(format!("Fetch failed: {e}")),
        },
    }
}

pub async fn web_fetch(
    State(_state): State<AppState>,
    _auth: AuthUser,
    Json(req): Json<WebFetchRequest>,
) -> Result<Json<WebFetchResponse>, (StatusCode, Json<ErrorResponse>)> {
    Ok(Json(execute_web_fetch(&req.url, req.max_bytes).await))
}

// в”Ђв”Ђв”Ђ Web search (DuckDuckGo) в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ
