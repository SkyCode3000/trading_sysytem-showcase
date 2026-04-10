#[cfg(windows)]
use sysinfo::System;
#[cfg(windows)]
use windows_sys::Win32::System::Console::GetConsoleWindow;
#[cfg(windows)]
use windows_sys::Win32::UI::WindowsAndMessaging::{ShowWindow, SW_HIDE};

#[cfg(windows)]
const TERMINAL_PARENT_NAMES: &[&str] = &[
    "cmd.exe",
    "powershell.exe",
    "pwsh.exe",
    "powershell_ise.exe",
    "windowsterminal.exe",
    "wt.exe",
    "conhost.exe",
    "bash.exe",
    "wsl.exe",
    "mintty.exe",
    "conemu.exe",
    "conemu64.exe",
    "code.exe",
    "code - insiders.exe",
    "devenv.exe",
];

#[cfg(windows)]
pub fn maybe_hide_console_window() {
    let hwnd = unsafe { GetConsoleWindow() };
    if hwnd == std::ptr::null_mut() {
        return;
    }
    if hide_console_requested_explicitly() {
        unsafe {
            ShowWindow(hwnd, SW_HIDE);
        }
        return;
    }
    if console_should_stay_visible_for_terminal_parent() {
        return;
    }
    unsafe {
        ShowWindow(hwnd, SW_HIDE);
    }
}

#[cfg(not(windows))]
pub fn maybe_hide_console_window() {}

#[cfg(windows)]
fn hide_console_requested_explicitly() -> bool {
    matches!(
        std::env::var("PINE_HIDE_CONSOLE")
            .ok()
            .as_deref()
            .map(|value| value.trim().to_ascii_lowercase()),
        Some(value) if matches!(value.as_str(), "1" | "true" | "yes" | "on")
    )
}

#[cfg(windows)]
fn console_should_stay_visible_for_terminal_parent() -> bool {
    match std::env::var("PINE_HIDE_CONSOLE")
        .ok()
        .as_deref()
        .map(|value| value.trim().to_ascii_lowercase())
    {
        Some(value) if matches!(value.as_str(), "0" | "false" | "no" | "off") => return true,
        _ => {}
    }

    let Ok(current_pid) = sysinfo::get_current_pid() else {
        return false;
    };

    let system = System::new_all();
    let mut next_pid = system
        .process(current_pid)
        .and_then(|process| process.parent());
    for _ in 0..8 {
        let Some(pid) = next_pid else {
            break;
        };
        let Some(process) = system.process(pid) else {
            break;
        };
        let name = process.name().to_string_lossy().to_ascii_lowercase();
        if TERMINAL_PARENT_NAMES.iter().any(|item| name == *item) {
            return true;
        }
        if name.contains("terminal") || name.contains("console") {
            return true;
        }
        next_pid = process.parent();
    }

    false
}
