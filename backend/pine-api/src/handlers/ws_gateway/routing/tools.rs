use super::*;

const MAX_TOOL_TEXT_CHARS: usize = 8_000;
const MAX_FETCH_CONTENT_CHARS: usize = 12_000;
const MAX_WEB_SEARCH_RESULTS: usize = 5;

fn compact_tool_text(text: &str, max_chars: usize) -> String {
    let total_chars = text.chars().count();
    if total_chars <= max_chars {
        return text.to_string();
    }

    let truncated: String = text.chars().take(max_chars).collect();
    format!(
        "{truncated}\n\n[trimmed {} chars to save AI tokens]",
        total_chars - max_chars
    )
}

fn python_error_guidance(stderr: &str) -> Option<&'static str> {
    if stderr.contains("Missing optional dependency 'tabulate'")
        || stderr.contains("Missing optional dependency \"tabulate\"")
        || stderr.contains("No module named 'tabulate'")
        || stderr.contains("No module named \"tabulate\"")
    {
        return Some(
            "Tool guidance: tabulate is not installed in this sandbox. Do not use pandas DataFrame.to_markdown(). Retry with display(dataframe_or_rows, title=\"...\") so the app can render a native table, or use DataFrame.to_string() for plain text.",
        );
    }

    if stderr.contains("ModuleNotFoundError") {
        if stderr.contains("No module named 'yfinance'")
            || stderr.contains("No module named \"yfinance\"")
        {
            return Some(
                "Tool guidance: yfinance is not installed in this sandbox. Do not infer market conclusions from this failed run. Retry with available libraries: requests, pandas, numpy, matplotlib, and mplfinance. For crypto market data, use Binance public REST endpoints such as https://api.binance.com/api/v3/klines or /api/v3/ticker/24hr.",
            );
        }

        return Some(
            "Tool guidance: a requested Python module is not installed in this sandbox. Do not infer conclusions from this failed run. Retry with available libraries or state that the data could not be validated.",
        );
    }

    None
}

pub(in crate::handlers::ws_gateway) async fn execute_tool(
    name: &str,
    args: &serde_json::Value,
    theme_id: Option<&str>,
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
            let res = execute_python_with_theme(code, timeout, theme_id).await;
            let mut text = res.stdout.clone();
            if let Some(e) = &res.error {
                text = format!("Error: {e}");
            } else if !res.stderr.is_empty() {
                text = format!("{text}\n\nSTDERR:\n{}", res.stderr);
            }
            if let Some(guidance) = python_error_guidance(&res.stderr) {
                text = format!("{text}\n\n{guidance}");
            }
            if text.is_empty() {
                text = "(no output)".into();
            }
            text = compact_tool_text(&text, MAX_TOOL_TEXT_CHARS);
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
            let num = num.min(MAX_WEB_SEARCH_RESULTS);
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
            (
                compact_tool_text(&text, MAX_TOOL_TEXT_CHARS),
                vec![],
                vec![],
            )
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
                let content = compact_tool_text(&res.content, MAX_FETCH_CONTENT_CHARS);
                format!(
                    "Status: {}\nContent-Type: {}\n\n{}",
                    res.status,
                    res.content_type.as_deref().unwrap_or("unknown"),
                    content
                )
            };
            (
                compact_tool_text(&text, MAX_TOOL_TEXT_CHARS),
                vec![],
                vec![],
            )
        }
        _ => (format!("Unknown tool: {name}"), vec![], vec![]),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn adds_yfinance_retry_guidance_for_missing_module() {
        let stderr =
            "Traceback (most recent call last):\nModuleNotFoundError: No module named 'yfinance'";
        let guidance = python_error_guidance(stderr).unwrap();

        assert!(guidance.contains("yfinance is not installed"));
        assert!(guidance.contains("Do not infer market conclusions"));
        assert!(guidance.contains("Binance public REST"));
    }

    #[test]
    fn adds_generic_retry_guidance_for_other_missing_modules() {
        let stderr = "ModuleNotFoundError: No module named 'unknown_pkg'";
        let guidance = python_error_guidance(stderr).unwrap();

        assert!(guidance.contains("requested Python module is not installed"));
        assert!(guidance.contains("Retry with available libraries"));
    }

    #[test]
    fn adds_tabulate_retry_guidance_for_markdown_tables() {
        let stderr = "ImportError: Missing optional dependency 'tabulate'. Use pip or conda to install tabulate.";
        let guidance = python_error_guidance(stderr).unwrap();

        assert!(guidance.contains("tabulate is not installed"));
        assert!(guidance.contains("Do not use pandas DataFrame.to_markdown"));
        assert!(guidance.contains("display(dataframe_or_rows"));
    }
}
