use std::collections::HashSet;
use std::env;
use std::fs;
use std::path::{Path, PathBuf};

const LOCAL_ENV_FILE: &str = ".env.local";

pub fn load_local_env_files() {
    if env::var_os("PINE_SKIP_LOCAL_ENV").is_some() || is_explicit_production_env() {
        return;
    }

    for path in local_env_candidates() {
        load_local_env_file(&path);
    }
}

fn is_explicit_production_env() -> bool {
    env::var("PINE_ENV")
        .map(|value| {
            let normalized = value.trim().to_ascii_lowercase();
            normalized == "production" || normalized == "prod"
        })
        .unwrap_or(false)
}

fn local_env_candidates() -> Vec<PathBuf> {
    let mut roots = Vec::new();
    if let Ok(cwd) = env::current_dir() {
        roots.push(cwd);
    }
    if let Ok(exe) = env::current_exe() {
        if let Some(parent) = exe.parent() {
            roots.push(parent.to_path_buf());
        }
    }

    let mut seen = HashSet::new();
    let mut candidates = Vec::new();
    for root in roots {
        for ancestor in root.ancestors() {
            let candidate = ancestor.join(LOCAL_ENV_FILE);
            if seen.insert(candidate.clone()) && candidate.is_file() {
                candidates.push(candidate);
            }
        }
    }
    candidates
}

fn load_local_env_file(path: &Path) {
    let Ok(contents) = fs::read_to_string(path) else {
        return;
    };

    for line in contents.lines() {
        let Some((key, value)) = parse_env_line(line) else {
            continue;
        };
        if env::var_os(&key).is_none() {
            env::set_var(key, value);
        }
    }
}

fn parse_env_line(line: &str) -> Option<(String, String)> {
    let mut trimmed = line.trim();
    if trimmed.is_empty() || trimmed.starts_with('#') {
        return None;
    }

    if let Some(rest) = trimmed.strip_prefix("export ") {
        trimmed = rest.trim_start();
    }

    let (key, raw_value) = trimmed.split_once('=')?;
    let key = key.trim();
    if !is_valid_env_key(key) {
        return None;
    }

    Some((key.to_string(), unquote_value(raw_value.trim()).to_string()))
}

fn is_valid_env_key(key: &str) -> bool {
    let mut chars = key.chars();
    matches!(chars.next(), Some(first) if first == '_' || first.is_ascii_alphabetic())
        && chars.all(|ch| ch == '_' || ch.is_ascii_alphanumeric())
}

fn unquote_value(value: &str) -> &str {
    if value.len() < 2 {
        return value;
    }

    let bytes = value.as_bytes();
    let is_quoted = (bytes.first() == Some(&b'"') && bytes.last() == Some(&b'"'))
        || (bytes.first() == Some(&b'\'') && bytes.last() == Some(&b'\''));
    if is_quoted {
        &value[1..value.len() - 1]
    } else {
        value
    }
}

#[cfg(test)]
mod tests {
    use super::parse_env_line;

    #[test]
    fn parses_plain_and_exported_values() {
        assert_eq!(
            parse_env_line("PINE_BOOTSTRAP_ADMIN_TOKEN=abc123"),
            Some((
                "PINE_BOOTSTRAP_ADMIN_TOKEN".to_string(),
                "abc123".to_string()
            ))
        );
        assert_eq!(
            parse_env_line("export PINE_BOOTSTRAP_ADMIN_EMAIL=owner@example.com"),
            Some((
                "PINE_BOOTSTRAP_ADMIN_EMAIL".to_string(),
                "owner@example.com".to_string()
            ))
        );
    }

    #[test]
    fn strips_matching_quotes() {
        assert_eq!(
            parse_env_line("AUTH_JWT_SECRET=\"dev secret\""),
            Some(("AUTH_JWT_SECRET".to_string(), "dev secret".to_string()))
        );
        assert_eq!(
            parse_env_line("PINE_ENV='development'"),
            Some(("PINE_ENV".to_string(), "development".to_string()))
        );
    }

    #[test]
    fn ignores_comments_empty_lines_and_invalid_keys() {
        assert_eq!(parse_env_line(""), None);
        assert_eq!(parse_env_line("# comment"), None);
        assert_eq!(parse_env_line("1_BAD=value"), None);
        assert_eq!(parse_env_line("NO_VALUE"), None);
    }
}
