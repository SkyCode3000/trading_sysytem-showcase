use std::cmp::Reverse;

use crate::delivery::DeliveryButton;
use crate::services::telegram_control::ui_preferences::TelegramLanguage;

#[derive(Debug, Clone, Copy)]
pub(super) struct PhraseEntry {
    pub(super) en: &'static str,
    pub(super) ru: &'static str,
}

#[path = "phrase_catalog.rs"]
mod phrase_catalog;
pub(super) use phrase_catalog::RU_PHRASES;

pub(crate) fn translate_text(language: TelegramLanguage, text: &str) -> String {
    if language == TelegramLanguage::English {
        return text.to_string();
    }
    let mut output = text.to_string();
    let mut order = (0..RU_PHRASES.len()).collect::<Vec<_>>();
    order.sort_by_key(|index| Reverse(RU_PHRASES[*index].en.len()));
    for index in order {
        let entry = RU_PHRASES[index];
        output = replace_phrase(&output, entry.en, entry.ru);
    }
    output
}

pub(crate) fn translate_buttons(
    language: TelegramLanguage,
    buttons: &[DeliveryButton],
) -> Vec<DeliveryButton> {
    if language == TelegramLanguage::English {
        return buttons.to_vec();
    }
    buttons
        .iter()
        .map(|button| DeliveryButton {
            label: translate_button_label(language, &button.label),
            url: button.url.clone(),
            callback_data: button.callback_data.clone(),
            layout: button.layout,
        })
        .collect()
}

fn translate_button_label(language: TelegramLanguage, label: &str) -> String {
    let mut translated = translate_text(language, label);
    if let Some(rest) = translated.strip_prefix("\u{2713} ") {
        translated = format!("\u{2713} {rest}");
    }
    translated
}

fn replace_phrase(text: &str, needle: &str, replacement: &str) -> String {
    if needle.is_empty() || !text.contains(needle) {
        return text.to_string();
    }
    let mut result = String::with_capacity(text.len());
    let mut last = 0;
    for (index, _) in text.match_indices(needle) {
        let end = index + needle.len();
        if is_phrase_boundary(text, index, end) {
            result.push_str(&text[last..index]);
            result.push_str(replacement);
            last = end;
        }
    }
    if last == 0 {
        return text.to_string();
    }
    result.push_str(&text[last..]);
    result
}

fn is_phrase_boundary(text: &str, start: usize, end: usize) -> bool {
    let before = text[..start].chars().next_back();
    let after = text[end..].chars().next();
    !before.is_some_and(is_boundary_word_char) && !after.is_some_and(is_boundary_word_char)
}

fn is_boundary_word_char(value: char) -> bool {
    value.is_ascii_alphanumeric() || matches!(value, '_' | '/')
}
