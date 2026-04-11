use super::html::{decode_ddg_url, html_decode, strip_html_tags};
use super::*;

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
