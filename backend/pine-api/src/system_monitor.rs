use std::collections::VecDeque;
use std::sync::{
    atomic::{AtomicUsize, Ordering},
    Arc,
};
use std::time::Duration;

use serde::Serialize;
use sysinfo::{CpuRefreshKind, MemoryRefreshKind, RefreshKind, System};
use tokio::sync::{broadcast, Notify, RwLock};

mod gpu;
mod info;
mod processes;
mod sampler;

use gpu::init_gpu_monitor;
use info::build_info;
use processes::{build_project_processes, refresh_processes};
use sampler::spawn_sampler;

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
pub struct SystemMonitorProjectProcess {
    pub pid: u32,
    pub parent_pid: Option<u32>,
    pub role: String,
    pub name: String,
    pub executable: Option<String>,
    pub cwd: Option<String>,
    pub command: Vec<String>,
    pub cpu_usage_percent: f32,
    pub memory_bytes: u64,
    pub virtual_memory_bytes: u64,
    pub disk_read_bytes: u64,
    pub disk_written_bytes: u64,
    pub total_disk_read_bytes: u64,
    pub total_disk_written_bytes: u64,
    pub start_time_secs: u64,
    pub run_time_secs: u64,
    pub status: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct SystemMonitorProjectTotals {
    pub process_count: usize,
    pub cpu_usage_percent: f32,
    pub normalized_cpu_usage_percent: f32,
    pub memory_bytes: u64,
    pub virtual_memory_bytes: u64,
    pub disk_read_bytes: u64,
    pub disk_written_bytes: u64,
    pub total_disk_read_bytes: u64,
    pub total_disk_written_bytes: u64,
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
    pub project_processes: Vec<SystemMonitorProjectProcess>,
    pub project_totals: SystemMonitorProjectTotals,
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

    pub async fn project_process_snapshot(
        &self,
    ) -> (Vec<SystemMonitorProjectProcess>, SystemMonitorProjectTotals) {
        tokio::task::spawn_blocking(|| {
            let mut system = System::new_with_specifics(
                RefreshKind::nothing()
                    .with_cpu(CpuRefreshKind::everything())
                    .with_memory(MemoryRefreshKind::everything()),
            );
            refresh_processes(&mut system);
            std::thread::sleep(Duration::from_millis(220));
            refresh_processes(&mut system);
            build_project_processes(&system, system.cpus().len())
        })
        .await
        .unwrap_or_else(|_| (Vec::new(), empty_project_totals()))
    }
}

fn empty_project_totals() -> SystemMonitorProjectTotals {
    SystemMonitorProjectTotals {
        process_count: 0,
        cpu_usage_percent: 0.0,
        normalized_cpu_usage_percent: 0.0,
        memory_bytes: 0,
        virtual_memory_bytes: 0,
        disk_read_bytes: 0,
        disk_written_bytes: 0,
        total_disk_read_bytes: 0,
        total_disk_written_bytes: 0,
    }
}
