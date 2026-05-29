use serde_json::json;

use super::*;
use crate::delivery::DeliveryButton;

#[test]
fn russian_localization_has_no_mojibake_artifacts() {
    let keys = [
        TextKey::Ai,
        TextKey::AiHistory,
        TextKey::AiPrompts,
        TextKey::AiRouting,
        TextKey::Back,
        TextKey::BotList,
        TextKey::BotTrades,
        TextKey::Bots,
        TextKey::Card,
        TextKey::Chart,
        TextKey::ChartTheme,
        TextKey::ChatCleanup,
        TextKey::Cleanup,
        TextKey::Compile,
        TextKey::Confirm,
        TextKey::Default,
        TextKey::DisplayMode,
        TextKey::Dark,
        TextKey::English,
        TextKey::ExchangeTime,
        TextKey::Files,
        TextKey::FlowIcons,
        TextKey::Automation,
        TextKey::Formats,
        TextKey::Full,
        TextKey::Good,
        TextKey::GroupSafety,
        TextKey::IconNavigationCheck,
        TextKey::IconOptionCheck,
        TextKey::IconPairCheck,
        TextKey::IconTimeframeCheck,
        TextKey::IconArrowPair,
        TextKey::Icons,
        TextKey::InputValues,
        TextKey::Interface,
        TextKey::Keyboard,
        TextKey::Language,
        TextKey::LargeNumbers,
        TextKey::Light,
        TextKey::LocalTime,
        TextKey::Market,
        TextKey::Messages,
        TextKey::Money,
        TextKey::NewCard,
        TextKey::Notifications,
        TextKey::NumberFormat,
        TextKey::Numbers,
        TextKey::Off,
        TextKey::On,
        TextKey::Pagination,
        TextKey::Percent,
        TextKey::PercentFormat,
        TextKey::PositionUnits,
        TextKey::Russian,
        TextKey::Settings,
        TextKey::Short,
        TextKey::Smart,
        TextKey::Stopped,
        TextKey::Strong,
        TextKey::Speech,
        TextKey::Stats,
        TextKey::Strategies,
        TextKey::StrategyList,
        TextKey::StrategyScreens,
        TextKey::StatusIcons,
        TextKey::Time,
        TextKey::TimeUnits,
        TextKey::Timeframes,
        TextKey::TradingPairs,
        TextKey::Units,
        TextKey::Voice,
        TextKey::Weak,
    ];

    for key in keys {
        assert_clean_russian(t(TelegramLanguage::Russian, key));
    }
    for entry in phrases::RU_PHRASES {
        assert_clean_russian(entry.en);
        assert_clean_russian(entry.ru);
    }
}

fn assert_clean_russian(value: &str) {
    assert!(
        !value.chars().any(|ch| matches!(ch as u32, 0x80..=0x9f)),
        "C1 mojibake control char in {value:?}"
    );
    for marker in [
        "\u{0420}\u{0452}",
        "\u{0420}\u{2018}",
        "\u{0420}\u{2019}",
        "\u{0420}\u{201c}",
        "\u{0420}\u{201d}",
        "\u{0420}\u{2022}",
        "\u{0420}\u{2013}",
        "\u{0420}\u{2014}",
        "\u{0420}\u{0098}",
        "\u{0420}\u{2122}",
        "\u{0420}\u{0459}",
        "\u{0420}\u{203a}",
        "\u{0420}\u{045a}",
        "\u{0420}\u{045c}",
        "\u{0420}\u{045b}",
        "\u{0420}\u{045f}",
        "\u{0420}\u{00a0}",
        "\u{0420}\u{040e}",
        "\u{0420}\u{045e}",
        "\u{0420}\u{0408}",
        "\u{0420}\u{00a4}",
        "\u{0420}\u{0490}",
        "\u{0420}\u{00a6}",
        "\u{0420}\u{00a7}",
        "\u{0420}\u{0401}",
        "\u{0420}\u{00a9}",
        "\u{0420}\u{0404}",
        "\u{0420}\u{00ab}",
        "\u{0420}\u{00ac}",
        "\u{0420}\u{00ad}",
        "\u{0420}\u{00ae}",
        "\u{0420}\u{0407}",
        "\u{0420}\u{00b0}",
        "\u{0420}\u{00b1}",
        "\u{0420}\u{0406}",
        "\u{0420}\u{0456}",
        "\u{0420}\u{0491}",
        "\u{0420}\u{00b5}",
        "\u{0420}\u{00b6}",
        "\u{0420}\u{00b7}",
        "\u{0420}\u{0451}",
        "\u{0420}\u{2116}",
        "\u{0420}\u{0454}",
        "\u{0420}\u{00bb}",
        "\u{0420}\u{0458}",
        "\u{0420}\u{0405}",
        "\u{0420}\u{0455}",
        "\u{0420}\u{0457}",
        "\u{0421}\u{0402}",
        "\u{0421}\u{0403}",
        "\u{0421}\u{201a}",
        "\u{0421}\u{0453}",
        "\u{0421}\u{201e}",
        "\u{0421}\u{2026}",
        "\u{0421}\u{2020}",
        "\u{0421}\u{2021}",
        "\u{0421}\u{20ac}",
        "\u{0421}\u{2030}",
        "\u{0421}\u{0409}",
        "\u{0421}\u{2039}",
        "\u{0421}\u{040a}",
        "\u{0421}\u{040c}",
        "\u{0421}\u{040b}",
        "\u{0421}\u{040f}",
        "\u{0420}\u{0403}",
        "\u{0421}\u{2018}",
    ] {
        assert!(
            !value.contains(marker),
            "mojibake marker {marker:?} in {value:?}"
        );
    }
}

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
