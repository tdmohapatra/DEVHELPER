use serde::Serialize;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::{Duration, Instant};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalInfo {
    pub cwd: String,
    pub os: String,
    pub shells: Vec<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalOutput {
    pub stdout: String,
    pub stderr: String,
    pub exit_code: i32,
    pub cwd: String,
    pub elapsed_ms: u64,
    pub timed_out: bool,
}

fn has_binary(bin: &str, arg: &str) -> bool {
    super::hidden_command(bin)
        .arg(arg)
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .map(|s| s.success())
        .unwrap_or(false)
}

#[tauri::command]
pub fn terminal_info() -> TerminalInfo {
    let cwd = std::env::current_dir()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_else(|_| "C:\\".to_string());

    let mut shells = Vec::new();
    #[cfg(target_os = "windows")]
    {
        shells.push("powershell".to_string());
        shells.push("cmd".to_string());
        if has_binary("pwsh", "-v") {
            shells.push("pwsh".to_string());
        }
        if has_binary("bash", "--version") {
            shells.push("bash".to_string());
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        shells.push("bash".to_string());
        shells.push("sh".to_string());
        if has_binary("pwsh", "-v") {
            shells.push("pwsh".to_string());
        }
    }

    TerminalInfo {
        cwd,
        os: std::env::consts::OS.to_string(),
        shells,
    }
}

fn resolve_cd(current_dir: &Path, target: &str) -> Result<PathBuf, String> {
    let trimmed = target.trim().trim_matches('"').trim_matches('\'');
    if trimmed.is_empty() || trimmed == "~" {
        if let Ok(home) = std::env::var("USERPROFILE").or_else(|_| std::env::var("HOME")) {
            let p = PathBuf::from(home);
            if p.is_dir() {
                return Ok(p);
            }
        }
    }
    let candidate = if Path::new(trimmed).is_absolute() {
        PathBuf::from(trimmed)
    } else {
        current_dir.join(trimmed)
    };
    let canonical = candidate
        .canonicalize()
        .map_err(|_| format!("Directory not found: {}", candidate.display()))?;
    if !canonical.is_dir() {
        return Err(format!("Not a directory: {}", canonical.display()));
    }
    // Strip Windows verbatim prefix `\\?\` for clean display
    let s = canonical.to_string_lossy().to_string();
    Ok(PathBuf::from(s.strip_prefix(r"\\?\").unwrap_or(&s)))
}

#[tauri::command]
pub async fn terminal_exec(
    shell: String,
    command: String,
    cwd: Option<String>,
    timeout_secs: Option<u64>,
) -> Result<TerminalOutput, String> {
    let cmd_trimmed = command.trim().to_string();
    if cmd_trimmed.is_empty() {
        return Err("Command cannot be empty".into());
    }

    let initial_dir = cwd
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(PathBuf::from)
        .filter(|p| p.is_dir())
        .unwrap_or_else(|| std::env::current_dir().unwrap_or_else(|_| PathBuf::from(".")));

    // Handle simple `cd <dir>` directly so directory changes persist across commands in the tab.
    let lower = cmd_trimmed.to_ascii_lowercase();
    if lower == "cd" {
        return Ok(TerminalOutput {
            stdout: format!("{}\n", initial_dir.display()),
            stderr: String::new(),
            exit_code: 0,
            cwd: initial_dir.to_string_lossy().to_string(),
            elapsed_ms: 0,
            timed_out: false,
        });
    }
    if let Some(rest) = cmd_trimmed
        .strip_prefix("cd ")
        .or_else(|| cmd_trimmed.strip_prefix("CD "))
        .or_else(|| cmd_trimmed.strip_prefix("cd /d "))
        .or_else(|| cmd_trimmed.strip_prefix("Set-Location "))
    {
        if !rest.contains("&&") && !rest.contains(';') && !rest.contains('|') {
            return match resolve_cd(&initial_dir, rest) {
                Ok(next) => Ok(TerminalOutput {
                    stdout: String::new(),
                    stderr: String::new(),
                    exit_code: 0,
                    cwd: next.to_string_lossy().to_string(),
                    elapsed_ms: 0,
                    timed_out: false,
                }),
                Err(e) => Ok(TerminalOutput {
                    stdout: String::new(),
                    stderr: e,
                    exit_code: 1,
                    cwd: initial_dir.to_string_lossy().to_string(),
                    elapsed_ms: 0,
                    timed_out: false,
                }),
            };
        }
    }

    let timeout = Duration::from_secs(timeout_secs.unwrap_or(30).clamp(1, 120));

    tauri::async_runtime::spawn_blocking(move || {
        let start = Instant::now();
        let mut proc = match shell.as_str() {
            "cmd" => {
                let mut c = super::hidden_command("cmd");
                c.args(["/C", &cmd_trimmed]);
                c
            }
            "pwsh" => {
                let mut c = super::hidden_command("pwsh");
                c.args(["-NoProfile", "-NonInteractive", "-Command", &cmd_trimmed]);
                c
            }
            "bash" | "sh" => {
                let mut c = super::hidden_command(shell.as_str());
                c.args(["-c", &cmd_trimmed]);
                c
            }
            _ => {
                let mut c = super::hidden_command("powershell");
                c.args(["-NoProfile", "-NonInteractive", "-Command", &cmd_trimmed]);
                c
            }
        };

        let mut child = proc
            .current_dir(&initial_dir)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| format!("Failed to start {shell}: {e}"))?;

        let mut out_pipe = child.stdout.take();
        let mut err_pipe = child.stderr.take();

        let out_handle = std::thread::spawn(move || {
            let mut buf = Vec::new();
            if let Some(ref mut r) = out_pipe {
                let _ = r.read_to_end(&mut buf);
            }
            buf
        });
        let err_handle = std::thread::spawn(move || {
            let mut buf = Vec::new();
            if let Some(ref mut r) = err_pipe {
                let _ = r.read_to_end(&mut buf);
            }
            buf
        });

        let mut timed_out = false;
        let status = loop {
            match child.try_wait() {
                Ok(Some(st)) => break Some(st),
                Ok(None) => {
                    if start.elapsed() >= timeout {
                        timed_out = true;
                        let _ = child.kill();
                        break child.wait().ok();
                    }
                    std::thread::sleep(Duration::from_millis(30));
                }
                Err(_) => break None,
            }
        };

        let stdout_bytes = out_handle.join().unwrap_or_default();
        let stderr_bytes = err_handle.join().unwrap_or_default();
        let mut stderr = String::from_utf8_lossy(&stderr_bytes).to_string();
        if timed_out {
            if !stderr.is_empty() && !stderr.ends_with('\n') {
                stderr.push('\n');
            }
            stderr.push_str(&format!("Command timed out after {}s and was terminated.", timeout.as_secs()));
        }

        Ok(TerminalOutput {
            stdout: String::from_utf8_lossy(&stdout_bytes).to_string(),
            stderr,
            exit_code: status.and_then(|s| s.code()).unwrap_or(if timed_out { 124 } else { -1 }),
            cwd: initial_dir.to_string_lossy().to_string(),
            elapsed_ms: start.elapsed().as_millis() as u64,
            timed_out,
        })
    })
    .await
    .map_err(|e| e.to_string())?
}
