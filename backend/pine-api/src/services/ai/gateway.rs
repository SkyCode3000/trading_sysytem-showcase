use serde_json::{json, Value};
use thiserror::Error;

use crate::ops::{capability_catalog, OpsRiskLevel, OpsSurface};
use crate::services::query::optional_trimmed;

use super::intent::{AiGatewayRequest, AiIntentMode, AiIntentResult, AiSurface};

#[derive(Debug, Error, PartialEq, Eq)]
pub enum AiGatewayValidationError {
    #[error("AI result confidence must be between 0 and 1")]
    InvalidConfidence,
    #[error("AI proposed unknown capability: {0}")]
    UnknownCapability(String),
    #[error("AI proposed capability that is not available on surface: {0}")]
    SurfaceNotAllowed(String),
    #[error("AI proposed confirmation-gated capability without confirmation: {0}")]
    MissingConfirmation(String),
    #[error("AI route/draft result must include proposed capability id")]
    MissingCapability,
}

pub(crate) fn local_intent_fallback(request: &AiGatewayRequest) -> Option<AiIntentResult> {
    let text = normalize_text(&request.text);

    if matches!(request.surface, AiSurface::Telegram) && asks_for_capabilities_answer(&text) {
        return Some(AiIntentResult::answer(
            "Telegram Control can show bots, strategies, scan status, workspace stats, market data and AI usage. Medium/high-risk actions are drafted through Ops confirmation; paper bot start/stop is owner-audited and can run without confirmation.",
            request.source_refs.clone(),
        ));
    }

    if matches!(request.surface, AiSurface::Telegram) && asks_about_last_context(&text) {
        if let Some(answer) = local_context_answer(request) {
            return Some(AiIntentResult::answer(answer, request.source_refs.clone()));
        }
    }

    if text.is_empty() {
        return Some(AiIntentResult::clarify("Что показать или выполнить?"));
    }

    if matches!(request.surface, AiSurface::Telegram | AiSurface::Ui)
        && asks_for_portfolio_risk(&text)
    {
        return Some(AiIntentResult::route(
            "portfolio.risk_summary",
            json!({ "limit": 100 }),
            0.88,
            false,
            "Show portfolio risk cockpit",
        ));
    }

    if matches!(request.surface, AiSurface::Telegram) && asks_for_bot_start_write(&text) {
        if let Some(bot_id) = extract_bot_id(request, &text) {
            return Some(AiIntentResult::route(
                "bot.start",
                json!({ "bot_id": bot_id }),
                0.82,
                false,
                "Request bot start",
            ));
        }
        return Some(AiIntentResult::route(
            "bot.list",
            json!({ "limit": 10 }),
            0.62,
            false,
            "Show bots before start",
        ));
    }

    if matches!(request.surface, AiSurface::Telegram) && asks_for_bot_stop_write(&text) {
        if let Some(bot_id) = extract_bot_id(request, &text) {
            return Some(AiIntentResult::route(
                "bot.stop",
                json!({ "bot_id": bot_id }),
                0.82,
                false,
                "Request bot stop",
            ));
        }
        return Some(AiIntentResult::route(
            "bot.list",
            json!({ "limit": 10 }),
            0.62,
            false,
            "Show bots before stop",
        ));
    }

    if matches!(request.surface, AiSurface::Telegram) && asks_for_bot_list(&text) {
        return Some(AiIntentResult::route(
            "bot.list",
            json!({}),
            0.92,
            false,
            "Показать список ботов",
        ));
    }

    if matches!(request.surface, AiSurface::Telegram) && asks_for_bot_status(&text) {
        if let Some(bot_id) = extract_bot_id(request, &text) {
            return Some(AiIntentResult::route(
                "bot.status",
                json!({ "bot_id": bot_id }),
                0.87,
                false,
                "Show bot status",
            ));
        }
    }

    if matches!(request.surface, AiSurface::Telegram) && asks_for_strategy_list(&text) {
        return Some(AiIntentResult::route(
            "strategy.list",
            json!({ "limit": 10 }),
            0.9,
            false,
            "Show saved strategies",
        ));
    }

    if matches!(request.surface, AiSurface::Telegram) && asks_for_delivery_events(&text) {
        return Some(AiIntentResult::route(
            "delivery.latest_events",
            json!({ "limit": 10 }),
            0.88,
            false,
            "Показать последние события доставки",
        ));
    }

    if matches!(request.surface, AiSurface::Telegram) && asks_for_strategy_status(&text) {
        if let Some(script_id) = extract_strategy_id(request, &text) {
            return Some(AiIntentResult::route(
                "strategy.status",
                json!({ "script_id": script_id }),
                0.86,
                false,
                "Show strategy control status",
            ));
        }
    }

    if matches!(request.surface, AiSurface::Telegram) && asks_for_strategy_audit(&text) {
        if let Some(script_id) = extract_strategy_id(request, &text) {
            return Some(AiIntentResult::route(
                "strategy.audit",
                json!({ "script_id": script_id }),
                0.84,
                false,
                "Review strategy status",
            ));
        }
        return Some(AiIntentResult::route(
            "strategy.list",
            json!({ "limit": 10 }),
            0.68,
            false,
            "Show strategies before review",
        ));
    }

    if matches!(request.surface, AiSurface::Telegram) && asks_for_strategy_backtest(&text) {
        if let Some(script_id) = extract_strategy_id(request, &text) {
            return Some(AiIntentResult::route(
                "strategy.backtest_summary",
                json!({ "script_id": script_id }),
                0.84,
                false,
                "Show latest strategy metrics",
            ));
        }
        return Some(AiIntentResult::route(
            "strategy.list",
            json!({ "limit": 10 }),
            0.68,
            false,
            "Show strategies before metrics",
        ));
    }

    if matches!(request.surface, AiSurface::Telegram) && asks_for_scan_run(&text) {
        if let Some(script_id) = extract_strategy_id(request, &text) {
            return Some(AiIntentResult::route(
                "optimizer.run",
                json!({ "script_id": script_id }),
                0.82,
                true,
                "Request optimizer scan run",
            ));
        }
    }

    if matches!(request.surface, AiSurface::Telegram) && asks_for_scan_status(&text) {
        if let Some(script_id) = extract_strategy_id(request, &text) {
            return Some(AiIntentResult::route(
                "scan.status",
                json!({ "script_id": script_id }),
                0.85,
                false,
                "Show latest scan status",
            ));
        }
    }

    if matches!(request.surface, AiSurface::Telegram) && asks_for_optimizer_question(&text) {
        if let Some(script_id) = extract_strategy_id(request, &text) {
            return Some(AiIntentResult::route(
                "scan.status",
                json!({ "script_id": script_id }),
                0.82,
                false,
                "Show optimizer status",
            ));
        }
        return Some(AiIntentResult::route(
            "ops.jobs",
            json!({ "limit": 10, "surface": "telegram" }),
            0.72,
            false,
            "Show recent optimizer jobs",
        ));
    }

    if matches!(request.surface, AiSurface::Telegram) && asks_for_workspace_stats(&text) {
        return Some(AiIntentResult::route(
            "workspace.stats",
            json!({}),
            0.84,
            false,
            "Show workspace stats",
        ));
    }

    if matches!(request.surface, AiSurface::Telegram) && asks_for_ops_jobs(&text) {
        return Some(AiIntentResult::route(
            "ops.jobs",
            json!({ "limit": 10, "surface": "telegram" }),
            0.84,
            false,
            "Show recent Ops jobs",
        ));
    }

    if matches!(request.surface, AiSurface::Telegram) && asks_for_market_chart(&text) {
        return Some(route_market_symbol_chart_request(
            request,
            "chart.render_symbol",
            "Prepare market chart",
            0.87,
        ));
    }

    if matches!(request.surface, AiSurface::Telegram) && asks_for_market_quote(&text) {
        return Some(route_market_symbol_request(
            request,
            "market.quote",
            "Show bid/ask market quote",
            0.88,
        ));
    }

    if matches!(request.surface, AiSurface::Telegram) && asks_for_market_ticker_24h(&text) {
        return Some(route_market_symbol_request(
            request,
            "market.ticker_24h",
            "Show 24h market ticker",
            0.88,
        ));
    }

    if matches!(request.surface, AiSurface::Telegram) && asks_for_market_price(&text) {
        return Some(route_market_symbol_request(
            request,
            "market.price",
            "Show current market price",
            0.88,
        ));
    }

    if matches!(request.surface, AiSurface::Telegram) && asks_for_market_research(&text) {
        return Some(route_market_symbol_chart_request(
            request,
            "research.market_digest",
            "Prepare market research digest",
            0.84,
        ));
    }

    if matches!(request.surface, AiSurface::Telegram) && asks_for_ai_usage(&text) {
        return Some(AiIntentResult::route(
            "system.ai_usage",
            json!({ "lookback_hours": 24 }),
            0.86,
            false,
            "Show AI token usage and latency",
        ));
    }

    None
}

pub(crate) fn build_intent_messages(request: &AiGatewayRequest, context: Value) -> Vec<Value> {
    let system_prompt = backend_brain_system_prompt(request);

    vec![
        json!({
            "role": "system",
            "content": system_prompt
        }),
        json!({
            "role": "user",
            "content": json!({
                "surface": request.surface.as_str(),
                "requested_mode": request.mode.as_str(),
                "context_scope": request.context_scope.as_str(),
                "text": request.text.clone(),
                "source_refs": request.source_refs.clone(),
                "safe_context": context,
                "capability_policy": capability_policy_for_surface(&request.surface),
                "response_schema": {
                    "mode": "answer|summarize|explain|route|draft|clarify|refuse",
                    "confidence": 0.0,
                    "answer": "optional user-facing answer",
                    "proposed_capability_id": "optional Ops capability id",
                    "proposed_payload": {},
                    "requires_confirmation": false,
                    "safety_flags": [],
                    "source_refs": [],
                    "redacted_preview": "safe short preview"
                }
            }).to_string()
        }),
    ]
}

fn backend_brain_system_prompt(request: &AiGatewayRequest) -> String {
    let mut prompt = [
        "You are the Stratix AI Gateway, the shared AI Brain for Web, Telegram, and future surfaces.",
        "Return compact JSON only; never stream prose outside the schema.",
        "Use the user's language for user-facing answer text.",
        "AI may answer, summarize, explain, refuse, clarify, or propose an Ops capability, but it never executes actions.",
        "Surface changes the renderer only: Telegram should be compact, Web can be richer, but capability selection, risk policy, and factual discipline are identical.",
        "Tool-first discipline: when a listed capability is needed and enough safe context exists, propose that capability instead of telling the user to run a command manually.",
        "Do not invent capability ids, tool names, private parameters, execution status, performance claims, or source-backed facts.",
        "If a requested capability is missing or context is insufficient, return clarify or a concise answer explaining the missing information; do not fabricate a route.",
        "For medium/high-risk or explicitly confirmation-gated actions set requires_confirmation=true.",
        "Paper bot.start and bot.stop may route without confirmation while they remain low-risk owner-audited paper actions.",
        "For current market price, quote, ticker, chart, news, or research requests, route to market/research/chart capabilities instead of answering from memory.",
        "Market metric discipline: volume/liquidity requests must not be treated as volatility requests, and volatility/risk requests must not be replaced by volume.",
        "For strategy explanation, audit, exact logic, entry/exit, filters, repaint/lookahead, backtest realism, or optimizer questions, use strategy/scan/optimizer capabilities and clearly separate confirmed data from missing checks.",
        "Never expose internal implementation technology, raw logs, raw candles, raw trades, tokens, secrets, or provider payloads unless the capability result explicitly says it is safe.",
        "Keep answers concise and action-oriented.",
    ]
    .join(" ");
    prompt.push_str(&format!(" Active surface: {}.", request.surface.as_str()));
    prompt
}

fn capability_policy_for_surface(surface: &AiSurface) -> Value {
    let ops_surface = ai_surface_to_ops_surface(surface);
    let capabilities = capability_catalog()
        .into_iter()
        .filter(|capability| {
            capability.implemented && capability.surfaces.iter().any(|item| item == &ops_surface)
        })
        .map(|capability| {
            json!({
                "id": capability.id,
                "kind": capability.kind.as_str(),
                "risk": capability.risk.as_str(),
                "requires_confirmation": capability.requires_confirmation,
                "owner_only": capability.owner_only,
                "description": capability.description,
            })
        })
        .collect::<Vec<_>>();

    json!({
        "allowed_capabilities": capabilities,
        "routing_rules": [
            "Use only ids from allowed_capabilities.",
            "Use aliases only when they normalize to a known catalog id.",
            "Prefer read/query capabilities for status, diagnostics, market facts, and risk summaries.",
            "Use clarify when required ids such as script_id or bot_id are missing and safe context cannot fill them.",
            "Use route/draft only for executable Ops capabilities; use answer/explain/summarize for pure explanation."
        ],
        "known_alias_examples": {
            "market_get_price": "market.price",
            "getTicker": "market.ticker_24h",
            "render_chart": "chart.render_symbol",
            "strategy_review": "strategy.audit",
            "bot_positions": "portfolio.risk_summary",
            "ai_costs": "system.ai_usage"
        }
    })
}

pub(crate) fn parse_intent_result(content: &str) -> Result<AiIntentResult, serde_json::Error> {
    let trimmed = content.trim();
    serde_json::from_str(trimmed)
        .map(normalize_intent_result)
        .or_else(|_| {
            let start = trimmed.find('{').unwrap_or(0);
            let end = trimmed
                .rfind('}')
                .map(|index| index + 1)
                .unwrap_or(trimmed.len());
            serde_json::from_str(&trimmed[start..end]).map(normalize_intent_result)
        })
}

fn normalize_intent_result(mut result: AiIntentResult) -> AiIntentResult {
    if let Some(capability_id) = result.proposed_capability_id.as_deref() {
        if let Some(canonical) = canonical_capability_alias(capability_id) {
            result.proposed_capability_id = Some(canonical.to_string());
        }
    }
    if result.redacted_preview.trim().is_empty() {
        result.redacted_preview = result
            .answer
            .as_deref()
            .or(result.proposed_capability_id.as_deref())
            .unwrap_or_else(|| result.mode.as_str())
            .chars()
            .take(240)
            .collect();
    }
    result
}

fn canonical_capability_alias(capability_id: &str) -> Option<&'static str> {
    match capability_id.trim() {
        "market_get_price" | "get_market_price" | "ticker_price" | "price_now" => {
            Some("market.price")
        }
        "market_get_quote" | "get_market_quote" | "quote_now" => Some("market.quote"),
        "market_get_ticker" | "get_market_ticker" | "getTicker" | "ticker_24h" => {
            Some("market.ticker_24h")
        }
        "get_candles" => Some("market.candles"),
        "render_chart" | "market_get_chart" | "get_market_chart" | "chart_market" => {
            Some("chart.render_symbol")
        }
        "latest_news" => Some("news.latest"),
        "market_research" | "research_digest" | "market_digest" => Some("research.market_digest"),
        "strategy_review" | "strategy_audit" => Some("strategy.audit"),
        "backtest_summary" | "strategy_metrics" => Some("strategy.backtest_summary"),
        "bot_positions"
        | "portfolio_positions"
        | "portfolio_summary"
        | "portfolio_risk"
        | "risk_summary"
        | "bot_cockpit" => Some("portfolio.risk_summary"),
        "ai_costs" => Some("system.ai_usage"),
        _ => None,
    }
}

pub(crate) fn validate_intent_result(
    surface: AiSurface,
    result: &AiIntentResult,
) -> Result<(), AiGatewayValidationError> {
    if !(0.0..=1.0).contains(&result.confidence) {
        return Err(AiGatewayValidationError::InvalidConfidence);
    }

    if !matches!(result.mode, AiIntentMode::Route | AiIntentMode::Draft) {
        return Ok(());
    }

    let capability_id = result
        .proposed_capability_id
        .as_deref()
        .ok_or(AiGatewayValidationError::MissingCapability)?;
    let capability = capability_catalog()
        .into_iter()
        .find(|capability| capability.id == capability_id)
        .ok_or_else(|| AiGatewayValidationError::UnknownCapability(capability_id.to_string()))?;

    let ops_surface = ai_surface_to_ops_surface(&surface);
    if !capability.surfaces.iter().any(|item| item == &ops_surface) {
        return Err(AiGatewayValidationError::SurfaceNotAllowed(
            capability_id.to_string(),
        ));
    }

    let intent_requires_confirmation = capability.requires_confirmation
        || matches!(capability.risk, OpsRiskLevel::Medium | OpsRiskLevel::High);
    if intent_requires_confirmation && !result.requires_confirmation {
        return Err(AiGatewayValidationError::MissingConfirmation(
            capability_id.to_string(),
        ));
    }

    Ok(())
}

fn ai_surface_to_ops_surface(surface: &AiSurface) -> OpsSurface {
    match surface {
        AiSurface::Ui => OpsSurface::Ui,
        AiSurface::Telegram => OpsSurface::Telegram,
        AiSurface::Webhook => OpsSurface::Webhook,
        AiSurface::Scheduler => OpsSurface::Scheduler,
        AiSurface::Internal => OpsSurface::Api,
    }
}

fn normalize_text(value: &str) -> String {
    value.trim().to_lowercase()
}

fn asks_for_bot_list(text: &str) -> bool {
    matches!(text, "/bots" | "bots" | "боты" | "список ботов")
        || text.contains("покажи ботов")
        || text.contains("show bots")
}

fn asks_for_portfolio_risk(text: &str) -> bool {
    matches!(
        text,
        "/risk" | "/positions" | "/portfolio" | "portfolio" | "positions" | "risk"
    ) || text.contains("portfolio risk")
        || text.contains("risk summary")
        || text.contains("bot risk")
        || text.contains("bot cockpit")
        || text.contains("open positions")
        || text.contains("positions pnl")
        || text.contains("position pnl")
        || text.contains("pnl")
        || text.contains("exposure")
        || text.contains("drawdown")
        || text.contains("РїРѕСЂС‚С„РµР»")
        || text.contains("СЂРёСЃРє")
        || text.contains("РїРѕР·РёС†")
        || text.contains("РїРЅР»")
}

fn asks_for_bot_start_write(text: &str) -> bool {
    matches!(text, "/bot_start" | "bot start" | "start bot")
        || (text.contains("start") && text.contains("bot"))
        || (text.contains("Р·Р°РїСѓСЃС‚") && text.contains("Р±РѕС‚"))
}

fn asks_for_bot_stop_write(text: &str) -> bool {
    matches!(text, "/bot_stop" | "bot stop" | "stop bot")
        || (text.contains("stop") && text.contains("bot"))
        || (text.contains("РѕСЃС‚Р°РЅРѕРІ") && text.contains("Р±РѕС‚"))
}

fn asks_for_capabilities_answer(text: &str) -> bool {
    matches!(
        text,
        "what can you do" | "help me" | "what commands are available" | "capabilities"
    ) || text.contains("what can telegram control do")
}

fn asks_about_last_context(text: &str) -> bool {
    matches!(
        text,
        "last" | "latest" | "what was that" | "what did you show" | "explain last"
    ) || text.contains("last result")
        || text.contains("last command")
}

fn local_context_answer(request: &AiGatewayRequest) -> Option<String> {
    let context = request
        .safe_context
        .as_ref()?
        .get("telegram_control_context")?
        .as_object()?;
    let command = context
        .get("last_command")
        .and_then(Value::as_str)
        .unwrap_or("unknown");
    let summary = context
        .get("last_result_summary")
        .and_then(Value::as_object);
    let status = summary
        .and_then(|summary| summary.get("status"))
        .and_then(Value::as_str)
        .unwrap_or("unknown");
    let capability = summary
        .and_then(|summary| summary.get("capability_id"))
        .and_then(Value::as_str)
        .unwrap_or("-");
    let strategy = context
        .get("last_strategy_id")
        .and_then(Value::as_str)
        .unwrap_or("-");
    let bot = context
        .get("last_bot_id")
        .and_then(Value::as_str)
        .unwrap_or("-");
    let job = context
        .get("last_ops_job_id")
        .and_then(Value::as_str)
        .unwrap_or("-");
    Some(format!(
        "Last Telegram Control context: command={command}, status={status}, capability={capability}, strategy={strategy}, bot={bot}, job={job}."
    ))
}

fn asks_for_bot_status(text: &str) -> bool {
    matches!(text, "/bot_status" | "bot status")
        || (text.contains("bot") && text.contains("status"))
        || (text.contains("бот") && text.contains("статус"))
}

fn asks_for_strategy_list(text: &str) -> bool {
    matches!(
        text,
        "/strategies" | "strategies" | "strategy list" | "стратегии" | "список стратегий"
    ) || text.contains("покажи стратегии")
        || text.contains("show strategies")
}

fn asks_for_delivery_events(text: &str) -> bool {
    matches!(
        text,
        "/delivery" | "/events" | "delivery events" | "события доставки"
    ) || text.contains("последние доставки")
        || text.contains("ошибки доставки")
}

fn asks_for_strategy_status(text: &str) -> bool {
    matches!(text, "/status" | "status" | "strategy status")
        || (text.contains("status") && text.contains("strategy"))
        || (text.contains("статус") && text.contains("стратег"))
}

fn asks_for_strategy_audit(text: &str) -> bool {
    text.contains("strategy audit")
        || text.contains("strategy review")
        || text.contains("check strategy")
        || text.contains("review strategy")
        || (text.contains("audit") && text.contains("strategy"))
        || (text.contains("проверь") && text.contains("стратег"))
        || (text.contains("аудит") && text.contains("стратег"))
        || (text.contains("разбор") && text.contains("стратег"))
}

fn asks_for_strategy_backtest(text: &str) -> bool {
    (text.contains("backtest") && text.contains("strategy"))
        || text.contains("backtest summary")
        || text.contains("strategy metrics")
        || (text.contains("бэктест") && text.contains("стратег"))
        || (text.contains("бек-тест") && text.contains("стратег"))
        || (text.contains("метрик") && text.contains("стратег"))
}

fn asks_for_scan_status(text: &str) -> bool {
    matches!(text, "/scan_status" | "scan status")
        || (text.contains("scan") && text.contains("status"))
        || (text.contains("скан") && text.contains("статус"))
}

fn asks_for_optimizer_question(text: &str) -> bool {
    text.contains("optimizer")
        || text.contains("optimization")
        || text.contains("оптимизац")
        || text.contains("оптимизатор")
}

fn asks_for_scan_run(text: &str) -> bool {
    matches!(text, "/scan_run" | "scan run" | "run scan" | "rescan")
        || (text.contains("scan") && (text.contains("run") || text.contains("start")))
        || (text.contains("СЃРєР°РЅ") && text.contains("Р·Р°РїСѓСЃ"))
}

fn asks_for_workspace_stats(text: &str) -> bool {
    matches!(text, "/stats" | "stats" | "статистика")
        || text.contains("workspace stats")
        || text.contains("статистика проекта")
}

fn asks_for_ops_jobs(text: &str) -> bool {
    matches!(text, "/jobs" | "jobs")
        || text.contains("ops jobs")
        || text.contains("последние задачи")
}

fn asks_for_ai_usage(text: &str) -> bool {
    matches!(
        text,
        "/ai_usage" | "ai usage" | "token usage" | "ai costs" | "ai latency"
    ) || (text.contains("ai") && (text.contains("token") || text.contains("cost")))
        || text.contains("токен")
        || text.contains("расход")
        || text.contains("стоимост")
}

fn route_market_symbol_request(
    request: &AiGatewayRequest,
    capability_id: &'static str,
    preview: &'static str,
    confidence: f32,
) -> AiIntentResult {
    if let Some(symbol) = extract_market_symbol(&request.text) {
        return AiIntentResult::route(
            capability_id,
            json!({ "symbol": symbol }),
            confidence,
            false,
            preview,
        );
    }
    AiIntentResult::route(
        "market.symbol_search",
        json!({ "query": request.text, "limit": 5 }),
        0.7,
        false,
        "Search market symbol",
    )
}

fn route_market_symbol_chart_request(
    request: &AiGatewayRequest,
    capability_id: &'static str,
    preview: &'static str,
    confidence: f32,
) -> AiIntentResult {
    if let Some(symbol) = extract_market_symbol(&request.text) {
        let mut payload = json!({ "symbol": symbol });
        if let Some(timeframe) = extract_timeframe(&request.text) {
            payload["timeframe"] = json!(timeframe);
        }
        return AiIntentResult::route(capability_id, payload, confidence, false, preview);
    }
    AiIntentResult::route(
        "market.symbol_search",
        json!({ "query": request.text, "limit": 5 }),
        0.7,
        false,
        "Search market symbol",
    )
}

fn asks_for_market_chart(text: &str) -> bool {
    text.contains("chart")
        || text.contains("candles")
        || text.contains("ohlcv")
        || text.contains("график")
        || text.contains("свеч")
}

fn asks_for_market_research(text: &str) -> bool {
    text.contains("market research")
        || text.contains("research digest")
        || text.contains("latest news")
        || text.contains("what affects")
        || text.contains("what drives")
        || text.contains("news")
        || text.contains("влия")
        || text.contains("новост")
        || text.contains("сегодня")
}

fn asks_for_market_quote(text: &str) -> bool {
    text.contains("quote")
        || text.contains("bid/ask")
        || text.contains("bid ask")
        || (text.contains("bid") && text.contains("ask"))
        || text.contains("spread")
        || text.contains("СЃРїСЂРµРґ")
}

fn asks_for_market_ticker_24h(text: &str) -> bool {
    text.contains("ticker")
        || text.contains("24h")
        || text.contains("24 h")
        || text.contains("volume")
        || text.contains("high")
        || text.contains("low")
        || text.contains("change")
        || text.contains("РѕР±СЉРµРј")
        || text.contains("РјР°РєСЃРёРјСѓРј")
        || text.contains("РјРёРЅРёРјСѓРј")
}

fn asks_for_market_price(text: &str) -> bool {
    text.contains("price")
        || text.contains("курс")
        || text.contains("цена")
        || text.contains("стоит")
}

fn extract_timeframe(text: &str) -> Option<String> {
    text.split(|ch: char| !ch.is_ascii_alphanumeric())
        .filter_map(|value| optional_trimmed(Some(value)))
        .map(|value| value.to_ascii_lowercase())
        .find_map(|token| match token.as_str() {
            "1m" | "3m" | "5m" | "15m" | "30m" | "1h" | "2h" | "4h" | "6h" | "8h" | "12h"
            | "1d" | "3d" | "1w" => Some(token),
            "1mo" | "1mon" | "1month" => Some("1M".to_string()),
            _ => None,
        })
}

fn extract_market_symbol(text: &str) -> Option<String> {
    let tokens = text
        .split(|ch: char| !(ch.is_ascii_alphanumeric() || ch == ':' || ch == '@'))
        .filter_map(|value| optional_trimmed(Some(value)))
        .map(normalize_symbol_token)
        .filter(|value| !value.is_empty())
        .collect::<Vec<_>>();

    for token in &tokens {
        if looks_like_market_pair(token) {
            return Some(token.clone());
        }
    }

    for pair in tokens.windows(2) {
        let base = pair[0].as_str();
        let quote = pair[1].as_str();
        if is_common_quote(quote) && (2..=12).contains(&base.len()) && !is_symbol_stop_word(base) {
            return Some(format!("{base}{quote}"));
        }
    }

    tokens
        .iter()
        .find(|token| {
            (2..=8).contains(&token.len())
                && token.chars().all(|ch| ch.is_ascii_alphabetic())
                && !is_common_quote(token)
                && !is_symbol_stop_word(token)
        })
        .map(|base| format!("{base}USDT"))
}

fn normalize_symbol_token(token: &str) -> String {
    token
        .split_once(':')
        .map(|(_, symbol)| symbol)
        .unwrap_or(token)
        .split('@')
        .next()
        .unwrap_or(token)
        .chars()
        .filter(|ch| ch.is_ascii_alphanumeric())
        .map(|ch| ch.to_ascii_uppercase())
        .collect()
}

fn looks_like_market_pair(token: &str) -> bool {
    (5..=24).contains(&token.len())
        && token.chars().all(|ch| ch.is_ascii_alphanumeric())
        && ["USDT", "USDC", "BUSD", "BTC", "ETH", "BNB", "USD"]
            .iter()
            .any(|quote| token.ends_with(quote) && token.len() > quote.len())
}

fn is_common_quote(token: &str) -> bool {
    matches!(
        token,
        "USDT" | "USDC" | "BUSD" | "BTC" | "ETH" | "BNB" | "USD"
    )
}

fn is_symbol_stop_word(token: &str) -> bool {
    matches!(
        token,
        "WHAT"
            | "WHEN"
            | "WHERE"
            | "WHICH"
            | "SHOW"
            | "GIVE"
            | "TELL"
            | "ABOUT"
            | "AFFECTS"
            | "DRIVES"
            | "TODAY"
            | "NOW"
            | "PRICE"
            | "CHART"
            | "NEWS"
            | "LATEST"
            | "MARKET"
            | "RESEARCH"
            | "DIGEST"
            | "CURRENT"
            | "STATUS"
            | "STRATEGY"
    )
}

fn extract_strategy_id(request: &AiGatewayRequest, text: &str) -> Option<String> {
    extract_uuid(text).or_else(|| {
        request
            .safe_context
            .as_ref()?
            .pointer("/telegram_control_context/last_strategy_id")
            .and_then(Value::as_str)
            .filter(|value| uuid::Uuid::parse_str(value).is_ok())
            .map(ToOwned::to_owned)
    })
}

fn extract_bot_id(request: &AiGatewayRequest, text: &str) -> Option<String> {
    extract_uuid(text).or_else(|| {
        request
            .safe_context
            .as_ref()?
            .pointer("/telegram_control_context/last_bot_id")
            .and_then(Value::as_str)
            .filter(|value| uuid::Uuid::parse_str(value).is_ok())
            .map(ToOwned::to_owned)
    })
}

fn extract_uuid(text: &str) -> Option<String> {
    text.split(|ch: char| !(ch.is_ascii_hexdigit() || ch == '-'))
        .find(|part| uuid::Uuid::parse_str(part).is_ok())
        .map(ToOwned::to_owned)
}

#[cfg(test)]
mod tests {
    use uuid::Uuid;

    use super::*;
    use crate::services::ai::intent::{AiContextScope, AiSourceRef};

    fn telegram_request(text: &str) -> AiGatewayRequest {
        AiGatewayRequest {
            surface: AiSurface::Telegram,
            mode: AiIntentMode::Route,
            text: text.to_string(),
            context_scope: AiContextScope::PublicSafe,
            conversation_id: Some(Uuid::nil()),
            request_id: Some("request-1".to_string()),
            source_refs: vec![AiSourceRef {
                kind: "telegram_chat".to_string(),
                id: "123".to_string(),
                label: None,
            }],
            safe_context: None,
        }
    }

    fn ui_request(text: &str) -> AiGatewayRequest {
        AiGatewayRequest {
            surface: AiSurface::Ui,
            mode: AiIntentMode::Route,
            text: text.to_string(),
            context_scope: AiContextScope::UserPrivate,
            conversation_id: Some(Uuid::nil()),
            request_id: Some("request-1".to_string()),
            source_refs: vec![AiSourceRef {
                kind: "web_chat".to_string(),
                id: "conv-1".to_string(),
                label: None,
            }],
            safe_context: None,
        }
    }

    #[test]
    fn backend_brain_prompt_carries_shared_web_telegram_policy() {
        let messages = build_intent_messages(&telegram_request("check SOLUSDT volume"), json!({}));
        let system = messages[0]
            .get("content")
            .and_then(Value::as_str)
            .expect("system prompt");
        assert!(system.contains("shared AI Brain for Web, Telegram"));
        assert!(system.contains("Surface changes the renderer only"));
        assert!(system.contains("Tool-first discipline"));
        assert!(system.contains("Market metric discipline"));
        assert!(system.contains("Paper bot.start and bot.stop"));

        let user = messages[1]
            .get("content")
            .and_then(Value::as_str)
            .and_then(|content| serde_json::from_str::<Value>(content).ok())
            .expect("user policy json");
        let capabilities = user
            .pointer("/capability_policy/allowed_capabilities")
            .and_then(Value::as_array)
            .expect("allowed capabilities");
        assert!(capabilities.iter().any(|capability| {
            capability.get("id").and_then(Value::as_str) == Some("market.price")
        }));
        assert!(capabilities.iter().any(|capability| {
            capability.get("id").and_then(Value::as_str) == Some("strategy.audit")
        }));
    }

    #[test]
    fn local_fallback_answers_capabilities_for_telegram() {
        let result = local_intent_fallback(&telegram_request("what can you do")).unwrap();

        assert_eq!(result.mode, AiIntentMode::Answer);
        assert!(result
            .answer
            .as_deref()
            .is_some_and(|answer| answer.contains("Telegram Control can show bots")));
        validate_intent_result(AiSurface::Telegram, &result).unwrap();
    }

    #[test]
    fn local_fallback_answers_last_context_for_telegram() {
        let mut request = telegram_request("explain last");
        request.safe_context = Some(json!({
            "telegram_control_context": {
                "last_command": "scan_run",
                "last_strategy_id": "12345678-1234-1234-1234-123456789abc",
                "last_bot_id": null,
                "last_ops_job_id": "aaaaaaaa-1111-2222-3333-bbbbbbbbbbbb",
                "last_result_summary": {
                    "status": "succeeded",
                    "capability_id": "optimizer.run"
                }
            }
        }));

        let result = local_intent_fallback(&request).unwrap();

        assert_eq!(result.mode, AiIntentMode::Answer);
        assert!(result
            .answer
            .as_deref()
            .is_some_and(|answer| answer.contains("command=scan_run")));
        validate_intent_result(AiSurface::Telegram, &result).unwrap();
    }

    #[test]
    fn local_fallback_routes_bot_list_for_telegram() {
        let result = local_intent_fallback(&telegram_request("покажи ботов")).unwrap();

        assert_eq!(result.mode, AiIntentMode::Route);
        assert_eq!(result.proposed_capability_id.as_deref(), Some("bot.list"));
        assert!(!result.requires_confirmation);
        validate_intent_result(AiSurface::Telegram, &result).unwrap();
    }

    #[test]
    fn local_fallback_routes_bot_status_for_telegram() {
        let bot_id = "12345678-1234-1234-1234-123456789abc";
        let result =
            local_intent_fallback(&telegram_request(&format!("bot status {bot_id}"))).unwrap();

        assert_eq!(result.mode, AiIntentMode::Route);
        assert_eq!(result.proposed_capability_id.as_deref(), Some("bot.status"));
        assert_eq!(
            result
                .proposed_payload
                .as_ref()
                .and_then(|payload| payload.get("bot_id"))
                .and_then(Value::as_str),
            Some(bot_id)
        );
        assert!(!result.requires_confirmation);
        validate_intent_result(AiSurface::Telegram, &result).unwrap();
    }

    #[test]
    fn local_fallback_routes_portfolio_risk_for_telegram_and_ui() {
        let telegram = local_intent_fallback(&telegram_request("show portfolio risk")).unwrap();
        assert_eq!(
            telegram.proposed_capability_id.as_deref(),
            Some("portfolio.risk_summary")
        );
        assert!(!telegram.requires_confirmation);
        validate_intent_result(AiSurface::Telegram, &telegram).unwrap();

        let ui = local_intent_fallback(&ui_request("open positions and pnl")).unwrap();
        assert_eq!(
            ui.proposed_capability_id.as_deref(),
            Some("portfolio.risk_summary")
        );
        validate_intent_result(AiSurface::Ui, &ui).unwrap();
    }

    #[test]
    fn local_fallback_drafts_bot_writes_from_context() {
        let bot_id = "12345678-1234-1234-1234-123456789abc";
        let mut request = telegram_request("stop bot");
        request.safe_context = Some(json!({
            "telegram_control_context": {
                "last_bot_id": bot_id
            }
        }));

        let result = local_intent_fallback(&request).unwrap();

        assert_eq!(result.proposed_capability_id.as_deref(), Some("bot.stop"));
        assert_eq!(
            result
                .proposed_payload
                .as_ref()
                .and_then(|payload| payload.get("bot_id"))
                .and_then(Value::as_str),
            Some(bot_id)
        );
        assert!(!result.requires_confirmation);
        validate_intent_result(AiSurface::Telegram, &result).unwrap();
    }

    #[test]
    fn local_fallback_routes_strategy_list_for_telegram() {
        let result = local_intent_fallback(&telegram_request("покажи стратегии")).unwrap();

        assert_eq!(result.mode, AiIntentMode::Route);
        assert_eq!(
            result.proposed_capability_id.as_deref(),
            Some("strategy.list")
        );
        assert_eq!(
            result
                .proposed_payload
                .as_ref()
                .and_then(|payload| payload.get("limit"))
                .and_then(Value::as_i64),
            Some(10)
        );
        assert!(!result.requires_confirmation);
        validate_intent_result(AiSurface::Telegram, &result).unwrap();
    }

    #[test]
    fn local_fallback_routes_strategy_status_for_telegram() {
        let script_id = "12345678-1234-1234-1234-123456789abc";
        let result =
            local_intent_fallback(&telegram_request(&format!("strategy status {script_id}")))
                .unwrap();

        assert_eq!(result.mode, AiIntentMode::Route);
        assert_eq!(
            result.proposed_capability_id.as_deref(),
            Some("strategy.status")
        );
        assert_eq!(
            result
                .proposed_payload
                .as_ref()
                .and_then(|payload| payload.get("script_id"))
                .and_then(Value::as_str),
            Some(script_id)
        );
        assert!(!result.requires_confirmation);
        validate_intent_result(AiSurface::Telegram, &result).unwrap();
    }

    #[test]
    fn local_fallback_routes_strategy_audit_and_metrics_from_context() {
        let script_id = "12345678-1234-1234-1234-123456789abc";
        let mut request = telegram_request("check strategy");
        request.safe_context = Some(json!({
            "telegram_control_context": {
                "last_strategy_id": script_id
            }
        }));

        let audit = local_intent_fallback(&request).unwrap();

        assert_eq!(
            audit.proposed_capability_id.as_deref(),
            Some("strategy.audit")
        );
        assert_eq!(
            audit
                .proposed_payload
                .as_ref()
                .and_then(|payload| payload.get("script_id"))
                .and_then(Value::as_str),
            Some(script_id)
        );
        validate_intent_result(AiSurface::Telegram, &audit).unwrap();

        let metrics =
            local_intent_fallback(&telegram_request(&format!("strategy metrics {script_id}")))
                .unwrap();
        assert_eq!(
            metrics.proposed_capability_id.as_deref(),
            Some("strategy.backtest_summary")
        );
        validate_intent_result(AiSurface::Telegram, &metrics).unwrap();
    }

    #[test]
    fn local_fallback_routes_scan_status_for_telegram() {
        let script_id = "12345678-1234-1234-1234-123456789abc";
        let result =
            local_intent_fallback(&telegram_request(&format!("scan status {script_id}"))).unwrap();

        assert_eq!(result.mode, AiIntentMode::Route);
        assert_eq!(
            result.proposed_capability_id.as_deref(),
            Some("scan.status")
        );
        assert_eq!(
            result
                .proposed_payload
                .as_ref()
                .and_then(|payload| payload.get("script_id"))
                .and_then(Value::as_str),
            Some(script_id)
        );
        assert!(!result.requires_confirmation);
        validate_intent_result(AiSurface::Telegram, &result).unwrap();
    }

    #[test]
    fn local_fallback_drafts_scan_run_for_telegram() {
        let script_id = "12345678-1234-1234-1234-123456789abc";
        let result =
            local_intent_fallback(&telegram_request(&format!("scan run {script_id}"))).unwrap();

        assert_eq!(result.mode, AiIntentMode::Route);
        assert_eq!(
            result.proposed_capability_id.as_deref(),
            Some("optimizer.run")
        );
        assert_eq!(
            result
                .proposed_payload
                .as_ref()
                .and_then(|payload| payload.get("script_id"))
                .and_then(Value::as_str),
            Some(script_id)
        );
        assert!(result.requires_confirmation);
        validate_intent_result(AiSurface::Telegram, &result).unwrap();
    }

    #[test]
    fn local_fallback_routes_stats_and_jobs_for_telegram() {
        let stats = local_intent_fallback(&telegram_request("stats")).unwrap();
        assert_eq!(
            stats.proposed_capability_id.as_deref(),
            Some("workspace.stats")
        );
        validate_intent_result(AiSurface::Telegram, &stats).unwrap();

        let jobs = local_intent_fallback(&telegram_request("jobs")).unwrap();
        assert_eq!(jobs.proposed_capability_id.as_deref(), Some("ops.jobs"));
        validate_intent_result(AiSurface::Telegram, &jobs).unwrap();

        let usage = local_intent_fallback(&telegram_request("ai usage")).unwrap();
        assert_eq!(
            usage.proposed_capability_id.as_deref(),
            Some("system.ai_usage")
        );
        validate_intent_result(AiSurface::Telegram, &usage).unwrap();

        let price = local_intent_fallback(&telegram_request("what is SOLUSDT price now")).unwrap();
        assert_eq!(
            price.proposed_capability_id.as_deref(),
            Some("market.price")
        );
        assert_eq!(
            price
                .proposed_payload
                .as_ref()
                .and_then(|payload| payload.get("symbol"))
                .and_then(Value::as_str),
            Some("SOLUSDT")
        );
        validate_intent_result(AiSurface::Telegram, &price).unwrap();

        let quote = local_intent_fallback(&telegram_request("SOLUSDT bid ask spread")).unwrap();
        assert_eq!(
            quote.proposed_capability_id.as_deref(),
            Some("market.quote")
        );
        validate_intent_result(AiSurface::Telegram, &quote).unwrap();

        let ticker =
            local_intent_fallback(&telegram_request("SOLUSDT 24h volume high low")).unwrap();
        assert_eq!(
            ticker.proposed_capability_id.as_deref(),
            Some("market.ticker_24h")
        );
        validate_intent_result(AiSurface::Telegram, &ticker).unwrap();

        let chart = local_intent_fallback(&telegram_request("show SOLUSDT chart 15m")).unwrap();
        assert_eq!(
            chart.proposed_capability_id.as_deref(),
            Some("chart.render_symbol")
        );
        assert_eq!(
            chart
                .proposed_payload
                .as_ref()
                .and_then(|payload| payload.get("timeframe"))
                .and_then(Value::as_str),
            Some("15m")
        );
        validate_intent_result(AiSurface::Telegram, &chart).unwrap();

        let research = local_intent_fallback(&telegram_request("what affects SOL today")).unwrap();
        assert_eq!(
            research.proposed_capability_id.as_deref(),
            Some("research.market_digest")
        );
        assert_eq!(
            research
                .proposed_payload
                .as_ref()
                .and_then(|payload| payload.get("symbol"))
                .and_then(Value::as_str),
            Some("SOLUSDT")
        );
        validate_intent_result(AiSurface::Telegram, &research).unwrap();
    }

    #[test]
    fn validates_unknown_capability() {
        let result =
            AiIntentResult::route("bot.delete_everything", json!({}), 0.9, true, "bad action");

        assert_eq!(
            validate_intent_result(AiSurface::Telegram, &result),
            Err(AiGatewayValidationError::UnknownCapability(
                "bot.delete_everything".to_string()
            ))
        );
    }

    #[test]
    fn medium_risk_capability_requires_confirmation() {
        let result = AiIntentResult::route(
            "optimizer.run",
            json!({ "script_id": "12345678-1234-1234-1234-123456789abc" }),
            0.9,
            false,
            "run optimizer",
        );

        assert_eq!(
            validate_intent_result(AiSurface::Telegram, &result),
            Err(AiGatewayValidationError::MissingConfirmation(
                "optimizer.run".to_string()
            ))
        );
    }

    #[test]
    fn paper_bot_writes_do_not_require_ai_confirmation() {
        for capability_id in ["bot.start", "bot.stop"] {
            let result = AiIntentResult::route(
                capability_id,
                json!({ "bot_id": "12345678-1234-1234-1234-123456789abc" }),
                0.9,
                false,
                "paper bot action",
            );

            validate_intent_result(AiSurface::Telegram, &result).unwrap();
        }
    }

    #[test]
    fn parses_json_wrapped_in_model_text() {
        let result = parse_intent_result(
            r#"Sure:
            {"mode":"route","confidence":0.8,"answer":null,"proposed_capability_id":"bot.list","proposed_payload":{},"requires_confirmation":false,"safety_flags":[],"source_refs":[],"redacted_preview":"bots"}
            "#,
        )
        .unwrap();

        assert_eq!(result.proposed_capability_id.as_deref(), Some("bot.list"));
        validate_intent_result(AiSurface::Telegram, &result).unwrap();
    }

    #[test]
    fn parses_known_capability_aliases_to_catalog_ids() {
        let result = parse_intent_result(
            r#"{"mode":"route","confidence":0.8,"answer":null,"proposed_capability_id":"market_get_price","proposed_payload":{"symbol":"SOLUSDT"},"requires_confirmation":false,"safety_flags":[],"source_refs":[],"redacted_preview":"price"}"#,
        )
        .unwrap();

        assert_eq!(
            result.proposed_capability_id.as_deref(),
            Some("market.price")
        );
        validate_intent_result(AiSurface::Telegram, &result).unwrap();

        let result = parse_intent_result(
            r#"{"mode":"route","confidence":0.8,"answer":null,"proposed_capability_id":"get_market_quote","proposed_payload":{"symbol":"SOLUSDT"},"requires_confirmation":false,"safety_flags":[],"source_refs":[],"redacted_preview":"quote"}"#,
        )
        .unwrap();

        assert_eq!(
            result.proposed_capability_id.as_deref(),
            Some("market.quote")
        );
        validate_intent_result(AiSurface::Telegram, &result).unwrap();

        let result = parse_intent_result(
            r#"{"mode":"route","confidence":0.8,"answer":null,"proposed_capability_id":"render_chart","proposed_payload":{"symbol":"SOLUSDT","timeframe":"15m"},"requires_confirmation":false,"safety_flags":[],"source_refs":[],"redacted_preview":"chart"}"#,
        )
        .unwrap();

        assert_eq!(
            result.proposed_capability_id.as_deref(),
            Some("chart.render_symbol")
        );
        validate_intent_result(AiSurface::Telegram, &result).unwrap();

        let result = parse_intent_result(
            r#"{"mode":"route","confidence":0.8,"answer":null,"proposed_capability_id":"strategy_review","proposed_payload":{"script_id":"12345678-1234-1234-1234-123456789abc"},"requires_confirmation":false,"safety_flags":[],"source_refs":[],"redacted_preview":"audit"}"#,
        )
        .unwrap();

        assert_eq!(
            result.proposed_capability_id.as_deref(),
            Some("strategy.audit")
        );
        validate_intent_result(AiSurface::Telegram, &result).unwrap();

        let result = parse_intent_result(
            r#"{"mode":"route","confidence":0.8,"answer":null,"proposed_capability_id":"bot_positions","proposed_payload":{},"requires_confirmation":false,"safety_flags":[],"source_refs":[],"redacted_preview":"positions"}"#,
        )
        .unwrap();

        assert_eq!(
            result.proposed_capability_id.as_deref(),
            Some("portfolio.risk_summary")
        );
        validate_intent_result(AiSurface::Telegram, &result).unwrap();
    }

    #[test]
    fn parses_provider_answer_without_confirmation_field() {
        let result = parse_intent_result(
            r#"{"mode":"answer","confidence":0.8,"answer":"Hello","proposed_capability_id":null,"proposed_payload":null,"safety_flags":[],"source_refs":[],"redacted_preview":"Hello"}"#,
        )
        .unwrap();

        assert_eq!(result.mode, AiIntentMode::Answer);
        assert!(!result.requires_confirmation);
        validate_intent_result(AiSurface::Telegram, &result).unwrap();
    }

    #[test]
    fn parses_provider_answer_without_redacted_preview_field() {
        let result = parse_intent_result(
            r#"{"mode":"answer","confidence":0.8,"answer":"Hello","proposed_capability_id":null,"proposed_payload":null,"safety_flags":[],"source_refs":[]}"#,
        )
        .unwrap();

        assert_eq!(result.mode, AiIntentMode::Answer);
        assert_eq!(result.redacted_preview, "Hello");
        validate_intent_result(AiSurface::Telegram, &result).unwrap();
    }
}
