use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use axum::{extract::State, http::StatusCode, Json};
use chrono::{DateTime, Utc};
use serde::Serialize;
use sqlx::Row;
use tokio::time::timeout;

use crate::auth::AuthUser;
use crate::authorization::permissions;
use crate::error::ApiError;
use crate::handlers::{error_response, ErrorResponse};
use crate::paths::{
    repo_root_dir, server_data_dir, server_runtime_root_dir, tradingview_golden_corpus_dir,
    tradingview_preview_cache_dir,
};
use crate::state::AppState;
use crate::system_monitor::{SystemMonitorProjectProcess, SystemMonitorProjectTotals};

const DIRECTORY_SCAN_BUDGET: Duration = Duration::from_secs(3);
const DIRECTORY_ENTRY_LIMIT_PER_PATH: u64 = 40_000;
const DATABASE_SCAN_TIMEOUT: Duration = Duration::from_secs(4);

#[derive(Debug, Serialize)]
pub struct AdminResourceSnapshotResponse {
    pub generated_at: DateTime<Utc>,
    pub project_root: Option<String>,
    pub runtime_root: String,
    pub scan_duration_ms: u64,
    pub project_processes: Vec<SystemMonitorProjectProcess>,
    pub project_totals: SystemMonitorProjectTotals,
    pub directories: Vec<AdminDirectoryResource>,
    pub database: AdminDatabaseResource,
}

#[derive(Debug, Serialize)]
pub struct AdminDirectoryResource {
    pub key: String,
    pub label: String,
    pub path: String,
    pub exists: bool,
    pub size_bytes: u64,
    pub file_count: u64,
    pub directory_count: u64,
    pub error: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct AdminDatabaseResource {
    pub database_name: Option<String>,
    pub total_size_bytes: Option<u64>,
    pub table_count: usize,
    pub tables: Vec<AdminDatabaseTableResource>,
    pub error: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct AdminDatabaseTableResource {
    pub schema: String,
    pub table: String,
    pub total_size_bytes: u64,
    pub heap_size_bytes: u64,
    pub index_size_bytes: u64,
    pub live_rows: u64,
    pub dead_rows: u64,
}

pub async fn admin_resource_snapshot(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<AdminResourceSnapshotResponse>, (StatusCode, Json<ErrorResponse>)> {
    auth.require_permission(permissions::SYSTEM_READ)
        .map_err(error_response)?;

    let started = Instant::now();
    let (project_processes, project_totals) =
        state.system_monitor().project_process_snapshot().await;
    let directories = tokio::task::spawn_blocking(collect_directory_resources)
        .await
        .map_err(|error| error_response(ApiError::internal(error.to_string())))?;
    let database = collect_database_resources(&state).await;
    let project_root = repo_root_dir().map(|path| path_to_string(&path));
    let runtime_root = path_to_string(&server_runtime_root_dir());

    Ok(Json(AdminResourceSnapshotResponse {
        generated_at: Utc::now(),
        project_root,
        runtime_root,
        scan_duration_ms: started.elapsed().as_millis().min(u128::from(u64::MAX)) as u64,
        project_processes,
        project_totals,
        directories,
        database,
    }))
}

#[derive(Debug)]
struct DirectorySpec {
    key: String,
    label: String,
    path: PathBuf,
    scan_mode: DirectoryScanMode,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum DirectoryScanMode {
    Shallow,
    Recursive,
}

#[derive(Debug, Default)]
struct DirectoryStats {
    size_bytes: u64,
    file_count: u64,
    directory_count: u64,
    error: Option<String>,
}

fn collect_directory_resources() -> Vec<AdminDirectoryResource> {
    let deadline = Instant::now() + DIRECTORY_SCAN_BUDGET;
    directory_specs()
        .into_iter()
        .map(|spec| directory_resource(spec, deadline))
        .collect()
}

fn directory_specs() -> Vec<DirectorySpec> {
    let repo_root = repo_root_dir();
    let mut specs = Vec::new();
    let mut keys = HashSet::new();

    if let Some(root) = repo_root.as_ref() {
        push_spec(
            &mut specs,
            &mut keys,
            "project.root",
            "Project root",
            root.clone(),
            DirectoryScanMode::Shallow,
        );
        for (name, label) in [
            ("backend", "Backend"),
            ("frontend", "Frontend"),
            ("tools", "Tools"),
            ("workspaces", "Workspaces"),
            ("pine-test", "Pine test data"),
            ("docs", "Docs"),
            ("deploy", "Deploy"),
            ("docker", "Docker"),
            ("output", "Output"),
            ("tmp", "Root tmp"),
            (".tmp", "Root .tmp"),
        ] {
            push_spec(
                &mut specs,
                &mut keys,
                &format!("project.{name}"),
                label,
                root.join(name),
                DirectoryScanMode::Recursive,
            );
        }

        push_matching_immediate_dirs(&mut specs, &mut keys, root, "project", "Project", |name| {
            name.starts_with("target")
        });
        push_matching_immediate_dirs(
            &mut specs,
            &mut keys,
            &root.join("backend"),
            "backend",
            "Backend",
            |name| {
                name.starts_with("target")
                    || name == "tmp"
                    || name == ".tmp"
                    || name == "bench-tmp"
                    || name == "data"
            },
        );
        push_matching_immediate_dirs(
            &mut specs,
            &mut keys,
            &root.join("frontend"),
            "frontend",
            "Frontend",
            |name| {
                matches!(
                    name,
                    "node_modules" | "dist" | "playwright-report" | "test-results" | ".tmp"
                )
            },
        );

        push_spec(
            &mut specs,
            &mut keys,
            "cache.market_data_files",
            "Market data file cache",
            env_path_or_project_default(
                "PINE_CACHE_DIR",
                root.join("pine-test").join("data").join("cache"),
            ),
            DirectoryScanMode::Recursive,
        );
        push_spec(
            &mut specs,
            &mut keys,
            "cache.cuda",
            "CUDA artifact cache",
            env_path_or_project_default("PINECUDA_CACHE_DIR", root.join("pine-cuda-cache")),
            DirectoryScanMode::Recursive,
        );
        push_spec(
            &mut specs,
            &mut keys,
            "cache.speech_models",
            "Speech model cache",
            env_path_or_project_default(
                "SPEECH_TRANSCRIPTION_MODEL_CACHE",
                root.join("tools")
                    .join("speech_transcription")
                    .join("models"),
            ),
            DirectoryScanMode::Recursive,
        );
    }

    push_spec(
        &mut specs,
        &mut keys,
        "runtime.root",
        "Runtime root",
        server_runtime_root_dir(),
        DirectoryScanMode::Recursive,
    );
    push_spec(
        &mut specs,
        &mut keys,
        "runtime.data",
        "Runtime data",
        server_data_dir(),
        DirectoryScanMode::Recursive,
    );
    push_spec(
        &mut specs,
        &mut keys,
        "runtime.script_artifacts",
        "Script artifacts",
        server_runtime_root_dir().join("script-artifacts"),
        DirectoryScanMode::Recursive,
    );
    push_spec(
        &mut specs,
        &mut keys,
        "cache.tradingview_previews",
        "TradingView preview cache",
        tradingview_preview_cache_dir(),
        DirectoryScanMode::Recursive,
    );
    push_spec(
        &mut specs,
        &mut keys,
        "cache.tradingview_goldens",
        "TradingView golden corpus",
        tradingview_golden_corpus_dir(),
        DirectoryScanMode::Recursive,
    );
    push_spec(
        &mut specs,
        &mut keys,
        "cache.chart_render",
        "Chart render cache",
        env_path_or_temp_default(
            "PINE_RENDER_CACHE_DIR",
            std::env::temp_dir().join("pine-chart-render-cache"),
        ),
        DirectoryScanMode::Recursive,
    );

    specs
}

fn push_spec(
    specs: &mut Vec<DirectorySpec>,
    keys: &mut HashSet<String>,
    key: &str,
    label: &str,
    path: PathBuf,
    scan_mode: DirectoryScanMode,
) {
    if keys.insert(key.to_string()) {
        specs.push(DirectorySpec {
            key: key.to_string(),
            label: label.to_string(),
            path,
            scan_mode,
        });
    }
}

fn push_matching_immediate_dirs(
    specs: &mut Vec<DirectorySpec>,
    keys: &mut HashSet<String>,
    parent: &Path,
    key_prefix: &str,
    label_prefix: &str,
    matches_name: impl Fn(&str) -> bool,
) {
    let Ok(entries) = fs::read_dir(parent) else {
        return;
    };
    for entry in entries.flatten() {
        let Ok(file_type) = entry.file_type() else {
            continue;
        };
        if !file_type.is_dir() {
            continue;
        }
        let name = entry.file_name().to_string_lossy().to_string();
        if matches_name(&name) {
            push_spec(
                specs,
                keys,
                &format!("{key_prefix}.{}", sanitize_key_part(&name)),
                &format!("{label_prefix} / {name}"),
                entry.path(),
                DirectoryScanMode::Recursive,
            );
        }
    }
}

fn directory_resource(spec: DirectorySpec, deadline: Instant) -> AdminDirectoryResource {
    let exists = spec.path.exists();
    let stats = if exists {
        scan_directory(&spec.path, spec.scan_mode, deadline)
    } else {
        DirectoryStats::default()
    };

    AdminDirectoryResource {
        key: spec.key,
        label: spec.label,
        path: path_to_string(&spec.path),
        exists,
        size_bytes: stats.size_bytes,
        file_count: stats.file_count,
        directory_count: stats.directory_count,
        error: stats.error,
    }
}

fn scan_directory(path: &Path, scan_mode: DirectoryScanMode, deadline: Instant) -> DirectoryStats {
    let mut stats = DirectoryStats::default();
    if Instant::now() >= deadline {
        stats.error = Some(
            "Resource scan skipped because the snapshot time budget was exhausted.".to_string(),
        );
        return stats;
    }
    if path.is_file() {
        match fs::metadata(path) {
            Ok(metadata) => {
                stats.file_count = 1;
                stats.size_bytes = metadata.len();
            }
            Err(error) => stats.error = Some(error.to_string()),
        }
        return stats;
    }

    let mut visited_entries = 0_u64;
    let mut stack = vec![(path.to_path_buf(), 0_u8)];
    while let Some((current, depth)) = stack.pop() {
        if Instant::now() >= deadline {
            remember_message(
                &mut stats,
                "Resource scan stopped because the snapshot time budget was exhausted; values are partial."
                    .to_string(),
            );
            break;
        }
        let entries = match fs::read_dir(&current) {
            Ok(entries) => entries,
            Err(error) => {
                remember_error(&mut stats, &current, error);
                continue;
            }
        };

        for entry in entries {
            visited_entries = visited_entries.saturating_add(1);
            if visited_entries > DIRECTORY_ENTRY_LIMIT_PER_PATH {
                remember_message(
                    &mut stats,
                    format!(
                        "Resource scan stopped after {DIRECTORY_ENTRY_LIMIT_PER_PATH} entries; values are partial."
                    ),
                );
                return stats;
            }
            let entry = match entry {
                Ok(entry) => entry,
                Err(error) => {
                    remember_message(&mut stats, error.to_string());
                    continue;
                }
            };
            let file_type = match entry.file_type() {
                Ok(file_type) => file_type,
                Err(error) => {
                    remember_message(&mut stats, error.to_string());
                    continue;
                }
            };
            if file_type.is_symlink() {
                continue;
            }
            if file_type.is_dir() {
                stats.directory_count = stats.directory_count.saturating_add(1);
                if scan_mode == DirectoryScanMode::Recursive || depth == 0 {
                    if scan_mode == DirectoryScanMode::Recursive {
                        stack.push((entry.path(), depth.saturating_add(1)));
                    }
                }
                continue;
            }
            if file_type.is_file() {
                stats.file_count = stats.file_count.saturating_add(1);
                match entry.metadata() {
                    Ok(metadata) => {
                        stats.size_bytes = stats.size_bytes.saturating_add(metadata.len());
                    }
                    Err(error) => remember_message(&mut stats, error.to_string()),
                }
            }
        }
    }

    stats
}

async fn collect_database_resources(state: &AppState) -> AdminDatabaseResource {
    match timeout(
        DATABASE_SCAN_TIMEOUT,
        collect_database_resources_inner(state),
    )
    .await
    {
        Ok(database) => database,
        Err(_) => AdminDatabaseResource {
            database_name: None,
            total_size_bytes: None,
            table_count: 0,
            tables: Vec::new(),
            error: Some(format!(
                "Database resource scan timed out after {} seconds.",
                DATABASE_SCAN_TIMEOUT.as_secs()
            )),
        },
    }
}

async fn collect_database_resources_inner(state: &AppState) -> AdminDatabaseResource {
    let mut database = AdminDatabaseResource {
        database_name: None,
        total_size_bytes: None,
        table_count: 0,
        tables: Vec::new(),
        error: None,
    };

    match sqlx::query(
        "SELECT current_database() AS database_name, \
         pg_database_size(current_database())::bigint AS total_size_bytes",
    )
    .fetch_one(state.db().pool())
    .await
    {
        Ok(row) => {
            database.database_name = row.try_get::<String, _>("database_name").ok();
            database.total_size_bytes = row
                .try_get::<i64, _>("total_size_bytes")
                .ok()
                .map(i64_to_u64);
        }
        Err(error) => {
            database.error = Some(format!("Database size unavailable: {error}"));
            return database;
        }
    }

    match sqlx::query(
        "SELECT schemaname, relname, \
         pg_total_relation_size(format('%I.%I', schemaname, relname)::regclass)::bigint AS total_size_bytes, \
         pg_relation_size(format('%I.%I', schemaname, relname)::regclass)::bigint AS heap_size_bytes, \
         pg_indexes_size(format('%I.%I', schemaname, relname)::regclass)::bigint AS index_size_bytes, \
         COALESCE(n_live_tup, 0)::bigint AS live_rows, \
         COALESCE(n_dead_tup, 0)::bigint AS dead_rows \
         FROM pg_stat_user_tables \
         ORDER BY total_size_bytes DESC, schemaname, relname \
         LIMIT 300",
    )
    .fetch_all(state.db().pool())
    .await
    {
        Ok(rows) => {
            database.tables = rows
                .into_iter()
                .map(|row| AdminDatabaseTableResource {
                    schema: row.try_get::<String, _>("schemaname").unwrap_or_default(),
                    table: row.try_get::<String, _>("relname").unwrap_or_default(),
                    total_size_bytes: row
                        .try_get::<i64, _>("total_size_bytes")
                        .map(i64_to_u64)
                        .unwrap_or_default(),
                    heap_size_bytes: row
                        .try_get::<i64, _>("heap_size_bytes")
                        .map(i64_to_u64)
                        .unwrap_or_default(),
                    index_size_bytes: row
                        .try_get::<i64, _>("index_size_bytes")
                        .map(i64_to_u64)
                        .unwrap_or_default(),
                    live_rows: row
                        .try_get::<i64, _>("live_rows")
                        .map(i64_to_u64)
                        .unwrap_or_default(),
                    dead_rows: row
                        .try_get::<i64, _>("dead_rows")
                        .map(i64_to_u64)
                        .unwrap_or_default(),
                })
                .collect();
            database.table_count = database.tables.len();
        }
        Err(error) => {
            database.error = Some(format!("Table sizes unavailable: {error}"));
        }
    }

    database
}

fn env_path_or_project_default(env_name: &str, default_path: PathBuf) -> PathBuf {
    std::env::var_os(env_name)
        .filter(|value| !value.is_empty())
        .map(PathBuf::from)
        .map(resolve_process_relative_path)
        .unwrap_or(default_path)
}

fn env_path_or_temp_default(env_name: &str, default_path: PathBuf) -> PathBuf {
    std::env::var_os(env_name)
        .filter(|value| !value.is_empty())
        .map(PathBuf::from)
        .map(resolve_process_relative_path)
        .unwrap_or(default_path)
}

fn resolve_process_relative_path(path: PathBuf) -> PathBuf {
    if path.is_absolute() {
        return path;
    }
    std::env::current_dir()
        .map(|current| current.join(&path))
        .unwrap_or(path)
}

fn remember_error(stats: &mut DirectoryStats, path: &Path, error: std::io::Error) {
    remember_message(stats, format!("{}: {error}", path.display()));
}

fn remember_message(stats: &mut DirectoryStats, message: String) {
    if stats.error.is_none() {
        stats.error = Some(message);
    }
}

fn sanitize_key_part(value: &str) -> String {
    value
        .chars()
        .map(|ch| {
            if ch.is_ascii_alphanumeric() {
                ch.to_ascii_lowercase()
            } else {
                '_'
            }
        })
        .collect()
}

fn i64_to_u64(value: i64) -> u64 {
    u64::try_from(value).unwrap_or_default()
}

fn path_to_string(path: &Path) -> String {
    path.to_string_lossy().to_string()
}
