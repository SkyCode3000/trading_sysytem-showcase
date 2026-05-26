use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum AiSurface {
    Ui,
    Telegram,
    Webhook,
    Scheduler,
    Internal,
}

impl AiSurface {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Ui => "ui",
            Self::Telegram => "telegram",
            Self::Webhook => "webhook",
            Self::Scheduler => "scheduler",
            Self::Internal => "internal",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum AiIntentMode {
    Answer,
    Summarize,
    Explain,
    Route,
    Draft,
    Clarify,
    Refuse,
}

impl AiIntentMode {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Answer => "answer",
            Self::Summarize => "summarize",
            Self::Explain => "explain",
            Self::Route => "route",
            Self::Draft => "draft",
            Self::Clarify => "clarify",
            Self::Refuse => "refuse",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum AiContextScope {
    PublicSafe,
    UserPrivate,
    OwnerPrivate,
}

impl AiContextScope {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::PublicSafe => "public_safe",
            Self::UserPrivate => "user_private",
            Self::OwnerPrivate => "owner_private",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct AiSourceRef {
    pub kind: String,
    pub id: String,
    pub label: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct AiGatewayRequest {
    pub surface: AiSurface,
    pub mode: AiIntentMode,
    pub text: String,
    pub context_scope: AiContextScope,
    pub conversation_id: Option<Uuid>,
    pub request_id: Option<String>,
    #[serde(default)]
    pub source_refs: Vec<AiSourceRef>,
    #[serde(default)]
    pub safe_context: Option<Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct AiIntentResult {
    pub mode: AiIntentMode,
    pub confidence: f32,
    pub answer: Option<String>,
    pub proposed_capability_id: Option<String>,
    #[serde(default)]
    pub proposed_payload: Option<Value>,
    #[serde(default)]
    pub requires_confirmation: bool,
    #[serde(default)]
    pub safety_flags: Vec<String>,
    #[serde(default)]
    pub source_refs: Vec<AiSourceRef>,
    #[serde(default)]
    pub redacted_preview: String,
}

impl AiIntentResult {
    pub fn answer(answer: impl Into<String>, source_refs: Vec<AiSourceRef>) -> Self {
        let answer = answer.into();
        Self {
            mode: AiIntentMode::Answer,
            confidence: 1.0,
            redacted_preview: answer.clone(),
            answer: Some(answer),
            proposed_capability_id: None,
            proposed_payload: None,
            requires_confirmation: false,
            safety_flags: Vec::new(),
            source_refs,
        }
    }

    pub fn route(
        capability_id: impl Into<String>,
        payload: Value,
        confidence: f32,
        requires_confirmation: bool,
        preview: impl Into<String>,
    ) -> Self {
        Self {
            mode: AiIntentMode::Route,
            confidence,
            answer: None,
            proposed_capability_id: Some(capability_id.into()),
            proposed_payload: Some(payload),
            requires_confirmation,
            safety_flags: Vec::new(),
            source_refs: Vec::new(),
            redacted_preview: preview.into(),
        }
    }

    pub fn clarify(question: impl Into<String>) -> Self {
        let question = question.into();
        Self {
            mode: AiIntentMode::Clarify,
            confidence: 0.0,
            redacted_preview: question.clone(),
            answer: Some(question),
            proposed_capability_id: None,
            proposed_payload: None,
            requires_confirmation: false,
            safety_flags: vec!["ambiguous_intent".to_string()],
            source_refs: Vec::new(),
        }
    }
}
