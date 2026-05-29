use serde_json::json;

use super::*;
use crate::delivery::DeliveryButton;

#[test]
fn reads_language_from_nested_telegram_ui_payload() {
    let params = json!({ "telegram_ui": { "language": "ru" } });

    assert_eq!(language_from_params(&params), TelegramLanguage::Russian);
}

#[test]
fn localizes_common_reply_keyboard_labels() {
    assert_eq!(
        reply_keyboard_label(TelegramLanguage::Russian, "settings", "Settings"),
        "Настройки"
    );
}

#[test]
fn translates_common_telegram_text_without_mid_word_replacements() {
    let translated = translate_text(
        TelegramLanguage::Russian,
        "Chartreuse\nMarket chart\n\nBTCUSDT / 1h\nOne Entry Per Chart Candle Off\nPrice: 1.2",
    );

    assert!(translated.contains("Chartreuse"));
    assert!(translated.contains("График"));
    assert!(!translated.contains("One Entry Per Chart Candle"));
    assert!(translated.contains("Выкл"));
    assert!(translated.contains("Цена"));
}

#[test]
fn translates_inline_buttons() {
    let buttons = vec![
        DeliveryButton::callback("Refresh", "tgctl:mchart:BTCUSDT:1h"),
        DeliveryButton::callback("Add pair", "tgctl:msadd"),
        DeliveryButton::callback("Remove", "tgctl:msrm:SOLUSDT"),
        DeliveryButton::callback("Create paper bot", "tgctl:bcreate"),
    ];
    let translated = translate_buttons(TelegramLanguage::Russian, &buttons);

    assert_eq!(translated[0].label, "Обновить");
    assert_eq!(translated[1].label, "Добавить пару");
    assert_eq!(translated[2].label, "Удалить");
    assert_eq!(translated[3].label, "Создать бота");
    assert_eq!(
        translated[0].callback_data.as_deref(),
        Some("tgctl:mchart:BTCUSDT:1h")
    );
}

#[test]
fn translates_short_control_button_labels() {
    let labels = [
        "Quote",
        "24h",
        "All",
        "Best",
        "Worst",
        "Wins",
        "Losses",
        "Analyze",
        "Route",
        "Answer",
        "Explain",
        "Summarize",
        "Draft",
        "Memory",
        "Interface",
        "Formats",
        "Automation",
        "In app",
        "Spam guard",
        "Bot status",
        "Send",
        "Test",
    ];
    let buttons = labels
        .iter()
        .map(|label| DeliveryButton::callback(*label, format!("tgctl:test:{label}")))
        .collect::<Vec<_>>();
    let translated = translate_buttons(TelegramLanguage::Russian, &buttons);

    for (original, translated) in labels.iter().zip(translated.iter()) {
        assert_ne!(translated.label, *original, "{original} was not translated");
        assert_eq!(
            translated.callback_data.as_deref(),
            Some(format!("tgctl:test:{original}").as_str())
        );
    }
}

#[test]
fn translates_market_settings_and_import_status_text() {
    let translated = translate_text(
        TelegramLanguage::Russian,
        "Pair SOLUSDT was not found.\nClosest: BTCUSDT\n\nSend another pair.",
    );

    assert!(!translated.contains("Pair"));
    assert!(!translated.contains("Closest"));
    assert!(!translated.contains("Send another pair"));
    assert!(translated.contains("Пара SOLUSDT не найдена"));
    assert!(translated.contains("Ближайшие"));
}

#[test]
fn translates_help_market_and_settings_text() {
    let translated = translate_text(
            TelegramLanguage::Russian,
            "No Telegram AI requests yet.\nWhen AI answers or routes a command, it will appear here.\nExchange: binance spot\nBid/ask: 1 / 2\nFetched: now\n/quote <symbol> - bid/ask and spread",
        );

    for hole in [
        "No Telegram AI requests yet.",
        "When AI answers",
        "Exchange:",
        "Bid/ask:",
        "Fetched:",
        "bid/ask and spread",
    ] {
        assert!(
            !translated.contains(hole),
            "{hole} was still present in {translated}"
        );
    }
}
