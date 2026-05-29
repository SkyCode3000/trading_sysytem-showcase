use std::cmp::Reverse;

use crate::delivery::DeliveryButton;
use crate::services::telegram_control::ui_preferences::TelegramLanguage;

#[derive(Debug, Clone, Copy)]
pub(super) struct PhraseEntry {
    pub(super) en: &'static str,
    pub(super) ru: &'static str,
}

pub(super) const RU_PHRASES: &[PhraseEntry] = &[
    PhraseEntry {
        en: "Telegram Control",
        ru: "Telegram Control",
    },
    PhraseEntry {
        en: "Control keyboard ready.",
        ru: "РљР»Р°РІРёР°С‚СѓСЂР° СѓРїСЂР°РІР»РµРЅРёСЏ РіРѕС‚РѕРІР°.",
    },
    PhraseEntry {
        en: "Keyboard updated.",
        ru: "РљР»Р°РІРёР°С‚СѓСЂР° РѕР±РЅРѕРІР»РµРЅР°.",
    },
    PhraseEntry {
        en: "Use the buttons below for the main flow.",
        ru: "РСЃРїРѕР»СЊР·СѓР№С‚Рµ РєРЅРѕРїРєРё РЅРёР¶Рµ РґР»СЏ РѕСЃРЅРѕРІРЅС‹С… РґРµР№СЃС‚РІРёР№.",
    },
    PhraseEntry {
        en: "Command reference is available in /help.",
        ru: "РЎРїСЂР°РІРєР° РїРѕ РєРѕРјР°РЅРґР°Рј РґРѕСЃС‚СѓРїРЅР° РІ /help.",
    },
    PhraseEntry {
        en: "Stratix Telegram Control",
        ru: "Stratix Telegram Control",
    },
    PhraseEntry {
        en: "AI workspace for strategy charts, market context, bots and operational control.",
        ru: "AI-СЂР°Р±РѕС‡РµРµ РїСЂРѕСЃС‚СЂР°РЅСЃС‚РІРѕ РґР»СЏ РіСЂР°С„РёРєРѕРІ СЃС‚СЂР°С‚РµРіРёР№, СЂС‹РЅРѕС‡РЅРѕРіРѕ РєРѕРЅС‚РµРєСЃС‚Р°, Р±РѕС‚РѕРІ Рё РѕРїРµСЂР°С†РёРѕРЅРЅРѕРіРѕ РєРѕРЅС‚СЂРѕР»СЏ.",
    },
    PhraseEntry {
        en: "Use the buttons below for the main flow. Command reference is available in /help.",
        ru: "РСЃРїРѕР»СЊР·СѓР№С‚Рµ РєРЅРѕРїРєРё РЅРёР¶Рµ РґР»СЏ РѕСЃРЅРѕРІРЅС‹С… РґРµР№СЃС‚РІРёР№. РЎРїСЂР°РІРєР° РїРѕ РєРѕРјР°РЅРґР°Рј РґРѕСЃС‚СѓРїРЅР° РІ /help.",
    },
    PhraseEntry {
        en: "Core",
        ru: "РћСЃРЅРѕРІРЅРѕРµ",
    },
    PhraseEntry {
        en: "Safety",
        ru: "Р‘РµР·РѕРїР°СЃРЅРѕСЃС‚СЊ",
    },
    PhraseEntry {
        en: "/strategies [limit] [query] - saved strategies",
        ru: "/strategies [limit] [query] - СЃРѕС…СЂР°РЅРµРЅРЅС‹Рµ СЃС‚СЂР°С‚РµРіРёРё",
    },
    PhraseEntry {
        en: "/status <script_id> - strategy health and decision",
        ru: "/status <script_id> - СЃРѕСЃС‚РѕСЏРЅРёРµ СЃС‚СЂР°С‚РµРіРёРё Рё СЂРµС€РµРЅРёРµ",
    },
    PhraseEntry {
        en: "/chart <script_id> [symbol] [tf] - rendered strategy market chart",
        ru: "/chart <script_id> [symbol] [tf] - РіСЂР°С„РёРє СЂС‹РЅРєР° РґР»СЏ СЃС‚СЂР°С‚РµРіРёРё",
    },
    PhraseEntry {
        en: "/params <script_id> - strategy parameters",
        ru: "/params <script_id> - РїР°СЂР°РјРµС‚СЂС‹ СЃС‚СЂР°С‚РµРіРёРё",
    },
    PhraseEntry {
        en: "/optimizer <script_id> - latest optimizer scope/result",
        ru: "/optimizer <script_id> - РїРѕСЃР»РµРґРЅРёР№ РѕС…РІР°С‚ Рё СЂРµР·СѓР»СЊС‚Р°С‚ РѕРїС‚РёРјРёР·Р°С‚РѕСЂР°",
    },
    PhraseEntry {
        en: "/explain <script_id> - concise strategy explanation",
        ru: "/explain <script_id> - РєРѕСЂРѕС‚РєРѕРµ РѕР±СЉСЏСЃРЅРµРЅРёРµ СЃС‚СЂР°С‚РµРіРёРё",
    },
    PhraseEntry {
        en: "/bots [limit] - trading bots",
        ru: "/bots [limit] - С‚РѕСЂРіРѕРІС‹Рµ Р±РѕС‚С‹",
    },
    PhraseEntry {
        en: "/stats - workspace summary",
        ru: "/stats - СЃРІРѕРґРєР° СЂР°Р±РѕС‡РµРіРѕ РїСЂРѕСЃС‚СЂР°РЅСЃС‚РІР°",
    },
    PhraseEntry {
        en: "/settings - Telegram display, chart and alert settings",
        ru: "/settings - РЅР°СЃС‚СЂРѕР№РєРё РѕС‚РѕР±СЂР°Р¶РµРЅРёСЏ, РіСЂР°С„РёРєР° Рё СѓРІРµРґРѕРјР»РµРЅРёР№ Telegram",
    },
    PhraseEntry {
        en: "/notifications - alert delivery settings",
        ru: "/notifications - РЅР°СЃС‚СЂРѕР№РєРё РґРѕСЃС‚Р°РІРєРё СѓРІРµРґРѕРјР»РµРЅРёР№",
    },
    PhraseEntry {
        en: "/ai_settings - AI routing preferences",
        ru: "/ai_settings - РЅР°СЃС‚СЂРѕР№РєРё РјР°СЂС€СЂСѓС‚РёР·Р°С†РёРё РР",
    },
    PhraseEntry {
        en: "/voice - voice command settings",
        ru: "/voice - РЅР°СЃС‚СЂРѕР№РєРё РіРѕР»РѕСЃРѕРІС‹С… РєРѕРјР°РЅРґ",
    },
    PhraseEntry {
        en: "/ai_history [limit] - recent Telegram AI requests",
        ru: "/ai_history [limit] - РїРѕСЃР»РµРґРЅРёРµ Р·Р°РїСЂРѕСЃС‹ Telegram AI",
    },
    PhraseEntry {
        en: "/price <symbol> - price, bid/ask, 24h change",
        ru: "/price <symbol> - С†РµРЅР°, bid/ask Рё РёР·РјРµРЅРµРЅРёРµ Р·Р° 24С‡",
    },
    PhraseEntry {
        en: "/quote <symbol> - bid/ask and spread",
        ru: "/quote <symbol> - bid/ask Рё СЃРїСЂРµРґ",
    },
    PhraseEntry {
        en: "/ticker <symbol> - 24h range, volume, volatility",
        ru: "/ticker <symbol> - РґРёР°РїР°Р·РѕРЅ, РѕР±СЉРµРј Рё РІРѕР»Р°С‚РёР»СЊРЅРѕСЃС‚СЊ Р·Р° 24С‡",
    },
    PhraseEntry {
        en: "/symbol_search <query> - find market symbols",
        ru: "/symbol_search <query> - РЅР°Р№С‚Рё СЂС‹РЅРѕС‡РЅС‹Рµ РїР°СЂС‹",
    },
    PhraseEntry {
        en: "/scan_status <script_id> - optimizer/certification status",
        ru: "/scan_status <script_id> - СЃС‚Р°С‚СѓСЃ РѕРїС‚РёРјРёР·Р°С‚РѕСЂР° Рё СЃРµСЂС‚РёС„РёРєР°С†РёРё",
    },
    PhraseEntry {
        en: "/scan_run <script_id> - request optimizer scan",
        ru: "/scan_run <script_id> - Р·Р°РїСѓСЃС‚РёС‚СЊ РїСЂРѕРІРµСЂРєСѓ РѕРїС‚РёРјРёР·Р°С‚РѕСЂР°",
    },
    PhraseEntry {
        en: "/bot_start <script_id> [bot_id] - request bot start",
        ru: "/bot_start <script_id> [bot_id] - Р·Р°РїСЂРѕСЃРёС‚СЊ Р·Р°РїСѓСЃРє Р±РѕС‚Р°",
    },
    PhraseEntry {
        en: "/bot_stop <script_id> [bot_id] - request bot stop",
        ru: "/bot_stop <script_id> [bot_id] - Р·Р°РїСЂРѕСЃРёС‚СЊ РѕСЃС‚Р°РЅРѕРІРєСѓ Р±РѕС‚Р°",
    },
    PhraseEntry {
        en: "/confirm <token> - execute confirmed action",
        ru: "/confirm <token> - РІС‹РїРѕР»РЅРёС‚СЊ РїРѕРґС‚РІРµСЂР¶РґРµРЅРЅРѕРµ РґРµР№СЃС‚РІРёРµ",
    },
    PhraseEntry {
        en: "/clear or /new - clear chat context",
        ru: "/clear РёР»Рё /new - РѕС‡РёСЃС‚РёС‚СЊ РєРѕРЅС‚РµРєСЃС‚ С‡Р°С‚Р°",
    },
    PhraseEntry {
        en: "No bots found.",
        ru: "Р‘РѕС‚С‹ РЅРµ РЅР°Р№РґРµРЅС‹.",
    },
    PhraseEntry {
        en: "No strategies found.",
        ru: "РЎС‚СЂР°С‚РµРіРёРё РЅРµ РЅР°Р№РґРµРЅС‹.",
    },
    PhraseEntry {
        en: "No bot fills recorded yet.",
        ru: "РСЃРїРѕР»РЅРµРЅРёР№ РїРѕ Р±РѕС‚Сѓ РїРѕРєР° РЅРµС‚.",
    },
    PhraseEntry {
        en: "No closed trades are available for this backtest.",
        ru: "Р—Р°РєСЂС‹С‚С‹С… СЃРґРµР»РѕРє РґР»СЏ СЌС‚РѕРіРѕ Р±СЌРєС‚РµСЃС‚Р° РїРѕРєР° РЅРµС‚.",
    },
    PhraseEntry {
        en: "No closed trades are available for analysis.",
        ru: "Р—Р°РєСЂС‹С‚С‹С… СЃРґРµР»РѕРє РґР»СЏ Р°РЅР°Р»РёР·Р° РїРѕРєР° РЅРµС‚.",
    },
    PhraseEntry {
        en: "Open a bot from the buttons below.",
        ru: "РћС‚РєСЂРѕР№С‚Рµ Р±РѕС‚Р° РєРЅРѕРїРєРѕР№ РЅРёР¶Рµ.",
    },
    PhraseEntry {
        en: "Open a strategy from the buttons below.",
        ru: "РћС‚РєСЂРѕР№С‚Рµ СЃС‚СЂР°С‚РµРіРёСЋ РєРЅРѕРїРєРѕР№ РЅРёР¶Рµ.",
    },
    PhraseEntry {
        en: "No strategies found. Import or create a strategy first.",
        ru: "РЎС‚СЂР°С‚РµРіРёРё РЅРµ РЅР°Р№РґРµРЅС‹. РЎРЅР°С‡Р°Р»Р° РёРјРїРѕСЂС‚РёСЂСѓР№С‚Рµ РёР»Рё СЃРѕР·РґР°Р№С‚Рµ СЃС‚СЂР°С‚РµРіРёСЋ.",
    },
    PhraseEntry {
        en: "Send one pair to add, for example: BTCUSDT",
        ru: "РћС‚РїСЂР°РІСЊС‚Рµ РѕРґРЅСѓ РїР°СЂСѓ, РЅР°РїСЂРёРјРµСЂ: BTCUSDT",
    },
    PhraseEntry {
        en: "Send a non-empty pair, for example: BTCUSDT",
        ru: "РћС‚РїСЂР°РІСЊС‚Рµ РЅРµРїСѓСЃС‚СѓСЋ РїР°СЂСѓ, РЅР°РїСЂРёРјРµСЂ: BTCUSDT",
    },
    PhraseEntry {
        en: "Send the exact value for this parameter.",
        ru: "РћС‚РїСЂР°РІСЊС‚Рµ С‚РѕС‡РЅРѕРµ Р·РЅР°С‡РµРЅРёРµ РґР»СЏ СЌС‚РѕРіРѕ РїР°СЂР°РјРµС‚СЂР°.",
    },
    PhraseEntry {
        en: "Send a Pine Script text chunk.",
        ru: "РћС‚РїСЂР°РІСЊС‚Рµ С„СЂР°РіРјРµРЅС‚ С‚РµРєСЃС‚Р° Pine Script.",
    },
    PhraseEntry {
        en: "Send a text file with Pine Script.",
        ru: "РћС‚РїСЂР°РІСЊС‚Рµ С‚РµРєСЃС‚РѕРІС‹Р№ С„Р°Р№Р» СЃ Pine Script.",
    },
    PhraseEntry {
        en: "Send at least one value separated by commas.",
        ru: "РћС‚РїСЂР°РІСЊС‚Рµ С…РѕС‚СЏ Р±С‹ РѕРґРЅРѕ Р·РЅР°С‡РµРЅРёРµ, СЂР°Р·РґРµР»СЏСЏ Р·РЅР°С‡РµРЅРёСЏ Р·Р°РїСЏС‚С‹РјРё.",
    },
    PhraseEntry {
        en: "Send another pair.",
        ru: "РћС‚РїСЂР°РІСЊС‚Рµ РґСЂСѓРіСѓСЋ РїР°СЂСѓ.",
    },
    PhraseEntry {
        en: "Pair was not found.",
        ru: "РџР°СЂР° РЅРµ РЅР°Р№РґРµРЅР°.",
    },
    PhraseEntry {
        en: "Pair not found.",
        ru: "РџР°СЂР° РЅРµ РЅР°Р№РґРµРЅР°.",
    },
    PhraseEntry {
        en: "was not found",
        ru: "РЅРµ РЅР°Р№РґРµРЅР°",
    },
    PhraseEntry {
        en: "This message was empty. Send Pine code, or press Compile when all parts are added.",
        ru: "РЎРѕРѕР±С‰РµРЅРёРµ РїСѓСЃС‚РѕРµ. РћС‚РїСЂР°РІСЊС‚Рµ Pine-РєРѕРґ РёР»Рё РЅР°Р¶РјРёС‚Рµ В«РЎРѕР±СЂР°С‚СЊВ», РєРѕРіРґР° РґРѕР±Р°РІРёС‚Рµ РІСЃРµ С‡Р°СЃС‚Рё.",
    },
    PhraseEntry {
        en: "Added part. Current import has",
        ru: "Р§Р°СЃС‚СЊ РґРѕР±Р°РІР»РµРЅР°. Р’ С‚РµРєСѓС‰РµРј РёРјРїРѕСЂС‚Рµ",
    },
    PhraseEntry {
        en: "lines",
        ru: "СЃС‚СЂРѕРє",
    },
    PhraseEntry {
        en: "Send another part or press Compile.",
        ru: "РћС‚РїСЂР°РІСЊС‚Рµ СЃР»РµРґСѓСЋС‰СѓСЋ С‡Р°СЃС‚СЊ РёР»Рё РЅР°Р¶РјРёС‚Рµ В«РЎРѕР±СЂР°С‚СЊВ».",
    },
    PhraseEntry {
        en: "Send a text file with Pine strategy code. The extension can be anything; the content must be readable text.",
        ru: "РћС‚РїСЂР°РІСЊС‚Рµ С‚РµРєСЃС‚РѕРІС‹Р№ С„Р°Р№Р» СЃ Pine-РєРѕРґРѕРј СЃС‚СЂР°С‚РµРіРёРё. Р Р°СЃС€РёСЂРµРЅРёРµ РјРѕР¶РµС‚ Р±С‹С‚СЊ Р»СЋР±С‹Рј, РіР»Р°РІРЅРѕРµ С‡С‚РѕР±С‹ СЃРѕРґРµСЂР¶РёРјРѕРµ С‡РёС‚Р°Р»РѕСЃСЊ РєР°Рє С‚РµРєСЃС‚.",
    },
    PhraseEntry {
        en: "Send a text file with Pine strategy code.",
        ru: "РћС‚РїСЂР°РІСЊС‚Рµ С‚РµРєСЃС‚РѕРІС‹Р№ С„Р°Р№Р» СЃ Pine-РєРѕРґРѕРј СЃС‚СЂР°С‚РµРіРёРё.",
    },
    PhraseEntry {
        en: "I could not download this file from Telegram. Try sending it again.",
        ru: "РќРµ СѓРґР°Р»РѕСЃСЊ СЃРєР°С‡Р°С‚СЊ С„Р°Р№Р» РёР· Telegram. РџРѕРїСЂРѕР±СѓР№С‚Рµ РѕС‚РїСЂР°РІРёС‚СЊ РµРіРѕ РµС‰С‘ СЂР°Р·.",
    },
    PhraseEntry {
        en: "This file is too large for Telegram import. Send a smaller text file.",
        ru: "Р¤Р°Р№Р» СЃР»РёС€РєРѕРј Р±РѕР»СЊС€РѕР№ РґР»СЏ РёРјРїРѕСЂС‚Р° РёР· Telegram. РћС‚РїСЂР°РІСЊС‚Рµ С‚РµРєСЃС‚РѕРІС‹Р№ С„Р°Р№Р» РїРѕРјРµРЅСЊС€Рµ.",
    },
    PhraseEntry {
        en: "This file is not readable as text. Send the Pine code as a plain text file.",
        ru: "Р¤Р°Р№Р» РЅРµ С‡РёС‚Р°РµС‚СЃСЏ РєР°Рє С‚РµРєСЃС‚. РћС‚РїСЂР°РІСЊС‚Рµ Pine-РєРѕРґ РѕР±С‹С‡РЅС‹Рј С‚РµРєСЃС‚РѕРІС‹Рј С„Р°Р№Р»РѕРј.",
    },
    PhraseEntry {
        en: "The script is empty. Send Pine code first.",
        ru: "РЎРєСЂРёРїС‚ РїСѓСЃС‚РѕР№. РЎРЅР°С‡Р°Р»Р° РѕС‚РїСЂР°РІСЊС‚Рµ Pine-РєРѕРґ.",
    },
    PhraseEntry {
        en: "I could not compile this Pine script. Check that the copied code is complete, then try again.",
        ru: "РќРµ СѓРґР°Р»РѕСЃСЊ СЃРѕР±СЂР°С‚СЊ Pine-СЃРєСЂРёРїС‚. РџСЂРѕРІРµСЂСЊС‚Рµ, С‡С‚Рѕ РєРѕРґ СЃРєРѕРїРёСЂРѕРІР°РЅ РїРѕР»РЅРѕСЃС‚СЊСЋ, Р·Р°С‚РµРј РїРѕРїСЂРѕР±СѓР№С‚Рµ РµС‰С‘ СЂР°Р·.",
    },
    PhraseEntry {
        en: "Input canceled.",
        ru: "Р’РІРѕРґ РѕС‚РјРµРЅРµРЅ.",
    },
    PhraseEntry {
        en: "Command needs a strategy script_id.",
        ru: "РљРѕРјР°РЅРґРµ РЅСѓР¶РµРЅ РёРґРµРЅС‚РёС„РёРєР°С‚РѕСЂ СЃС‚СЂР°С‚РµРіРёРё.",
    },
    PhraseEntry {
        en: "Unknown Telegram command",
        ru: "РќРµРёР·РІРµСЃС‚РЅР°СЏ РєРѕРјР°РЅРґР° Telegram",
    },
    PhraseEntry {
        en: "Use /help for available commands.",
        ru: "Р”РѕСЃС‚СѓРїРЅС‹Рµ РєРѕРјР°РЅРґС‹ РјРѕР¶РЅРѕ РїРѕСЃРјРѕС‚СЂРµС‚СЊ С‡РµСЂРµР· /help.",
    },
    PhraseEntry {
        en: "This Telegram Control command group is disabled for this workspace.",
        ru: "Р­С‚Р° РіСЂСѓРїРїР° РєРѕРјР°РЅРґ Telegram Control РІС‹РєР»СЋС‡РµРЅР° РґР»СЏ СЂР°Р±РѕС‡РµРіРѕ РїСЂРѕСЃС‚СЂР°РЅСЃС‚РІР°.",
    },
    PhraseEntry {
        en: "Telegram Control is disabled for this workspace.",
        ru: "Telegram Control РІС‹РєР»СЋС‡РµРЅ РґР»СЏ СЌС‚РѕРіРѕ СЂР°Р±РѕС‡РµРіРѕ РїСЂРѕСЃС‚СЂР°РЅСЃС‚РІР°.",
    },
    PhraseEntry {
        en: "Telegram AI is disabled for this workspace. Use deterministic commands from /help.",
        ru: "Telegram AI РІС‹РєР»СЋС‡РµРЅ РґР»СЏ СЌС‚РѕРіРѕ СЂР°Р±РѕС‡РµРіРѕ РїСЂРѕСЃС‚СЂР°РЅСЃС‚РІР°. РСЃРїРѕР»СЊР·СѓР№С‚Рµ РѕР±С‹С‡РЅС‹Рµ РєРѕРјР°РЅРґС‹ РёР· /help.",
    },
    PhraseEntry {
        en: "This Telegram AI task is disabled by workspace policy.",
        ru: "Р­С‚Р° Р·Р°РґР°С‡Р° Telegram AI РІС‹РєР»СЋС‡РµРЅР° РїРѕР»РёС‚РёРєРѕР№ СЂР°Р±РѕС‡РµРіРѕ РїСЂРѕСЃС‚СЂР°РЅСЃС‚РІР°.",
    },
    PhraseEntry {
        en: "AI is not configured. Set OpenRouter token in AI settings, or use deterministic Telegram commands.",
        ru: "РР РЅРµ РЅР°СЃС‚СЂРѕРµРЅ. РЈРєР°Р¶РёС‚Рµ С‚РѕРєРµРЅ OpenRouter РІ РЅР°СЃС‚СЂРѕР№РєР°С… РР РёР»Рё РёСЃРїРѕР»СЊР·СѓР№С‚Рµ РѕР±С‹С‡РЅС‹Рµ РєРѕРјР°РЅРґС‹ Telegram.",
    },
    PhraseEntry {
        en: "AI model is not selected. Choose a model in AI settings before using Telegram AI.",
        ru: "РњРѕРґРµР»СЊ РР РЅРµ РІС‹Р±СЂР°РЅР°. Р’С‹Р±РµСЂРёС‚Рµ РјРѕРґРµР»СЊ РІ РЅР°СЃС‚СЂРѕР№РєР°С… РР РїРµСЂРµРґ РёСЃРїРѕР»СЊР·РѕРІР°РЅРёРµРј Telegram AI.",
    },
    PhraseEntry {
        en: "Voice control is disabled for this workspace. Send a text command or enable voice in Telegram Control settings.",
        ru: "Р“РѕР»РѕСЃРѕРІРѕРµ СѓРїСЂР°РІР»РµРЅРёРµ РІС‹РєР»СЋС‡РµРЅРѕ РґР»СЏ СЌС‚РѕРіРѕ СЂР°Р±РѕС‡РµРіРѕ РїСЂРѕСЃС‚СЂР°РЅСЃС‚РІР°. РћС‚РїСЂР°РІСЊС‚Рµ С‚РµРєСЃС‚РѕРІСѓСЋ РєРѕРјР°РЅРґСѓ РёР»Рё РІРєР»СЋС‡РёС‚Рµ РіРѕР»РѕСЃ РІ РЅР°СЃС‚СЂРѕР№РєР°С… Telegram Control.",
    },
    PhraseEntry {
        en: "Group chats are read-only for Telegram Control.",
        ru: "Р’ РіСЂСѓРїРїРѕРІС‹С… С‡Р°С‚Р°С… Telegram Control СЂР°Р±РѕС‚Р°РµС‚ С‚РѕР»СЊРєРѕ РЅР° С‡С‚РµРЅРёРµ.",
    },
    PhraseEntry {
        en: "Use a private linked chat for write actions.",
        ru: "Р”Р»СЏ РґРµР№СЃС‚РІРёР№ СЃ РёР·РјРµРЅРµРЅРёСЏРјРё РёСЃРїРѕР»СЊР·СѓР№С‚Рµ РїСЂРёРІСЏР·Р°РЅРЅС‹Р№ Р»РёС‡РЅС‹Р№ С‡Р°С‚.",
    },
    PhraseEntry {
        en: "Strategy visuals are unavailable",
        ru: "Р’РёР·СѓР°Р»РёР·Р°С†РёСЏ СЃС‚СЂР°С‚РµРіРёРё РЅРµРґРѕСЃС‚СѓРїРЅР°",
    },
    PhraseEntry {
        en: "Market fallback failed",
        ru: "Р РµР·РµСЂРІРЅС‹Р№ СЂС‹РЅРѕС‡РЅС‹Р№ РіСЂР°С„РёРє РЅРµ РїРѕСЃС‚СЂРѕРёР»СЃСЏ",
    },
    PhraseEntry {
        en: "No OHLCV bars were returned for this market.",
        ru: "РџРѕ СЌС‚РѕРјСѓ СЂС‹РЅРєСѓ РЅРµ РїСЂРёС€Р»Рё СЃРІРµС‡Рё OHLCV.",
    },
    PhraseEntry {
        en: "No Telegram Control context is available yet. Run a concrete command first, for example /strategies, /bots, or /status <script_id>.",
        ru: "РљРѕРЅС‚РµРєСЃС‚Р° Telegram Control РїРѕРєР° РЅРµС‚. РЎРЅР°С‡Р°Р»Р° РІС‹РїРѕР»РЅРёС‚Рµ РєРѕРЅРєСЂРµС‚РЅСѓСЋ РєРѕРјР°РЅРґСѓ, РЅР°РїСЂРёРјРµСЂ /strategies, /bots РёР»Рё /status <script_id>.",
    },
    PhraseEntry {
        en: "Open strategy params first.",
        ru: "РЎРЅР°С‡Р°Р»Р° РѕС‚РєСЂРѕР№С‚Рµ РїР°СЂР°РјРµС‚СЂС‹ СЃС‚СЂР°С‚РµРіРёРё.",
    },
    PhraseEntry {
        en: "This parameter is unavailable. Open Params again.",
        ru: "Р­С‚РѕС‚ РїР°СЂР°РјРµС‚СЂ РЅРµРґРѕСЃС‚СѓРїРµРЅ. РћС‚РєСЂРѕР№С‚Рµ РїР°СЂР°РјРµС‚СЂС‹ РµС‰С‘ СЂР°Р·.",
    },
    PhraseEntry {
        en: "This parameter has no stable input id.",
        ru: "РЈ СЌС‚РѕРіРѕ РїР°СЂР°РјРµС‚СЂР° РЅРµС‚ СЃС‚Р°Р±РёР»СЊРЅРѕРіРѕ РёРґРµРЅС‚РёС„РёРєР°С‚РѕСЂР° РІРІРѕРґР°.",
    },
    PhraseEntry {
        en: "No editable parameter grid is stored for this strategy yet.",
        ru: "Р”Р»СЏ СЌС‚РѕР№ СЃС‚СЂР°С‚РµРіРёРё РїРѕРєР° РЅРµ СЃРѕС…СЂР°РЅРµРЅР° СЃРµС‚РєР° СЂРµРґР°РєС‚РёСЂСѓРµРјС‹С… РїР°СЂР°РјРµС‚СЂРѕРІ.",
    },
    PhraseEntry {
        en: "Choose one of the available values:",
        ru: "Р’С‹Р±РµСЂРёС‚Рµ РѕРґРЅРѕ РёР· РґРѕСЃС‚СѓРїРЅС‹С… Р·РЅР°С‡РµРЅРёР№:",
    },
    PhraseEntry {
        en: "Send true/false, yes/no, on/off, or 1/0.",
        ru: "РћС‚РїСЂР°РІСЊС‚Рµ true/false, yes/no, on/off РёР»Рё 1/0.",
    },
    PhraseEntry {
        en: "Send a color as #RRGGBB, for example #4CAF50.",
        ru: "РћС‚РїСЂР°РІСЊС‚Рµ С†РІРµС‚ РІ С„РѕСЂРјР°С‚Рµ #RRGGBB, РЅР°РїСЂРёРјРµСЂ #4CAF50.",
    },
    PhraseEntry {
        en: "Send a numeric value, for example 12.5.",
        ru: "РћС‚РїСЂР°РІСЊС‚Рµ С‡РёСЃР»РѕРІРѕРµ Р·РЅР°С‡РµРЅРёРµ, РЅР°РїСЂРёРјРµСЂ 12.5.",
    },
    PhraseEntry {
        en: "Send a finite numeric value.",
        ru: "РћС‚РїСЂР°РІСЊС‚Рµ РєРѕРЅРµС‡РЅРѕРµ С‡РёСЃР»РѕРІРѕРµ Р·РЅР°С‡РµРЅРёРµ.",
    },
    PhraseEntry {
        en: "Send an integer value for this parameter.",
        ru: "РћС‚РїСЂР°РІСЊС‚Рµ С†РµР»РѕРµ С‡РёСЃР»Рѕ РґР»СЏ СЌС‚РѕРіРѕ РїР°СЂР°РјРµС‚СЂР°.",
    },
    PhraseEntry {
        en: "Send a valid numeric value.",
        ru: "РћС‚РїСЂР°РІСЊС‚Рµ РєРѕСЂСЂРµРєС‚РЅРѕРµ С‡РёСЃР»РѕРІРѕРµ Р·РЅР°С‡РµРЅРёРµ.",
    },
    PhraseEntry {
        en: "Value is below the minimum:",
        ru: "Р—РЅР°С‡РµРЅРёРµ РЅРёР¶Рµ РјРёРЅРёРјСѓРјР°:",
    },
    PhraseEntry {
        en: "Value is above the maximum:",
        ru: "Р—РЅР°С‡РµРЅРёРµ РІС‹С€Рµ РјР°РєСЃРёРјСѓРјР°:",
    },
    PhraseEntry {
        en: "Market quote",
        ru: "РљРѕС‚РёСЂРѕРІРєР°",
    },
    PhraseEntry {
        en: "Market price",
        ru: "Р¦РµРЅР° СЂС‹РЅРєР°",
    },
    PhraseEntry {
        en: "Market candles",
        ru: "Р С‹РЅРѕС‡РЅС‹Рµ СЃРІРµС‡Рё",
    },
    PhraseEntry {
        en: "Market chart",
        ru: "Р“СЂР°С„РёРє",
    },
    PhraseEntry {
        en: "Market digest",
        ru: "РћР±Р·РѕСЂ СЂС‹РЅРєР°",
    },
    PhraseEntry {
        en: "Symbol search",
        ru: "РџРѕРёСЃРє РїР°СЂС‹",
    },
    PhraseEntry {
        en: "24h ticker",
        ru: "РўРёРєРµСЂ 24С‡",
    },
    PhraseEntry {
        en: "Trading bots",
        ru: "РўРѕСЂРіРѕРІС‹Рµ Р±РѕС‚С‹",
    },
    PhraseEntry {
        en: "Recent strategies",
        ru: "РџРѕСЃР»РµРґРЅРёРµ СЃС‚СЂР°С‚РµРіРёРё",
    },
    PhraseEntry {
        en: "Strategy chart",
        ru: "Р“СЂР°С„РёРє СЃС‚СЂР°С‚РµРіРёРё",
    },
    PhraseEntry {
        en: "Strategy details",
        ru: "Р”РµС‚Р°Р»Рё СЃС‚СЂР°С‚РµРіРёРё",
    },
    PhraseEntry {
        en: "Strategy trades",
        ru: "РЎРґРµР»РєРё СЃС‚СЂР°С‚РµРіРёРё",
    },
    PhraseEntry {
        en: "Strategy explain",
        ru: "РћР±СЉСЏСЃРЅРµРЅРёРµ СЃС‚СЂР°С‚РµРіРёРё",
    },
    PhraseEntry {
        en: "Market settings",
        ru: "РќР°СЃС‚СЂРѕР№РєРё СЂС‹РЅРєР°",
    },
    PhraseEntry {
        en: "Interface",
        ru: "РРЅС‚РµСЂС„РµР№СЃ",
    },
    PhraseEntry {
        en: "Formats",
        ru: "Р¤РѕСЂРјР°С‚С‹",
    },
    PhraseEntry {
        en: "Automation",
        ru: "РђРІС‚РѕРјР°С‚РёР·Р°С†РёСЏ",
    },
    PhraseEntry {
        en: "Display mode",
        ru: "Р РµР¶РёРј РѕС‚РѕР±СЂР°Р¶РµРЅРёСЏ",
    },
    PhraseEntry {
        en: "Chat cleanup",
        ru: "РћС‡РёСЃС‚РєР° С‡Р°С‚Р°",
    },
    PhraseEntry {
        en: "Chart theme",
        ru: "РўРµРјР° РіСЂР°С„РёРєР°",
    },
    PhraseEntry {
        en: "Number format",
        ru: "Р¤РѕСЂРјР°С‚ С‡РёСЃРµР»",
    },
    PhraseEntry {
        en: "Percent format",
        ru: "Р¤РѕСЂРјР°С‚ РїСЂРѕС†РµРЅС‚РѕРІ",
    },
    PhraseEntry {
        en: "Trading pairs",
        ru: "РўРѕСЂРіРѕРІС‹Рµ РїР°СЂС‹",
    },
    PhraseEntry {
        en: "Timeframes",
        ru: "РўР°Р№РјС„СЂРµР№РјС‹",
    },
    PhraseEntry {
        en: "AI preferences",
        ru: "РР",
    },
    PhraseEntry {
        en: "AI history",
        ru: "РСЃС‚РѕСЂРёСЏ РР",
    },
    PhraseEntry {
        en: "AI prompts",
        ru: "Р—Р°РїСЂРѕСЃС‹ РР",
    },
    PhraseEntry {
        en: "AI routing",
        ru: "РњР°СЂС€СЂСѓС‚РёР·Р°С†РёСЏ РР",
    },
    PhraseEntry {
        en: "Input values",
        ru: "Р’РІРѕРґ Р·РЅР°С‡РµРЅРёР№",
    },
    PhraseEntry {
        en: "Group safety",
        ru: "Р‘РµР·РѕРїР°СЃРЅРѕСЃС‚СЊ РіСЂСѓРїРї",
    },
    PhraseEntry {
        en: "Large numbers",
        ru: "Р‘РѕР»СЊС€РёРµ С‡РёСЃР»Р°",
    },
    PhraseEntry {
        en: "Position units",
        ru: "Р•РґРёРЅРёС†С‹ РїРѕР·РёС†РёРё",
    },
    PhraseEntry {
        en: "Time units",
        ru: "Р•РґРёРЅРёС†С‹ РІСЂРµРјРµРЅРё",
    },
    PhraseEntry {
        en: "Local time",
        ru: "РњРµСЃС‚РЅРѕРµ РІСЂРµРјСЏ",
    },
    PhraseEntry {
        en: "Exchange time",
        ru: "Р’СЂРµРјСЏ Р±РёСЂР¶Рё",
    },
    PhraseEntry {
        en: "Create new bot",
        ru: "РЎРѕР·РґР°С‚СЊ Р±РѕС‚Р°",
    },
    PhraseEntry {
        en: "Start Bot",
        ru: "Р—Р°РїСѓСЃС‚РёС‚СЊ Р±РѕС‚Р°",
    },
    PhraseEntry {
        en: "Stop Bot",
        ru: "РћСЃС‚Р°РЅРѕРІРёС‚СЊ Р±РѕС‚Р°",
    },
    PhraseEntry {
        en: "Create Bot",
        ru: "РЎРѕР·РґР°С‚СЊ Р±РѕС‚Р°",
    },
    PhraseEntry {
        en: "Create paper bot",
        ru: "РЎРѕР·РґР°С‚СЊ Р±РѕС‚Р°",
    },
    PhraseEntry {
        en: "Run paper",
        ru: "Р—Р°РїСѓСЃС‚РёС‚СЊ Р±РѕС‚Р°",
    },
    PhraseEntry {
        en: "Import text",
        ru: "РРјРїРѕСЂС‚ С‚РµРєСЃС‚РѕРј",
    },
    PhraseEntry {
        en: "Import file",
        ru: "РРјРїРѕСЂС‚ С„Р°Р№Р»РѕРј",
    },
    PhraseEntry {
        en: "Scan status",
        ru: "РЎС‚Р°С‚СѓСЃ СЃРєР°РЅР°",
    },
    PhraseEntry {
        en: "Run status",
        ru: "РЎС‚Р°С‚СѓСЃ Р·Р°РїСѓСЃРєР°",
    },
    PhraseEntry {
        en: "Latest run",
        ru: "РџРѕСЃР»РµРґРЅРёР№ Р·Р°РїСѓСЃРє",
    },
    PhraseEntry {
        en: "Best candidate",
        ru: "Р›СѓС‡С€РёР№ РєР°РЅРґРёРґР°С‚",
    },
    PhraseEntry {
        en: "Linked bots",
        ru: "РЎРІСЏР·Р°РЅРЅС‹Рµ Р±РѕС‚С‹",
    },
    PhraseEntry {
        en: "Next useful actions",
        ru: "РЎР»РµРґСѓСЋС‰РёРµ РїРѕР»РµР·РЅС‹Рµ РґРµР№СЃС‚РІРёСЏ",
    },
    PhraseEntry {
        en: "Portfolio risk",
        ru: "Р РёСЃРє РїРѕСЂС‚С„РµР»СЏ",
    },
    PhraseEntry {
        en: "Workspace stats",
        ru: "РЎС‚Р°С‚РёСЃС‚РёРєР° СЂР°Р±РѕС‡РµР№ РѕР±Р»Р°СЃС‚Рё",
    },
    PhraseEntry {
        en: "Risk and efficiency",
        ru: "Р РёСЃРє Рё СЌС„С„РµРєС‚РёРІРЅРѕСЃС‚СЊ",
    },
    PhraseEntry {
        en: "Risk notes",
        ru: "Р—Р°РјРµС‚РєРё РїРѕ СЂРёСЃРєСѓ",
    },
    PhraseEntry {
        en: "Trades analysis",
        ru: "РђРЅР°Р»РёР· СЃРґРµР»РѕРє",
    },
    PhraseEntry {
        en: "Check next: Worst trades, Losses filter, then Params sensitivity.",
        ru: "Р”Р°Р»СЊС€Рµ РїСЂРѕРІРµСЂСЊС‚Рµ С…СѓРґС€РёРµ СЃРґРµР»РєРё, С„РёР»СЊС‚СЂ СѓР±С‹С‚РєРѕРІ Рё С‡СѓРІСЃС‚РІРёС‚РµР»СЊРЅРѕСЃС‚СЊ РїР°СЂР°РјРµС‚СЂРѕРІ.",
    },
    PhraseEntry {
        en: "Worst trades",
        ru: "РҐСѓРґС€РёРµ СЃРґРµР»РєРё",
    },
    PhraseEntry {
        en: "Losses filter",
        ru: "Р¤РёР»СЊС‚СЂ СѓР±С‹С‚РєРѕРІ",
    },
    PhraseEntry {
        en: "Params sensitivity",
        ru: "Р§СѓРІСЃС‚РІРёС‚РµР»СЊРЅРѕСЃС‚СЊ РїР°СЂР°РјРµС‚СЂРѕРІ",
    },
    PhraseEntry {
        en: "Chart image is unavailable",
        ru: "РР·РѕР±СЂР°Р¶РµРЅРёРµ РіСЂР°С„РёРєР° РЅРµРґРѕСЃС‚СѓРїРЅРѕ",
    },
    PhraseEntry {
        en: "Chart note",
        ru: "Р—Р°РјРµС‚РєР° РїРѕ РіСЂР°С„РёРєСѓ",
    },
    PhraseEntry {
        en: "Run-up / DD",
        ru: "Р РѕСЃС‚ / РїСЂРѕСЃР°РґРєР°",
    },
    PhraseEntry {
        en: "Markets",
        ru: "Р С‹РЅРєРё",
    },
    PhraseEntry {
        en: "Market slots",
        ru: "Р С‹РЅРѕС‡РЅС‹Рµ СЃР»РѕС‚С‹",
    },
    PhraseEntry {
        en: "Performance",
        ru: "Р РµР·СѓР»СЊС‚Р°С‚РёРІРЅРѕСЃС‚СЊ",
    },
    PhraseEntry {
        en: "Backtest",
        ru: "Р‘СЌРєС‚РµСЃС‚",
    },
    PhraseEntry {
        en: "Winrate",
        ru: "Р’РёРЅСЂРµР№С‚",
    },
    PhraseEntry {
        en: "Drawdown",
        ru: "РџСЂРѕСЃР°РґРєР°",
    },
    PhraseEntry {
        en: "Commission",
        ru: "РљРѕРјРёСЃСЃРёСЏ",
    },
    PhraseEntry {
        en: "Short Mode",
        ru: "РЁРѕСЂС‚-СЂРµР¶РёРј",
    },
    PhraseEntry {
        en: "Entry Offset %",
        ru: "РЎРјРµС‰РµРЅРёРµ РІС…РѕРґР° %",
    },
    PhraseEntry {
        en: "Exit Offset %",
        ru: "РЎРјРµС‰РµРЅРёРµ РІС‹С…РѕРґР° %",
    },
    PhraseEntry {
        en: "Binding Mode",
        ru: "Р РµР¶РёРј РїСЂРёРІСЏР·РєРё",
    },
    PhraseEntry {
        en: "One Entry Per Chart Candle",
        ru: "РћРґРёРЅ РІС…РѕРґ РЅР° СЃРІРµС‡Сѓ РіСЂР°С„РёРєР°",
    },
    PhraseEntry {
        en: "Stop Loss %",
        ru: "РЎС‚РѕРї-Р»РѕСЃСЃ %",
    },
    PhraseEntry {
        en: "Time Stop Minutes",
        ru: "РўР°Р№Рј-СЃС‚РѕРї, РјРёРЅСѓС‚С‹",
    },
    PhraseEntry {
        en: "Close-Based Stop",
        ru: "РЎС‚РѕРї РїРѕ Р·Р°РєСЂС‹С‚РёСЋ",
    },
    PhraseEntry {
        en: "Session",
        ru: "РЎРµСЃСЃРёСЏ",
    },
    PhraseEntry {
        en: "Add pair",
        ru: "Р”РѕР±Р°РІРёС‚СЊ РїР°СЂСѓ",
    },
    PhraseEntry {
        en: "Add Pair",
        ru: "Р”РѕР±Р°РІРёС‚СЊ РїР°СЂСѓ",
    },
    PhraseEntry {
        en: "Add Pait",
        ru: "Р”РѕР±Р°РІРёС‚СЊ РїР°СЂСѓ",
    },
    PhraseEntry {
        en: "Remove pair",
        ru: "РЈРґР°Р»РёС‚СЊ РїР°СЂСѓ",
    },
    PhraseEntry {
        en: "Reset pairs",
        ru: "РЎР±СЂРѕСЃРёС‚СЊ РїР°СЂС‹",
    },
    PhraseEntry {
        en: "Reset timeframes",
        ru: "РЎР±СЂРѕСЃРёС‚СЊ С‚Р°Р№РјС„СЂРµР№РјС‹",
    },
    PhraseEntry {
        en: "Open positions",
        ru: "РћС‚РєСЂС‹С‚С‹Рµ РїРѕР·РёС†РёРё",
    },
    PhraseEntry {
        en: "Open bot",
        ru: "РћС‚РєСЂС‹С‚СЊ Р±РѕС‚Р°",
    },
    PhraseEntry {
        en: "Imported strategy",
        ru: "РРјРїРѕСЂС‚РёСЂРѕРІР°РЅРЅР°СЏ СЃС‚СЂР°С‚РµРіРёСЏ",
    },
    PhraseEntry {
        en: "Settings",
        ru: "РќР°СЃС‚СЂРѕР№РєРё",
    },
    PhraseEntry {
        en: "Strategies",
        ru: "РЎС‚СЂР°С‚РµРіРёРё",
    },
    PhraseEntry {
        en: "Strategy",
        ru: "РЎС‚СЂР°С‚РµРіРёСЏ",
    },
    PhraseEntry {
        en: "Bots",
        ru: "Р‘РѕС‚С‹",
    },
    PhraseEntry {
        en: "Bot",
        ru: "Р‘РѕС‚",
    },
    PhraseEntry {
        en: "Market",
        ru: "Р С‹РЅРѕРє",
    },
    PhraseEntry {
        en: "Stats",
        ru: "РЎС‚Р°С‚РёСЃС‚РёРєР°",
    },
    PhraseEntry {
        en: "Chart",
        ru: "Р“СЂР°С„РёРє",
    },
    PhraseEntry {
        en: "Details",
        ru: "Р”РµС‚Р°Р»Рё",
    },
    PhraseEntry {
        en: "Trades",
        ru: "РЎРґРµР»РєРё",
    },
    PhraseEntry {
        en: "Params",
        ru: "РџР°СЂР°Рј.",
    },
    PhraseEntry {
        en: "Parameters",
        ru: "РџР°СЂР°РјРµС‚СЂС‹",
    },
    PhraseEntry {
        en: "Status",
        ru: "РЎС‚Р°С‚СѓСЃ",
    },
    PhraseEntry {
        en: "Fill",
        ru: "РЎРґРµР»РєРё",
    },
    PhraseEntry {
        en: "Fills",
        ru: "РСЃРїРѕР»РЅРµРЅРёСЏ",
    },
    PhraseEntry {
        en: "Refresh",
        ru: "РћР±РЅРѕРІРёС‚СЊ",
    },
    PhraseEntry {
        en: "Back",
        ru: "РќР°Р·Р°Рґ",
    },
    PhraseEntry {
        en: "Prev",
        ru: "РќР°Р·Р°Рґ",
    },
    PhraseEntry {
        en: "Next",
        ru: "Р”Р°Р»РµРµ",
    },
    PhraseEntry {
        en: "Run",
        ru: "Р—Р°РїСѓСЃС‚РёС‚СЊ",
    },
    PhraseEntry {
        en: "Send",
        ru: "РћС‚РїСЂР°РІРёС‚СЊ",
    },
    PhraseEntry {
        en: "Test",
        ru: "РўРµСЃС‚",
    },
    PhraseEntry {
        en: "Add",
        ru: "Р”РѕР±Р°РІРёС‚СЊ",
    },
    PhraseEntry {
        en: "Remove",
        ru: "РЈРґР°Р»РёС‚СЊ",
    },
    PhraseEntry {
        en: "Reset",
        ru: "РЎР±СЂРѕСЃРёС‚СЊ",
    },
    PhraseEntry {
        en: "Delete",
        ru: "РЈРґР°Р»РёС‚СЊ",
    },
    PhraseEntry {
        en: "Stop",
        ru: "РћСЃС‚Р°РЅРѕРІРёС‚СЊ",
    },
    PhraseEntry {
        en: "Start",
        ru: "Р—Р°РїСѓСЃС‚РёС‚СЊ",
    },
    PhraseEntry {
        en: "Confirm",
        ru: "РџРѕРґС‚РІРµСЂРґРёС‚СЊ",
    },
    PhraseEntry {
        en: "Cancel",
        ru: "РћС‚РјРµРЅР°",
    },
    PhraseEntry {
        en: "Compile",
        ru: "РЎРѕР±СЂР°С‚СЊ",
    },
    PhraseEntry {
        en: "Optimizer",
        ru: "РћРїС‚РёРјРёР·Р°С‚РѕСЂ",
    },
    PhraseEntry {
        en: "Overview",
        ru: "РћР±Р·РѕСЂ",
    },
    PhraseEntry {
        en: "Risk",
        ru: "Р РёСЃРє",
    },
    PhraseEntry {
        en: "Voice",
        ru: "Р“РѕР»РѕСЃ",
    },
    PhraseEntry {
        en: "Speech",
        ru: "Р РµС‡СЊ",
    },
    PhraseEntry {
        en: "Keyboard",
        ru: "РљР»Р°РІРёР°С‚СѓСЂР°",
    },
    PhraseEntry {
        en: "Language",
        ru: "РЇР·С‹Рє",
    },
    PhraseEntry {
        en: "Notifications",
        ru: "РЈРІРµРґРѕРјР»РµРЅРёСЏ",
    },
    PhraseEntry {
        en: "Pagination",
        ru: "РџР°РіРёРЅР°С†РёСЏ",
    },
    PhraseEntry {
        en: "Cleanup",
        ru: "РћС‡РёСЃС‚РєР°",
    },
    PhraseEntry {
        en: "Numbers",
        ru: "Р§РёСЃР»Р°",
    },
    PhraseEntry {
        en: "Units",
        ru: "Р•РґРёРЅРёС†С‹",
    },
    PhraseEntry {
        en: "Files",
        ru: "Р¤Р°Р№Р»С‹",
    },
    PhraseEntry {
        en: "Money",
        ru: "Р”РµРЅСЊРіРё",
    },
    PhraseEntry {
        en: "Default",
        ru: "РџРѕ СѓРјРѕР»С‡Р°РЅРёСЋ",
    },
    PhraseEntry {
        en: "Card",
        ru: "РљР°СЂС‚РѕС‡РєР°",
    },
    PhraseEntry {
        en: "Messages",
        ru: "РЎРѕРѕР±С‰РµРЅРёСЏ",
    },
    PhraseEntry {
        en: "Smart",
        ru: "РЈРјРЅС‹Р№",
    },
    PhraseEntry {
        en: "Dark",
        ru: "РўРµРјРЅР°СЏ",
    },
    PhraseEntry {
        en: "Light",
        ru: "РЎРІРµС‚Р»Р°СЏ",
    },
    PhraseEntry {
        en: "English",
        ru: "РђРЅРіР»РёР№СЃРєРёР№",
    },
    PhraseEntry {
        en: "Russian",
        ru: "Р СѓСЃСЃРєРёР№",
    },
    PhraseEntry {
        en: "On",
        ru: "Р’РєР»",
    },
    PhraseEntry {
        en: "Off",
        ru: "Р’С‹РєР»",
    },
    PhraseEntry {
        en: "Ready",
        ru: "Р“РѕС‚РѕРІРѕ",
    },
    PhraseEntry {
        en: "Not ready",
        ru: "РќРµ РіРѕС‚РѕРІРѕ",
    },
    PhraseEntry {
        en: "Read-only",
        ru: "РўРѕР»СЊРєРѕ С‡С‚РµРЅРёРµ",
    },
    PhraseEntry {
        en: "This chat",
        ru: "Р­С‚РѕС‚ С‡Р°С‚",
    },
    PhraseEntry {
        en: "Other chat",
        ru: "Р”СЂСѓРіРѕР№ С‡Р°С‚",
    },
    PhraseEntry {
        en: "Use this chat",
        ru: "РСЃРїРѕР»СЊР·РѕРІР°С‚СЊ СЌС‚РѕС‚ С‡Р°С‚",
    },
    PhraseEntry {
        en: "No bot",
        ru: "РќРµС‚ Р±РѕС‚Р°",
    },
    PhraseEntry {
        en: "Quote",
        ru: "РљРѕС‚РёСЂРѕРІРєР°",
    },
    PhraseEntry {
        en: "24h",
        ru: "24С‡",
    },
    PhraseEntry {
        en: "All",
        ru: "Р’СЃРµ",
    },
    PhraseEntry {
        en: "Best",
        ru: "Р›СѓС‡С€РёРµ",
    },
    PhraseEntry {
        en: "Worst",
        ru: "РҐСѓРґС€РёРµ",
    },
    PhraseEntry {
        en: "Wins",
        ru: "РџСЂРёР±С‹Р»СЊРЅС‹Рµ",
    },
    PhraseEntry {
        en: "Losses",
        ru: "РЈР±С‹С‚РѕС‡РЅС‹Рµ",
    },
    PhraseEntry {
        en: "Analyze",
        ru: "РђРЅР°Р»РёР·",
    },
    PhraseEntry {
        en: "Route",
        ru: "РњР°СЂС€СЂСѓС‚",
    },
    PhraseEntry {
        en: "Answer",
        ru: "РћС‚РІРµС‚",
    },
    PhraseEntry {
        en: "Explain",
        ru: "РћР±СЉСЏСЃРЅРёС‚СЊ",
    },
    PhraseEntry {
        en: "Summarize",
        ru: "РЎРІРѕРґРєР°",
    },
    PhraseEntry {
        en: "Draft",
        ru: "Р§РµСЂРЅРѕРІРёРє",
    },
    PhraseEntry {
        en: "Modes",
        ru: "Р РµР¶РёРјС‹",
    },
    PhraseEntry {
        en: "Memory",
        ru: "РџР°РјСЏС‚СЊ",
    },
    PhraseEntry {
        en: "Channels",
        ru: "РљР°РЅР°Р»С‹",
    },
    PhraseEntry {
        en: "Spam guard",
        ru: "Р—Р°С‰РёС‚Р° РѕС‚ СЃРїР°РјР°",
    },
    PhraseEntry {
        en: "Groups",
        ru: "Р“СЂСѓРїРїС‹",
    },
    PhraseEntry {
        en: "In app",
        ru: "Р’ РїСЂРёР»РѕР¶РµРЅРёРё",
    },
    PhraseEntry {
        en: "Bot status",
        ru: "РЎС‚Р°С‚СѓСЃ Р±РѕС‚Р°",
    },
    PhraseEntry {
        en: "Bot status alerts",
        ru: "РЈРІРµРґРѕРјР»РµРЅРёСЏ Рѕ СЃС‚Р°С‚СѓСЃРµ Р±РѕС‚Р°",
    },
    PhraseEntry {
        en: "Style",
        ru: "РЎС‚РёР»СЊ",
    },
    PhraseEntry {
        en: "style",
        ru: "СЃС‚РёР»СЊ",
    },
    PhraseEntry {
        en: "Precision",
        ru: "РўРѕС‡РЅРѕСЃС‚СЊ",
    },
    PhraseEntry {
        en: "precision",
        ru: "С‚РѕС‡РЅРѕСЃС‚СЊ",
    },
    PhraseEntry {
        en: "tiny values",
        ru: "РјР°Р»С‹Рµ Р·РЅР°С‡РµРЅРёСЏ",
    },
    PhraseEntry {
        en: "Tiny values",
        ru: "РњР°Р»С‹Рµ Р·РЅР°С‡РµРЅРёСЏ",
    },
    PhraseEntry {
        en: "USDT or $.",
        ru: "USDT РёР»Рё $.",
    },
    PhraseEntry {
        en: "min/h/d or Рј/С‡/Рґ.",
        ru: "min/h/d РёР»Рё Рј/С‡/Рґ.",
    },
    PhraseEntry {
        en: "K/M/B or С‚С‹СЃ/РјР»РЅ/РјР»СЂРґ.",
        ru: "K/M/B РёР»Рё С‚С‹СЃ/РјР»РЅ/РјР»СЂРґ.",
    },
    PhraseEntry {
        en: "Lots, Contracts, or Coins.",
        ru: "Р›РѕС‚С‹, РєРѕРЅС‚СЂР°РєС‚С‹ РёР»Рё РјРѕРЅРµС‚С‹.",
    },
    PhraseEntry {
        en: "No Telegram AI requests yet.",
        ru: "Р—Р°РїСЂРѕСЃРѕРІ Telegram AI РїРѕРєР° РЅРµС‚.",
    },
    PhraseEntry {
        en: "When AI answers or routes a command, it will appear here.",
        ru: "РљРѕРіРґР° РР РѕС‚РІРµС‚РёС‚ РёР»Рё РїРµСЂРµРЅР°РїСЂР°РІРёС‚ РєРѕРјР°РЅРґСѓ, Р·Р°РїРёСЃСЊ РїРѕСЏРІРёС‚СЃСЏ Р·РґРµСЃСЊ.",
    },
    PhraseEntry {
        en: "Display mode updated",
        ru: "Р РµР¶РёРј РѕС‚РѕР±СЂР°Р¶РµРЅРёСЏ РѕР±РЅРѕРІР»РµРЅ",
    },
    PhraseEntry {
        en: "Telegram notifications now use this chat.",
        ru: "РЈРІРµРґРѕРјР»РµРЅРёСЏ Telegram С‚РµРїРµСЂСЊ РїСЂРёС…РѕРґСЏС‚ РІ СЌС‚РѕС‚ С‡Р°С‚.",
    },
    PhraseEntry {
        en: "Notification spam guard updated.",
        ru: "Р—Р°С‰РёС‚Р° СѓРІРµРґРѕРјР»РµРЅРёР№ РѕС‚ СЃРїР°РјР° РѕР±РЅРѕРІР»РµРЅР°.",
    },
    PhraseEntry {
        en: "Test notification sent.",
        ru: "РўРµСЃС‚РѕРІРѕРµ СѓРІРµРґРѕРјР»РµРЅРёРµ РѕС‚РїСЂР°РІР»РµРЅРѕ.",
    },
    PhraseEntry {
        en: "Test failed:",
        ru: "РўРµСЃС‚ РЅРµ РїСЂРѕС€РµР»:",
    },
    PhraseEntry {
        en: "updated.",
        ru: "РѕР±РЅРѕРІР»РµРЅРѕ.",
    },
    PhraseEntry {
        en: "Send rows per page for",
        ru: "РћС‚РїСЂР°РІСЊС‚Рµ РєРѕР»РёС‡РµСЃС‚РІРѕ СЃС‚СЂРѕРє РЅР° СЃС‚СЂР°РЅРёС†Сѓ РґР»СЏ",
    },
    PhraseEntry {
        en: "Send a whole number for",
        ru: "РћС‚РїСЂР°РІСЊС‚Рµ С†РµР»РѕРµ С‡РёСЃР»Рѕ РґР»СЏ",
    },
    PhraseEntry {
        en: "Unknown display screen.",
        ru: "РќРµРёР·РІРµСЃС‚РЅС‹Р№ СЌРєСЂР°РЅ РѕС‚РѕР±СЂР°Р¶РµРЅРёСЏ.",
    },
    PhraseEntry {
        en: "Unknown display mode.",
        ru: "РќРµРёР·РІРµСЃС‚РЅС‹Р№ СЂРµР¶РёРј РѕС‚РѕР±СЂР°Р¶РµРЅРёСЏ.",
    },
    PhraseEntry {
        en: "Unknown pagination setting.",
        ru: "РќРµРёР·РІРµСЃС‚РЅР°СЏ РЅР°СЃС‚СЂРѕР№РєР° РїР°РіРёРЅР°С†РёРё.",
    },
    PhraseEntry {
        en: "Unknown chart theme.",
        ru: "РќРµРёР·РІРµСЃС‚РЅР°СЏ С‚РµРјР° РіСЂР°С„РёРєР°.",
    },
    PhraseEntry {
        en: "Unknown time setting.",
        ru: "РќРµРёР·РІРµСЃС‚РЅР°СЏ РЅР°СЃС‚СЂРѕР№РєР° РІСЂРµРјРµРЅРё.",
    },
    PhraseEntry {
        en: "Unknown language setting.",
        ru: "РќРµРёР·РІРµСЃС‚РЅР°СЏ РЅР°СЃС‚СЂРѕР№РєР° СЏР·С‹РєР°.",
    },
    PhraseEntry {
        en: "Unknown number format.",
        ru: "РќРµРёР·РІРµСЃС‚РЅС‹Р№ С„РѕСЂРјР°С‚ С‡РёСЃРµР».",
    },
    PhraseEntry {
        en: "Unknown percent style.",
        ru: "РќРµРёР·РІРµСЃС‚РЅС‹Р№ СЃС‚РёР»СЊ РїСЂРѕС†РµРЅС‚РѕРІ.",
    },
    PhraseEntry {
        en: "Unknown percent precision.",
        ru: "РќРµРёР·РІРµСЃС‚РЅР°СЏ С‚РѕС‡РЅРѕСЃС‚СЊ РїСЂРѕС†РµРЅС‚РѕРІ.",
    },
    PhraseEntry {
        en: "Unknown notification setting.",
        ru: "РќРµРёР·РІРµСЃС‚РЅР°СЏ РЅР°СЃС‚СЂРѕР№РєР° СѓРІРµРґРѕРјР»РµРЅРёР№.",
    },
    PhraseEntry {
        en: "Unknown Telegram icon setting.",
        ru: "РќРµРёР·РІРµСЃС‚РЅР°СЏ РЅР°СЃС‚СЂРѕР№РєР° РёРєРѕРЅРєРё Telegram.",
    },
    PhraseEntry {
        en: "Unknown Telegram icon choice.",
        ru: "РќРµРёР·РІРµСЃС‚РЅР°СЏ РёРєРѕРЅРєР° Telegram.",
    },
    PhraseEntry {
        en: "Preparing voice message transcription.",
        ru: "Р“РѕС‚РѕРІР»СЋ СЂР°СЃРїРѕР·РЅР°РІР°РЅРёРµ РіРѕР»РѕСЃРѕРІРѕРіРѕ СЃРѕРѕР±С‰РµРЅРёСЏ.",
    },
    PhraseEntry {
        en: "Model `{model}` is not available in the local cache yet, so the first download will start now. This is a one-time setup: the first run can take a few minutes, then responses will be faster.",
        ru: "РњРѕРґРµР»СЊ `{model}` РµС‰Рµ РЅРµ РЅР°Р№РґРµРЅР° РІ Р»РѕРєР°Р»СЊРЅРѕРј РєРµС€Рµ, РїРѕСЌС‚РѕРјСѓ СЃРµР№С‡Р°СЃ РЅР°С‡РЅРµС‚СЃСЏ РїРµСЂРІР°СЏ Р·Р°РіСЂСѓР·РєР°. Р­С‚Рѕ РѕРґРЅРѕСЂР°Р·РѕРІР°СЏ РїСЂРѕС†РµРґСѓСЂР°: РїРµСЂРІС‹Р№ Р·Р°РїСѓСЃРє РјРѕР¶РµС‚ Р·Р°РЅСЏС‚СЊ РЅРµСЃРєРѕР»СЊРєРѕ РјРёРЅСѓС‚, РґР°Р»СЊС€Рµ РѕС‚РІРµС‚С‹ Р±СѓРґСѓС‚ Р±С‹СЃС‚СЂРµРµ.",
    },
    PhraseEntry {
        en: "Understood",
        ru: "РџРѕРЅСЏР»",
    },
    PhraseEntry {
        en: "I could not run this as a command.",
        ru: "РќРµ СЃРјРѕРі РІС‹РїРѕР»РЅРёС‚СЊ СЌС‚Рѕ РєР°Рє РєРѕРјР°РЅРґСѓ.",
    },
    PhraseEntry {
        en: "I can open Market, Strategies, Bots, or answer with text.",
        ru: "РњРѕРіСѓ РѕС‚РєСЂС‹С‚СЊ Market, Strategies, Bots РёР»Рё РѕС‚РІРµС‚РёС‚СЊ С‚РµРєСЃС‚РѕРј.",
    },
    PhraseEntry {
        en: "Try: Control, Strategies, Bots, or Market.",
        ru: "РџРѕРїСЂРѕР±СѓР№: Control, Strategies, Bots РёР»Рё Market.",
    },
    PhraseEntry {
        en: "Best trades",
        ru: "Р›СѓС‡С€РёРµ СЃРґРµР»РєРё",
    },
    PhraseEntry {
        en: "Wins/losses:",
        ru: "РџСЂРёР±С‹Р»СЊРЅС‹Рµ/СѓР±С‹С‚РѕС‡РЅС‹Рµ:",
    },
    PhraseEntry {
        en: "Best:",
        ru: "Р›СѓС‡С€Р°СЏ:",
    },
    PhraseEntry {
        en: "Worst:",
        ru: "РҐСѓРґС€Р°СЏ:",
    },
    PhraseEntry {
        en: "Max trade DD:",
        ru: "РњР°РєСЃ. РїСЂРѕСЃР°РґРєР° СЃРґРµР»РєРё:",
    },
    PhraseEntry {
        en: "Max drawdown",
        ru: "РњР°РєСЃ. РїСЂРѕСЃР°РґРєР°",
    },
    PhraseEntry {
        en: "Best / worst trade",
        ru: "Р›СѓС‡С€Р°СЏ / С…СѓРґС€Р°СЏ СЃРґРµР»РєР°",
    },
    PhraseEntry {
        en: "Send an exact value as the next message.",
        ru: "РћС‚РїСЂР°РІСЊС‚Рµ С‚РѕС‡РЅРѕРµ Р·РЅР°С‡РµРЅРёРµ СЃР»РµРґСѓСЋС‰РёРј СЃРѕРѕР±С‰РµРЅРёРµРј.",
    },
    PhraseEntry {
        en: "Exchange:",
        ru: "Р‘РёСЂР¶Р°:",
    },
    PhraseEntry {
        en: "Price:",
        ru: "Р¦РµРЅР°:",
    },
    PhraseEntry {
        en: "Volume:",
        ru: "РћР±СЉРµРј:",
    },
    PhraseEntry {
        en: "Bid/ask:",
        ru: "Р‘РёРґ/Р°СЃРє:",
    },
    PhraseEntry {
        en: "Spread:",
        ru: "РЎРїСЂРµРґ:",
    },
    PhraseEntry {
        en: "Fetched:",
        ru: "РћР±РЅРѕРІР»РµРЅРѕ:",
    },
    PhraseEntry {
        en: "Last:",
        ru: "РџРѕСЃР»РµРґРЅСЏСЏ:",
    },
    PhraseEntry {
        en: "Change",
        ru: "РР·РјРµРЅРµРЅРёРµ",
    },
    PhraseEntry {
        en: "Range:",
        ru: "Р”РёР°РїР°Р·РѕРЅ:",
    },
    PhraseEntry {
        en: "Open:",
        ru: "РћС‚РєСЂС‹С‚РёРµ:",
    },
    PhraseEntry {
        en: "Bars:",
        ru: "РЎРІРµС‡Рё:",
    },
    PhraseEntry {
        en: "Source:",
        ru: "РСЃС‚РѕС‡РЅРёРє:",
    },
    PhraseEntry {
        en: "Move:",
        ru: "Р”РІРёР¶РµРЅРёРµ:",
    },
    PhraseEntry {
        en: "Mid:",
        ru: "РЎСЂРµРґРЅСЏСЏ:",
    },
    PhraseEntry {
        en: "No digest is available.",
        ru: "РћР±Р·РѕСЂ РїРѕРєР° РЅРµРґРѕСЃС‚СѓРїРµРЅ.",
    },
    PhraseEntry {
        en: "No market symbols found for",
        ru: "Р С‹РЅРѕС‡РЅС‹Рµ РїР°СЂС‹ РЅРµ РЅР°Р№РґРµРЅС‹ РґР»СЏ",
    },
    PhraseEntry {
        en: "Freshness:",
        ru: "РђРєС‚СѓР°Р»СЊРЅРѕСЃС‚СЊ:",
    },
    PhraseEntry {
        en: "old news rejected.",
        ru: "СЃС‚Р°СЂС‹Рµ РЅРѕРІРѕСЃС‚Рё РѕС‚РєР»РѕРЅРµРЅС‹.",
    },
    PhraseEntry {
        en: "Full",
        ru: "РџРѕР»РЅС‹Р№",
    },
    PhraseEntry {
        en: "Short",
        ru: "РљРѕСЂРѕС‚РєРёР№",
    },
    PhraseEntry {
        en: "Compact RU",
        ru: "РљРѕРјРїР°РєС‚РЅС‹Р№ RU",
    },
    PhraseEntry {
        en: "Min",
        ru: "РњРёРЅ",
    },
    PhraseEntry {
        en: "Max",
        ru: "РњР°РєСЃ",
    },
    PhraseEntry {
        en: "Exchange",
        ru: "Р‘РёСЂР¶Р°",
    },
    PhraseEntry {
        en: "Price",
        ru: "Р¦РµРЅР°",
    },
    PhraseEntry {
        en: "Move",
        ru: "Р”РІРёР¶РµРЅРёРµ",
    },
    PhraseEntry {
        en: "Trend",
        ru: "РўСЂРµРЅРґ",
    },
    PhraseEntry {
        en: "Bid/ask",
        ru: "Р‘РёРґ/Р°СЃРє",
    },
    PhraseEntry {
        en: "Spread",
        ru: "РЎРїСЂРµРґ",
    },
    PhraseEntry {
        en: "Volume",
        ru: "РћР±СЉРµРј",
    },
    PhraseEntry {
        en: "Volatility",
        ru: "Р’РѕР»Р°С‚РёР»СЊРЅРѕСЃС‚СЊ",
    },
    PhraseEntry {
        en: "Fetched",
        ru: "РћР±РЅРѕРІР»РµРЅРѕ",
    },
    PhraseEntry {
        en: "Last",
        ru: "РџРѕСЃР»РµРґРЅСЏСЏ",
    },
    PhraseEntry {
        en: "Open",
        ru: "РћС‚РєСЂС‹С‚РёРµ",
    },
    PhraseEntry {
        en: "High",
        ru: "РњР°РєСЃ.",
    },
    PhraseEntry {
        en: "Low",
        ru: "РњРёРЅ.",
    },
    PhraseEntry {
        en: "Range",
        ru: "Р”РёР°РїР°Р·РѕРЅ",
    },
    PhraseEntry {
        en: "Source",
        ru: "РСЃС‚РѕС‡РЅРёРє",
    },
    PhraseEntry {
        en: "Freshness",
        ru: "РЎРІРµР¶РµСЃС‚СЊ",
    },
    PhraseEntry {
        en: "Runtime",
        ru: "Р Р°Р±РѕС‚Р°",
    },
    PhraseEntry {
        en: "Net",
        ru: "РС‚РѕРі",
    },
    PhraseEntry {
        en: "Position",
        ru: "РџРѕР·РёС†РёСЏ",
    },
    PhraseEntry {
        en: "Realized",
        ru: "Р РµР°Р»РёР·.",
    },
    PhraseEntry {
        en: "Unrealized",
        ru: "РќРµСЂРµР°Р»РёР·.",
    },
    PhraseEntry {
        en: "Avg",
        ru: "РЎСЂРµРґРЅСЏСЏ",
    },
    PhraseEntry {
        en: "Execution",
        ru: "РСЃРїРѕР»РЅРµРЅРёРµ",
    },
    PhraseEntry {
        en: "Orders",
        ru: "РћСЂРґРµСЂР°",
    },
    PhraseEntry {
        en: "Fees",
        ru: "РљРѕРјРёСЃСЃРёРё",
    },
    PhraseEntry {
        en: "Bars",
        ru: "РЎРІРµС‡Рё",
    },
    PhraseEntry {
        en: "Query",
        ru: "Р—Р°РїСЂРѕСЃ",
    },
    PhraseEntry {
        en: "Pair",
        ru: "РџР°СЂР°",
    },
    PhraseEntry {
        en: "Closest",
        ru: "Р‘Р»РёР¶Р°Р№С€РёРµ",
    },
    PhraseEntry {
        en: "Details",
        ru: "Р”РµС‚Р°Р»Рё",
    },
    PhraseEntry {
        en: "Matches",
        ru: "РЎРѕРІРїР°РґРµРЅРёСЏ",
    },
    PhraseEntry {
        en: "Sources",
        ru: "РСЃС‚РѕС‡РЅРёРєРё",
    },
    PhraseEntry {
        en: "current",
        ru: "Р°РєС‚СѓР°Р»СЊРЅРѕ",
    },
    PhraseEntry {
        en: "degraded",
        ru: "СѓСЃС‚Р°СЂРµР»Рѕ",
    },
    PhraseEntry {
        en: "unknown",
        ru: "РЅРµРёР·РІРµСЃС‚РЅРѕ",
    },
    PhraseEntry {
        en: "running",
        ru: "Р·Р°РїСѓС‰РµРЅ",
    },
    PhraseEntry {
        en: "stopped",
        ru: "РѕСЃС‚Р°РЅРѕРІР»РµРЅ",
    },
    PhraseEntry {
        en: "starting",
        ru: "Р·Р°РїСѓСЃРєР°РµС‚СЃСЏ",
    },
    PhraseEntry {
        en: "stopping",
        ru: "РѕСЃС‚Р°РЅР°РІР»РёРІР°РµС‚СЃСЏ",
    },
    PhraseEntry {
        en: "Mixed",
        ru: "РЎРјРµС€Р°РЅРЅРѕ",
    },
    PhraseEntry {
        en: "Pending",
        ru: "Р’ РѕР¶РёРґР°РЅРёРё",
    },
    PhraseEntry {
        en: "Error",
        ru: "РћС€РёР±РєР°",
    },
    PhraseEntry {
        en: "Buy",
        ru: "РџРѕРєСѓРїРєР°",
    },
    PhraseEntry {
        en: "Sell",
        ru: "РџСЂРѕРґР°Р¶Р°",
    },
    PhraseEntry {
        en: "Checks",
        ru: "Р“Р°Р»РѕС‡РєРё",
    },
    PhraseEntry {
        en: "Metric levels",
        ru: "РЈСЂРѕРІРЅРё РјРµС‚СЂРёРє",
    },
    PhraseEntry {
        en: "Shapes",
        ru: "Р¤РѕСЂРјС‹",
    },
    PhraseEntry {
        en: "Arrows",
        ru: "РЎС‚СЂРµР»РєРё",
    },
    PhraseEntry {
        en: "Numeric controls",
        ru: "Р§РёСЃР»РѕРІС‹Рµ РєРЅРѕРїРєРё",
    },
    PhraseEntry {
        en: "Icon settings",
        ru: "РќР°СЃС‚СЂРѕР№РєРё РёРєРѕРЅРѕРє",
    },
    PhraseEntry {
        en: "Icon picker",
        ru: "Р’С‹Р±РѕСЂ РёРєРѕРЅРєРё",
    },
    PhraseEntry {
        en: "customizes checkmarks, navigation marks, status dots, trade icons, and metric-level symbols.",
        ru: "РЅР°СЃС‚СЂР°РёРІР°РµС‚ РіР°Р»РѕС‡РєРё, РјРµС‚РєРё РЅР°РІРёРіР°С†РёРё, СЃС‚Р°С‚СѓСЃС‹, РёРєРѕРЅРєРё СЃРґРµР»РѕРє Рё СѓСЂРѕРІРЅРё РјРµС‚СЂРёРє.",
    },
    PhraseEntry {
        en: "opens a grouped emoji grid for each UI role.",
        ru: "РѕС‚РєСЂС‹РІР°РµС‚ СЃРіСЂСѓРїРїРёСЂРѕРІР°РЅРЅСѓСЋ СЃРµС‚РєСѓ СЌРјРѕРґР·Рё РґР»СЏ РєР°Р¶РґРѕР№ СЂРѕР»Рё РёРЅС‚РµСЂС„РµР№СЃР°.",
    },
    PhraseEntry {
        en: "Choose a role below, then select an emoji from a grouped grid.",
        ru: "Р’С‹Р±РµСЂРё СЂРѕР»СЊ РЅРёР¶Рµ, Р·Р°С‚РµРј РІС‹Р±РµСЂРё СЌРјРѕРґР·Рё РёР· СЃРіСЂСѓРїРїРёСЂРѕРІР°РЅРЅРѕР№ СЃРµС‚РєРё.",
    },
    PhraseEntry {
        en: "Select an emoji for",
        ru: "Р’С‹Р±РµСЂРё СЌРјРѕРґР·Рё РґР»СЏ",
    },
    PhraseEntry {
        en: "Use the group buttons to switch the 5-column emoji grid.",
        ru: "РљРЅРѕРїРєРё РіСЂСѓРїРї РїРµСЂРµРєР»СЋС‡Р°СЋС‚ СЃРµС‚РєСѓ СЌРјРѕРґР·Рё РІ 5 РєРѕР»РѕРЅРѕРє.",
    },
    PhraseEntry {
        en: "chooses whether numeric parameter buttons use + - or the selected arrow pair.",
        ru: "РІС‹Р±РёСЂР°РµС‚, РїРѕРєР°Р·С‹РІР°С‚СЊ Р»Рё РІ С‡РёСЃР»РѕРІС‹С… РїР°СЂР°РјРµС‚СЂР°С… + - РёР»Рё РІС‹Р±СЂР°РЅРЅСѓСЋ РїР°СЂСѓ СЃС‚СЂРµР»РѕРє.",
    },
    PhraseEntry {
        en: "Use arrow pairs for select-style controls.",
        ru: "РџР°СЂС‹ СЃС‚СЂРµР»РѕРє РёСЃРїРѕР»СЊР·СѓСЋС‚СЃСЏ РІ СЃРµР»РµРєС‚Р°С… Рё РїРѕС…РѕР¶РёС… РєРѕРЅС‚СЂРѕР»Р°С….",
    },
    PhraseEntry {
        en: "chooses how each Telegram screen behaves when it is opened or refreshed.",
        ru: "РІС‹Р±РёСЂР°РµС‚, РєР°Рє РєР°Р¶РґС‹Р№ СЌРєСЂР°РЅ Telegram РІРµРґРµС‚ СЃРµР±СЏ РїСЂРё РѕС‚РєСЂС‹С‚РёРё Рё РѕР±РЅРѕРІР»РµРЅРёРё.",
    },
    PhraseEntry {
        en: "updates the active control card, keeping settings and dashboards tidy.",
        ru: "РѕР±РЅРѕРІР»СЏРµС‚ С‚РµРєСѓС‰СѓСЋ РєР°СЂС‚РѕС‡РєСѓ СѓРїСЂР°РІР»РµРЅРёСЏ Рё РЅРµ Р·Р°СЃРѕСЂСЏРµС‚ С‡Р°С‚.",
    },
    PhraseEntry {
        en: "sends each result as a separate chat message when history matters.",
        ru: "РѕС‚РїСЂР°РІР»СЏРµС‚ РєР°Р¶РґС‹Р№ СЂРµР·СѓР»СЊС‚Р°С‚ РѕС‚РґРµР»СЊРЅС‹Рј СЃРѕРѕР±С‰РµРЅРёРµРј, РєРѕРіРґР° РІР°Р¶РЅР° РёСЃС‚РѕСЂРёСЏ.",
    },
    PhraseEntry {
        en: "uses cards for control screens and messages for AI/history.",
        ru: "РёСЃРїРѕР»СЊР·СѓРµС‚ РєР°СЂС‚РѕС‡РєРё РґР»СЏ СѓРїСЂР°РІР»РµРЅРёСЏ Рё СЃРѕРѕР±С‰РµРЅРёСЏ РґР»СЏ РР/РёСЃС‚РѕСЂРёРё.",
    },
    PhraseEntry {
        en: "Settings screens always stay in Card mode so changes edit the same panel.",
        ru: "Р­РєСЂР°РЅС‹ РЅР°СЃС‚СЂРѕРµРє РІСЃРµРіРґР° РѕСЃС‚Р°СЋС‚СЃСЏ РІ СЂРµР¶РёРјРµ РєР°СЂС‚РѕС‡РєРё, С‡С‚РѕР±С‹ РёР·РјРµРЅРµРЅРёСЏ РѕР±РЅРѕРІР»СЏР»Рё С‚Сѓ Р¶Рµ РїР°РЅРµР»СЊ.",
    },
    PhraseEntry {
        en: "Use the buttons below to choose a mode for",
        ru: "РљРЅРѕРїРєР°РјРё РЅРёР¶Рµ РІС‹Р±РµСЂРё СЂРµР¶РёРј РґР»СЏ",
    },
    PhraseEntry {
        en: "controls card, message, and smart display behavior.",
        ru: "СѓРїСЂР°РІР»СЏРµС‚ СЂРµР¶РёРјРѕРј РєР°СЂС‚РѕС‡РµРє, РѕС‚РґРµР»СЊРЅС‹С… СЃРѕРѕР±С‰РµРЅРёР№ Рё smart-Р»РѕРіРёРєРѕР№.",
    },
    PhraseEntry {
        en: "chooses dark or light chart snapshots.",
        ru: "РІС‹Р±РёСЂР°РµС‚ С‚РµРјРЅСѓСЋ РёР»Рё СЃРІРµС‚Р»СѓСЋ С‚РµРјСѓ СЃРЅРёРјРєРѕРІ РіСЂР°С„РёРєР°.",
    },
    PhraseEntry {
        en: "customizes the reply keyboard under the message field.",
        ru: "РЅР°СЃС‚СЂР°РёРІР°РµС‚ РєР»Р°РІРёР°С‚СѓСЂСѓ РїРѕРґ СЃС‚СЂРѕРєРѕР№ РІРІРѕРґР°.",
    },
    PhraseEntry {
        en: "chooses local, UTC, or exchange time on Telegram cards.",
        ru: "РІС‹Р±РёСЂР°РµС‚ Р»РѕРєР°Р»СЊРЅРѕРµ, UTC РёР»Рё Р±РёСЂР¶РµРІРѕРµ РІСЂРµРјСЏ РІ РєР°СЂС‚РѕС‡РєР°С… Telegram.",
    },
    PhraseEntry {
        en: "sets how many rows each paged list shows.",
        ru: "Р·Р°РґР°РµС‚, СЃРєРѕР»СЊРєРѕ СЃС‚СЂРѕРє РїРѕРєР°Р·С‹РІР°С‚СЊ РІ СЃРїРёСЃРєР°С… СЃ РїР°РіРёРЅР°С†РёРµР№.",
    },
    PhraseEntry {
        en: "sets global quick pair buttons for chart screens.",
        ru: "Р·Р°РґР°РµС‚ Р±С‹СЃС‚СЂС‹Рµ РєРЅРѕРїРєРё С‚РѕСЂРіРѕРІС‹С… РїР°СЂ РґР»СЏ СЌРєСЂР°РЅРѕРІ РіСЂР°С„РёРєРѕРІ.",
    },
    PhraseEntry {
        en: "sets global quick interval buttons for chart screens.",
        ru: "Р·Р°РґР°РµС‚ Р±С‹СЃС‚СЂС‹Рµ РєРЅРѕРїРєРё С‚Р°Р№РјС„СЂРµР№РјРѕРІ РґР»СЏ СЌРєСЂР°РЅРѕРІ РіСЂР°С„РёРєРѕРІ.",
    },
    PhraseEntry {
        en: "chooses full, short, compact, or smart number display.",
        ru: "РІС‹Р±РёСЂР°РµС‚ РїРѕР»РЅС‹Р№, РєРѕСЂРѕС‚РєРёР№, РєРѕРјРїР°РєС‚РЅС‹Р№ РёР»Рё СѓРјРЅС‹Р№ С„РѕСЂРјР°С‚ С‡РёСЃРµР».",
    },
    PhraseEntry {
        en: "sets percent style and precision for each metric type.",
        ru: "Р·Р°РґР°РµС‚ СЃС‚РёР»СЊ Рё С‚РѕС‡РЅРѕСЃС‚СЊ РїСЂРѕС†РµРЅС‚РѕРІ РґР»СЏ РєР°Р¶РґРѕРіРѕ С‚РёРїР° РјРµС‚СЂРёРє.",
    },
    PhraseEntry {
        en: "chooses money, time, large-number, and position suffixes.",
        ru: "РІС‹Р±РёСЂР°РµС‚ СЃСѓС„С„РёРєСЃС‹ РґРµРЅРµРі, РІСЂРµРјРµРЅРё, Р±РѕР»СЊС€РёС… С‡РёСЃРµР» Рё РїРѕР·РёС†РёРё.",
    },
    PhraseEntry {
        en: "controls alert delivery and Telegram noise limits.",
        ru: "СѓРїСЂР°РІР»СЏРµС‚ РґРѕСЃС‚Р°РІРєРѕР№ СѓРІРµРґРѕРјР»РµРЅРёР№ Рё Р·Р°С‰РёС‚РѕР№ РѕС‚ С€СѓРјР°.",
    },
    PhraseEntry {
        en: "controls natural-language routing and AI answers.",
        ru: "СѓРїСЂР°РІР»СЏРµС‚ РјР°СЂС€СЂСѓС‚РёР·Р°С†РёРµР№ Рё РѕС‚РІРµС‚Р°РјРё РР РЅР° РµСЃС‚РµСЃС‚РІРµРЅРЅРѕРј СЏР·С‹РєРµ.",
    },
    PhraseEntry {
        en: "controls voice commands and speech recognition status.",
        ru: "СѓРїСЂР°РІР»СЏРµС‚ РіРѕР»РѕСЃРѕРІС‹РјРё РєРѕРјР°РЅРґР°РјРё Рё СЃС‚Р°С‚СѓСЃРѕРј СЂР°СЃРїРѕР·РЅР°РІР°РЅРёСЏ СЂРµС‡Рё.",
    },
    PhraseEntry {
        en: "opens recent AI answers and routed commands.",
        ru: "РѕС‚РєСЂС‹РІР°РµС‚ РїРѕСЃР»РµРґРЅРёРµ РѕС‚РІРµС‚С‹ РР Рё РјР°СЂС€СЂСѓС‚РёР·РёСЂРѕРІР°РЅРЅС‹Рµ РєРѕРјР°РЅРґС‹.",
    },
    PhraseEntry {
        en: "removes selected user inputs after processing.",
        ru: "СѓРґР°Р»СЏРµС‚ РІС‹Р±СЂР°РЅРЅС‹Рµ РїРѕР»СЊР·РѕРІР°С‚РµР»СЊСЃРєРёРµ РІРІРѕРґС‹ РїРѕСЃР»Рµ РѕР±СЂР°Р±РѕС‚РєРё.",
    },
    PhraseEntry {
        en: "Choose a settings group.",
        ru: "Р’С‹Р±РµСЂРё РіСЂСѓРїРїСѓ РЅР°СЃС‚СЂРѕРµРє.",
    },
    PhraseEntry {
        en: "controls how many rows appear on one Telegram page before Next/Prev.",
        ru: "СѓРїСЂР°РІР»СЏРµС‚ РєРѕР»РёС‡РµСЃС‚РІРѕРј СЃС‚СЂРѕРє РЅР° РѕРґРЅРѕР№ СЃС‚СЂР°РЅРёС†Рµ Telegram РґРѕ РєРЅРѕРїРѕРє Next/Prev.",
    },
    PhraseEntry {
        en: "sets the page size for every strategy list.",
        ru: "Р·Р°РґР°РµС‚ СЂР°Р·РјРµСЂ СЃС‚СЂР°РЅРёС†С‹ РґР»СЏ РІСЃРµС… СЃРїРёСЃРєРѕРІ СЃС‚СЂР°С‚РµРіРёР№.",
    },
    PhraseEntry {
        en: "sets the page size for the bot list.",
        ru: "Р·Р°РґР°РµС‚ СЂР°Р·РјРµСЂ СЃС‚СЂР°РЅРёС†С‹ РґР»СЏ СЃРїРёСЃРєР° Р±РѕС‚РѕРІ.",
    },
    PhraseEntry {
        en: "sets how many bot fills are shown at once.",
        ru: "Р·Р°РґР°РµС‚, СЃРєРѕР»СЊРєРѕ РёСЃРїРѕР»РЅРµРЅРёР№ Р±РѕС‚Р° РїРѕРєР°Р·С‹РІР°С‚СЊ Р·Р° СЂР°Р·.",
    },
    PhraseEntry {
        en: "sets how many backtest trades are shown at once.",
        ru: "Р·Р°РґР°РµС‚, СЃРєРѕР»СЊРєРѕ СЃРґРµР»РѕРє Р±СЌРєС‚РµСЃС‚Р° РїРѕРєР°Р·С‹РІР°С‚СЊ Р·Р° СЂР°Р·.",
    },
    PhraseEntry {
        en: "sets how many AI history rows are shown at once.",
        ru: "Р·Р°РґР°РµС‚, СЃРєРѕР»СЊРєРѕ СЃС‚СЂРѕРє РёСЃС‚РѕСЂРёРё РР РїРѕРєР°Р·С‹РІР°С‚СЊ Р·Р° СЂР°Р·.",
    },
    PhraseEntry {
        en: "chooses how chart images are rendered in Telegram.",
        ru: "РІС‹Р±РёСЂР°РµС‚, РєР°Рє РёР·РѕР±СЂР°Р¶РµРЅРёСЏ РіСЂР°С„РёРєРѕРІ СЂРµРЅРґРµСЂСЏС‚СЃСЏ РІ Telegram.",
    },
    PhraseEntry {
        en: "uses a dark chart palette for dark Telegram themes.",
        ru: "РёСЃРїРѕР»СЊР·СѓРµС‚ С‚РµРјРЅСѓСЋ РїР°Р»РёС‚СЂСѓ РіСЂР°С„РёРєР° РґР»СЏ С‚РµРјРЅРѕР№ С‚РµРјС‹ Telegram.",
    },
    PhraseEntry {
        en: "uses a light chart palette for bright screens and screenshots.",
        ru: "РёСЃРїРѕР»СЊР·СѓРµС‚ СЃРІРµС‚Р»СѓСЋ РїР°Р»РёС‚СЂСѓ РіСЂР°С„РёРєР° РґР»СЏ СЃРІРµС‚Р»С‹С… СЌРєСЂР°РЅРѕРІ Рё СЃРЅРёРјРєРѕРІ.",
    },
    PhraseEntry {
        en: "Preview",
        ru: "РџСЂРµРІСЊСЋ",
    },
    PhraseEntry {
        en: "shows a cached chart example so this settings page opens instantly.",
        ru: "РїРѕРєР°Р·С‹РІР°РµС‚ РїСЂРёРјРµСЂ РёР· РєСЌС€Р°, С‡С‚РѕР±С‹ СЃС‚СЂР°РЅРёС†Р° РЅР°СЃС‚СЂРѕРµРє РѕС‚РєСЂС‹РІР°Р»Р°СЃСЊ СЃСЂР°Р·Сѓ.",
    },
    PhraseEntry {
        en: "removes selected user messages after the bot has processed them.",
        ru: "СѓРґР°Р»СЏРµС‚ РІС‹Р±СЂР°РЅРЅС‹Рµ СЃРѕРѕР±С‰РµРЅРёСЏ РїРѕР»СЊР·РѕРІР°С‚РµР»СЏ РїРѕСЃР»Рµ РѕР±СЂР°Р±РѕС‚РєРё Р±РѕС‚РѕРј.",
    },
    PhraseEntry {
        en: "cleans one-off values such as parameter edits and manual list entries.",
        ru: "С‡РёСЃС‚РёС‚ СЂР°Р·РѕРІС‹Рµ Р·РЅР°С‡РµРЅРёСЏ: РїСЂР°РІРєРё РїР°СЂР°РјРµС‚СЂРѕРІ Рё СЂСѓС‡РЅРѕР№ РІРІРѕРґ СЃРїРёСЃРєРѕРІ.",
    },
    PhraseEntry {
        en: "cleans uploaded text files after strategy import finishes.",
        ru: "СѓРґР°Р»СЏРµС‚ Р·Р°РіСЂСѓР¶РµРЅРЅС‹Рµ С‚РµРєСЃС‚РѕРІС‹Рµ С„Р°Р№Р»С‹ РїРѕСЃР»Рµ РёРјРїРѕСЂС‚Р° СЃС‚СЂР°С‚РµРіРёРё.",
    },
    PhraseEntry {
        en: "cleans natural-language questions and routing prompts after a reply.",
        ru: "С‡РёСЃС‚РёС‚ РІРѕРїСЂРѕСЃС‹ Рє РР Рё С‚РµРєСЃС‚РѕРІС‹Рµ РєРѕРјР°РЅРґС‹ РїРѕСЃР»Рµ РѕС‚РІРµС‚Р°.",
    },
    PhraseEntry {
        en: "Commands",
        ru: "РљРѕРјР°РЅРґС‹",
    },
    PhraseEntry {
        en: "cleans direct command messages after the command is handled.",
        ru: "С‡РёСЃС‚РёС‚ РїСЂСЏРјС‹Рµ РєРѕРјР°РЅРґС‹ РїРѕСЃР»Рµ РІС‹РїРѕР»РЅРµРЅРёСЏ.",
    },
    PhraseEntry {
        en: "cleans voice notes after transcription and routing.",
        ru: "С‡РёСЃС‚РёС‚ РіРѕР»РѕСЃРѕРІС‹Рµ СЃРѕРѕР±С‰РµРЅРёСЏ РїРѕСЃР»Рµ СЂР°СЃРїРѕР·РЅР°РІР°РЅРёСЏ Рё РјР°СЂС€СЂСѓС‚РёР·Р°С†РёРё.",
    },
    PhraseEntry {
        en: "Use the rows below to choose what should disappear from the chat. Categories:",
        ru: "РљРЅРѕРїРєР°РјРё РЅРёР¶Рµ РІС‹Р±РµСЂРё, С‡С‚Рѕ СѓРґР°Р»СЏС‚СЊ РёР· С‡Р°С‚Р°. РљР°С‚РµРіРѕСЂРёРё:",
    },
    PhraseEntry {
        en: "chooses which reply keyboard buttons appear under the message field.",
        ru: "РІС‹Р±РёСЂР°РµС‚, РєР°РєРёРµ РєРЅРѕРїРєРё РєР»Р°РІРёР°С‚СѓСЂС‹ РїРѕРєР°Р·С‹РІР°С‚СЊ РїРѕРґ СЃС‚СЂРѕРєРѕР№ РІРІРѕРґР°.",
    },
    PhraseEntry {
        en: "Enabled buttons",
        ru: "Р’РєР»СЋС‡РµРЅРЅС‹Рµ РєРЅРѕРїРєРё",
    },
    PhraseEntry {
        en: "checked rows stay visible in the Telegram reply keyboard.",
        ru: "СЃС‚СЂРѕРєРё СЃ РіР°Р»РѕС‡РєРѕР№ РѕСЃС‚Р°СЋС‚СЃСЏ РІРёРґРёРјС‹РјРё РІ РєР»Р°РІРёР°С‚СѓСЂРµ Telegram.",
    },
    PhraseEntry {
        en: "Order",
        ru: "РџРѕСЂСЏРґРѕРє",
    },
    PhraseEntry {
        en: "arrow buttons move items up or down without changing their meaning.",
        ru: "СЃС‚СЂРµР»РєРё РїРµСЂРµРјРµС‰Р°СЋС‚ РїСѓРЅРєС‚С‹ РІРІРµСЂС… РёР»Рё РІРЅРёР· Р±РµР· РёР·РјРµРЅРµРЅРёСЏ РёС… СЃРјС‹СЃР»Р°.",
    },
    PhraseEntry {
        en: "opens another card for the current workspace flow when history is useful.",
        ru: "РѕС‚РєСЂС‹РІР°РµС‚ РµС‰Рµ РѕРґРЅСѓ РєР°СЂС‚РѕС‡РєСѓ С‚РµРєСѓС‰РµРіРѕ СЃС†РµРЅР°СЂРёСЏ, РєРѕРіРґР° РЅСѓР¶РЅР° РёСЃС‚РѕСЂРёСЏ.",
    },
    PhraseEntry {
        en: "chooses the time basis used in Telegram cards and lists.",
        ru: "РІС‹Р±РёСЂР°РµС‚ РѕСЃРЅРѕРІСѓ РІСЂРµРјРµРЅРё РґР»СЏ РєР°СЂС‚РѕС‡РµРє Рё СЃРїРёСЃРєРѕРІ Telegram.",
    },
    PhraseEntry {
        en: "shows timestamps in the user's local time zone.",
        ru: "РїРѕРєР°Р·С‹РІР°РµС‚ РІСЂРµРјСЏ РІ Р»РѕРєР°Р»СЊРЅРѕРј С‡Р°СЃРѕРІРѕРј РїРѕСЏСЃРµ РїРѕР»СЊР·РѕРІР°С‚РµР»СЏ.",
    },
    PhraseEntry {
        en: "shows exchange-neutral timestamps for audits and logs.",
        ru: "РїРѕРєР°Р·С‹РІР°РµС‚ РЅРµР№С‚СЂР°Р»СЊРЅРѕРµ UTC-РІСЂРµРјСЏ РґР»СЏ Р°СѓРґРёС‚Р° Рё Р»РѕРіРѕРІ.",
    },
    PhraseEntry {
        en: "uses the market/exchange time basis where available.",
        ru: "РёСЃРїРѕР»СЊР·СѓРµС‚ Р±РёСЂР¶РµРІСѓСЋ РѕСЃРЅРѕРІСѓ РІСЂРµРјРµРЅРё С‚Р°Рј, РіРґРµ РѕРЅР° РґРѕСЃС‚СѓРїРЅР°.",
    },
    PhraseEntry {
        en: "switches Telegram card text, inline buttons, and reply keyboard labels.",
        ru: "РїРµСЂРµРєР»СЋС‡Р°РµС‚ С‚РµРєСЃС‚ РєР°СЂС‚РѕС‡РµРє, inline-РєРЅРѕРїРєРё Рё РєР»Р°РІРёР°С‚СѓСЂСѓ Telegram.",
    },
    PhraseEntry {
        en: "uses Russian wording for the Telegram control interface.",
        ru: "РёСЃРїРѕР»СЊР·СѓРµС‚ СЂСѓСЃСЃРєРёР№ СЏР·С‹Рє РґР»СЏ Telegram-РёРЅС‚РµСЂС„РµР№СЃР° СѓРїСЂР°РІР»РµРЅРёСЏ.",
    },
    PhraseEntry {
        en: "uses English wording for the Telegram control interface.",
        ru: "РёСЃРїРѕР»СЊР·СѓРµС‚ Р°РЅРіР»РёР№СЃРєРёР№ СЏР·С‹Рє РґР»СЏ Telegram-РёРЅС‚РµСЂС„РµР№СЃР° СѓРїСЂР°РІР»РµРЅРёСЏ.",
    },
    PhraseEntry {
        en: "controls how large and small numeric values are displayed.",
        ru: "СѓРїСЂР°РІР»СЏРµС‚ РѕС‚РѕР±СЂР°Р¶РµРЅРёРµРј Р±РѕР»СЊС€РёС… Рё РјР°Р»С‹С… С‡РёСЃР»РѕРІС‹С… Р·РЅР°С‡РµРЅРёР№.",
    },
    PhraseEntry {
        en: "small values stay full, large values are shortened.",
        ru: "РјР°Р»С‹Рµ Р·РЅР°С‡РµРЅРёСЏ РїРѕРєР°Р·С‹РІР°СЋС‚СЃСЏ РїРѕР»РЅРѕСЃС‚СЊСЋ, Р±РѕР»СЊС€РёРµ СЃРѕРєСЂР°С‰Р°СЋС‚СЃСЏ.",
    },
    PhraseEntry {
        en: "controls percent signs, spacing, commas, and precision per metric type.",
        ru: "СѓРїСЂР°РІР»СЏРµС‚ Р·РЅР°РєР°РјРё РїСЂРѕС†РµРЅС‚РѕРІ, РїСЂРѕР±РµР»Р°РјРё, Р·Р°РїСЏС‚С‹РјРё Рё С‚РѕС‡РЅРѕСЃС‚СЊСЋ РїРѕ С‚РёРїР°Рј РјРµС‚СЂРёРє.",
    },
    PhraseEntry {
        en: "+2.45%, 2.45 %, +2,45%, or 2.45 pct.",
        ru: "+2.45%, 2.45 %, +2,45% РёР»Рё 2.45 pct.",
    },
    PhraseEntry {
        en: "Metric type",
        ru: "РўРёРї РјРµС‚СЂРёРєРё",
    },
    PhraseEntry {
        en: "keeps separate rules for PnL, winrate, drawdown, commission, and tiny values.",
        ru: "С…СЂР°РЅРёС‚ РѕС‚РґРµР»СЊРЅС‹Рµ РїСЂР°РІРёР»Р° РґР»СЏ PnL, winrate, drawdown, РєРѕРјРёСЃСЃРёРё Рё РјР°Р»С‹С… Р·РЅР°С‡РµРЅРёР№.",
    },
    PhraseEntry {
        en: "0, 1, 2, 3, or auto per percent type.",
        ru: "0, 1, 2, 3 РёР»Рё auto РѕС‚РґРµР»СЊРЅРѕ РґР»СЏ РєР°Р¶РґРѕРіРѕ С‚РёРїР° РїСЂРѕС†РµРЅС‚РѕРІ.",
    },
    PhraseEntry {
        en: "controls suffixes used in Telegram cards and metric rows.",
        ru: "СѓРїСЂР°РІР»СЏРµС‚ СЃСѓС„С„РёРєСЃР°РјРё РІ РєР°СЂС‚РѕС‡РєР°С… Telegram Рё СЃС‚СЂРѕРєР°С… РјРµС‚СЂРёРє.",
    },
    PhraseEntry {
        en: "turns natural-language control and answers on or off for Telegram.",
        ru: "РІРєР»СЋС‡Р°РµС‚ РёР»Рё РІС‹РєР»СЋС‡Р°РµС‚ СѓРїСЂР°РІР»РµРЅРёРµ Рё РѕС‚РІРµС‚С‹ РЅР° РµСЃС‚РµСЃС‚РІРµРЅРЅРѕРј СЏР·С‹РєРµ.",
    },
    PhraseEntry {
        en: "keeps group chats read-only or allows guarded confirmations.",
        ru: "РѕСЃС‚Р°РІР»СЏРµС‚ РіСЂСѓРїРїС‹ РІ СЂРµР¶РёРјРµ С‡С‚РµРЅРёСЏ РёР»Рё СЂР°Р·СЂРµС€Р°РµС‚ РїРѕРґС‚РІРµСЂР¶РґРµРЅРёСЏ.",
    },
    PhraseEntry {
        en: "chooses which AI actions are available: routing, answers, explanations, summaries, and drafts.",
        ru: "РІС‹Р±РёСЂР°РµС‚ РґРѕСЃС‚СѓРїРЅС‹Рµ РґРµР№СЃС‚РІРёСЏ РР: РјР°СЂС€СЂСѓС‚РёР·Р°С†РёСЋ, РѕС‚РІРµС‚С‹, РѕР±СЉСЏСЃРЅРµРЅРёСЏ, СЃРІРѕРґРєРё Рё С‡РµСЂРЅРѕРІРёРєРё.",
    },
    PhraseEntry {
        en: "sets how long recent Telegram context remains useful for follow-up requests.",
        ru: "Р·Р°РґР°РµС‚, РєР°Рє РґРѕР»РіРѕ РєРѕРЅС‚РµРєСЃС‚ Telegram РїРѕР»РµР·РµРЅ РґР»СЏ СѓС‚РѕС‡РЅСЏСЋС‰РёС… Р·Р°РїСЂРѕСЃРѕРІ.",
    },
    PhraseEntry {
        en: "lets voice notes control Telegram screens and actions.",
        ru: "РїРѕР·РІРѕР»СЏРµС‚ РіРѕР»РѕСЃРѕРІС‹РјРё СЃРѕРѕР±С‰РµРЅРёСЏРјРё СѓРїСЂР°РІР»СЏС‚СЊ СЌРєСЂР°РЅР°РјРё Рё РґРµР№СЃС‚РІРёСЏРјРё.",
    },
    PhraseEntry {
        en: "passes recognized speech into the same natural command router.",
        ru: "РїРµСЂРµРґР°РµС‚ СЂР°СЃРїРѕР·РЅР°РЅРЅСѓСЋ СЂРµС‡СЊ РІ С‚РѕС‚ Р¶Рµ СЂРѕСѓС‚РµСЂ РєРѕРјР°РЅРґ.",
    },
    PhraseEntry {
        en: "shows whether the transcription engine is ready for voice messages.",
        ru: "РїРѕРєР°Р·С‹РІР°РµС‚, РіРѕС‚РѕРІ Р»Рё РґРІРёР¶РѕРє СЂР°СЃРїРѕР·РЅР°РІР°РЅРёСЏ СЂРµС‡Рё.",
    },
    PhraseEntry {
        en: "choose whether alerts stay in the app, go to Telegram, or both.",
        ru: "РІС‹Р±РёСЂР°СЋС‚, РѕСЃС‚Р°СЋС‚СЃСЏ Р»Рё СѓРІРµРґРѕРјР»РµРЅРёСЏ РІ РїСЂРёР»РѕР¶РµРЅРёРё, СѓС…РѕРґСЏС‚ РІ Telegram РёР»Рё РІ РѕР±Р° РєР°РЅР°Р»Р°.",
    },
    PhraseEntry {
        en: "keeps repeated Telegram alerts from flooding the chat.",
        ru: "РЅРµ РґР°РµС‚ РїРѕРІС‚РѕСЂСЏСЋС‰РёРјСЃСЏ СѓРІРµРґРѕРјР»РµРЅРёСЏРј Р·Р°СЃРѕСЂСЏС‚СЊ С‡Р°С‚.",
    },
    PhraseEntry {
        en: "switch broad operational alert categories on or off.",
        ru: "РІРєР»СЋС‡Р°СЋС‚ РёР»Рё РІС‹РєР»СЋС‡Р°СЋС‚ РєСЂСѓРїРЅС‹Рµ РєР°С‚РµРіРѕСЂРёРё РѕРїРµСЂР°С†РёРѕРЅРЅС‹С… СѓРІРµРґРѕРјР»РµРЅРёР№.",
    },
    PhraseEntry {
        en: "choose the interface language.",
        ru: "РІС‹Р±РѕСЂ СЏР·С‹РєР° РёРЅС‚РµСЂС„РµР№СЃР°.",
    },
    PhraseEntry {
        en: "display mode, chart theme, keyboard, time, icons, and pagination.",
        ru: "СЂРµР¶РёРј РѕС‚РѕР±СЂР°Р¶РµРЅРёСЏ, С‚РµРјР° РіСЂР°С„РёРєР°, РєР»Р°РІРёР°С‚СѓСЂР°, РІСЂРµРјСЏ, РёРєРѕРЅРєРё Рё РїР°РіРёРЅР°С†РёСЏ.",
    },
    PhraseEntry {
        en: "trading pairs and timeframes for chart screens.",
        ru: "С‚РѕСЂРіРѕРІС‹Рµ РїР°СЂС‹ Рё С‚Р°Р№РјС„СЂРµР№РјС‹ РґР»СЏ СЌРєСЂР°РЅРѕРІ РіСЂР°С„РёРєРѕРІ.",
    },
    PhraseEntry {
        en: "numbers, percent style, and units.",
        ru: "С‡РёСЃР»Р°, С„РѕСЂРјР°С‚ РїСЂРѕС†РµРЅС‚РѕРІ Рё РµРґРёРЅРёС†С‹.",
    },
    PhraseEntry {
        en: "notifications, AI, voice, AI history, and chat cleanup.",
        ru: "СѓРІРµРґРѕРјР»РµРЅРёСЏ, РР, РіРѕР»РѕСЃ, РёСЃС‚РѕСЂРёСЏ РР Рё РѕС‡РёСЃС‚РєР° С‡Р°С‚Р°.",
    },
    PhraseEntry {
        en: "sets global quick pair buttons for Chart and strategy chart screens.",
        ru: "Р·Р°РґР°РµС‚ Р±С‹СЃС‚СЂС‹Рµ РєРЅРѕРїРєРё С‚РѕСЂРіРѕРІС‹С… РїР°СЂ РґР»СЏ Chart Рё РіСЂР°С„РёРєРѕРІ СЃС‚СЂР°С‚РµРіРёР№.",
    },
    PhraseEntry {
        en: "Selected pairs",
        ru: "Р’С‹Р±СЂР°РЅРЅС‹Рµ РїР°СЂС‹",
    },
    PhraseEntry {
        en: "stay visible as buttons and are marked with a checkmark.",
        ru: "РѕСЃС‚Р°СЋС‚СЃСЏ РІРёРґРёРјС‹РјРё РєР°Рє РєРЅРѕРїРєРё Рё РѕС‚РјРµС‡Р°СЋС‚СЃСЏ РіР°Р»РѕС‡РєРѕР№.",
    },
    PhraseEntry {
        en: "Add / remove",
        ru: "Р”РѕР±Р°РІРёС‚СЊ / СѓРґР°Р»РёС‚СЊ",
    },
    PhraseEntry {
        en: "changes the global list without tying it to a strategy.",
        ru: "РјРµРЅСЏРµС‚ РѕР±С‰РёР№ СЃРїРёСЃРѕРє Р±РµР· РїСЂРёРІСЏР·РєРё Рє СЃС‚СЂР°С‚РµРіРёРё.",
    },
    PhraseEntry {
        en: "sets global quick interval buttons for Chart and strategy chart screens.",
        ru: "Р·Р°РґР°РµС‚ Р±С‹СЃС‚СЂС‹Рµ РєРЅРѕРїРєРё РёРЅС‚РµСЂРІР°Р»РѕРІ РґР»СЏ Chart Рё РіСЂР°С„РёРєРѕРІ СЃС‚СЂР°С‚РµРіРёР№.",
    },
    PhraseEntry {
        en: "Selected timeframes",
        ru: "Р’С‹Р±СЂР°РЅРЅС‹Рµ С‚Р°Р№РјС„СЂРµР№РјС‹",
    },
    PhraseEntry {
        en: "Global list",
        ru: "РћР±С‰РёР№ СЃРїРёСЃРѕРє",
    },
    PhraseEntry {
        en: "applies to chart screens, not to a specific strategy.",
        ru: "РїСЂРёРјРµРЅСЏРµС‚СЃСЏ Рє СЌРєСЂР°РЅР°Рј РіСЂР°С„РёРєРѕРІ, Р° РЅРµ Рє РєРѕРЅРєСЂРµС‚РЅРѕР№ СЃС‚СЂР°С‚РµРіРёРё.",
    },
];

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
