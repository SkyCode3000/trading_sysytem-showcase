mod messages;
mod tools;

use std::collections::hash_map::DefaultHasher;
use std::hash::{Hash, Hasher};

pub(crate) use messages::{budgeted_max_tokens, enforce_message_budget};
pub(crate) use tools::{compact_tool_calls_for_context, compact_tools_for_context};

const MAX_CONTEXT_CHARS: usize = 16_000;
const MAX_CONTEXT_BODY_MESSAGES: usize = 14;
const MAX_SYSTEM_CONTENT_CHARS: usize = 5_000;
const MAX_MESSAGE_CONTENT_CHARS: usize = 3_000;
const MAX_TOOL_CONTENT_CHARS: usize = 2_000;
const MAX_TOOL_ARGUMENT_CHARS: usize = 500;
const MAX_TOOL_DESCRIPTION_CHARS: usize = 160;
const MAX_SCHEMA_DESCRIPTION_CHARS: usize = 96;
pub(crate) const DEFAULT_MAX_COMPLETION_TOKENS: u32 = 1_536;
pub(crate) const MAX_COMPLETION_TOKENS: u32 = 4_096;

fn stable_hash(text: &str) -> String {
    let mut hasher = DefaultHasher::new();
    text.hash(&mut hasher);
    format!("{:016x}", hasher.finish())
}

fn char_len(text: &str) -> usize {
    text.chars().count()
}

fn clip_text(text: &str, max_chars: usize) -> String {
    let total = char_len(text);
    if total <= max_chars {
        return text.to_string();
    }
    let kept = max_chars.saturating_sub(48);
    let clipped: String = text.chars().take(kept).collect();
    format!(
        "{} [trimmed {} chars]",
        clipped.trim_end(),
        total.saturating_sub(kept)
    )
}

fn normalize_text(text: &str) -> String {
    let mut output = String::new();
    let mut pending_blank = false;

    for line in text.lines() {
        let trimmed_end = line.trim_end();
        if trimmed_end.trim().is_empty() {
            if !output.is_empty() {
                pending_blank = true;
            }
            continue;
        }

        if !output.is_empty() {
            output.push('\n');
            if pending_blank {
                output.push('\n');
            }
        }
        output.push_str(trimmed_end);
        pending_blank = false;
    }

    output
}
