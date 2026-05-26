use serde_json::Value;

use crate::error::ApiError;
use crate::services::ai::intent::{
    AiContextScope, AiGatewayRequest, AiIntentMode, AiIntentResult, AiSourceRef, AiSurface,
};
use crate::services::speech_transcription::SpeechTranscriptionResult;

#[derive(Debug, Clone)]
pub struct ControlInputRequest {
    pub text: String,
    pub surface: AiSurface,
    pub mode: AiIntentMode,
    pub context_scope: AiContextScope,
    pub conversation_id: Option<uuid::Uuid>,
    pub request_id: Option<String>,
    pub source_refs: Vec<AiSourceRef>,
    pub safe_context: Option<Value>,
}

#[derive(Debug, Clone)]
pub struct SpeechCommandInput {
    pub transcript: SpeechTranscriptionResult,
    pub control: ControlInputRequest,
}

#[derive(Debug, Clone, PartialEq)]
pub enum ControlInputDecision<C> {
    Command {
        text: String,
        command: C,
    },
    Ai {
        text: String,
        request: AiGatewayRequest,
    },
}

impl ControlInputRequest {
    pub fn gateway_request(self) -> Result<AiGatewayRequest, ApiError> {
        let text = self.text.trim().to_string();
        if text.is_empty() {
            return Err(ApiError::invalid_request("text is required"));
        }

        Ok(AiGatewayRequest {
            surface: self.surface,
            mode: self.mode,
            text,
            context_scope: self.context_scope,
            conversation_id: self.conversation_id,
            request_id: self.request_id,
            source_refs: self.source_refs,
            safe_context: self.safe_context,
        })
    }
}

pub fn resolve_control_input<C>(
    input: ControlInputRequest,
    parse_command: impl FnOnce(&str) -> Option<C>,
) -> Result<ControlInputDecision<C>, ApiError> {
    let text = input.text.trim().to_string();
    if text.is_empty() {
        return Err(ApiError::invalid_request("text is required"));
    }
    if let Some(command) = parse_command(&text) {
        return Ok(ControlInputDecision::Command { text, command });
    }

    let request = ControlInputRequest { text, ..input }.gateway_request()?;
    Ok(ControlInputDecision::Ai {
        text: request.text.clone(),
        request,
    })
}

pub fn resolve_speech_command_input<C>(
    input: SpeechCommandInput,
    parse_command: impl FnOnce(&str) -> Option<C>,
) -> Result<ControlInputDecision<C>, ApiError> {
    resolve_control_input(input.control, parse_command)
}

pub fn ai_intent_reply_text(intent: &AiIntentResult) -> Option<String> {
    intent
        .answer
        .as_deref()
        .or_else(|| {
            matches!(
                intent.mode,
                AiIntentMode::Clarify | AiIntentMode::Refuse | AiIntentMode::Answer
            )
            .then_some(intent.redacted_preview.as_str())
        })
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(ToOwned::to_owned)
}

pub fn control_next_step<C>(decision: &ControlInputDecision<C>) -> &'static str {
    match decision {
        ControlInputDecision::Command { .. } => "command",
        ControlInputDecision::Ai { .. } => "ai_preview",
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use crate::services::ai::gateway::local_intent_fallback;
    use crate::services::speech_transcription::SpeechAudioSource;

    use super::*;

    fn request(text: &str) -> ControlInputRequest {
        ControlInputRequest {
            text: text.to_string(),
            surface: AiSurface::Telegram,
            mode: AiIntentMode::Route,
            context_scope: AiContextScope::PublicSafe,
            conversation_id: None,
            request_id: Some("request-1".to_string()),
            source_refs: vec![AiSourceRef {
                kind: "telegram_message".to_string(),
                id: "7".to_string(),
                label: None,
            }],
            safe_context: Some(json!({"telegram": {"message_id": 7}})),
        }
    }

    #[test]
    fn text_input_routes_deterministic_command_before_ai() {
        let decision = resolve_control_input(request("/bots"), |text| {
            (text == "/bots").then_some("bots-command")
        })
        .expect("decision");

        assert_eq!(
            decision,
            ControlInputDecision::Command {
                text: "/bots".to_string(),
                command: "bots-command"
            }
        );
        assert_eq!(control_next_step(&decision), "command");
    }

    #[test]
    fn speech_input_without_command_builds_ai_request() {
        let transcript = SpeechTranscriptionResult {
            text: "show bots".to_string(),
            language: Some("en".to_string()),
            duration_seconds: Some(2.0),
            provider: "mock".to_string(),
            model: Some("mock".to_string()),
            source: SpeechAudioSource::WebMicrophone,
        };
        let decision = resolve_speech_command_input(
            SpeechCommandInput {
                control: request(&transcript.text),
                transcript,
            },
            |_text| None::<&'static str>,
        )
        .expect("decision");

        let ControlInputDecision::Ai { request, .. } = decision else {
            panic!("expected AI decision");
        };
        assert_eq!(request.text, "show bots");
        let intent = local_intent_fallback(&request).expect("local fallback intent");
        assert_eq!(intent.proposed_capability_id.as_deref(), Some("bot.list"));
    }

    #[test]
    fn ai_reply_text_covers_answer_clarify_and_refuse_modes() {
        let answer = AiIntentResult::answer("  Ready.  ", vec![]);
        assert_eq!(ai_intent_reply_text(&answer).as_deref(), Some("Ready."));

        let clarify = AiIntentResult::clarify("Which bot?");
        assert_eq!(
            ai_intent_reply_text(&clarify).as_deref(),
            Some("Which bot?")
        );

        let refuse = AiIntentResult {
            mode: AiIntentMode::Refuse,
            confidence: 1.0,
            answer: None,
            proposed_capability_id: None,
            proposed_payload: None,
            requires_confirmation: false,
            safety_flags: vec!["unsafe".to_string()],
            source_refs: vec![],
            redacted_preview: "I cannot do that.".to_string(),
        };
        assert_eq!(
            ai_intent_reply_text(&refuse).as_deref(),
            Some("I cannot do that.")
        );
    }
}
