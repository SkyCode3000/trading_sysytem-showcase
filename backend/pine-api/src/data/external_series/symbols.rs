pub(in crate::data) fn normalize_external_symbol(raw: &str) -> String {
    let mut value = raw.trim();
    for ch in ['#', '$', '^', '~', '@'] {
        if let Some(idx) = value.find(ch) {
            value = &value[..idx];
            break;
        }
    }
    if let Some((_exchange, symbol)) = value.split_once(':') {
        return symbol.to_string();
    }
    value.to_string()
}

pub(in crate::data) fn normalize_financial_id(raw: &str) -> String {
    raw.chars()
        .map(|ch| {
            if ch.is_ascii_alphanumeric() {
                ch.to_ascii_uppercase()
            } else {
                '_'
            }
        })
        .collect()
}
