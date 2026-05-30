use super::*;

pub(super) fn settings_group_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    let group = str_value(params.get("settings_group")).unwrap_or("");
    let mut buttons = match group {
        "interface" => vec![
            callback_button(t(language, TextKey::DisplayMode), "tgctl:mnav:dset"),
            callback_button(t(language, TextKey::ChartTheme), "tgctl:mnav:ctheme"),
            callback_button(t(language, TextKey::Keyboard), "tgctl:mnav:kset"),
            callback_button(t(language, TextKey::Icons), "tgctl:mnav:iset"),
            callback_button(t(language, TextKey::Time), "tgctl:mnav:tzset"),
            callback_button(t(language, TextKey::Pagination), "tgctl:mnav:pgset"),
        ],
        "market" => vec![
            callback_button(t(language, TextKey::TradingPairs), "tgctl:mnav:msym"),
            callback_button(t(language, TextKey::Timeframes), "tgctl:mnav:mtf"),
        ],
        "formats" => vec![
            callback_button(t(language, TextKey::Numbers), "tgctl:mnav:numset"),
            callback_button(t(language, TextKey::Percent), "tgctl:mnav:pctset"),
            callback_button(t(language, TextKey::Units), "tgctl:mnav:unitset"),
        ],
        "automation" => vec![
            callback_button(t(language, TextKey::Notifications), "tgctl:mnav:nset"),
            callback_button(t(language, TextKey::Ai), "tgctl:mnav:aiset"),
            callback_button(t(language, TextKey::Voice), "tgctl:mnav:vset"),
            callback_button(t(language, TextKey::AiHistory), "tgctl:mnav:aihist:10"),
            callback_button(t(language, TextKey::ChatCleanup), "tgctl:mnav:clset"),
        ],
        _ => Vec::new(),
    };
    buttons.push(callback_button(t(language, TextKey::Back), "tgctl:mset"));
    buttons
}

pub(super) fn display_settings_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    let mut buttons = Vec::new();
    let default = display_mode_param(params, "default").unwrap_or(TelegramDisplayMode::Smart);
    buttons.extend(display_mode_setting_buttons(
        language,
        "default",
        t(language, TextKey::Default),
        default,
    ));
    for (screen, label) in DISPLAY_SCREEN_OPTIONS {
        let mode = display_mode_param(params, screen).unwrap_or(TelegramDisplayMode::Smart);
        buttons.extend(display_mode_setting_buttons(
            language,
            screen,
            display_screen_label(language, screen, label),
            mode,
        ));
    }
    buttons.push(callback_button(
        t(language, TextKey::Back),
        "tgctl:sg:interface",
    ));
    buttons
}

pub(super) fn display_mode_setting_buttons(
    language: TelegramLanguage,
    screen: &str,
    label: &str,
    mode: TelegramDisplayMode,
) -> [DeliveryButton; 2] {
    [
        callback_button(label, "tgctl:dset"),
        callback_button(
            display_mode_label(language, mode),
            format!("tgctl:dmode:{screen}:{}", mode.next().as_str()),
        ),
    ]
}

pub(super) fn display_screen_label(
    language: TelegramLanguage,
    screen: &str,
    fallback: &'static str,
) -> &'static str {
    if language == TelegramLanguage::English {
        return fallback;
    }
    match screen {
        "strategy" => t(language, TextKey::StrategyScreens),
        "bot" => t(language, TextKey::Bots),
        "market" => t(language, TextKey::Market),
        "stats" => t(language, TextKey::Stats),
        "ai" => t(language, TextKey::AiHistory),
        _ => fallback,
    }
}

pub(super) fn display_mode_label(
    language: TelegramLanguage,
    mode: TelegramDisplayMode,
) -> &'static str {
    match mode {
        TelegramDisplayMode::Card => t(language, TextKey::Card),
        TelegramDisplayMode::Messages => t(language, TextKey::Messages),
        TelegramDisplayMode::Smart => t(language, TextKey::Smart),
    }
}

pub(super) fn pagination_label(
    language: TelegramLanguage,
    key: &str,
    fallback: &'static str,
) -> &'static str {
    match key {
        "strategies" => t(language, TextKey::StrategyList),
        "bots" => t(language, TextKey::BotList),
        "bot_trades" => t(language, TextKey::BotTrades),
        "strategy_trades" => t(language, TextKey::StrategyScreens),
        "ai_history" => t(language, TextKey::AiHistory),
        _ => fallback,
    }
}

pub(super) fn cleanup_label(
    language: TelegramLanguage,
    key: &str,
    fallback: &'static str,
) -> &'static str {
    match key {
        "input_values" => t(language, TextKey::InputValues),
        "files" => t(language, TextKey::Files),
        "ai_prompts" => t(language, TextKey::AiPrompts),
        "commands" => phrase(language, "Commands"),
        "voice" => t(language, TextKey::Voice),
        _ => fallback,
    }
}

pub(super) fn percent_entity_label(
    language: TelegramLanguage,
    key: &str,
    fallback: &'static str,
) -> &'static str {
    match key {
        "pnl" => "PnL",
        "winrate" => "Winrate",
        "drawdown" => "Drawdown",
        "commission" => "Commission",
        "tiny" => phrase(language, "Tiny values"),
        _ => fallback,
    }
}

pub(super) fn pagination_settings_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    let fmt = TelegramFormatContext::from_value(params);
    let (decrease_icon, increase_icon) = numeric_adjust_pair(&fmt);
    let mut buttons = Vec::new();
    for option in PAGINATION_LIST_OPTIONS {
        let current = params
            .get("pagination")
            .and_then(|value| value.get(option.key))
            .and_then(Value::as_i64)
            .unwrap_or(option.default)
            .clamp(option.min, option.max);
        let value = current.to_string();
        let decrease_label = if current <= option.min {
            "Min"
        } else {
            decrease_icon
        };
        let increase_label = if current >= option.max {
            "Max"
        } else {
            increase_icon
        };
        buttons.extend([
            callback_button(
                pagination_label(language, option.key, option.label),
                format!("tgctl:pgedit:{}", option.callback_key),
            ),
            callback_button(
                decrease_label,
                format!("tgctl:pgdec:{}", option.callback_key),
            ),
            callback_button(value, format!("tgctl:pgedit:{}", option.callback_key)),
            callback_button(
                increase_label,
                format!("tgctl:pginc:{}", option.callback_key),
            ),
        ]);
    }
    buttons.push(callback_button(
        t(language, TextKey::Back),
        "tgctl:sg:interface",
    ));
    buttons
}

pub(super) fn chart_theme_settings_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    let fmt = TelegramFormatContext::from_value(params);
    let current = str_value(params.get("chart_theme"))
        .and_then(TelegramChartTheme::parse)
        .unwrap_or(TelegramChartTheme::Dark);
    vec![
        callback_button(
            selected_text_key_label(
                &fmt,
                language,
                TextKey::Dark,
                current == TelegramChartTheme::Dark,
            ),
            "tgctl:ctset:dark",
        ),
        callback_button(
            selected_text_key_label(
                &fmt,
                language,
                TextKey::Light,
                current == TelegramChartTheme::Light,
            ),
            "tgctl:ctset:light",
        ),
        callback_button(t(language, TextKey::Back), "tgctl:sg:interface"),
    ]
}

pub(super) fn cleanup_settings_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    let enabled = params
        .pointer("/cleanup/enabled")
        .and_then(Value::as_bool)
        .unwrap_or(true);
    let mut buttons = Vec::new();
    buttons.extend(setting_pair_buttons(
        t(language, TextKey::Cleanup),
        localized_on_off(language, enabled),
        "tgctl:clset",
        "tgctl:cltog:enabled",
    ));
    for option in CLEANUP_OPTIONS {
        let value = params
            .pointer(&format!("/cleanup/categories/{}", option.key))
            .and_then(Value::as_bool)
            .unwrap_or(option.default);
        buttons.extend(setting_pair_buttons(
            cleanup_label(language, option.key, option.label),
            localized_on_off(language, value),
            "tgctl:clset",
            format!("tgctl:cltog:{}", option.callback_key),
        ));
    }
    buttons.push(callback_button(
        t(language, TextKey::Back),
        "tgctl:sg:automation",
    ));
    buttons
}

pub(super) fn keyboard_settings_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    let fmt = TelegramFormatContext::from_value(params);
    let selected = string_array_param(params, "keyboard_selected");
    let mut buttons = Vec::new();
    if let Some(items) = params
        .pointer("/reply_keyboard/items")
        .and_then(Value::as_array)
    {
        for item in items {
            if !item.get("enabled").and_then(Value::as_bool).unwrap_or(true) {
                continue;
            }
            let callback_key = str_value(item.get("callback_key")).unwrap_or("");
            if callback_key.is_empty() {
                continue;
            }
            let label = str_value(item.get("label")).unwrap_or("Button");
            let key = str_value(item.get("key")).unwrap_or(label);
            let is_selected = selected.iter().any(|value| value == callback_key);
            buttons.extend([
                callback_button(
                    current_page_label_with_icon(
                        &fmt,
                        &reply_keyboard_label(language, key, label),
                        is_selected,
                    ),
                    format!("tgctl:ksel:{callback_key}"),
                ),
                callback_button("\u{2191}", format!("tgctl:kup:{callback_key}")),
                callback_button("\u{2193}", format!("tgctl:kdown:{callback_key}")),
            ]);
        }
    } else {
        for option in REPLY_KEYBOARD_OPTIONS {
            let is_selected = selected.iter().any(|value| value == option.callback_key);
            buttons.extend([
                callback_button(
                    current_page_label_with_icon(
                        &fmt,
                        &reply_keyboard_label(language, option.key, option.label),
                        is_selected,
                    ),
                    format!("tgctl:ksel:{}", option.callback_key),
                ),
                callback_button("\u{2191}", format!("tgctl:kup:{}", option.callback_key)),
                callback_button("\u{2193}", format!("tgctl:kdown:{}", option.callback_key)),
            ]);
        }
    }
    match selected.as_slice() {
        [key] => {
            buttons.push(callback_button(
                phrase(language, "Edit"),
                format!("tgctl:kedit:{key}"),
            ));
            buttons.push(callback_button(phrase(language, "Delete"), "tgctl:kdel"));
        }
        [] => {}
        _ => buttons.push(callback_button(phrase(language, "Delete"), "tgctl:kdel")),
    }
    buttons.push(callback_button(phrase(language, "Add"), "tgctl:kadd"));
    buttons.push(callback_button(
        t(language, TextKey::Back),
        "tgctl:sg:interface",
    ));
    buttons
}

pub(super) fn keyboard_button_edit_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    let key = str_value(params.get("keyboard_edit_key")).unwrap_or("");
    if params
        .get("keyboard_source_picker")
        .and_then(Value::as_bool)
        .unwrap_or(false)
    {
        let mut buttons = Vec::new();
        buttons.push(full_callback_button(
            phrase(language, "Base"),
            format!("tgctl:ksbase:edit:{key}"),
        ));
        buttons.push(full_callback_button(
            phrase(language, "Strategy"),
            format!("tgctl:ksstr:edit:{key}"),
        ));
        buttons.push(full_callback_button(
            phrase(language, "Bot"),
            format!("tgctl:ksbot:edit:{key}"),
        ));
        buttons.push(full_callback_button(
            phrase(language, "Chart"),
            format!("tgctl:kschart:edit:{key}"),
        ));
        buttons.push(callback_button(
            t(language, TextKey::Back),
            format!("tgctl:kedit:{key}"),
        ));
        return buttons;
    }
    vec![
        callback_button(phrase(language, "Rename"), format!("tgctl:krename:{key}")),
        callback_button(
            phrase(language, "Change source"),
            format!("tgctl:ksource:{key}"),
        ),
        callback_button(t(language, TextKey::Back), "tgctl:kset"),
    ]
}

pub(super) fn keyboard_add_source_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    vec![
        full_callback_button(phrase(language, "Base"), "tgctl:ksbase:add:-"),
        full_callback_button(phrase(language, "Strategy"), "tgctl:ksstr:add:-"),
        full_callback_button(phrase(language, "Bot"), "tgctl:ksbot:add:-"),
        full_callback_button(phrase(language, "Chart"), "tgctl:kschart:add:-"),
        callback_button(t(language, TextKey::Back), "tgctl:kset"),
    ]
}

pub(super) fn keyboard_source_category_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    let (mode, key) = keyboard_flow_mode_key(params);
    vec![
        full_callback_button(
            phrase(language, "Base"),
            format!("tgctl:ksbase:{mode}:{key}"),
        ),
        full_callback_button(
            phrase(language, "Strategy"),
            format!("tgctl:ksstr:{mode}:{key}"),
        ),
        full_callback_button(phrase(language, "Bot"), format!("tgctl:ksbot:{mode}:{key}")),
        full_callback_button(
            phrase(language, "Chart"),
            format!("tgctl:kschart:{mode}:{key}"),
        ),
        callback_button(t(language, TextKey::Back), "tgctl:kset"),
    ]
}

pub(super) fn keyboard_source_base_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    let fmt = TelegramFormatContext::from_value(params);
    let current_key = str_value(params.pointer("/keyboard_source_flow/key")).unwrap_or("");
    let current_source = str_value(params.pointer("/keyboard_source_flow/source")).unwrap_or("");
    let enabled_keys = params
        .pointer("/reply_keyboard/items")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[])
        .iter()
        .filter(|item| item.get("enabled").and_then(Value::as_bool).unwrap_or(true))
        .filter_map(|item| {
            Some((
                str_value(item.get("key"))?.to_string(),
                str_value(item.get("callback_key"))?.to_string(),
            ))
        })
        .collect::<Vec<_>>();
    let mut buttons = Vec::new();
    for option in REPLY_KEYBOARD_OPTIONS {
        let exists = enabled_keys
            .iter()
            .any(|(key, callback)| key == option.key || callback == option.callback_key);
        let is_current = current_source == option.label || current_key == option.callback_key;
        let disabled = exists && !is_current;
        let callback = if disabled || is_current {
            let (mode, key) = keyboard_flow_mode_key(params);
            format!("tgctl:ksbase:{mode}:{key}")
        } else {
            format!("tgctl:kbbase:{}", option.callback_key)
        };
        buttons.push(full_callback_button(
            current_page_label_with_icon(
                &fmt,
                &reply_keyboard_label(language, option.key, option.label),
                exists || is_current,
            ),
            callback,
        ));
    }
    buttons.push(callback_button(
        t(language, TextKey::Back),
        source_categories_callback(params),
    ));
    buttons
}

pub(super) fn keyboard_source_strategy_buttons(
    params: &Value,
    response: &OpsExecuteResponse,
) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    let page_size = response
        .result
        .get("page_size")
        .and_then(Value::as_u64)
        .unwrap_or(10)
        .clamp(1, 25) as usize;
    let offset = response
        .result
        .get("offset")
        .and_then(Value::as_i64)
        .unwrap_or(0)
        .max(0);
    let mut buttons = response
        .result
        .get("strategies")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[])
        .iter()
        .take(page_size)
        .enumerate()
        .filter_map(|(index, strategy)| {
            let id = str_value(strategy.get("id")).filter(|id| is_uuid(id))?;
            let name = str_value(strategy.get("name")).unwrap_or("Strategy");
            Some(full_callback_button(
                truncate_button_label(&format!("{}. {}", offset + index as i64 + 1, name), 40),
                format!("tgctl:kbstr:{id}"),
            ))
        })
        .collect::<Vec<_>>();
    buttons.push(callback_button(
        t(language, TextKey::Back),
        source_categories_callback(params),
    ));
    buttons
}

pub(super) fn keyboard_source_bot_buttons(
    params: &Value,
    response: &OpsExecuteResponse,
) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    let mut buttons = response
        .result
        .get("bots")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[])
        .iter()
        .take(20)
        .enumerate()
        .filter_map(|(index, bot)| {
            let id = str_value(bot.get("id")).filter(|id| is_uuid(id))?;
            Some(full_callback_button(
                bot_open_label(index + 1, bot),
                format!("tgctl:kbbot:{id}"),
            ))
        })
        .collect::<Vec<_>>();
    buttons.push(callback_button(
        t(language, TextKey::Back),
        source_categories_callback(params),
    ));
    buttons
}

pub(super) fn keyboard_source_pair_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    let symbols = string_array_param(params, "market_symbols");
    let mut buttons = symbols
        .into_iter()
        .take(20)
        .map(|symbol| full_callback_button(&symbol, format!("tgctl:kbpair:{symbol}")))
        .collect::<Vec<_>>();
    buttons.push(callback_button(
        t(language, TextKey::Back),
        source_categories_callback(params),
    ));
    buttons
}

pub(super) fn keyboard_source_timeframe_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    let timeframes = string_array_param(params, "market_timeframes");
    let mut buttons = timeframes
        .into_iter()
        .take(20)
        .map(|timeframe| full_callback_button(&timeframe, format!("tgctl:kbtf:{timeframe}")))
        .collect::<Vec<_>>();
    buttons.push(callback_button(
        t(language, TextKey::Back),
        source_categories_callback(params),
    ));
    buttons
}

pub(super) fn keyboard_source_tab_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    let kind = str_value(params.pointer("/keyboard_source_flow/kind")).unwrap_or("chart");
    let tabs = match kind {
        "strategy" => ["Chart", "Details", "Trades", "Params", "Test"].as_slice(),
        "bot" => ["Details", "Chart", "Trades", "Params"].as_slice(),
        _ => ["Chart", "Price", "Quote", "24h"].as_slice(),
    };
    let mut buttons = tabs
        .iter()
        .map(|tab| {
            full_callback_button(
                phrase(language, tab),
                format!("tgctl:kbtab:{}", tab.to_lowercase()),
            )
        })
        .collect::<Vec<_>>();
    buttons.push(callback_button(
        t(language, TextKey::Back),
        source_categories_callback(params),
    ));
    buttons
}

fn keyboard_flow_mode_key(params: &Value) -> (String, String) {
    let mode = str_value(params.pointer("/keyboard_source_flow/mode"))
        .unwrap_or("add")
        .to_string();
    let key = str_value(params.pointer("/keyboard_source_flow/key"))
        .unwrap_or("-")
        .to_string();
    (mode, key)
}

fn source_categories_callback(params: &Value) -> String {
    let (mode, key) = keyboard_flow_mode_key(params);
    format!("tgctl:kscats:{mode}:{key}")
}

fn full_callback_button(
    label: impl Into<String>,
    callback_data: impl Into<String>,
) -> DeliveryButton {
    callback_button(label, callback_data).with_layout(DeliveryButtonLayoutHint::Full)
}

pub(super) fn icon_settings_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    let mut buttons = Vec::new();
    for option in ICON_OPTIONS {
        let value = params
            .pointer(&format!("/icons/{}/value", option.key))
            .and_then(Value::as_str)
            .unwrap_or(option.default);
        let callback = format!(
            "tgctl:icpick:{}:{}",
            option.callback_key, option.default_group
        );
        buttons.extend(setting_pair_buttons(
            &icon_option_label(language, option.key, option.label),
            value,
            callback.clone(),
            callback,
        ));
    }
    buttons.push(callback_button(
        t(language, TextKey::Back),
        "tgctl:sg:interface",
    ));
    buttons
}

pub(super) fn icon_picker_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    let fmt = TelegramFormatContext::from_value(params);
    let option_callback = str_value(params.get("icon_key")).unwrap_or("pair");
    let group_callback = str_value(params.get("icon_group")).unwrap_or("checks");
    let current = params
        .get("icon_value")
        .and_then(Value::as_str)
        .unwrap_or("");
    let mut buttons = Vec::new();
    buttons.extend(ICON_PALETTE_GROUPS.iter().map(|group| {
        callback_button(
            current_page_label_with_icon(
                &fmt,
                &icon_group_label(language, group.key, group.label),
                group.callback_key == group_callback,
            ),
            format!("tgctl:icpick:{option_callback}:{}", group.callback_key),
        )
    }));
    let group = ICON_PALETTE_GROUPS
        .iter()
        .find(|group| group.callback_key == group_callback)
        .unwrap_or(&ICON_PALETTE_GROUPS[0]);
    buttons.extend(group.items.iter().map(|item| {
        let label = if item.emoji == current {
            format!("{} {}", fmt.option_selected_icon(), item.emoji)
        } else {
            item.emoji.to_string()
        };
        callback_button(
            label,
            format!("tgctl:icset:{option_callback}:{}", item.callback_key),
        )
    }));
    buttons.push(callback_button(t(language, TextKey::Back), "tgctl:iset"));
    buttons
}

pub(super) fn time_settings_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    let fmt = TelegramFormatContext::from_value(params);
    let current = str_value(params.get("time_zone"))
        .and_then(TelegramTimeZoneMode::parse)
        .unwrap_or(TelegramTimeZoneMode::Local);
    vec![
        callback_button(
            selected_text_key_label(
                &fmt,
                language,
                TextKey::LocalTime,
                current == TelegramTimeZoneMode::Local,
            ),
            "tgctl:tzmode:local",
        ),
        callback_button(
            current_page_label_with_icon(&fmt, "UTC", current == TelegramTimeZoneMode::Utc),
            "tgctl:tzmode:utc",
        ),
        callback_button(
            selected_text_key_label(
                &fmt,
                language,
                TextKey::ExchangeTime,
                current == TelegramTimeZoneMode::Exchange,
            ),
            "tgctl:tzmode:exchange",
        ),
        callback_button(t(language, TextKey::Back), "tgctl:sg:interface"),
    ]
}

pub(super) fn language_settings_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    let fmt = TelegramFormatContext::from_value(params);
    let current = str_value(params.get("language"))
        .and_then(TelegramLanguage::parse)
        .unwrap_or(TelegramLanguage::English);
    vec![
        callback_button(
            selected_text_key_label(
                &fmt,
                language,
                TextKey::English,
                current == TelegramLanguage::English,
            ),
            "tgctl:lang:en",
        ),
        callback_button(
            selected_text_key_label(
                &fmt,
                language,
                TextKey::Russian,
                current == TelegramLanguage::Russian,
            ),
            "tgctl:lang:ru",
        ),
        callback_button(t(language, TextKey::Back), "tgctl:mset"),
    ]
}

pub(super) fn number_format_settings_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    let fmt = TelegramFormatContext::from_value(params);
    let current = str_value(params.get("number_format"))
        .and_then(TelegramNumberFormat::parse)
        .unwrap_or(TelegramNumberFormat::Smart);
    vec![
        callback_button(
            selected_text_key_label(
                &fmt,
                language,
                TextKey::Full,
                current == TelegramNumberFormat::Full,
            ),
            "tgctl:numfmt:full",
        ),
        callback_button(
            selected_text_key_label(
                &fmt,
                language,
                TextKey::Short,
                current == TelegramNumberFormat::Short,
            ),
            "tgctl:numfmt:short",
        ),
        callback_button(
            current_page_label_with_icon(
                &fmt,
                "Compact RU",
                current == TelegramNumberFormat::CompactRu,
            ),
            "tgctl:numfmt:compact_ru",
        ),
        callback_button(
            selected_text_key_label(
                &fmt,
                language,
                TextKey::Smart,
                current == TelegramNumberFormat::Smart,
            ),
            "tgctl:numfmt:smart",
        ),
        callback_button(t(language, TextKey::Back), "tgctl:sg:formats"),
    ]
}

pub(super) fn percent_settings_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    let mut buttons = Vec::new();
    for option in PERCENT_ENTITY_OPTIONS {
        let style = params
            .pointer(&format!("/percent_formats/{}/style", option.key))
            .and_then(Value::as_str)
            .and_then(TelegramPercentStyle::parse)
            .unwrap_or(option.default_style);
        let precision = params
            .pointer(&format!("/percent_formats/{}/precision", option.key))
            .and_then(Value::as_str)
            .and_then(TelegramPercentPrecision::parse)
            .unwrap_or(option.default_precision);
        buttons.extend(setting_pair_buttons(
            &format!(
                "{} style",
                percent_entity_label(language, option.key, option.label)
            ),
            style.label(),
            "tgctl:pctset",
            format!("tgctl:pctstyle:{}:{}", option.key, style.next().as_str()),
        ));
        buttons.extend(setting_pair_buttons(
            &format!(
                "{} precision",
                percent_entity_label(language, option.key, option.label)
            ),
            &precision.label(),
            "tgctl:pctset",
            format!("tgctl:pctprec:{}:{}", option.key, precision.next().as_str()),
        ));
    }
    buttons.push(callback_button(
        t(language, TextKey::Back),
        "tgctl:sg:formats",
    ));
    buttons
}

pub(super) fn units_settings_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    let mut buttons = Vec::new();
    buttons.extend(unit_setting_pair(
        params,
        UNIT_CURRENCY,
        t(language, TextKey::Money),
    ));
    buttons.extend(unit_setting_pair(
        params,
        UNIT_DURATION,
        t(language, TextKey::TimeUnits),
    ));
    buttons.extend(unit_setting_pair(
        params,
        UNIT_LARGE_NUMBER,
        t(language, TextKey::LargeNumbers),
    ));
    buttons.extend(unit_setting_pair(
        params,
        UNIT_POSITION,
        t(language, TextKey::PositionUnits),
    ));
    buttons.push(callback_button(
        t(language, TextKey::Back),
        "tgctl:sg:formats",
    ));
    buttons
}

pub(super) fn unit_setting_pair(params: &Value, key: &str, label: &str) -> [DeliveryButton; 2] {
    let value = params
        .pointer(&format!("/units/{key}/label"))
        .and_then(Value::as_str)
        .unwrap_or("Default");
    let next = params
        .pointer(&format!("/units/{key}/next"))
        .and_then(Value::as_str)
        .unwrap_or_default();
    setting_pair_buttons(
        label,
        value,
        "tgctl:unitset",
        format!("tgctl:unit:{key}:{next}"),
    )
}

pub(super) fn ai_preferences_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    let ai_enabled = bool_path(params, &["settings", "ai_enabled"]);
    let group_read_only = bool_path(params, &["settings", "group_chats_read_only"]);
    let ttl = params
        .pointer("/settings/context_ttl_hours")
        .and_then(Value::as_i64)
        .unwrap_or(24);
    let modes = string_array_path(params, &["settings", "allowed_ai_modes"]);
    let mut buttons = Vec::new();
    buttons.extend(setting_pair_buttons(
        t(language, TextKey::Ai),
        localized_on_off(language, ai_enabled),
        "tgctl:aiset",
        "tgctl:aitog:ai_enabled",
    ));
    buttons.extend(setting_pair_buttons(
        t(language, TextKey::GroupSafety),
        if group_read_only {
            "Read-only"
        } else {
            t(language, TextKey::Confirm)
        },
        "tgctl:aiset",
        "tgctl:aitog:group_read_only",
    ));
    buttons.extend(
        [
            ("Route", "route"),
            ("Answer", "answer"),
            ("Explain", "explain"),
            ("Summarize", "summarize"),
            ("Draft", "draft"),
        ]
        .into_iter()
        .flat_map(|(label, mode)| {
            setting_pair_buttons(
                label,
                localized_on_off(language, modes.iter().any(|value| value == mode)),
                "tgctl:aiset",
                format!("tgctl:aimode:{mode}"),
            )
        }),
    );
    buttons.extend(setting_pair_buttons(
        "Memory",
        &format!("{}h", ttl.max(1)),
        "tgctl:aiset",
        format!("tgctl:cttl:{}", next_context_ttl_hours(ttl)),
    ));
    buttons.extend([
        callback_button(t(language, TextKey::AiHistory), "tgctl:aihist:10"),
        callback_button(t(language, TextKey::Voice), "tgctl:vset"),
        callback_button(t(language, TextKey::Back), "tgctl:sg:automation"),
    ]);
    buttons
}

pub(super) fn voice_settings_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    let voice_enabled = bool_path(params, &["settings", "voice_enabled"]);
    let ai_enabled = bool_path(params, &["settings", "ai_enabled"]);
    let speech_ready = bool_path(params, &["speech", "ready"]);
    let mut buttons = Vec::new();
    buttons.extend(setting_pair_buttons(
        t(language, TextKey::Voice),
        localized_on_off(language, voice_enabled),
        "tgctl:vset",
        "tgctl:vtog:voice_enabled",
    ));
    buttons.extend(setting_pair_buttons(
        t(language, TextKey::AiRouting),
        localized_on_off(language, ai_enabled),
        "tgctl:vset",
        "tgctl:vtog:ai_enabled",
    ));
    buttons.extend(setting_pair_buttons(
        t(language, TextKey::Speech),
        if speech_ready { "Ready" } else { "Not ready" },
        "tgctl:vset",
        "tgctl:vset",
    ));
    buttons.push(callback_button(
        t(language, TextKey::Back),
        "tgctl:sg:automation",
    ));
    buttons
}

pub(super) fn setting_pair_buttons(
    label: &str,
    value: &str,
    label_callback_data: impl Into<String>,
    value_callback_data: impl Into<String>,
) -> [DeliveryButton; 2] {
    let label_callback_data = label_callback_data.into();
    let value_callback_data = value_callback_data.into();
    [
        callback_button(label, label_callback_data),
        callback_button(value, value_callback_data),
    ]
}

pub(super) fn next_context_ttl_hours(current: i64) -> i64 {
    match current {
        6 => 24,
        24 => 72,
        _ => 6,
    }
}

pub(super) fn notification_settings_buttons(params: &Value) -> Vec<DeliveryButton> {
    let language = language_from_params(params);
    let telegram_available = bool_path(params, &["channels", "telegram_available"]);
    let telegram_enabled = bool_path(params, &["channels", "telegram_enabled"]);
    let current_chat_id = str_path(params, &["current_chat_id"]).unwrap_or("");
    let telegram_chat_id = str_path(params, &["channels", "telegram_chat_id"]);
    let linked_to_current_chat = telegram_enabled
        && !current_chat_id.is_empty()
        && telegram_chat_id == Some(current_chat_id);

    let mut buttons = Vec::new();
    buttons.extend(notification_setting_buttons(
        "In app",
        localized_on_off(language, bool_path(params, &["channels", "in_app_enabled"])),
        "tgctl:ntog:channel_in_app",
    ));
    if telegram_available {
        let value = if linked_to_current_chat {
            "This chat"
        } else if telegram_enabled && telegram_chat_id.is_some() {
            "Other chat"
        } else {
            "Use this chat"
        };
        buttons.extend(notification_setting_buttons(
            "Telegram",
            value,
            "tgctl:nbind",
        ));
    } else {
        buttons.extend(notification_setting_buttons(
            "Telegram",
            "No bot",
            "tgctl:nset",
        ));
    }
    let dedupe_seconds = params
        .pointer("/frequency/telegram_dedupe_window_seconds")
        .and_then(Value::as_i64)
        .unwrap_or(300) as i32;
    buttons.extend(notification_setting_buttons(
        "Spam guard",
        &notification_frequency_label(dedupe_seconds),
        format!(
            "tgctl:nfreq:{}",
            next_notification_frequency(dedupe_seconds)
        ),
    ));

    buttons.extend(
        [
            (
                "Compile",
                "group_compile",
                bool_path(params, &["groups", "script_compile_enabled"]),
            ),
            (
                "Optimizer",
                "group_optimizer",
                bool_path(params, &["groups", "optimizer_enabled"]),
            ),
            (
                "Bot status",
                "group_bot",
                bool_path(params, &["groups", "bot_status_enabled"]),
            ),
        ]
        .into_iter()
        .flat_map(|(label, key, enabled)| {
            notification_setting_buttons(
                label,
                localized_on_off(language, enabled),
                format!("tgctl:ntog:{key}"),
            )
        }),
    );
    buttons.extend(notification_setting_buttons("Test", "Send", "tgctl:ntest"));
    buttons.push(callback_button(
        t(language, TextKey::Back),
        "tgctl:sg:automation",
    ));
    buttons
}

pub(super) fn notification_setting_buttons(
    label: &str,
    value: &str,
    callback_data: impl Into<String>,
) -> [DeliveryButton; 2] {
    let callback_data = callback_data.into();
    [
        callback_button(label, "tgctl:nset"),
        callback_button(value, callback_data),
    ]
}

pub(super) fn on_off(value: bool) -> &'static str {
    if value {
        "On"
    } else {
        "Off"
    }
}

pub(super) fn notification_frequency_label(seconds: i32) -> String {
    match seconds {
        0 => "Off".to_string(),
        value if value % 3600 == 0 => format!("{}h", value / 3600),
        value if value % 60 == 0 => format!("{}m", value / 60),
        value => format!("{value}s"),
    }
}

pub(super) fn next_notification_frequency(seconds: i32) -> i32 {
    match seconds {
        0 => 300,
        300 => 900,
        900 => 3600,
        _ => 0,
    }
}
