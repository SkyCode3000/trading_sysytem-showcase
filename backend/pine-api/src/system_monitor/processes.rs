use std::collections::HashSet;
use std::ffi::OsString;
use std::path::{Path, PathBuf};

use sysinfo::{
    get_current_pid, Pid, Process, ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind,
};

use crate::paths::{repo_root_dir, server_runtime_root_dir};

use super::{SystemMonitorProjectProcess, SystemMonitorProjectTotals};

pub(super) const PROCESS_REFRESH_EVERY_SAMPLES: u64 = 4;

pub(super) fn process_refresh_kind() -> ProcessRefreshKind {
    ProcessRefreshKind::nothing()
        .with_cpu()
        .with_memory()
        .with_disk_usage()
        .with_cmd(UpdateKind::OnlyIfNotSet)
        .with_exe(UpdateKind::OnlyIfNotSet)
        .with_cwd(UpdateKind::OnlyIfNotSet)
}

pub(super) fn refresh_processes(system: &mut System) {
    system.refresh_processes_specifics(ProcessesToUpdate::All, true, process_refresh_kind());
}

pub(super) fn build_project_processes(
    system: &System,
    logical_core_count: usize,
) -> (Vec<SystemMonitorProjectProcess>, SystemMonitorProjectTotals) {
    let roots = project_roots();
    let current_pid = get_current_pid().ok();
    let mut processes = system
        .processes()
        .iter()
        .filter_map(|(pid, process)| {
            let role = classify_process(*pid, process, current_pid, system, &roots)?;
            Some(process_sample(*pid, process, role))
        })
        .collect::<Vec<_>>();

    processes.sort_by(|left, right| {
        right
            .memory_bytes
            .cmp(&left.memory_bytes)
            .then_with(|| {
                right
                    .cpu_usage_percent
                    .partial_cmp(&left.cpu_usage_percent)
                    .unwrap_or(std::cmp::Ordering::Equal)
            })
            .then_with(|| left.pid.cmp(&right.pid))
    });

    let totals = project_totals(&processes, logical_core_count);
    (processes, totals)
}

fn project_roots() -> Vec<String> {
    let mut roots = Vec::new();
    push_path_root(&mut roots, std::env::current_dir().ok());
    push_path_root(&mut roots, repo_root_dir());
    push_path_root(&mut roots, Some(server_runtime_root_dir()));
    push_path_root(
        &mut roots,
        std::env::current_exe()
            .ok()
            .and_then(|path| path.parent().map(Path::to_path_buf)),
    );
    roots
}

fn push_path_root(roots: &mut Vec<String>, path: Option<PathBuf>) {
    let Some(path) = path else {
        return;
    };
    let normalized = normalize_path(&path);
    if normalized.is_empty() || roots.iter().any(|root| root == &normalized) {
        return;
    }
    roots.push(normalized);
}

fn classify_process(
    pid: Pid,
    process: &Process,
    current_pid: Option<Pid>,
    system: &System,
    roots: &[String],
) -> Option<String> {
    let command = command_text(process);
    let command_lower = command.to_ascii_lowercase();
    let name_lower = process.name().to_string_lossy().to_ascii_lowercase();
    let exe_related = process
        .exe()
        .map(|path| path_is_project_related(path, roots))
        .unwrap_or(false);
    let cwd_related = process
        .cwd()
        .map(|path| path_is_project_related(path, roots))
        .unwrap_or(false);
    let cmd_related = roots.iter().any(|root| command_lower.contains(root));
    let descendant = current_pid
        .map(|current| is_descendant_of(pid, current, system))
        .unwrap_or(false);

    if current_pid == Some(pid) {
        return Some("api".to_string());
    }
    if command_lower.contains("--compile-worker") {
        return Some("compile_worker".to_string());
    }
    if command_lower.contains("--backtest-worker") {
        return Some("backtest_worker".to_string());
    }
    if command_lower.contains("--optimizer-worker") {
        return Some("optimizer_worker".to_string());
    }
    if command_lower.contains("--realtime-worker") {
        return Some("realtime_worker".to_string());
    }
    if command_lower.contains("--bot-worker") {
        return Some("bot_worker".to_string());
    }
    if command_lower.contains("render_chart_worker.mjs") {
        return Some("chart_render_worker".to_string());
    }
    if command_lower.contains("render_chart.mjs") {
        return Some("chart_render".to_string());
    }
    if command_lower.contains("direct-run-worker.mjs") {
        return Some("tradingview_runner_worker".to_string());
    }
    if command_lower.contains("direct-run.mjs") {
        return Some("tradingview_runner".to_string());
    }
    if command_lower.contains("whisper_sidecar.py") {
        return Some("speech_sidecar".to_string());
    }
    if command_lower.contains("pine-tv-collector") || name_lower.contains("pine-tv-collector") {
        return Some("tradingview_collector".to_string());
    }
    if command_lower.contains("vite")
        || command_lower.contains("pnpm")
        || command_lower.contains("npm")
    {
        if cwd_related || cmd_related {
            return Some("frontend_tooling".to_string());
        }
    }
    if descendant {
        return Some("child_process".to_string());
    }
    if exe_related || cwd_related || cmd_related {
        return Some("project_process".to_string());
    }
    None
}

fn is_descendant_of(pid: Pid, ancestor: Pid, system: &System) -> bool {
    let mut visited = HashSet::new();
    let mut current = Some(pid);
    while let Some(candidate) = current {
        if !visited.insert(candidate.as_u32()) {
            return false;
        }
        let Some(process) = system.process(candidate) else {
            return false;
        };
        let Some(parent) = process.parent() else {
            return false;
        };
        if parent == ancestor {
            return true;
        }
        current = Some(parent);
    }
    false
}

fn process_sample(pid: Pid, process: &Process, role: String) -> SystemMonitorProjectProcess {
    let disk = process.disk_usage();
    SystemMonitorProjectProcess {
        pid: pid.as_u32(),
        parent_pid: process.parent().map(Pid::as_u32),
        role,
        name: process.name().to_string_lossy().to_string(),
        executable: process.exe().map(path_to_string),
        cwd: process.cwd().map(path_to_string),
        command: process.cmd().iter().map(sanitize_command_arg).collect(),
        cpu_usage_percent: process.cpu_usage(),
        memory_bytes: process.memory(),
        virtual_memory_bytes: process.virtual_memory(),
        disk_read_bytes: disk.read_bytes,
        disk_written_bytes: disk.written_bytes,
        total_disk_read_bytes: disk.total_read_bytes,
        total_disk_written_bytes: disk.total_written_bytes,
        start_time_secs: process.start_time(),
        run_time_secs: process.run_time(),
        status: format!("{:?}", process.status()),
    }
}

fn project_totals(
    processes: &[SystemMonitorProjectProcess],
    logical_core_count: usize,
) -> SystemMonitorProjectTotals {
    let cpu_usage_percent = processes
        .iter()
        .map(|process| process.cpu_usage_percent)
        .sum::<f32>();
    let normalized_cpu_usage_percent = if logical_core_count == 0 {
        cpu_usage_percent
    } else {
        cpu_usage_percent / logical_core_count as f32
    };

    SystemMonitorProjectTotals {
        process_count: processes.len(),
        cpu_usage_percent,
        normalized_cpu_usage_percent,
        memory_bytes: processes.iter().map(|process| process.memory_bytes).sum(),
        virtual_memory_bytes: processes
            .iter()
            .map(|process| process.virtual_memory_bytes)
            .sum(),
        disk_read_bytes: processes
            .iter()
            .map(|process| process.disk_read_bytes)
            .sum(),
        disk_written_bytes: processes
            .iter()
            .map(|process| process.disk_written_bytes)
            .sum(),
        total_disk_read_bytes: processes
            .iter()
            .map(|process| process.total_disk_read_bytes)
            .sum(),
        total_disk_written_bytes: processes
            .iter()
            .map(|process| process.total_disk_written_bytes)
            .sum(),
    }
}

fn path_is_project_related(path: &Path, roots: &[String]) -> bool {
    let normalized = normalize_path(path);
    roots.iter().any(|root| normalized.starts_with(root))
}

fn normalize_path(path: &Path) -> String {
    path.to_string_lossy()
        .replace('\\', "/")
        .trim_end_matches('/')
        .to_ascii_lowercase()
}

fn command_text(process: &Process) -> String {
    process
        .cmd()
        .iter()
        .map(|item| item.to_string_lossy())
        .collect::<Vec<_>>()
        .join(" ")
        .replace('\\', "/")
}

fn path_to_string(path: &Path) -> String {
    path.to_string_lossy().to_string()
}

fn sanitize_command_arg(arg: &OsString) -> String {
    let value = arg.to_string_lossy().to_string();
    let lower = value.to_ascii_lowercase();
    let sensitive = [
        "password", "passwd", "secret", "token", "api_key", "apikey", "key",
    ];
    if sensitive.iter().any(|marker| lower.contains(marker)) {
        if let Some((name, _)) = value.split_once('=') {
            return format!("{name}=<redacted>");
        }
        if value.starts_with("--") {
            return format!("{value}=<redacted>");
        }
    }
    value
}
