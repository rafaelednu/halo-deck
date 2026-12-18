use serde::Serialize;
use std::sync::Mutex;
use std::time::{Instant, SystemTime, UNIX_EPOCH};
use sysinfo::{Disks, Networks, System};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskMetric {
    pub name: String,
    pub mount_point: String,
    pub used_bytes: u64,
    pub total_bytes: u64,
    pub percent: f64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkInterfaceMetric {
    pub name: String,
    pub rx_bytes_per_sec: f64,
    pub tx_bytes_per_sec: f64,
    pub total_rx_bytes: u64,
    pub total_tx_bytes: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkSummaryMetric {
    pub rx_bytes_per_sec: f64,
    pub tx_bytes_per_sec: f64,
    pub total_rx_bytes: u64,
    pub total_tx_bytes: u64,
    pub interfaces: Vec<NetworkInterfaceMetric>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemMetrics {
    pub cpu_usage: f32,
    pub cpu_cores: Vec<f32>,
    pub memory_used_bytes: u64,
    pub memory_total_bytes: u64,
    pub memory_percent: f64,
    pub uptime_seconds: u64,
    pub hostname: String,
    pub disks: Vec<DiskMetric>,
    pub network: NetworkSummaryMetric,
    pub timestamp: u64,
}

pub struct MetricsState {
    system: Mutex<System>,
    disks: Mutex<Disks>,
    networks: Mutex<Networks>,
    last_net_sample: Mutex<Instant>,
}

impl MetricsState {
    pub fn new() -> Self {
        let mut system = System::new_all();
        system.refresh_cpu_usage();
        system.refresh_memory();
        let disks = Disks::new_with_refreshed_list();
        let networks = Networks::new_with_refreshed_list();
        Self {
            system: Mutex::new(system),
            disks: Mutex::new(disks),
            networks: Mutex::new(networks),
            last_net_sample: Mutex::new(Instant::now()),
        }
    }

    pub fn collect(&self) -> Result<SystemMetrics, String> {
        let (cpu_usage, cpu_cores, memory_used_bytes, memory_total_bytes) = {
            let mut sys = self
                .system
                .lock()
                .map_err(|_| "Failed to lock system metrics".to_string())?;
            sys.refresh_cpu_usage();
            sys.refresh_memory();
            let cpu_usage = sys.global_cpu_usage();
            let cpu_cores = sys.cpus().iter().map(|c| c.cpu_usage()).collect();
            let used = sys.used_memory();
            let total = sys.total_memory();
            (cpu_usage, cpu_cores, used, total)
        };

        let memory_percent = if memory_total_bytes > 0 {
            ((memory_used_bytes as f64 / memory_total_bytes as f64) * 1000.0).round() / 10.0
        } else {
            0.0
        };

        let disks = {
            let mut d = self
                .disks
                .lock()
                .map_err(|_| "Failed to lock disks".to_string())?;
            d.refresh(false);
            d.iter()
                .filter(|disk| disk.total_space() > 0)
                .map(|disk| {
                    let total = disk.total_space();
                    let avail = disk.available_space();
                    let used = total.saturating_sub(avail);
                    let pct = if total > 0 {
                        ((used as f64 / total as f64) * 1000.0).round() / 10.0
                    } else {
                        0.0
                    };
                    let name = disk.name().to_string_lossy().to_string();
                    let mount = disk.mount_point().to_string_lossy().to_string();
                    DiskMetric {
                        name: if name.is_empty() { mount.clone() } else { name },
                        mount_point: mount,
                        used_bytes: used,
                        total_bytes: total,
                        percent: pct,
                    }
                })
                .collect::<Vec<_>>()
        };

        let network = {
            let mut last = self
                .last_net_sample
                .lock()
                .map_err(|_| "Failed to lock network timer".to_string())?;
            let elapsed = last.elapsed().as_secs_f64().max(0.2);
            *last = Instant::now();

            let mut nets = self
                .networks
                .lock()
                .map_err(|_| "Failed to lock networks".to_string())?;
            nets.refresh(false);

            let mut rx_total_rate = 0.0;
            let mut tx_total_rate = 0.0;
            let mut total_rx_bytes = 0u64;
            let mut total_tx_bytes = 0u64;
            let mut interfaces = Vec::new();

            for (name, data) in nets.iter() {
                let rx_rate = data.received() as f64 / elapsed;
                let tx_rate = data.transmitted() as f64 / elapsed;
                let tot_rx = data.total_received();
                let tot_tx = data.total_transmitted();

                rx_total_rate += rx_rate;
                tx_total_rate += tx_rate;
                total_rx_bytes = total_rx_bytes.saturating_add(tot_rx);
                total_tx_bytes = total_tx_bytes.saturating_add(tot_tx);

                interfaces.push(NetworkInterfaceMetric {
                    name: name.clone(),
                    rx_bytes_per_sec: rx_rate,
                    tx_bytes_per_sec: tx_rate,
                    total_rx_bytes: tot_rx,
                    total_tx_bytes: tot_tx,
                });
            }

            NetworkSummaryMetric {
                rx_bytes_per_sec: rx_total_rate,
                tx_bytes_per_sec: tx_total_rate,
                total_rx_bytes,
                total_tx_bytes,
                interfaces,
            }
        };

        let timestamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);

        Ok(SystemMetrics {
            cpu_usage,
            cpu_cores,
            memory_used_bytes,
            memory_total_bytes,
            memory_percent,
            uptime_seconds: System::uptime(),
            hostname: System::host_name().unwrap_or_else(|| "Windows".to_string()),
            disks,
            network,
            timestamp,
        })
    }
}

#[tauri::command]
pub async fn system_metrics(state: tauri::State<'_, MetricsState>) -> Result<SystemMetrics, String> {
    state.collect()
}
