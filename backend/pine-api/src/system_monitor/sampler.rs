use std::sync::{atomic::Ordering, Arc};
use std::time::Duration;

use chrono::Utc;
use sysinfo::System;

use super::gpu::{build_gpu_samples, GpuMonitor};
use super::processes::{build_project_processes, refresh_processes, PROCESS_REFRESH_EVERY_SAMPLES};
use super::{SystemMonitorCpuCore, SystemMonitorInner, SystemMonitorSample};

pub(super) fn spawn_sampler(
    inner: Arc<SystemMonitorInner>,
    mut system: System,
    gpu_monitor: Option<GpuMonitor>,
) {
    tokio::spawn(async move {
        let mut sample_index = 0_u64;
        refresh_processes(&mut system);
        tokio::time::sleep(Duration::from_millis(inner.interval_ms)).await;
        loop {
            if inner.subscribers.load(Ordering::Relaxed) == 0 {
                wait_for_subscriber(&inner).await;
                continue;
            }

            system.refresh_cpu_usage();
            system.refresh_memory();
            sample_index = sample_index.wrapping_add(1);
            if sample_index == 1 || sample_index % PROCESS_REFRESH_EVERY_SAMPLES == 0 {
                refresh_processes(&mut system);
            }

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
            wait_for_next_sample(&inner).await;
        }
    });
}

async fn wait_for_subscriber(inner: &SystemMonitorInner) {
    tokio::select! {
        _ = inner.wake.notified() => {}
        _ = tokio::time::sleep(Duration::from_secs(5)) => {}
    }
}

async fn wait_for_next_sample(inner: &SystemMonitorInner) {
    tokio::select! {
        _ = inner.wake.notified() => {}
        _ = tokio::time::sleep(Duration::from_millis(inner.interval_ms)) => {}
    }
}

fn build_sample(system: &System, gpu_monitor: Option<&GpuMonitor>) -> SystemMonitorSample {
    let total_memory = system.total_memory();
    let used_memory = system.used_memory();
    let available_memory = system.available_memory();
    let cpu_usage_percent = system.global_cpu_usage();
    let logical_core_count = system.cpus().len();
    let (project_processes, project_totals) = build_project_processes(system, logical_core_count);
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
        project_processes,
        project_totals,
    }
}
