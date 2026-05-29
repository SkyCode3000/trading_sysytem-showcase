pub(super) fn primary_key_where_clause(
    target_alias: &str,
    key_alias: &str,
    primary_key: &[String],
) -> String {
    primary_key
        .iter()
        .map(|column| {
            let ident = quote_ident(column);
            format!("{target_alias}.{ident} IS NOT DISTINCT FROM {key_alias}.{ident}")
        })
        .collect::<Vec<_>>()
        .join(" AND ")
}

pub(super) fn primary_key_json_expression(alias: &str, primary_key: &[String]) -> String {
    if primary_key.is_empty() {
        return "NULL::jsonb".to_string();
    }
    let args = primary_key
        .iter()
        .flat_map(|column| {
            let ident = quote_ident(column);
            [quote_literal(column), format!("{alias}.{ident}")]
        })
        .collect::<Vec<_>>()
        .join(", ");
    format!("jsonb_build_object({args})")
}

pub(super) fn qualified_name(schema: &str, table: &str) -> String {
    format!("{}.{}", quote_ident(schema), quote_ident(table))
}

pub(super) fn quote_ident(value: &str) -> String {
    format!("\"{}\"", value.replace('"', "\"\""))
}

fn quote_literal(value: &str) -> String {
    format!("'{}'", value.replace('\'', "''"))
}

pub(super) fn i64_to_u64(value: i64) -> u64 {
    u64::try_from(value).unwrap_or_default()
}
