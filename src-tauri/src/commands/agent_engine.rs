use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use tauri::{AppHandle, Emitter, Manager};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum AgentPermission {
    Read,
    Transform,
    Modify,
    Destructive,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentAction {
    pub id: String,
    pub tool_id: String,
    pub arguments: serde_json::Value,
    pub permission: AgentPermission,
    pub requires_approval: bool,
    pub timeout_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentAuditEntry {
    pub id: String,
    pub task_id: String,
    pub step_id: String,
    pub tool_id: String,
    pub permission: String,
    pub approval_decision: String,
    pub started_at: i64,
    pub completed_at: i64,
    pub ok: bool,
    pub sanitized_result: String,
}

pub struct AgentEngineState {
    pub voice_cancel: Arc<AtomicBool>,
}

impl Default for AgentEngineState {
    fn default() -> Self {
        Self {
            voice_cancel: Arc::new(AtomicBool::new(false)),
        }
    }
}

fn audit_db_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("agent_audit.db"))
}

fn open_audit_db(app: &AppHandle) -> Result<Connection, String> {
    let conn = Connection::open(audit_db_path(app)?).map_err(|e| e.to_string())?;
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS agent_audit (
          id TEXT PRIMARY KEY,
          task_id TEXT NOT NULL,
          step_id TEXT NOT NULL,
          tool_id TEXT NOT NULL,
          permission TEXT NOT NULL,
          approval_decision TEXT NOT NULL,
          started_at INTEGER NOT NULL,
          completed_at INTEGER NOT NULL,
          ok INTEGER NOT NULL,
          sanitized_result TEXT NOT NULL
        );",
    )
    .map_err(|e| e.to_string())?;
    Ok(conn)
}

pub fn sanitize_audit_text(raw: &str) -> String {
    let mut out = raw.to_string();
    for secret_key in ["password", "token", "secret", "api_key", "apikey", "authorization"] {
        if out.to_lowercase().contains(secret_key) {
            out = out.replace(secret_key, "[REDACTED_KEY]");
        }
    }
    out.chars().take(1500).collect()
}

/// Independent Rust-side permission gate: never trusts frontend state alone.
pub fn validate_agent_permission(
    permission: &AgentPermission,
    agent_mode: &str,
    approved: bool,
) -> Result<(), String> {
    match (agent_mode, permission) {
        ("read_only", AgentPermission::Read | AgentPermission::Transform) => Ok(()),
        ("read_only", _) => Err("Blocked by read_only mode: mutating or destructive actions are not permitted.".into()),
        ("assisted", AgentPermission::Read | AgentPermission::Transform) => Ok(()),
        ("assisted", _) if approved => Ok(()),
        ("assisted", _) => Err("Approval required in assisted mode before executing this action.".into()),
        ("controlled", AgentPermission::Destructive) if !approved => {
            Err("Destructive actions always require explicit user approval.".into())
        }
        ("controlled", _) => Ok(()),
        ("advanced", AgentPermission::Destructive) if !approved => {
            Err("Hard security boundary: destructive actions require explicit approval.".into())
        }
        ("advanced", _) => Ok(()),
        _ => Err(format!("Unknown agent_mode: {agent_mode}")),
    }
}

#[tauri::command]
pub fn validate_agent_action(
    action: AgentAction,
    agent_mode: String,
    approved: bool,
) -> Result<bool, String> {
    validate_agent_permission(&action.permission, &agent_mode, approved)?;
    Ok(true)
}

#[tauri::command]
pub fn record_agent_audit(app: AppHandle, mut entry: AgentAuditEntry) -> Result<(), String> {
    entry.sanitized_result = sanitize_audit_text(&entry.sanitized_result);
    let conn = open_audit_db(&app)?;
    conn.execute(
        "INSERT OR REPLACE INTO agent_audit (id, task_id, step_id, tool_id, permission, approval_decision, started_at, completed_at, ok, sanitized_result)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
        params![
            entry.id,
            entry.task_id,
            entry.step_id,
            entry.tool_id,
            entry.permission,
            entry.approval_decision,
            entry.started_at,
            entry.completed_at,
            if entry.ok { 1 } else { 0 },
            entry.sanitized_result
        ],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn list_agent_audit(app: AppHandle, limit: Option<usize>) -> Result<Vec<AgentAuditEntry>, String> {
    let conn = open_audit_db(&app)?;
    let lim = limit.unwrap_or(50).min(200) as i64;
    let mut stmt = conn
        .prepare(
            "SELECT id, task_id, step_id, tool_id, permission, approval_decision, started_at, completed_at, ok, sanitized_result
             FROM agent_audit ORDER BY started_at DESC LIMIT ?1",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![lim], |r| {
            Ok(AgentAuditEntry {
                id: r.get(0)?,
                task_id: r.get(1)?,
                step_id: r.get(2)?,
                tool_id: r.get(3)?,
                permission: r.get(4)?,
                approval_decision: r.get(5)?,
                started_at: r.get(6)?,
                completed_at: r.get(7)?,
                ok: r.get::<_, i64>(8)? != 0,
                sanitized_result: r.get(9)?,
            })
        })
        .map_err(|e| e.to_string())?;
    Ok(rows.filter_map(Result::ok).collect())
}

#[tauri::command]
pub fn clear_agent_audit(app: AppHandle) -> Result<(), String> {
    let conn = open_audit_db(&app)?;
    conn.execute("DELETE FROM agent_audit", []).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub async fn listen_voice_command(
    app: AppHandle,
    timeout_secs: Option<f64>,
    state: tauri::State<'_, AgentEngineState>,
) -> Result<String, String> {
    state.voice_cancel.store(false, Ordering::SeqCst);
    let cancel_flag = state.voice_cancel.clone();
    let secs = timeout_secs.unwrap_or(1.5).clamp(0.3, 10.0);
    let ms = (secs * 1000.0).round() as u64;

    tokio::task::spawn_blocking(move || {
        #[cfg(target_os = "windows")]
        {
            use std::io::{BufRead, BufReader};
            use std::process::{Command, Stdio};

            if cancel_flag.load(Ordering::SeqCst) {
                return Err("Voice capture cancelled.".into());
            }
            let ps_script = format!(
                r#"Add-Type -AssemblyName System.Speech;
$rec = New-Object System.Speech.Recognition.SpeechRecognitionEngine;
$rec.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar));
$rec.SetInputToDefaultAudioDevice();
$rec.EndSilenceTimeout = [TimeSpan]::FromMilliseconds({ms});
$rec.EndSilenceTimeoutAmbiguous = [TimeSpan]::FromMilliseconds({ms});
Register-ObjectEvent -InputObject $rec -EventName SpeechHypothesized -Action {{ Write-Host ("PARTIAL:" + $EventArgs.Result.Text) }} | Out-Null;
Register-ObjectEvent -InputObject $rec -EventName SpeechRecognized -Action {{ Write-Host ("FINAL:" + $EventArgs.Result.Text) }} | Out-Null;
$rec.RecognizeAsync([System.Speech.Recognition.RecognizeMode]::Multiple);
while ($true) {{ Start-Sleep -Milliseconds 200 }}"#
            );
            let mut child = Command::new("powershell")
                .args(["-NoProfile", "-Command", &ps_script])
                .stdout(Stdio::piped())
                .stderr(Stdio::piped())
                .spawn()
                .map_err(|e| format!("Failed to start speech recognizer: {e}"))?;

            if let Some(stdout) = child.stdout.take() {
                let reader = BufReader::new(stdout);
                for line in reader.lines().map_while(Result::ok) {
                    if cancel_flag.load(Ordering::SeqCst) {
                        let _ = child.kill();
                        return Ok("Voice stream stopped.".into());
                    }
                    if let Some(partial) = line.strip_prefix("PARTIAL:") {
                        let _ = app.emit("star:voice-partial", partial.trim());
                    } else if let Some(fin) = line.strip_prefix("FINAL:") {
                        let clean = fin.trim();
                        if !clean.is_empty() {
                            let _ = app.emit("star:voice-final", clean);
                        }
                    }
                }
            }
            let _ = child.kill();
            Ok("Voice stream ended.".into())
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = (app, cancel_flag, ms);
            Err("Native Windows Speech is only available on Windows.".into())
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn stop_voice_command(state: tauri::State<'_, AgentEngineState>) -> Result<(), String> {
    state.voice_cancel.store(true, Ordering::SeqCst);
    Ok(())
}

#[tauri::command]
pub async fn speak_response(text: String) -> Result<(), String> {
    let clean = text.chars().take(400).collect::<String>().replace('\'', " ");
    tokio::task::spawn_blocking(move || {
        #[cfg(target_os = "windows")]
        {
            let ps = format!(
                "Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.Speak('{clean}');"
            );
            let _ = std::process::Command::new("powershell")
                .args(["-NoProfile", "-Command", &ps])
                .output();
            Ok(())
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = clean;
            Ok(())
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn enforces_rust_permission_boundaries() {
        assert!(validate_agent_permission(&AgentPermission::Read, "read_only", false).is_ok());
        assert!(validate_agent_permission(&AgentPermission::Modify, "read_only", true).is_err());
        assert!(validate_agent_permission(&AgentPermission::Modify, "assisted", false).is_err());
        assert!(validate_agent_permission(&AgentPermission::Modify, "assisted", true).is_ok());
        assert!(validate_agent_permission(&AgentPermission::Destructive, "advanced", false).is_err());
        assert!(validate_agent_permission(&AgentPermission::Destructive, "advanced", true).is_ok());
    }

    #[test]
    fn sanitizes_sensitive_audit_fields() {
        let s = sanitize_audit_text("token=abc123 password=xyz");
        assert!(!s.contains("password="));
        assert!(!s.contains("token="));
    }
}
