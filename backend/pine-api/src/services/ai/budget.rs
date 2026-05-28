use serde::Serialize;

const TELEGRAM_QUICK_TOKENS: u32 = 360;
const TELEGRAM_DEFAULT_TOKENS: u32 = 700;
const TELEGRAM_DEEP_TOKENS: u32 = 1_100;
const WEB_QUICK_TOKENS: u32 = 700;
const WEB_DEFAULT_TOKENS: u32 = 1_400;
const WEB_DEEP_TOKENS: u32 = 2_400;
const MAX_ADAPTIVE_OUTPUT_TOKENS: u32 = 4_096;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum AiBudgetSurface {
    Web,
    Telegram,
    Discord,
    Scheduler,
    Internal,
}

impl AiBudgetSurface {
    pub(crate) fn as_str(self) -> &'static str {
        match self {
            Self::Web => "web",
            Self::Telegram => "telegram",
            Self::Discord => "discord",
            Self::Scheduler => "scheduler",
            Self::Internal => "internal",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum AiBudgetTaskType {
    QuickFact,
    Diagnostic,
    Research,
    CodeTaskPlanning,
    HighRiskAction,
    General,
}

impl AiBudgetTaskType {
    pub(crate) fn as_str(self) -> &'static str {
        match self {
            Self::QuickFact => "quick_fact",
            Self::Diagnostic => "diagnostic",
            Self::Research => "research",
            Self::CodeTaskPlanning => "code_task_planning",
            Self::HighRiskAction => "high_risk_action",
            Self::General => "general",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub(crate) struct AiTokenBudget {
    pub(crate) policy: &'static str,
    pub(crate) surface: &'static str,
    pub(crate) task_type: &'static str,
    pub(crate) max_output_tokens: u32,
}

pub(crate) fn select_ai_token_budget(surface: AiBudgetSurface, text: &str) -> AiTokenBudget {
    let task_type = classify_task(text);
    let max_output_tokens = output_tokens_for(surface, task_type).min(MAX_ADAPTIVE_OUTPUT_TOKENS);
    AiTokenBudget {
        policy: "adaptive",
        surface: surface.as_str(),
        task_type: task_type.as_str(),
        max_output_tokens,
    }
}

fn output_tokens_for(surface: AiBudgetSurface, task_type: AiBudgetTaskType) -> u32 {
    match surface {
        AiBudgetSurface::Telegram => match task_type {
            AiBudgetTaskType::QuickFact => TELEGRAM_QUICK_TOKENS,
            AiBudgetTaskType::Research
            | AiBudgetTaskType::CodeTaskPlanning
            | AiBudgetTaskType::HighRiskAction => TELEGRAM_DEEP_TOKENS,
            AiBudgetTaskType::Diagnostic | AiBudgetTaskType::General => TELEGRAM_DEFAULT_TOKENS,
        },
        AiBudgetSurface::Web => match task_type {
            AiBudgetTaskType::QuickFact => WEB_QUICK_TOKENS,
            AiBudgetTaskType::Research
            | AiBudgetTaskType::CodeTaskPlanning
            | AiBudgetTaskType::HighRiskAction => WEB_DEEP_TOKENS,
            AiBudgetTaskType::Diagnostic | AiBudgetTaskType::General => WEB_DEFAULT_TOKENS,
        },
        AiBudgetSurface::Discord => match task_type {
            AiBudgetTaskType::QuickFact => 500,
            AiBudgetTaskType::Research
            | AiBudgetTaskType::CodeTaskPlanning
            | AiBudgetTaskType::HighRiskAction => 1_600,
            AiBudgetTaskType::Diagnostic | AiBudgetTaskType::General => 900,
        },
        AiBudgetSurface::Scheduler | AiBudgetSurface::Internal => match task_type {
            AiBudgetTaskType::QuickFact => 500,
            AiBudgetTaskType::Research
            | AiBudgetTaskType::CodeTaskPlanning
            | AiBudgetTaskType::HighRiskAction => 2_000,
            AiBudgetTaskType::Diagnostic | AiBudgetTaskType::General => 1_200,
        },
    }
}

fn classify_task(text: &str) -> AiBudgetTaskType {
    let text = text.trim().to_ascii_lowercase();
    if text.is_empty() {
        return AiBudgetTaskType::QuickFact;
    }
    if contains_any(
        &text,
        &[
            "start bot",
            "stop bot",
            "close position",
            "modify order",
            "live trade",
            "place order",
            "execute order",
            "apply parameters",
            "webhook",
            "/bot_start",
            "/bot_stop",
            "запусти бота",
            "останови бота",
            "остановить бота",
            "закрой позицию",
            "закрыть позицию",
            "выставь ордер",
            "измени ордер",
            "примени параметры",
        ],
    ) {
        return AiBudgetTaskType::HighRiskAction;
    }
    if contains_any(
        &text,
        &[
            "news",
            "research",
            "today",
            "impact",
            "sentiment",
            "macro",
            "regulatory",
            "why is",
            "what affects",
            "новости",
            "исслед",
            "сегодня",
            "влияет",
            "почему",
            "настроение",
            "макро",
        ],
    ) {
        return AiBudgetTaskType::Research;
    }
    if contains_any(
        &text,
        &[
            "strategy",
            "backtest",
            "optimizer",
            "optimize",
            "refactor",
            "patch",
            "code",
            "pine",
            "compile",
            "walk forward",
            "walk-forward",
            "стратег",
            "бэктест",
            "оптимиз",
            "рефактор",
            "скомпили",
        ],
    ) {
        return AiBudgetTaskType::CodeTaskPlanning;
    }
    if contains_any(
        &text,
        &[
            "error",
            "failed",
            "failure",
            "latency",
            "status",
            "diagnose",
            "debug",
            "incident",
            "health",
            "why did",
            "ошибка",
            "статус",
            "диагност",
            "отлад",
            "задержк",
            "здоров",
        ],
    ) {
        return AiBudgetTaskType::Diagnostic;
    }
    if looks_like_quick_fact(&text) {
        return AiBudgetTaskType::QuickFact;
    }
    AiBudgetTaskType::General
}

fn looks_like_quick_fact(text: &str) -> bool {
    let word_count = text.split_whitespace().count();
    if word_count <= 5 {
        return true;
    }
    contains_any(
        text,
        &[
            "price",
            "quote",
            "ticker",
            "how much",
            "current",
            "/price",
            "/quote",
            "/ticker",
            "ai usage",
            "token usage",
            "цена",
            "курс",
            "котировка",
            "тикер",
            "расход ai",
            "токены",
        ],
    ) && word_count <= 12
}

fn contains_any(text: &str, needles: &[&str]) -> bool {
    needles.iter().any(|needle| text.contains(needle))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn selects_compact_budget_for_simple_telegram_fact() {
        let budget = select_ai_token_budget(AiBudgetSurface::Telegram, "SOLUSDT price?");

        assert_eq!(budget.policy, "adaptive");
        assert_eq!(budget.surface, "telegram");
        assert_eq!(budget.task_type, "quick_fact");
        assert_eq!(budget.max_output_tokens, TELEGRAM_QUICK_TOKENS);
    }

    #[test]
    fn selects_deeper_web_budget_for_strategy_work() {
        let budget = select_ai_token_budget(
            AiBudgetSurface::Web,
            "Refactor this Pine strategy and explain the backtest risk",
        );

        assert_eq!(budget.task_type, "code_task_planning");
        assert_eq!(budget.max_output_tokens, WEB_DEEP_TOKENS);
    }

    #[test]
    fn high_risk_action_gets_non_tiny_confirmation_budget() {
        let budget = select_ai_token_budget(AiBudgetSurface::Telegram, "start bot now");

        assert_eq!(budget.task_type, "high_risk_action");
        assert_eq!(budget.max_output_tokens, TELEGRAM_DEEP_TOKENS);
    }

    #[test]
    fn russian_high_risk_action_gets_confirmation_budget() {
        let budget = select_ai_token_budget(AiBudgetSurface::Telegram, "останови бота сейчас");

        assert_eq!(budget.task_type, "high_risk_action");
        assert_eq!(budget.max_output_tokens, TELEGRAM_DEEP_TOKENS);
    }
}
