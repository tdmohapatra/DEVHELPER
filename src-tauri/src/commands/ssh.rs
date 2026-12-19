use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::process::{Child, Stdio};
use std::sync::{Arc, Mutex};

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct SshTunnelSpec {
    pub id: String,
    pub kind: String, // "local" (-L) | "remote" (-R) | "dynamic" (-D)
    pub bind_port: u16,
    pub target_host: String,
    pub target_port: u16,
    pub ssh_host: String,
    pub ssh_port: u16,
    pub username: String,
    pub key_path: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
pub struct ActiveTunnelInfo {
    pub spec: SshTunnelSpec,
    pub pid: u32,
}

#[derive(Default)]
pub struct SshTunnelRegistry {
    pub children: Arc<Mutex<HashMap<String, (SshTunnelSpec, Child)>>>,
}

fn validate_safe_ident(val: &str, label: &str) -> Result<(), String> {
    if val.trim().is_empty() {
        return Err(format!("{label} cannot be empty"));
    }
    if val.chars().any(|c| matches!(c, '&' | '|' | ';' | '$' | '`' | '>' | '<' | '\n' | '\r')) {
        return Err(format!("{label} contains disallowed characters"));
    }
    Ok(())
}

fn build_base_args(
    host: &str,
    port: u16,
    username: &str,
    key_path: Option<&str>,
) -> Result<Vec<String>, String> {
    validate_safe_ident(host, "SSH host")?;
    validate_safe_ident(username, "Username")?;
    let mut args = vec![
        "-p".to_string(),
        port.to_string(),
        "-o".to_string(),
        "BatchMode=yes".to_string(),
        "-o".to_string(),
        "ConnectTimeout=8".to_string(),
        "-o".to_string(),
        "StrictHostKeyChecking=accept-new".to_string(),
    ];
    if let Some(k) = key_path {
        if !k.trim().is_empty() {
            validate_safe_ident(k, "Key path")?;
            args.push("-i".to_string());
            args.push(k.trim().to_string());
        }
    }
    Ok(args)
}

#[tauri::command]
pub fn ssh_test_connection(
    host: String,
    port: u16,
    username: String,
    key_path: Option<String>,
) -> Result<String, String> {
    let mut args = build_base_args(&host, port, &username, key_path.as_deref())?;
    args.push(format!("{username}@{host}"));
    args.push("echo DEVHELPER_SSH_OK && uname -a".into());

    let out = super::hidden_command("ssh")
        .args(&args)
        .output()
        .map_err(|e| format!("Failed to invoke OpenSSH `ssh`: {e}"))?;
    if out.status.success() {
        Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
    } else {
        Err(String::from_utf8_lossy(&out.stderr).trim().to_string())
    }
}

#[tauri::command]
pub fn ssh_run_command(
    host: String,
    port: u16,
    username: String,
    key_path: Option<String>,
    remote_cmd: String,
) -> Result<String, String> {
    if remote_cmd.trim().is_empty() {
        return Err("Remote command cannot be empty".into());
    }
    let mut args = build_base_args(&host, port, &username, key_path.as_deref())?;
    args.push(format!("{username}@{host}"));
    args.push(remote_cmd);

    let out = super::hidden_command("ssh")
        .args(&args)
        .output()
        .map_err(|e| format!("SSH failed: {e}"))?;
    let stdout = String::from_utf8_lossy(&out.stdout);
    let stderr = String::from_utf8_lossy(&out.stderr);
    if out.status.success() {
        Ok(stdout.to_string())
    } else {
        Err(format!("{stderr}\n{stdout}").trim().to_string())
    }
}

#[tauri::command]
pub fn ssh_start_tunnel(
    spec: SshTunnelSpec,
    registry: tauri::State<'_, SshTunnelRegistry>,
) -> Result<ActiveTunnelInfo, String> {
    let mut args = build_base_args(&spec.ssh_host, spec.ssh_port, &spec.username, spec.key_path.as_deref())?;
    args.push("-N".into());
    match spec.kind.as_str() {
        "local" => {
            validate_safe_ident(&spec.target_host, "Target host")?;
            args.push("-L".into());
            args.push(format!("{}:{}:{}", spec.bind_port, spec.target_host, spec.target_port));
        }
        "remote" => {
            validate_safe_ident(&spec.target_host, "Target host")?;
            args.push("-R".into());
            args.push(format!("{}:{}:{}", spec.bind_port, spec.target_host, spec.target_port));
        }
        "dynamic" => {
            args.push("-D".into());
            args.push(spec.bind_port.to_string());
        }
        other => return Err(format!("Unsupported tunnel type: {other}")),
    }
    args.push(format!("{}@{}", spec.username, spec.ssh_host));

    let child = super::hidden_command("ssh")
        .args(&args)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Failed to start SSH tunnel: {e}"))?;
    let pid = child.id();

    let mut g = registry.children.lock().map_err(|_| "Tunnel lock error")?;
    if let Some((_, mut prev)) = g.remove(&spec.id) {
        let _ = prev.kill();
    }
    let out = ActiveTunnelInfo { spec: spec.clone(), pid };
    g.insert(spec.id.clone(), (spec, child));
    Ok(out)
}

#[tauri::command]
pub fn ssh_stop_tunnel(id: String, registry: tauri::State<'_, SshTunnelRegistry>) -> Result<(), String> {
    let mut g = registry.children.lock().map_err(|_| "Tunnel lock error")?;
    if let Some((_, mut child)) = g.remove(&id) {
        let _ = child.kill();
        let _ = child.wait();
    }
    Ok(())
}

#[tauri::command]
pub fn ssh_list_tunnels(registry: tauri::State<'_, SshTunnelRegistry>) -> Result<Vec<ActiveTunnelInfo>, String> {
    let mut g = registry.children.lock().map_err(|_| "Tunnel lock error")?;
    let mut active = Vec::new();
    let mut dead = Vec::new();
    for (k, (spec, child)) in g.iter_mut() {
        match child.try_wait() {
            Ok(None) => active.push(ActiveTunnelInfo { spec: spec.clone(), pid: child.id() }),
            _ => dead.push(k.clone()),
        }
    }
    for k in dead {
        g.remove(&k);
    }
    Ok(active)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_shell_metacharacters() {
        assert!(validate_safe_ident("prod.example.com", "host").is_ok());
        assert!(validate_safe_ident("host; rm -rf /", "host").is_err());
    }
}
