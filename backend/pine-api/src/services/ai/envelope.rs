use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct AiResponseEnvelope {
    pub summary: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub details: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub cards: Vec<Value>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub actions: Vec<Value>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub buttons: Vec<Value>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub artifacts: Vec<Value>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub citations: Vec<Value>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub risk_flags: Vec<String>,
    pub usage: AiResponseEnvelopeUsage,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct AiResponseEnvelopeUsage {
    pub policy: String,
    pub estimated_tokens: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub input_tokens: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub output_tokens: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub total_tokens: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub estimated_cost_usd: Option<f64>,
}

impl AiResponseEnvelope {
    pub(crate) fn text(summary: impl Into<String>, usage_ledger: Option<&Value>) -> Self {
        Self {
            summary: compact_summary(summary.into()),
            details: None,
            cards: Vec::new(),
            actions: Vec::new(),
            buttons: Vec::new(),
            artifacts: Vec::new(),
            citations: Vec::new(),
            risk_flags: Vec::new(),
            usage: AiResponseEnvelopeUsage::from_ledger(usage_ledger),
        }
    }

    pub(crate) fn with_risk_flags(mut self, risk_flags: Vec<String>) -> Self {
        self.risk_flags = risk_flags;
        self
    }

    pub(crate) fn with_cards(mut self, cards: Vec<Value>) -> Self {
        self.cards = cards;
        self
    }

    pub(crate) fn with_citations(mut self, citations: Vec<Value>) -> Self {
        self.citations = citations;
        self
    }
}

impl AiResponseEnvelopeUsage {
    pub(crate) fn from_ledger(usage_ledger: Option<&Value>) -> Self {
        let policy = usage_ledger
            .and_then(|value| value.get("policy"))
            .and_then(Value::as_str)
            .unwrap_or("adaptive")
            .to_string();
        let input_tokens = numeric_i64(usage_ledger, "input_tokens");
        let output_tokens = numeric_i64(usage_ledger, "output_tokens");
        let total_tokens = numeric_i64(usage_ledger, "total_tokens")
            .or_else(|| Some(input_tokens.unwrap_or_default() + output_tokens.unwrap_or_default()));
        let estimated_tokens = total_tokens.unwrap_or_default();
        let estimated_cost_usd = usage_ledger
            .and_then(|value| value.get("estimated_cost_usd"))
            .and_then(Value::as_f64)
            .filter(|value| value.is_finite() && *value >= 0.0);

        Self {
            policy,
            estimated_tokens,
            input_tokens,
            output_tokens,
            total_tokens,
            estimated_cost_usd,
        }
    }
}

fn numeric_i64(root: Option<&Value>, key: &str) -> Option<i64> {
    root.and_then(|value| value.get(key)).and_then(|value| {
        value
            .as_i64()
            .or_else(|| value.as_u64().and_then(|value| i64::try_from(value).ok()))
            .or_else(|| value.as_str().and_then(|value| value.parse::<i64>().ok()))
    })
}

fn compact_summary(value: String) -> String {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return "No AI response was produced.".to_string();
    }
    trimmed.chars().take(1_200).collect()
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn builds_text_envelope_from_usage_ledger() {
        let usage = json!({
            "policy": "adaptive",
            "input_tokens": 10,
            "output_tokens": 5,
            "total_tokens": 15,
            "estimated_cost_usd": 0.00042
        });

        let envelope = AiResponseEnvelope::text(" Done. ", Some(&usage));

        assert_eq!(envelope.summary, "Done.");
        assert_eq!(envelope.usage.policy, "adaptive");
        assert_eq!(envelope.usage.estimated_tokens, 15);
        assert_eq!(envelope.usage.estimated_cost_usd, Some(0.00042));
    }

    #[test]
    fn attaches_cards_and_citations() {
        let envelope = AiResponseEnvelope::text("Chart ready", None)
            .with_cards(vec![json!({"type": "market_chart", "symbol": "SOLUSDT"})])
            .with_citations(vec![json!({"title": "Binance spot ticker"})]);

        assert_eq!(envelope.cards.len(), 1);
        assert_eq!(envelope.citations.len(), 1);
    }
}
