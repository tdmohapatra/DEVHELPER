//! NGINX detection, configuration validation, lifecycle control and log viewing.

use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NginxDetectResult {
    pub found: bool,
    pub binary_path: String,
    pub version: String,
    pub running: bool,
    pub pids: Vec<u32>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NginxCmdOutput {
    pub ok: bool,
    pub stdout: String,
    pub stderr: String,
}

fn find_nginx_binary(explicit: Option<&str>) -> Option<PathBuf> {
    if let Some(p) = explicit.map(str::trim).filter(|s| !s.is_empty()) {
        let pb = PathBuf::from(p);
        if pb.exists() {
            return Some(pb);
        }
    }
    if let Ok(out) = super::hidden_command("where").arg("nginx").output() {
        if out.status.success() {
            if let Some(first) = String::from_utf8_lossy(&out.stdout).lines().next() {
                let pb = PathBuf::from(first.trim());
                if pb.exists() {
                    return Some(pb);
                }
            }
        }
    }
    let candidates = [
        r"C:\nginx\nginx.exe",
        r"C:\tools\nginx\nginx.exe",
        r"C:\Program Files\nginx\nginx.exe",
        "/usr/sbin/nginx",
        "/usr/local/bin/nginx",
    ];
    for c in candidates {
        let pb = PathBuf::from(c);
        if pb.exists() {
            return Some(pb);
        }
    }
    None
}

fn running_nginx_pids() -> Vec<u32> {
    use sysinfo::System;
    let mut sys = System::new();
    sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true);
    sys.processes()
        .iter()
        .filter(|(_, p)| {
            let name = p.name().to_string_lossy().to_lowercase();
            name == "nginx.exe" || name == "nginx"
        })
        .map(|(pid, _)| pid.as_u32())
        .collect()
}

#[tauri::command]
pub fn nginx_detect(binary_path: Option<String>) -> NginxDetectResult {
    let found_path = find_nginx_binary(binary_path.as_deref());
    let pids = running_nginx_pids();
    let running = !pids.is_empty();
    let Some(bin) = found_path else {
        return NginxDetectResult {
            found: false,
            binary_path: String::new(),
            version: String::new(),
            running,
            pids,
        };
    };

    let version = super::hidden_command(&bin)
        .arg("-v")
        .output()
        .map(|o| {
            let s = String::from_utf8_lossy(&o.stderr).trim().to_string();
            if s.is_empty() {
                String::from_utf8_lossy(&o.stdout).trim().to_string()
            } else {
                s
            }
        })
        .unwrap_or_default();

    NginxDetectResult {
        found: true,
        binary_path: bin.to_string_lossy().to_string(),
        version,
        running,
        pids,
    }
}

#[tauri::command]
pub fn nginx_test_config(binary_path: Option<String>, config_content: String, conf_path: Option<String>) -> Result<NginxCmdOutput, String> {
    let bin = find_nginx_binary(binary_path.as_deref())
        .ok_or_else(|| "NGINX binary not found. Install NGINX (e.g. C:\\nginx\\nginx.exe) or specify its path.".to_string())?;

    let prefix_dir = bin.parent().unwrap_or_else(|| Path::new("."));
    let target_conf = if let Some(p) = conf_path.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        PathBuf::from(p)
    } else {
        let tmp = std::env::temp_dir().join("devhelper_nginx_test.conf");
        fs::write(&tmp, &config_content).map_err(|e| format!("Failed to write temp config: {e}"))?;
        tmp
    };

    let out = super::hidden_command(&bin)
        .current_dir(prefix_dir)
        .arg("-t")
        .arg("-c")
        .arg(&target_conf)
        .output()
        .map_err(|e| format!("Failed to run nginx -t: {e}"))?;

    Ok(NginxCmdOutput {
        ok: out.status.success(),
        stdout: String::from_utf8_lossy(&out.stdout).to_string(),
        stderr: String::from_utf8_lossy(&out.stderr).to_string(),
    })
}

#[tauri::command]
pub fn nginx_write_config(conf_path: String, config_content: String) -> Result<(), String> {
    let path = PathBuf::from(conf_path.trim());
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Cannot create config directory: {e}"))?;
    }
    fs::write(&path, config_content).map_err(|e| format!("Failed to write NGINX config: {e}"))
}

#[tauri::command]
pub fn nginx_control(binary_path: Option<String>, action: String, conf_path: Option<String>) -> Result<NginxCmdOutput, String> {
    let bin = find_nginx_binary(binary_path.as_deref())
        .ok_or_else(|| "NGINX binary not found.".to_string())?;
    let prefix_dir = bin.parent().unwrap_or_else(|| Path::new("."));

    match action.as_str() {
        "start" => {
            let mut cmd = super::hidden_command(&bin);
            cmd.current_dir(prefix_dir);
            if let Some(c) = conf_path.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
                cmd.arg("-c").arg(c);
            }
            cmd.spawn().map_err(|e| format!("Failed to start NGINX: {e}"))?;
            Ok(NginxCmdOutput {
                ok: true,
                stdout: "NGINX start signal issued.".into(),
                stderr: String::new(),
            })
        }
        "stop" | "reload" | "quit" => {
            let mut cmd = super::hidden_command(&bin);
            cmd.current_dir(prefix_dir).arg("-s").arg(&action);
            if let Some(c) = conf_path.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
                cmd.arg("-c").arg(c);
            }
            let out = cmd.output().map_err(|e| format!("Failed to run nginx -s {action}: {e}"))?;
            Ok(NginxCmdOutput {
                ok: out.status.success(),
                stdout: String::from_utf8_lossy(&out.stdout).to_string(),
                stderr: String::from_utf8_lossy(&out.stderr).to_string(),
            })
        }
        _ => Err(format!("Unsupported NGINX action: {action}")),
    }
}
