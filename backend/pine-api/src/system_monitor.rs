use std::collections::VecDeque;
use std::sync::{
    atomic::{AtomicUsize, Ordering},
    Arc,
};
use std::time::Duration;

use chrono::Utc;
use nvml_wrapper::{enum_wrappers::device::TemperatureSensor, Nvml};
use serde::Serialize;
use sysinfo::{CpuRefreshKind, MemoryRefreshKind, RefreshKind, System};
use tokio::sync::{broadcast, Notify, RwLock};

const DEFAULT_INTERVAL_MS: u64 = 250;
const DEFAULT_MAX_POINTS: usize = 240;

#[derive(Debug, Clone, Serialize)]
pub struct SystemMonitorCpuCore {
    pub id: usize,
    pub usage_percent: f32,
}

#[derive(Debug, Clone, Serialize)]
pub struct SystemMonitorGpuInfo {
    pub id: u32,
    pub name: String,
    pub uuid: Option<String>,
    pub memory_total_bytes: Option<u64>,
    pub power_limit_watts: Option<f32>,
}

#[derive(Debug, Clone, Serialize)]
pub struct SystemMonitorGpuSample {
    pub id: u32,
    pub utilization_percent: Option<f32>,
    pub memory_utilization_percent: Option<f32>,
    pub memory_used_bytes: Option<u64>,
    pub memory_total_bytes: Option<u64>,
    pub temperature_c: Option<u32>,
    pub power_watts: Option<f32>,
    pub power_limit_watts: Option<f32>,
    pub fan_speed_percent: Option<u32>,
}

#[derive(Debug, Clone, Serialize)]
pub struct SystemMonitorSample {
    pub timestamp: i64,
    pub uptime_secs: u64,
    pub cpu_usage_percent: f32,
    pub memory_used_bytes: u64,
    pub memory_total_bytes: u64,
    pub memory_available_bytes: u64,
    pub memory_usage_percent: f32,
    pub per_core: Vec<SystemMonitorCpuCore>,
    pub gpus: Vec<SystemMonitorGpuSample>,
}

#[derive(Debug, Clone, Serialize)]
pub struct SystemMonitorInfo {
    pub platform: String,
    pub os_version: Option<String>,
    pub kernel_version: Option<String>,
    pub host_name: Option<String>,
    pub architecture: String,
    pub cpu_brand: String,
    pub cpu_frequency_mhz: Option<u64>,
    pub logical_core_count: usize,
    pub physical_core_count: Option<usize>,
    pub total_memory_bytes: u64,
    pub gpu_backend: Option<String>,
    pub gpu_status: String,
    pub gpu_error: Option<String>,
    pub gpus: Vec<SystemMonitorGpuInfo>,
}

#[derive(Debug, Clone, Serialize)]
pub struct SystemMonitorSnapshot {
    pub info: SystemMonitorInfo,
    pub latest: Option<SystemMonitorSample>,
    pub history: Vec<SystemMonitorSample>,
    pub interval_ms: u64,
    pub max_points: usize,
}

#[derive(Clone)]
pub struct SystemMonitorService {
    inner: Arc<SystemMonitorInner>,
}

struct SystemMonitorInner {
    sender: broadcast::Sender<SystemMonitorSample>,
    latest: RwLock<Option<SystemMonitorSample>>,
    history: RwLock<VecDeque<SystemMonitorSample>>,
    info: SystemMonitorInfo,
    interval_ms: u64,
    max_points: usize,
    subscribers: AtomicUsize,
    wake: Notify,
}

struct GpuMonitor {
    nvml: Nvml,
    devices: Vec<SystemMonitorGpuInfo>,
}

struct GpuMonitorInit {
    monitor: Option<GpuMonitor>,
    backend: Option<String>,
    status: String,
    error: Option<String>,
    gpus: Vec<SystemMonitorGpuInfo>,
}

impl SystemMonitorService {
    pub fn new(interval_ms: Option<u64>, max_points: Option<usize>) -> Self {
        let interval_ms = interval_ms.unwrap_or(DEFAULT_INTERVAL_MS).max(200);
        let max_points = max_points.unwrap_or(DEFAULT_MAX_POINTS).max(60);
        let (sender, _rx) = broadcast::channel(512);

        let mut system = System::new_with_specifics(
            RefreshKind::nothing()
                .with_cpu(CpuRefreshKind::everything())
                .with_memory(MemoryRefreshKind::everything()),
        );
        system.refresh_cpu_usage();
        system.refresh_memory();

        let gpu_init = init_gpu_monitor();
        let info = build_info(&system, &gpu_init);
        let inner = Arc::new(SystemMonitorInner {
            sender,
            latest: RwLock::new(None),
            history: RwLock::new(VecDeque::with_capacity(max_points)),
            info,
            interval_ms,
            max_points,
            subscribers: AtomicUsize::new(0),
            wake: Notify::new(),
        });

        spawn_sampler(inner.clone(), system, gpu_init.monitor);
        Self { inner }
    }

    pub fn subscribe(&self) -> broadcast::Receiver<SystemMonitorSample> {
        self.inner.sender.subscribe()
    }

    pub fn register_subscriber(&self) {
        let previous = self.inner.subscribers.fetch_add(1, Ordering::SeqCst);
        if previous == 0 {
            self.inner.wake.notify_waiters();
        }
    }

    pub fn unregister_subscriber(&self) {
        let previous = self
            .inner
            .subscribers
            .fetch_update(Ordering::SeqCst, Ordering::SeqCst, |count| {
                Some(count.saturating_sub(1))
            })
            .unwrap_or(0);
        if previous <= 1 {
            self.inner.wake.notify_waiters();
        }
    }

    pub async fn snapshot(&self) -> SystemMonitorSnapshot {
        let latest = self.inner.latest.read().await.clone();
        let history = self.inner.history.read().await.iter().cloned().collect();
        SystemMonitorSnapshot {
            info: self.inner.info.clone(),
            latest,
            history,
            interval_ms: self.inner.interval_ms,
            max_points: self.inner.max_points,
        }
    }
}

fn spawn_sampler(
    inner: Arc<SystemMonitorInner>,
    mut system: System,
    gpu_monitor: Option<GpuMonitor>,
) {
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_millis(inner.interval_ms)).await;
        loop {
            if inner.subscribers.load(Ordering::Relaxed) == 0 {
                tokio::select! {
                    _ = inner.wake.notified() => {}
                    _ = tokio::time::sleep(Duration::from_secs(5)) => {}
                }
                continue;
            }

            system.refresh_cpu_usage();
            system.refresh_memory();

            let sample = build_sample(&system, gpu_monitor.as_ref());
            {
                let mut latest = inner.latest.write().await;
                *latest = Some(sample.clone());
            }
            {
                let mut history = inner.history.write().await;
                history.push_back(sample.clone());
                while history.len() > inner.max_points {
                    history.pop_front();
                }
            }

            let _ = inner.sender.send(sample);

            tokio::select! {
                _ = inner.wake.notified() => {}
                _ = tokio::time::sleep(Duration::from_millis(inner.interval_ms)) => {}
            }
        }
    });
}

fn build_info(system: &System, gpu_init: &GpuMonitorInit) -> SystemMonitorInfo {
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

fn build_sample(system: &System, gpu_monitor: Option<&GpuMonitor>) -> SystemMonitorSample {
    let total_memory = system.total_memory();
    let used_memory = system.used_memory();
    let available_memory = system.available_memory();
    let cpu_usage_percent = system.global_cpu_usage();
    let memory_usage_percent = if total_memory == 0 {
        0.0
    } else {
        ((used_memory as f64 / total_memory as f64) * 100.0) as f32
    };

    SystemMonitorSample {
        timestamp: Utc::now().timestamp_millis(),
        uptime_secs: System::uptime(),
        cpu_usage_percent,
        memory_used_bytes: used_memory,
        memory_total_bytes: total_memory,
        memory_available_bytes: available_memory,
        memory_usage_percent,
        per_core: system
            .cpus()
            .iter()
            .enumerate()
            .map(|(id, cpu)| SystemMonitorCpuCore {
                id,
                usage_percent: cpu.cpu_usage(),
            })
            .collect(),
        gpus: gpu_monitor.map(build_gpu_samples).unwrap_or_default(),
    }
}

fn init_gpu_monitor() -> GpuMonitorInit {
    match Nvml::init() {
        Ok(nvml) => {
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
        Err(error) => GpuMonitorInit {
            monitor: None,
            backend: Some("nvml".to_string()),
            status: "unavailable".to_string(),
            error: Some(error.to_string()),
            gpus: Vec::new(),
        },
    }
}

fn build_gpu_samples(gpu_monitor: &GpuMonitor) -> Vec<SystemMonitorGpuSample> {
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
