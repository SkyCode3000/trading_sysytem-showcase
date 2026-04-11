use super::*;
use sysinfo::{Pid, Signal, System};

pub(super) fn loopback_host(value: &str) -> String {
    match value.trim() {
        "" | "0.0.0.0" | "::" | "[::]" => "127.0.0.1".to_string(),
        other => other.to_string(),
    }
}

pub(super) fn is_pid_running(pid: u32) -> bool {
    let system = System::new_all();
    system.process(Pid::from_u32(pid)).is_some()
}

pub(super) fn kill_pid(pid: u32) -> anyhow::Result<()> {
    let system = System::new_all();
    let process = system
        .process(Pid::from_u32(pid))
        .ok_or_else(|| anyhow!("Collector process {} is no longer running", pid))?;

    if process.kill_with(Signal::Kill).unwrap_or(false) || process.kill() {
        return Ok(());
    }

    Err(anyhow!("OS refused to terminate collector process {}", pid))
}

#[cfg(windows)]
pub(super) fn apply_no_window(command: &mut Command) {
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    command.creation_flags(CREATE_NO_WINDOW);
}

#[cfg(not(windows))]
pub(super) fn apply_no_window(_command: &mut Command) {}
