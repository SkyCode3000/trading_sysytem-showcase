use sysinfo::System;

use super::{gpu::GpuMonitorInit, SystemMonitorInfo};

pub(super) fn build_info(system: &System, gpu_init: &GpuMonitorInit) -> SystemMonitorInfo {
    let cpu_brand = system
        .cpus()
        .first()
        .map(|cpu| cpu.brand().trim().to_string())
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| "Unknown CPU".to_string());
    let cpu_frequency_mhz = system
        .cpus()
        .first()
        .map(|cpu| cpu.frequency())
        .filter(|value| *value > 0);

    SystemMonitorInfo {
        platform: System::name().unwrap_or_else(|| std::env::consts::OS.to_string()),
        os_version: System::long_os_version(),
        kernel_version: System::kernel_version(),
        host_name: System::host_name(),
        architecture: std::env::consts::ARCH.to_string(),
        cpu_brand,
        cpu_frequency_mhz,
        logical_core_count: system.cpus().len(),
        physical_core_count: system.physical_core_count(),
        total_memory_bytes: system.total_memory(),
        gpu_backend: gpu_init.backend.clone(),
        gpu_status: gpu_init.status.clone(),
        gpu_error: gpu_init.error.clone(),
        gpus: gpu_init.gpus.clone(),
    }
}
