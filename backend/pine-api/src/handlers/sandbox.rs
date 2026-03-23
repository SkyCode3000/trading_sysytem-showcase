//! Sandbox execution handlers — Python script runner, web fetch, web search

use axum::{extract::State, http::StatusCode, Json};
use serde::{Deserialize, Serialize};
use tokio::process::Command;

use crate::auth::AuthUser;
use crate::error::ApiError;
use crate::handlers::common::{error_response, ErrorResponse};
use crate::state::AppState;

const MAX_TIMEOUT_SECS: u64 = 60;
const DEFAULT_TIMEOUT_SECS: u64 = 30;
const MAX_OUTPUT_BYTES: usize = 512_000;
const MAX_FETCH_BYTES: usize = 256_000;

// ─── Python execution ────────────────────────────────────────────────────────

#[derive(Deserialize)]
pub struct RunPythonRequest {
    pub code: String,
    #[serde(default = "default_timeout")]
    pub timeout_secs: u64,
}

fn default_timeout() -> u64 {
    DEFAULT_TIMEOUT_SECS
}

#[derive(Serialize)]
pub struct RunPythonResponse {
    pub stdout: String,
    pub stderr: String,
    pub exit_code: Option<i32>,
    pub images: Vec<String>,
    pub tables: Vec<TableData>,
    pub error: Option<String>,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct TableData {
    pub headers: Vec<String>,
    pub rows: Vec<Vec<serde_json::Value>>,
}

const PYTHON_PREAMBLE: &str = r#"
import sys, os, json, io, base64

_sandbox_dir = os.environ.get('_SANDBOX_DIR', '.')
_sandbox_figures = []
_sandbox_tables = []

# Setup matplotlib with dark theme
try:
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    import matplotlib.ticker as mticker
    _THEME_BG      = '#131722'
    _THEME_SURFACE = '#1e2130'
    _THEME_FG      = '#d1d4dc'
    _THEME_MUTED   = '#787b86'
    _THEME_BORDER  = '#2a2e39'
    _THEME_PRIMARY = '#2962ff'
    _THEME_GREEN   = '#26a69a'
    _THEME_RED     = '#ef5350'
    _THEME_AMBER   = '#ff9800'
    _THEME_BLUE    = '#42a5f5'
    plt.rcParams.update({
        'figure.facecolor': _THEME_BG,
        'axes.facecolor': _THEME_SURFACE,
        'axes.edgecolor': _THEME_BORDER,
        'axes.labelcolor': _THEME_FG,
        'axes.titlecolor': _THEME_FG,
        'xtick.color': _THEME_MUTED,
        'ytick.color': _THEME_MUTED,
        'xtick.labelcolor': _THEME_MUTED,
        'ytick.labelcolor': _THEME_MUTED,
        'grid.color': _THEME_BORDER,
        'grid.alpha': 0.4,
        'text.color': _THEME_FG,
        'legend.facecolor': _THEME_SURFACE,
        'legend.edgecolor': _THEME_BORDER,
        'legend.labelcolor': _THEME_FG,
        'figure.edgecolor': _THEME_BG,
        'savefig.facecolor': _THEME_BG,
        'savefig.edgecolor': _THEME_BG,
        'axes.prop_cycle': matplotlib.cycler(color=[_THEME_PRIMARY, _THEME_GREEN, _THEME_BLUE, _THEME_AMBER, _THEME_RED, '#a78bfa', '#f472b6', '#fb923c']),
        'axes.spines.top': False,
        'axes.spines.right': False,
    })
except ImportError:
    pass

# Patch matplotlib to save figures instead of showing
try:
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    _orig_show = plt.show
    _fig_counter = [0]
    def _sandbox_show(*a, **kw):
        for num in plt.get_fignums():
            path = os.path.join(_sandbox_dir, f'fig_{_fig_counter[0]}.png')
            fig = plt.figure(num)
            plt.figure(num).savefig(path, dpi=120, bbox_inches='tight',
                                     facecolor=fig.get_facecolor(), edgecolor='none')
            _sandbox_figures.append(path)
            _fig_counter[0] += 1
        plt.close('all')
    plt.show = _sandbox_show
except ImportError:
    pass

def display(obj, title=None):
    """Display a DataFrame, dict, or list of dicts as a table."""
    try:
        import pandas as pd
        if isinstance(obj, pd.DataFrame):
            headers = list(obj.columns)
            rows = []
            for _, row in obj.iterrows():
                rows.append([None if pd.isna(v) else v for v in row.tolist()])
            _sandbox_tables.append({'headers': headers, 'rows': rows, 'title': title})
            print(obj.to_string())
            return
        if isinstance(obj, pd.Series):
            df = obj.to_frame()
            display(df, title)
            return
    except ImportError:
        pass
    if isinstance(obj, dict):
        _sandbox_tables.append({
            'headers': list(obj.keys()),
            'rows': [list(obj.values())],
            'title': title,
        })
    elif isinstance(obj, list) and len(obj) > 0 and isinstance(obj[0], dict):
        headers = list(obj[0].keys())
        rows = [[item.get(h) for h in headers] for item in obj]
        _sandbox_tables.append({'headers': headers, 'rows': rows, 'title': title})
    print(obj)

# ──── user code ────
"#;

const PYTHON_EPILOGUE: &str = r#"
# ──── sandbox epilogue ────
import json as _json, base64 as _b64
_meta = {'figures': [], 'tables': _sandbox_tables}
for _p in _sandbox_figures:
    try:
        with open(_p, 'rb') as _f:
            _meta['figures'].append(_b64.b64encode(_f.read()).decode())
    except Exception:
        pass
print('\n__SANDBOX_META__' + _json.dumps(_meta))
"#;

pub async fn execute_python(code: &str, timeout_secs: u64) -> RunPythonResponse {
    let timeout = timeout_secs.min(MAX_TIMEOUT_SECS);
    let run_id = uuid::Uuid::new_v4().to_string();
    let sandbox_dir = std::env::temp_dir().join("pine_sandbox").join(&run_id);
    if tokio::fs::create_dir_all(&sandbox_dir).await.is_err() {
        return RunPythonResponse {
            stdout: String::new(),
            stderr: String::new(),
            exit_code: None,
            images: vec![],
            tables: vec![],
            error: Some("Failed to create sandbox dir".into()),
        };
    }
    let full_code = format!("{}\n{}\n{}", PYTHON_PREAMBLE, code, PYTHON_EPILOGUE);
    let script_path = sandbox_dir.join("script.py");
    if tokio::fs::write(&script_path, &full_code).await.is_err() {
        return RunPythonResponse {
            stdout: String::new(),
            stderr: String::new(),
            exit_code: None,
            images: vec![],
            tables: vec![],
            error: Some("Failed to write script".into()),
        };
    }
    let python_cmd = find_python().await;
    let result = tokio::time::timeout(
        std::time::Duration::from_secs(timeout),
        Command::new(&python_cmd)
            .arg(&script_path)
            .env("_SANDBOX_DIR", sandbox_dir.to_str().unwrap_or("."))
            .env("PYTHONIOENCODING", "utf-8")
            .output(),
    )
    .await;
    let cleanup_dir = sandbox_dir.clone();
    tokio::spawn(async move {
        let _ = tokio::fs::remove_dir_all(cleanup_dir).await;
    });
    match result {
        Ok(Ok(output)) => {
            let raw_stdout = String::from_utf8_lossy(&output.stdout);
            let stderr = String::from_utf8_lossy(&output.stderr);
            let (stdout, images, tables) = parse_sandbox_output(&raw_stdout);
            RunPythonResponse {
                stdout: truncate_str(&stdout, MAX_OUTPUT_BYTES),
                stderr: truncate_str(&stderr.to_string(), MAX_OUTPUT_BYTES),
                exit_code: output.status.code(),
                images,
                tables,
                error: None,
            }
        }
        Ok(Err(e)) => RunPythonResponse {
            stdout: String::new(),
            stderr: String::new(),
            exit_code: None,
            images: vec![],
            tables: vec![],
            error: Some(format!("Failed to execute Python: {e}")),
        },
        Err(_) => RunPythonResponse {
            stdout: String::new(),
            stderr: format!("Timed out after {timeout}s"),
            exit_code: None,
            images: vec![],
            tables: vec![],
            error: Some(format!("Execution timed out after {timeout}s")),
        },
    }
}

pub async fn run_python(
    State(_state): State<AppState>,
    _auth: AuthUser,
    Json(req): Json<RunPythonRequest>,
) -> Result<Json<RunPythonResponse>, (StatusCode, Json<ErrorResponse>)> {
    Ok(Json(execute_python(&req.code, req.timeout_secs).await))
}

fn parse_sandbox_output(raw: &str) -> (String, Vec<String>, Vec<TableData>) {
    let marker = "__SANDBOX_META__";
    if let Some(pos) = raw.rfind(marker) {
        let stdout = raw[..pos].trim_end().to_string();
        let meta_json = &raw[pos + marker.len()..];
        if let Ok(meta) = serde_json::from_str::<serde_json::Value>(meta_json) {
            let images = meta
                .get("figures")
                .and_then(|v| v.as_array())
                .map(|arr| {
                    arr.iter()
                        .filter_map(|v| v.as_str().map(String::from))
                        .collect()
                })
                .unwrap_or_default();

            let tables: Vec<TableData> = meta
                .get("tables")
                .and_then(|v| serde_json::from_value(v.clone()).ok())
                .unwrap_or_default();

            return (stdout, images, tables);
        }
        (stdout, vec![], vec![])
    } else {
        (raw.to_string(), vec![], vec![])
    }
}

async fn find_python() -> String {
    // Try common Python executables
    for cmd in ["python", "python3", "py"] {
        if let Ok(output) = Command::new(cmd).arg("--version").output().await {
            if output.status.success() {
                return cmd.to_string();
            }
        }
    }
    "python".to_string()
}

fn truncate_str(s: &str, max_bytes: usize) -> String {
    if s.len() <= max_bytes {
        s.to_string()
    } else {
        let truncated = &s[..max_bytes];
        format!("{}\n... (truncated, {} bytes total)", truncated, s.len())
    }
}

// ─── Web fetch ───────────────────────────────────────────────────────────────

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

// ─── Web search (DuckDuckGo) ─────────────────────────────────────────────────

#[derive(Deserialize)]
pub struct WebSearchRequest {
    pub query: String,
    #[serde(default = "default_num_results")]
    pub num_results: usize,
}

fn default_num_results() -> usize {
    5
}

#[derive(Serialize)]
pub struct WebSearchResponse {
    pub results: Vec<SearchResult>,
    pub error: Option<String>,
}

#[derive(Serialize, Clone)]
pub struct SearchResult {
    pub title: String,
    pub url: String,
    pub snippet: String,
}

pub async fn execute_web_search(query: &str, num_results: usize) -> WebSearchResponse {
    let num = num_results.min(10);
    let client = match reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(12))
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36")
        .build()
    {
        Ok(c) => c,
        Err(e) => return WebSearchResponse { results: vec![], error: Some(e.to_string()) },
    };

    let mut results: Vec<SearchResult> = Vec::new();

    let json_url = format!(
        "https://api.duckduckgo.com/?q={}&format=json&no_html=1&skip_disambig=1",
        urlencoding::encode(query)
    );
    if let Ok(resp) = client.get(&json_url).send().await {
        if resp.status().is_success() {
            if let Ok(text) = resp.text().await {
                if let Ok(json) = serde_json::from_str::<serde_json::Value>(&text) {
                    results = parse_ddg_json(&json, num);
                }
            }
        }
    }

    if results.is_empty() {
        let html_url = format!(
            "https://html.duckduckgo.com/html/?q={}",
            urlencoding::encode(query)
        );
        if let Ok(resp) = client
            .get(&html_url)
            .header("Accept", "text/html,application/xhtml+xml")
            .header("Accept-Language", "en-US,en;q=0.9,ru;q=0.8")
            .header("Referer", "https://duckduckgo.com/")
            .send()
            .await
        {
            if resp.status().is_success() {
                if let Ok(html) = resp.text().await {
                    results = parse_ddg_results(&html, num);
                }
            }
        }
    }

    if results.is_empty() {
        WebSearchResponse {
            results: vec![],
            error: Some(format!("Search returned no results for: {query}. Try using run_python with requests to fetch data directly from an API.")),
        }
    } else {
        WebSearchResponse {
            results,
            error: None,
        }
    }
}

pub async fn web_search(
    State(_state): State<AppState>,
    _auth: AuthUser,
    Json(req): Json<WebSearchRequest>,
) -> Result<Json<WebSearchResponse>, (StatusCode, Json<ErrorResponse>)> {
    Ok(Json(execute_web_search(&req.query, req.num_results).await))
}

fn parse_ddg_json(json: &serde_json::Value, max: usize) -> Vec<SearchResult> {
    let mut results = Vec::new();

    // Abstract (instant answer)
    if let (Some(text), Some(url)) = (
        json.get("Abstract")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty()),
        json.get("AbstractURL")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty()),
    ) {
        let title = json
            .get("Heading")
            .and_then(|v| v.as_str())
            .unwrap_or("Result");
        results.push(SearchResult {
            title: title.to_string(),
            url: url.to_string(),
            snippet: text.to_string(),
        });
    }

    // RelatedTopics
    if let Some(topics) = json.get("RelatedTopics").and_then(|v| v.as_array()) {
        for topic in topics.iter().take(max.saturating_sub(results.len())) {
            let text = topic
                .get("Text")
                .and_then(|v| v.as_str())
                .unwrap_or_default();
            let url = topic
                .get("FirstURL")
                .and_then(|v| v.as_str())
                .unwrap_or_default();
            if !text.is_empty() && !url.is_empty() {
                let (title, snippet) = if let Some(pos) = text.find(" - ") {
                    (&text[..pos], &text[pos + 3..])
                } else {
                    (text, "")
                };
                results.push(SearchResult {
                    title: title.to_string(),
                    url: url.to_string(),
                    snippet: snippet.to_string(),
                });
            }
        }
    }

    results
}

fn parse_ddg_results(html: &str, max: usize) -> Vec<SearchResult> {
    let mut results = Vec::new();
    let mut pos = 0;

    // DuckDuckGo HTML lite: each result block starts with <a rel="nofollow" class="result__a" href="...">
    // We find the opening <a tag that contains class="result__a", then extract href from that same tag.
    while results.len() < max {
        // Find next occurrence of result__a class
        let marker = "result__a";
        let Some(m_off) = html[pos..].find(marker) else {
            break;
        };
        let abs_m = pos + m_off;

        // Walk back to find the opening < of this <a tag
        let tag_open = match html[..abs_m].rfind('<') {
            Some(i) => i,
            None => {
                pos = abs_m + marker.len();
                continue;
            }
        };

        // Find the closing > of this opening tag
        let Some(tag_close_off) = html[abs_m..].find('>') else {
            pos = abs_m + marker.len();
            continue;
        };
        let tag_close = abs_m + tag_close_off;
        let tag_text = &html[tag_open..=tag_close];

        // Extract href from the tag
        let href = if let Some(href_pos) = tag_text.find("href=\"") {
            let start = href_pos + 6;
            let end = tag_text[start..]
                .find('"')
                .map(|i| start + i)
                .unwrap_or(start);
            let raw = &tag_text[start..end];
            // Skip internal DDG navigation links
            if raw == "/html/" || raw == "/" || raw.starts_with("/html/?") {
                pos = tag_close + 1;
                continue;
            }
            decode_ddg_url(raw)
        } else {
            pos = tag_close + 1;
            continue;
        };

        // Skip non-http URLs
        if !href.starts_with("http") {
            pos = tag_close + 1;
            continue;
        }

        // Title is between > and </a>
        let title_start = tag_close + 1;
        let title_end = html[title_start..]
            .find("</a>")
            .map(|i| title_start + i)
            .unwrap_or(title_start);
        let title = html_decode(&strip_html_tags(&html[title_start..title_end]));

        if title.is_empty() {
            pos = title_end + 1;
            continue;
        }

        // Snippet: find result__snippet in next ~2000 chars
        let search_window = title_end + title_end.min(html.len()).min(2000);
        let search_end = search_window.min(html.len());
        let snippet = if let Some(snip_off) = html[title_end..search_end].find("result__snippet") {
            let abs_snip = title_end + snip_off;
            let snip_tag_end = html[abs_snip..]
                .find('>')
                .map(|i| abs_snip + i + 1)
                .unwrap_or(abs_snip);
            let snip_close = html[snip_tag_end..]
                .find("</")
                .map(|i| snip_tag_end + i)
                .unwrap_or(snip_tag_end);
            html_decode(&strip_html_tags(&html[snip_tag_end..snip_close]))
        } else {
            String::new()
        };

        results.push(SearchResult {
            title,
            url: href,
            snippet,
        });
        pos = title_end + 1;
    }

    results
}

fn decode_ddg_url(raw: &str) -> String {
    // DuckDuckGo wraps URLs: //duckduckgo.com/l/?uddg=<encoded>&...
    if let Some(uddg_pos) = raw.find("uddg=") {
        let start = uddg_pos + 5;
        let end = raw[start..]
            .find('&')
            .map(|i| start + i)
            .unwrap_or(raw.len());
        urlencoding::decode(&raw[start..end])
            .map(|s| s.to_string())
            .unwrap_or_else(|_| raw.to_string())
    } else if raw.starts_with("//") {
        format!("https:{raw}")
    } else {
        raw.to_string()
    }
}

fn strip_html_tags(s: &str) -> String {
    let mut result = String::with_capacity(s.len());
    let mut in_tag = false;
    for ch in s.chars() {
        if ch == '<' {
            in_tag = true;
        } else if ch == '>' {
            in_tag = false;
        } else if !in_tag {
            result.push(ch);
        }
    }
    result.trim().to_string()
}

fn html_decode(s: &str) -> String {
    s.replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&nbsp;", " ")
}
