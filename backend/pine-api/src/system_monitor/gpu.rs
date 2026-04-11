use nvml_wrapper::{enum_wrappers::device::TemperatureSensor, Nvml};

use super::{SystemMonitorGpuInfo, SystemMonitorGpuSample};

pub(super) struct GpuMonitor {
    nvml: Nvml,
    devices: Vec<SystemMonitorGpuInfo>,
}

pub(super) struct GpuMonitorInit {
    pub(super) monitor: Option<GpuMonitor>,
    pub(super) backend: Option<String>,
    pub(super) status: String,
    pub(super) error: Option<String>,
    pub(super) gpus: Vec<SystemMonitorGpuInfo>,
}

pub(super) fn init_gpu_monitor() -> GpuMonitorInit {
    match Nvml::init() {
        Ok(nvml) => init_nvml_monitor(nvml),
        Err(error) => GpuMonitorInit {
            monitor: None,
            backend: Some("nvml".to_string()),
            status: "unavailable".to_string(),
            error: Some(error.to_string()),
            gpus: Vec::new(),
        },
    }
}

fn init_nvml_monitor(nvml: Nvml) -> GpuMonitorInit {
    let device_count = match nvml.device_count() {
        Ok(count) => count,
        Err(error) => {
            return GpuMonitorInit {
                monitor: None,
                backend: Some("nvml".to_string()),
                status: "unavailable".to_string(),
                error: Some(error.to_string()),
                gpus: Vec::new(),
            };
        }
    };

    let devices = collect_gpu_infos(&nvml, device_count);
    let status = if devices.is_empty() {
        "no_devices".to_string()
    } else {
        "available".to_string()
    };

    GpuMonitorInit {
        monitor: Some(GpuMonitor {
            nvml,
            devices: devices.clone(),
        }),
        backend: Some("nvml".to_string()),
        status,
        error: None,
        gpus: devices,
    }
}

fn collect_gpu_infos(nvml: &Nvml, device_count: u32) -> Vec<SystemMonitorGpuInfo> {
    let mut devices = Vec::new();
    for index in 0..device_count {
        let Ok(device) = nvml.device_by_index(index) else {
            continue;
        };
        let name = device.name().unwrap_or_else(|_| format!("GPU {index}"));
        let uuid = device.uuid().ok().map(|value| value.to_string());
        let memory_total_bytes = device.memory_info().ok().map(|info| info.total);
        let power_limit_watts = device
            .enforced_power_limit()
            .ok()
            .map(|value| value as f32 / 1000.0);
        devices.push(SystemMonitorGpuInfo {
            id: index,
            name,
            uuid,
            memory_total_bytes,
            power_limit_watts,
        });
    }
    devices
}

pub(super) fn build_gpu_samples(gpu_monitor: &GpuMonitor) -> Vec<SystemMonitorGpuSample> {
    gpu_monitor
        .devices
        .iter()
        .map(|info| {
            let device = gpu_monitor.nvml.device_by_index(info.id).ok();
            let utilization_percent = device
                .as_ref()
                .and_then(|device| device.utilization_rates().ok())
                .map(|value| value.gpu as f32);
            let memory_info = device.as_ref().and_then(|device| device.memory_info().ok());
            let memory_used_bytes = memory_info.as_ref().map(|value| value.used);
            let memory_total_bytes = memory_info.as_ref().map(|value| value.total);
            let memory_utilization_percent = match (memory_used_bytes, memory_total_bytes) {
                (Some(used), Some(total)) if total > 0 => {
                    Some((used as f64 / total as f64 * 100.0) as f32)
                }
                _ => None,
            };
            let temperature_c = device
                .as_ref()
                .and_then(|device| device.temperature(TemperatureSensor::Gpu).ok());
            let power_watts = device
                .as_ref()
                .and_then(|device| device.power_usage().ok())
                .map(|value| value as f32 / 1000.0);
            let power_limit_watts = device
                .as_ref()
                .and_then(|device| device.enforced_power_limit().ok())
                .map(|value| value as f32 / 1000.0)
                .or(info.power_limit_watts);
            let fan_speed_percent = device.as_ref().and_then(|device| device.fan_speed(0).ok());

            SystemMonitorGpuSample {
                id: info.id,
                utilization_percent,
                memory_utilization_percent,
                memory_used_bytes,
                memory_total_bytes,
                temperature_c,
                power_watts,
                power_limit_watts,
                fan_speed_percent,
            }
        })
        .collect()
}
