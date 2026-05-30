use serde_json::json;

use super::*;

#[test]
fn parses_ui_preferences_with_clamped_page_sizes() {
    let preferences = parse_ui_preferences(&json!({
        "pagination": {
            "strategies": 40,
            "bot_trades": 0
        },
        "chart_theme": "light",
        "cleanup": {
            "enabled": true,
            "ai_prompts": true,
            "commands": false
        },
        "reply_keyboard": {
            "order": ["new_card", "settings", "strategies"],
            "enabled": {
                "settings": false
            }
        },
        "time_zone": "utc",
        "language": "ru",
        "number_format": "compact_ru",
        "percent_formats": {
            "pnl": {
                "style": "signed_comma",
                "precision": "3"
            },
            "tiny": {
                "precision": "auto"
            }
        },
        "units": {
            "currency": "dollar",
            "duration": "ru",
            "large_number": "ru",
            "position": "coins"
        },
        "icons": {
            "pair_selected": "🔹",
            "arrow_pair": "← →",
            "numeric_adjust": "← →",
            "level_weak": "⚠️"
        }
    }));

    assert_eq!(preferences.page_size(PAGE_STRATEGIES), 25);
    assert_eq!(preferences.page_size(PAGE_BOT_TRADES), 1);
    assert_eq!(preferences.page_size(PAGE_AI_HISTORY), 10);
    assert_eq!(preferences.chart_theme, TelegramChartTheme::Light);
    assert!(preferences.cleanup.enabled_for(CLEANUP_INPUT_VALUES));
    assert!(preferences.cleanup.enabled_for(CLEANUP_AI_PROMPTS));
    assert!(!preferences.cleanup.enabled_for(CLEANUP_COMMANDS));
    assert_eq!(
        preferences.reply_keyboard.rows(preferences.language),
        vec![
            vec![
                "Новая карточка".to_string(),
                "Стратегии".to_string(),
                "Боты".to_string()
            ],
            vec!["График".to_string(), "Статистика".to_string()]
        ]
    );
    assert!(preferences
        .reply_keyboard
        .version_signature()
        .starts_with("new:New Card1.settings:Settings0.strat:Strategies1"));
    assert_eq!(preferences.time_zone, TelegramTimeZoneMode::Utc);
    assert_eq!(preferences.language, TelegramLanguage::Russian);
    assert_eq!(preferences.number_format, TelegramNumberFormat::CompactRu);
    let pnl_percent = preferences
        .percent_formats
        .get(PERCENT_PNL)
        .expect("pnl percent format");
    assert_eq!(pnl_percent.style, TelegramPercentStyle::SignedComma);
    assert_eq!(pnl_percent.precision, TelegramPercentPrecision::Digits(3));
    assert_eq!(preferences.units.currency, TelegramCurrencyUnit::Dollar);
    assert_eq!(preferences.units.duration, TelegramDurationUnit::Russian);
    assert_eq!(
        preferences.units.large_number,
        TelegramLargeNumberUnit::Russian
    );
    assert_eq!(preferences.units.position, TelegramPositionUnit::Coins);
    assert_eq!(preferences.icons.icon(ICON_PAIR_SELECTED), "🔹");
    assert_eq!(preferences.icons.icon(ICON_ARROW_PAIR), "← →");
    assert_eq!(preferences.icons.icon(ICON_NUMERIC_ADJUST), "← →");
    assert_eq!(preferences.icons.icon(ICON_LEVEL_WEAK), "⚠️");
    assert_eq!(preferences.icons.icon(ICON_LEVEL_STRONG), "\u{1F7E2}");
}
