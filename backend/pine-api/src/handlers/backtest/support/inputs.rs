pub fn json_to_ir_value(
    param_type: pine_ir::program::InputType,
    value: &serde_json::Value,
) -> Option<pine_ir::IrValue> {
    let parse_color_string = |raw: &str| {
        let normalized = raw.trim().trim_start_matches('#');
        if normalized.len() != 6 || !normalized.chars().all(|ch| ch.is_ascii_hexdigit()) {
            return None;
        }
        i64::from_str_radix(normalized, 16)
            .ok()
            .map(pine_ir::IrValue::int)
    };

    match param_type {
        pine_ir::program::InputType::Int => value.as_i64().map(pine_ir::IrValue::int),
        pine_ir::program::InputType::Float => value.as_f64().map(pine_ir::IrValue::float),
        pine_ir::program::InputType::Bool => value.as_bool().map(pine_ir::IrValue::bool),
        pine_ir::program::InputType::Color => value
            .as_i64()
            .map(pine_ir::IrValue::int)
            .or_else(|| value.as_str().and_then(parse_color_string)),
        pine_ir::program::InputType::String
        | pine_ir::program::InputType::Enum
        | pine_ir::program::InputType::Source
        | pine_ir::program::InputType::Session => value
            .as_str()
            .map(|s| pine_ir::IrValue::string(s.to_string())),
        pine_ir::program::InputType::Time => {
            value.as_i64().map(pine_ir::IrValue::int).or_else(|| {
                value
                    .as_str()
                    .and_then(|s| s.trim().parse::<i64>().ok().map(pine_ir::IrValue::int))
            })
        }
    }
}
