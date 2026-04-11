use super::*;

pub(in crate::handlers::ws_gateway) async fn execute_tool(
    name: &str,
    args: &serde_json::Value,
) -> (String, Vec<String>, Vec<serde_json::Value>) {
    match name {
        "run_python" => {
            let code = args.get("code").and_then(|v| v.as_str()).unwrap_or("");
            let timeout = args
                .get("timeout_secs")
                .and_then(|v| v.as_u64())
                .unwrap_or(30);
            if code.is_empty() {
                return ("Error: no code provided".into(), vec![], vec![]);
            }
            let res = execute_python(code, timeout).await;
            let mut text = res.stdout.clone();
            if let Some(e) = &res.error {
                text = format!("Error: {e}");
            } else if !res.stderr.is_empty() {
                text = format!("{text}\n\nSTDERR:\n{}", res.stderr);
            }
            if text.is_empty() {
                text = "(no output)".into();
            }
            let tables: Vec<serde_json::Value> = res
                .tables
                .iter()
                .filter_map(|t| serde_json::to_value(t).ok())
                .collect();
            (text, res.images, tables)
        }
        "web_search" => {
            let query = args.get("query").and_then(|v| v.as_str()).unwrap_or("");
            let num = args
                .get("num_results")
                .and_then(|v| v.as_u64())
                .unwrap_or(5) as usize;
            if query.is_empty() {
                return ("Error: no query provided".into(), vec![], vec![]);
            }
            let res = execute_web_search(query, num).await;
            let text = if let Some(e) = res.error {
                format!("Search error: {e}")
            } else if res.results.is_empty() {
                "No results found.".into()
            } else {
                res.results
                    .iter()
                    .enumerate()
                    .map(|(i, r)| {
                        format!("{}. **{}**\n   {}\n   {}", i + 1, r.title, r.url, r.snippet)
                    })
                    .collect::<Vec<_>>()
                    .join("\n\n")
            };
            (text, vec![], vec![])
        }
        "fetch_url" => {
            let url = args.get("url").and_then(|v| v.as_str()).unwrap_or("");
            if url.is_empty() {
                return ("Error: no URL provided".into(), vec![], vec![]);
            }
            let res = execute_web_fetch(url, None).await;
            let text = if let Some(e) = res.error {
                format!("Fetch error: {e}")
            } else {
                let content = if res.content.len() > 50000 {
                    &res.content[..50000]
                } else {
                    &res.content
                };
                format!(
                    "Status: {}\nContent-Type: {}\n\n{}",
                    res.status,
                    res.content_type.as_deref().unwrap_or("unknown"),
                    content
                )
            };
            (text, vec![], vec![])
        }
        _ => (format!("Unknown tool: {name}"), vec![], vec![]),
    }
}
