//! Browser Automation & Background Collector Engine.
//!
//! Drives Chromium browsers (Microsoft Edge / Google Chrome / Brave) via the
//! Chrome DevTools Protocol (CDP) over WebSocket (`tokio-tungstenite`). Supports:
//!   - Live interactive Record Mode (injects semantic selector capture + extract picker + XHR/fetch capture)
//!   - Deterministic Manual/Flow Step Execution (headed or headless) with DPAPI `{{vault:...}}` resolution
//!   - Structured response extraction (scalars, lists, tables, network JSON, screenshots)
//!   - Local SQLite persistence for flows & run history + SHA-256 change detection
//!   - Background interval scheduler & local Flow-as-an-API HTTP trigger server

use futures_util::{SinkExt, StreamExt};
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Child;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::{mpsc, oneshot};
use tokio_tungstenite::connect_async;
use tokio_tungstenite::tungstenite::Message;

pub const EVENT_RECORDED_STEP: &str = "browser-auto://recorded-step";
pub const EVENT_RECORDED_NET: &str = "browser-auto://recorded-net";
pub const EVENT_RECORDER_STATE: &str = "browser-auto://recorder-state";
pub const EVENT_RUN_COMPLETE: &str = "browser-auto://run-complete";

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DetectedBrowser {
    pub id: String,
    pub name: String,
    pub path: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenBrowserTab {
    pub id: String,
    pub title: String,
    pub url: String,
    pub ws_url: String,
    pub port: u16,
    pub browser_id: String,
    pub browser_name: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenTabsDiscovery {
    pub tabs: Vec<OpenBrowserTab>,
    pub running_browsers: Vec<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AutomationStep {
    pub id: String,
    pub kind: String, // goto | wait | wait_for_selector | click | fill | select | press | extract_text | extract_attr | extract_list | extract_table | eval_js | capture_network
    pub label: String,
    #[serde(default)]
    pub selector: String,
    #[serde(default)]
    pub value: String,
    #[serde(default)]
    pub attribute: String,
    #[serde(default)]
    pub output_key: String,
    #[serde(default)]
    pub timeout_ms: u64,
    #[serde(default = "default_true")]
    pub enabled: bool,
    #[serde(default)]
    pub sensitive: bool,
}

fn default_true() -> bool {
    true
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AutomationFlow {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub description: String,
    pub start_url: String,
    #[serde(default = "default_true")]
    pub headless: bool,
    #[serde(default)]
    pub schedule_minutes: u64,
    #[serde(default)]
    pub notify_on_change_only: bool,
    #[serde(default)]
    pub schedule_enabled: bool,
    #[serde(default)]
    pub steps: Vec<AutomationStep>,
    #[serde(default)]
    pub default_vars: HashMap<String, String>,
    #[serde(default)]
    pub updated_at: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StepLog {
    pub step_id: String,
    pub kind: String,
    pub label: String,
    pub ok: bool,
    pub duration_ms: u128,
    pub detail: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CapturedNetworkCall {
    pub url: String,
    pub method: String,
    pub status: u16,
    pub content_type: String,
    pub body_preview: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AutomationRunResult {
    pub id: String,
    pub flow_id: String,
    pub flow_name: String,
    pub status: String, // completed | failed | paused_human_check
    pub started_at: u64,
    pub duration_ms: u128,
    pub final_url: String,
    pub page_title: String,
    pub extracted_data: serde_json::Value,
    pub network_calls: Vec<CapturedNetworkCall>,
    pub step_logs: Vec<StepLog>,
    pub console_errors: Vec<String>,
    pub content_hash: String,
    pub changed_from_prev: bool,
    pub diff_summary: String,
    pub screenshot_b64: String,
    pub error: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecorderStatus {
    pub active: bool,
    pub extract_mode: bool,
    pub target_url: String,
    pub port: Option<u16>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackgroundServiceStatus {
    pub running: bool,
    pub port: Option<u16>,
    pub detail: String,
}

struct RecorderHandle {
    port: u16,
    target_url: String,
    extract_mode: bool,
    eval_tx: mpsc::UnboundedSender<String>,
    shutdown_tx: Option<oneshot::Sender<()>>,
    child: Option<Child>,
}

#[derive(Default)]
pub struct BrowserAutoInner {
    recorder: Option<RecorderHandle>,
    debug_ports: Vec<u16>,
    scheduler_tx: Option<oneshot::Sender<()>>,
    scheduler_running: bool,
    api_tx: Option<oneshot::Sender<()>>,
    api_port: Option<u16>,
}

#[derive(Default, Clone)]
pub struct BrowserAutoState {
    pub inner: Arc<Mutex<BrowserAutoInner>>,
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn app_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_local_data_dir()
        .map_err(|e| format!("Cannot resolve app data dir: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("Cannot create app data dir: {e}"))?;
    Ok(dir)
}

fn db_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app_dir(app)?.join("browser_auto.db"))
}

fn profile_dir(app: &AppHandle, suffix: &str) -> Result<PathBuf, String> {
    let p = app_dir(app)?.join(format!("browser_profile_{suffix}"));
    fs::create_dir_all(&p).map_err(|e| format!("Cannot create browser profile dir: {e}"))?;
    Ok(p)
}

fn open_db(app: &AppHandle) -> Result<Connection, String> {
    let path = db_path(app)?;
    let conn = Connection::open(path).map_err(|e| format!("Failed opening SQLite DB: {e}"))?;
    conn.execute_batch(
        "
        CREATE TABLE IF NOT EXISTS automation_flows (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            json_def TEXT NOT NULL,
            schedule_enabled INTEGER NOT NULL DEFAULT 0,
            schedule_minutes INTEGER NOT NULL DEFAULT 0,
            updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS automation_runs (
            id TEXT PRIMARY KEY,
            flow_id TEXT NOT NULL,
            flow_name TEXT NOT NULL,
            status TEXT NOT NULL,
            started_at INTEGER NOT NULL,
            duration_ms INTEGER NOT NULL,
            final_url TEXT NOT NULL,
            page_title TEXT NOT NULL,
            extracted_json TEXT NOT NULL,
            network_json TEXT NOT NULL,
            step_logs_json TEXT NOT NULL,
            console_errors_json TEXT NOT NULL,
            content_hash TEXT NOT NULL,
            changed_from_prev INTEGER NOT NULL,
            diff_summary TEXT NOT NULL,
            screenshot_b64 TEXT NOT NULL,
            error TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_runs_flow_time ON automation_runs(flow_id, started_at DESC);
        ",
    )
    .map_err(|e| format!("Failed initializing automation schema: {e}"))?;
    Ok(conn)
}

#[tauri::command]
pub fn detect_cdp_browsers() -> Vec<DetectedBrowser> {
    let mut found = Vec::new();
    #[cfg(windows)]
    {
        let local_app = std::env::var("LOCALAPPDATA").unwrap_or_default();
        let candidates = [
            ("msedge", "Microsoft Edge", r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"),
            ("msedge", "Microsoft Edge", r"C:\Program Files\Microsoft\Edge\Application\msedge.exe"),
            ("chrome", "Google Chrome", r"C:\Program Files\Google\Chrome\Application\chrome.exe"),
            ("chrome", "Google Chrome", r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"),
            ("brave", "Brave Browser", r"C:\Program Files\BraveSoftware\Brave-Browser\Application\brave.exe"),
        ];
        for (id, name, path) in candidates {
            if Path::new(path).is_file() && !found.iter().any(|b: &DetectedBrowser| b.id == id) {
                found.push(DetectedBrowser {
                    id: id.into(),
                    name: name.into(),
                    path: path.into(),
                });
            }
        }
        if !local_app.is_empty() && !found.iter().any(|b| b.id == "chrome") {
            let p = format!(r"{local_app}\Google\Chrome\Application\chrome.exe");
            if Path::new(&p).is_file() {
                found.push(DetectedBrowser {
                    id: "chrome".into(),
                    name: "Google Chrome".into(),
                    path: p,
                });
            }
        }
    }
    #[cfg(not(windows))]
    {
        for (id, name, bin) in [
            ("chrome", "Google Chrome", "google-chrome"),
            ("chromium", "Chromium", "chromium"),
            ("msedge", "Microsoft Edge", "microsoft-edge"),
        ] {
            if super::hidden_command("which").arg(bin).output().map(|o| o.status.success()).unwrap_or(false) {
                found.push(DetectedBrowser {
                    id: id.into(),
                    name: name.into(),
                    path: bin.into(),
                });
            }
        }
    }
    found
}

fn find_browser_binary(requested: Option<&str>) -> Result<String, String> {
    if let Some(p) = requested.filter(|s| !s.trim().is_empty()) {
        if Path::new(p).is_file() {
            return Ok(p.to_string());
        }
    }
    detect_cdp_browsers()
        .into_iter()
        .next()
        .map(|b| b.path)
        .ok_or_else(|| "No Chromium browser (Microsoft Edge / Chrome / Brave) found on this machine.".to_string())
}

async fn allocate_free_port() -> Result<u16, String> {
    let listener = TcpListener::bind("127.0.0.1:0")
        .await
        .map_err(|e| format!("Failed allocating free TCP port: {e}"))?;
    let port = listener.local_addr().map(|a| a.port()).map_err(|e| e.to_string())?;
    drop(listener);
    Ok(port)
}

fn default_cdp_port_for(browser_path: Option<&str>) -> u16 {
    let lower = browser_path.unwrap_or("").to_ascii_lowercase();
    if lower.contains("msedge") {
        9222
    } else if lower.contains("chrome") {
        9223
    } else if lower.contains("brave") {
        9224
    } else {
        9225
    }
}

fn browser_key_from_path(browser_path: Option<&str>) -> &'static str {
    let lower = browser_path.unwrap_or("").to_ascii_lowercase();
    if lower.contains("msedge") {
        "msedge"
    } else if lower.contains("chrome") {
        "chrome"
    } else if lower.contains("brave") {
        "brave"
    } else {
        "default"
    }
}

fn spawn_browser_process(bin: &str, args: &[String], headless: bool) -> Result<Child, String> {
    if headless {
        super::hidden_command(bin)
            .args(args)
            .spawn()
            .map_err(|e| format!("Failed launching headless browser '{bin}': {e}"))
    } else {
        std::process::Command::new(bin)
            .args(args)
            .spawn()
            .map_err(|e| format!("Failed launching browser '{bin}': {e}"))
    }
}

async fn cdp_http_get(port: u16, path: &str) -> Option<String> {
    let Ok(Ok(mut stream)) = tokio::time::timeout(
        Duration::from_millis(350),
        TcpStream::connect(("127.0.0.1", port)),
    )
    .await
    else {
        return None;
    };

    let method = if path.starts_with("/json/new") { "PUT" } else { "GET" };
    let req = format!("{method} {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n");
    if stream.write_all(req.as_bytes()).await.is_err() {
        return None;
    }

    let mut raw = Vec::with_capacity(8192);
    let mut chunk = [0u8; 4096];
    let mut expected_total: Option<usize> = None;
    let deadline = Instant::now() + Duration::from_millis(900);

    while Instant::now() < deadline {
        let remaining = deadline.saturating_duration_since(Instant::now());
        match tokio::time::timeout(remaining, stream.read(&mut chunk)).await {
            Ok(Ok(0)) => break,
            Ok(Ok(n)) => {
                raw.extend_from_slice(&chunk[..n]);
                if expected_total.is_none() {
                    if let Some(hdr_end) = raw.windows(4).position(|w| w == b"\r\n\r\n") {
                        let body_start = hdr_end + 4;
                        let hdr_str = String::from_utf8_lossy(&raw[..hdr_end]);
                        let content_len = hdr_str
                            .lines()
                            .find_map(|l| {
                                let (k, v) = l.split_once(':')?;
                                if k.trim().eq_ignore_ascii_case("content-length") {
                                    v.trim().parse::<usize>().ok()
                                } else {
                                    None
                                }
                            });
                        if let Some(cl) = content_len {
                            expected_total = Some(body_start + cl);
                        }
                    }
                }
                if let Some(tot) = expected_total {
                    if raw.len() >= tot {
                        break;
                    }
                }
            }
            _ => break,
        }
    }

    let s = String::from_utf8_lossy(&raw);
    let (_, body) = s.split_once("\r\n\r\n")?;
    Some(body.trim().to_string())
}

async fn fetch_cdp_ws_url(port: u16) -> Result<String, String> {
    for _ in 0..40 {
        let tabs = query_cdp_tabs_on_port(port).await;
        if let Some(first) = tabs.into_iter().next() {
            return Ok(first.ws_url);
        }
        tokio::time::sleep(Duration::from_millis(200)).await;
    }
    Err(format!("Timed out waiting for browser CDP debugging endpoint on 127.0.0.1:{port}"))
}

async fn detect_cdp_browser_identity(port: u16) -> (&'static str, &'static str) {
    if let Some(ver_body) = cdp_http_get(port, "/json/version").await {
        if let Ok(val) = serde_json::from_str::<serde_json::Value>(&ver_body) {
            let b = val.get("Browser").and_then(|v| v.as_str()).unwrap_or("");
            if b.contains("Edg/") {
                return ("msedge", "Microsoft Edge");
            }
            if b.contains("Brave") {
                return ("brave", "Brave Browser");
            }
            if b.contains("Chrome/") {
                return ("chrome", "Google Chrome");
            }
        }
    }
    if port == 9222 {
        ("msedge", "Microsoft Edge")
    } else if port == 9223 {
        ("chrome", "Google Chrome")
    } else {
        ("chromium", "Chromium")
    }
}

async fn query_cdp_tabs_on_port(port: u16) -> Vec<OpenBrowserTab> {
    let Some(body) = cdp_http_get(port, "/json/list").await else {
        return Vec::new();
    };
    let Ok(arr) = serde_json::from_str::<Vec<serde_json::Value>>(&body) else {
        return Vec::new();
    };
    let (browser_id, browser_name) = detect_cdp_browser_identity(port).await;
    arr.into_iter()
        .filter_map(|t| {
            let ty = t.get("type").and_then(|v| v.as_str()).unwrap_or("");
            let url = t.get("url").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let ws_url = t.get("webSocketDebuggerUrl").and_then(|v| v.as_str())?.to_string();
            if ty != "page" || url.starts_with("devtools://") {
                return None;
            }
            let title = t
                .get("title")
                .and_then(|v| v.as_str())
                .filter(|x| !x.trim().is_empty())
                .unwrap_or(&url)
                .to_string();
            let id = t.get("id").and_then(|v| v.as_str()).unwrap_or(&ws_url).to_string();
            Some(OpenBrowserTab {
                id,
                title,
                url,
                ws_url,
                port,
                browser_id: browser_id.into(),
                browser_name: browser_name.into(),
            })
        })
        .collect()
}

fn read_devtools_active_ports() -> Vec<u16> {
    let mut ports = Vec::new();
    #[cfg(windows)]
    {
        if let Ok(local) = std::env::var("LOCALAPPDATA") {
            let paths = [
                format!(r"{local}\Microsoft\Edge\User Data\DevToolsActivePort"),
                format!(r"{local}\Google\Chrome\User Data\DevToolsActivePort"),
                format!(r"{local}\BraveSoftware\Brave-Browser\User Data\DevToolsActivePort"),
            ];
            for p in paths {
                if let Ok(txt) = fs::read_to_string(&p) {
                    if let Some(first) = txt.lines().next().and_then(|l| l.trim().parse::<u16>().ok()) {
                        if first > 0 && !ports.contains(&first) {
                            ports.push(first);
                        }
                    }
                }
            }
        }
    }
    ports
}

fn detect_running_browser_names() -> Vec<String> {
    use sysinfo::System;
    let mut sys = System::new();
    sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true);
    let mut names = Vec::new();
    for proc_info in sys.processes().values() {
        let n = proc_info.name().to_string_lossy().to_ascii_lowercase();
        let label = if n.contains("msedge") {
            Some("Microsoft Edge")
        } else if n.contains("chrome") {
            Some("Google Chrome")
        } else if n.contains("brave") {
            Some("Brave Browser")
        } else {
            None
        };
        if let Some(lbl) = label {
            if !names.iter().any(|x| x == lbl) {
                names.push(lbl.to_string());
            }
        }
    }
    names
}

fn parse_port_from_ws(ws_url: &str) -> u16 {
    ws_url
        .split("://")
        .nth(1)
        .and_then(|rest| rest.split('/').next())
        .and_then(|host_port| host_port.split(':').nth(1))
        .and_then(|p| p.parse::<u16>().ok())
        .unwrap_or(0)
}

#[tauri::command]
pub async fn list_open_browser_tabs(
    cdp_port: Option<u16>,
    browser_path: Option<String>,
    state: tauri::State<'_, BrowserAutoState>,
) -> Result<OpenTabsDiscovery, String> {
    let preferred = cdp_port.filter(|p| *p > 0).unwrap_or_else(|| default_cdp_port_for(browser_path.as_deref()));
    let mut ports = vec![preferred, 9222, 9223, 9224, 9225, 9229, 9333];
    for p in read_devtools_active_ports() {
        if !ports.contains(&p) {
            ports.push(p);
        }
    }
    if let Ok(g) = state.inner.lock() {
        for &dp in &g.debug_ports {
            if !ports.contains(&dp) {
                ports.insert(0, dp);
            }
        }
        if let Some(rp) = g.recorder.as_ref().map(|r| r.port).filter(|p| *p > 0) {
            if !ports.contains(&rp) {
                ports.insert(0, rp);
            }
        }
    }
    ports.dedup();

    let mut all_tabs = Vec::new();
    let mut seen_ws = std::collections::HashSet::new();
    for p in ports {
        for tab in query_cdp_tabs_on_port(p).await {
            if seen_ws.insert(tab.ws_url.clone()) {
                all_tabs.push(tab);
            }
        }
    }

    let running_browsers = detect_running_browser_names();
    Ok(OpenTabsDiscovery {
        tabs: all_tabs,
        running_browsers,
    })
}

#[tauri::command]
pub async fn launch_debug_browser(
    app: AppHandle,
    state: tauri::State<'_, BrowserAutoState>,
    url: Option<String>,
    browser_path: Option<String>,
    cdp_port: Option<u16>,
) -> Result<Vec<OpenBrowserTab>, String> {
    let port = cdp_port
        .filter(|p| *p > 0)
        .unwrap_or_else(|| default_cdp_port_for(browser_path.as_deref()));
    let target = url
        .filter(|u| !u.trim().is_empty())
        .unwrap_or_else(|| "https://example.com".into());

    // If this browser's debug port is already active, open a new tab inside it via /json/new!
    let existing = query_cdp_tabs_on_port(port).await;
    if !existing.is_empty() {
        let encoded = target.replace(' ', "%20");
        let _ = cdp_http_get(port, &format!("/json/new?{encoded}")).await;
        tokio::time::sleep(Duration::from_millis(350)).await;
        return Ok(query_cdp_tabs_on_port(port).await);
    }

    let bin = find_browser_binary(browser_path.as_deref())?;
    let key = browser_key_from_path(Some(&bin));
    let profile = profile_dir(&app, &format!("shared_{key}"))?;

    let args = vec![
        format!("--remote-debugging-port={port}"),
        "--remote-allow-origins=*".to_string(),
        format!("--user-data-dir={}", profile.to_string_lossy()),
        "--no-first-run".to_string(),
        "--no-default-browser-check".to_string(),
        target.clone(),
    ];
    spawn_browser_process(&bin, &args, false)?;

    if let Ok(mut g) = state.inner.lock() {
        if !g.debug_ports.contains(&port) {
            g.debug_ports.push(port);
        }
    }

    for _ in 0..30 {
        let tabs = query_cdp_tabs_on_port(port).await;
        if !tabs.is_empty() {
            return Ok(tabs);
        }
        tokio::time::sleep(Duration::from_millis(200)).await;
    }

    Err(format!(
        "Launched browser, but CDP port {port} did not respond. Close conflicting debug instances or retry."
    ))
}

// ============================================================================
// Lightweight Async CDP WebSocket Client
// ============================================================================

struct CdpClient {
    tx: mpsc::UnboundedSender<String>,
    pending: Arc<Mutex<HashMap<u64, oneshot::Sender<Result<serde_json::Value, String>>>>>,
    next_id: Arc<Mutex<u64>>,
    events_rx: mpsc::UnboundedReceiver<serde_json::Value>,
    reader_task: tokio::task::JoinHandle<()>,
}

impl CdpClient {
    async fn connect(ws_url: &str) -> Result<Self, String> {
        let (ws_stream, _) = connect_async(ws_url)
            .await
            .map_err(|e| format!("Failed connecting CDP WebSocket: {e}"))?;
        let (mut write, mut read) = ws_stream.split();
        let (out_tx, mut out_rx) = mpsc::unbounded_channel::<String>();
        let (ev_tx, ev_rx) = mpsc::unbounded_channel::<serde_json::Value>();
        let pending: Arc<Mutex<HashMap<u64, oneshot::Sender<Result<serde_json::Value, String>>>>> =
            Arc::new(Mutex::new(HashMap::new()));

        tokio::spawn(async move {
            while let Some(msg) = out_rx.recv().await {
                if write.send(Message::Text(msg)).await.is_err() {
                    break;
                }
            }
        });

        let pending_reader = pending.clone();
        let reader_task = tokio::spawn(async move {
            while let Some(Ok(frame)) = read.next().await {
                if let Message::Text(txt) = frame {
                    if let Ok(val) = serde_json::from_str::<serde_json::Value>(&txt) {
                        if let Some(id) = val.get("id").and_then(|v| v.as_u64()) {
                            let sender = pending_reader.lock().ok().and_then(|mut map| map.remove(&id));
                            if let Some(ch) = sender {
                                if let Some(err) = val.get("error") {
                                    let msg = err
                                        .get("message")
                                        .and_then(|m| m.as_str())
                                        .unwrap_or("CDP error")
                                        .to_string();
                                    let _ = ch.send(Err(msg));
                                } else {
                                    let res = val.get("result").cloned().unwrap_or(serde_json::Value::Null);
                                    let _ = ch.send(Ok(res));
                                }
                            }
                        } else {
                            let _ = ev_tx.send(val);
                        }
                    }
                }
            }
        });

        Ok(Self {
            tx: out_tx,
            pending,
            next_id: Arc::new(Mutex::new(1)),
            events_rx: ev_rx,
            reader_task,
        })
    }

    async fn call(&self, method: &str, params: serde_json::Value) -> Result<serde_json::Value, String> {
        let id = {
            let mut g = self.next_id.lock().map_err(|_| "ID lock poisoned".to_string())?;
            let id = *g;
            *g += 1;
            id
        };
        let (tx, rx) = oneshot::channel();
        {
            let mut g = self.pending.lock().map_err(|_| "Pending map poisoned".to_string())?;
            g.insert(id, tx);
        }
        let payload = serde_json::json!({ "id": id, "method": method, "params": params });
        self.tx
            .send(payload.to_string())
            .map_err(|_| "CDP WebSocket closed".to_string())?;
        tokio::time::timeout(Duration::from_secs(20), rx)
            .await
            .map_err(|_| format!("CDP timeout calling {method}"))?
            .map_err(|_| format!("CDP channel dropped for {method}"))?
    }

    async fn eval_json(&self, expression: &str) -> Result<serde_json::Value, String> {
        let res = self
            .call(
                "Runtime.evaluate",
                serde_json::json!({
                    "expression": expression,
                    "returnByValue": true,
                    "awaitPromise": true
                }),
            )
            .await?;
        if let Some(ex) = res.get("exceptionDetails") {
            let txt = ex
                .get("exception")
                .and_then(|e| e.get("description"))
                .and_then(|d| d.as_str())
                .or_else(|| ex.get("text").and_then(|t| t.as_str()))
                .unwrap_or("JS evaluation exception");
            return Err(txt.to_string());
        }
        Ok(res
            .get("result")
            .and_then(|r| r.get("value"))
            .cloned()
            .unwrap_or(serde_json::Value::Null))
    }

    fn drain_events(&mut self) -> Vec<serde_json::Value> {
        let mut out = Vec::new();
        while let Ok(ev) = self.events_rx.try_recv() {
            out.push(ev);
        }
        out
    }
}

impl Drop for CdpClient {
    fn drop(&mut self) {
        self.reader_task.abort();
    }
}

// ============================================================================
// Browser Recorder (Interactive Visual Action + Extract + XHR Capture)
// ============================================================================

const RECORDER_SCRIPT: &str = r#"
(() => {
  window.__dhRecordingActive = true;
  window.__dhExtractMode = false;
  if (window.__dhRecorderInstalled) return;
  window.__dhRecorderInstalled = true;

  const esc = (s) => (window.CSS && CSS.escape) ? CSS.escape(s) : s.replace(/[^a-zA-Z0-9_-]/g, '\\$&');
  const getSelector = (el) => {
    if (!el || el.nodeType !== 1) return '';
    const testId = el.getAttribute('data-testid') || el.getAttribute('data-test') || el.getAttribute('data-cy');
    if (testId) return `[data-testid="${testId}"]`;
    if (el.id) return `#${esc(el.id)}`;
    const aria = el.getAttribute('aria-label');
    if (aria && aria.length < 60) return `${el.tagName.toLowerCase()}[aria-label="${aria.replace(/"/g, '\\"')}"]`;
    const name = el.getAttribute('name');
    if (name) return `${el.tagName.toLowerCase()}[name="${name.replace(/"/g, '\\"')}"]`;

    const parts = [];
    let cur = el;
    while (cur && cur.nodeType === 1 && parts.length < 5) {
      let seg = cur.tagName.toLowerCase();
      if (cur.id) { parts.unshift(`#${esc(cur.id)}`); break; }
      const parent = cur.parentElement;
      if (parent) {
        const sibs = Array.from(parent.children).filter(c => c.tagName === cur.tagName);
        if (sibs.length > 1) seg += `:nth-of-type(${sibs.indexOf(cur) + 1})`;
      }
      parts.unshift(seg);
      cur = parent;
    }
    return parts.join(' > ');
  };

  let lastHover = null;
  document.addEventListener('mouseover', (e) => {
    if (!window.__dhRecordingActive || !window.__dhExtractMode) return;
    if (lastHover) lastHover.style.outline = '';
    const t = e.target;
    if (t && t.style) {
      t.style.outline = '2px dashed #10b981';
      lastHover = t;
    }
  }, true);

  document.addEventListener('click', (e) => {
    const t = e.target;
    if (!t || !window.devhelperRecord || !window.__dhRecordingActive) return;
    const selector = getSelector(t);
    const label = (t.innerText || t.getAttribute('aria-label') || t.getAttribute('placeholder') || t.tagName).trim().slice(0, 50);

    if (window.__dhExtractMode) {
      e.preventDefault();
      e.stopPropagation();
      const table = t.closest('table');
      if (table) {
        window.devhelperRecord(JSON.stringify({
          kind: 'extract_table',
          selector: getSelector(table),
          label: 'Extract table rows',
          outputKey: 'table_rows'
        }));
      } else {
        window.devhelperRecord(JSON.stringify({
          kind: 'extract_text',
          selector,
          label: `Extract "${label}"`,
          outputKey: (t.id || t.getAttribute('name') || 'extracted_value').replace(/[^a-zA-Z0-9_]/g, '_')
        }));
      }
      return;
    }

    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) return;
    window.devhelperRecord(JSON.stringify({
      kind: 'click',
      selector,
      label: label ? `Click "${label}"` : `Click ${selector}`
    }));
  }, true);

  document.addEventListener('change', (e) => {
    const t = e.target;
    if (!t || !window.devhelperRecord || !window.__dhRecordingActive || window.__dhExtractMode) return;
    const selector = getSelector(t);
    const isSelect = t.tagName === 'SELECT';
    const sensitive = t.type === 'password' || /pass|secret|token|pin/i.test(t.name || t.id || '');
    const label = (t.getAttribute('aria-label') || t.getAttribute('placeholder') || t.name || t.id || t.tagName).slice(0, 40);
    window.devhelperRecord(JSON.stringify({
      kind: isSelect ? 'select' : 'fill',
      selector,
      value: t.value || '',
      sensitive,
      label: `${isSelect ? 'Select' : 'Fill'} ${label}`
    }));
  }, true);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target && window.devhelperRecord && window.__dhRecordingActive && !window.__dhExtractMode) {
      window.devhelperRecord(JSON.stringify({
        kind: 'press',
        selector: getSelector(e.target),
        value: 'Enter',
        label: 'Press Enter'
      }));
    }
  }, true);
})();
"#;

#[tauri::command]
pub async fn start_browser_recorder(
    app: AppHandle,
    state: tauri::State<'_, BrowserAutoState>,
    url: String,
    browser_path: Option<String>,
    target_ws_url: Option<String>,
) -> Result<RecorderStatus, String> {
    {
        let g = state.inner.lock().map_err(|_| "State lock poisoned".to_string())?;
        if g.recorder.is_some() {
            return Err("Browser Recorder is already active.".into());
        }
    }

    let (port, ws_url, child_opt, target) = if let Some(ws) = target_ws_url.filter(|s| !s.trim().is_empty()) {
        let p = parse_port_from_ws(&ws);
        (p, ws, None, url)
    } else {
        let bin = find_browser_binary(browser_path.as_deref())?;
        let port = allocate_free_port().await?;
        let profile = profile_dir(&app, "recorder")?;
        let target = if url.trim().is_empty() { "https://example.com".to_string() } else { url };

        let args = vec![
            format!("--remote-debugging-port={port}"),
            "--remote-allow-origins=*".to_string(),
            format!("--user-data-dir={}", profile.to_string_lossy()),
            "--no-first-run".to_string(),
            "--no-default-browser-check".to_string(),
            target.clone(),
        ];
        let child = spawn_browser_process(&bin, &args, false)?;

        let ws_url = fetch_cdp_ws_url(port).await?;
        (port, ws_url, Some(child), target)
    };

    let mut client = CdpClient::connect(&ws_url).await?;
    let _ = client.call("Page.bringToFront", serde_json::json!({})).await;
    client.call("Page.enable", serde_json::json!({})).await?;
    client.call("Runtime.enable", serde_json::json!({})).await?;
    client.call("Network.enable", serde_json::json!({})).await?;
    client
        .call("Runtime.addBinding", serde_json::json!({ "name": "devhelperRecord" }))
        .await?;
    client
        .call("Page.addScriptToEvaluateOnNewDocument", serde_json::json!({ "source": RECORDER_SCRIPT }))
        .await?;
    let _ = client.eval_json(RECORDER_SCRIPT).await;

    let (shutdown_tx, mut shutdown_rx) = oneshot::channel::<()>();
    let (eval_tx, mut eval_rx) = mpsc::unbounded_channel::<String>();
    {
        let mut g = state.inner.lock().map_err(|_| "State lock poisoned".to_string())?;
        g.recorder = Some(RecorderHandle {
            port,
            target_url: target.clone(),
            extract_mode: false,
            eval_tx,
            shutdown_tx: Some(shutdown_tx),
            child: child_opt,
        });
    }

    let shared = state.inner.clone();
    let app_clone = app.clone();
    tokio::spawn(async move {
        let mut req_meta: HashMap<String, (String, String, u16, String)> = HashMap::new();
        loop {
            tokio::select! {
                _ = &mut shutdown_rx => break,
                Some(js) = eval_rx.recv() => {
                    let _ = client.eval_json(&js).await;
                }
                maybe_ev = client.events_rx.recv() => {
                    let Some(ev) = maybe_ev else { break };
                    let method = ev.get("method").and_then(|v| v.as_str()).unwrap_or("");
                    let params = ev.get("params").cloned().unwrap_or(serde_json::Value::Null);
                    if method == "Runtime.bindingCalled"
                        && params.get("name").and_then(|n| n.as_str()) == Some("devhelperRecord")
                    {
                        if let Some(raw) = params.get("payload").and_then(|p| p.as_str()) {
                            if let Ok(mut step_val) = serde_json::from_str::<serde_json::Value>(raw) {
                                if let Some(obj) = step_val.as_object_mut() {
                                    obj.insert("id".into(), serde_json::json!(uuid::Uuid::new_v4().to_string()));
                                    obj.insert("enabled".into(), serde_json::json!(true));
                                    obj.insert("timeoutMs".into(), serde_json::json!(8000));
                                }
                                let _ = app_clone.emit(EVENT_RECORDED_STEP, step_val);
                            }
                        }
                    } else if method == "Network.responseReceived" {
                        let req_id = params.get("requestId").and_then(|v| v.as_str()).unwrap_or("").to_string();
                        let resp = params.get("response").cloned().unwrap_or(serde_json::Value::Null);
                        let resp_url = resp.get("url").and_then(|v| v.as_str()).unwrap_or("").to_string();
                        let status = resp.get("status").and_then(|v| v.as_u64()).unwrap_or(0) as u16;
                        let mime = resp.get("mimeType").and_then(|v| v.as_str()).unwrap_or("").to_string();
                        if mime.contains("json") && !req_id.is_empty() {
                            req_meta.insert(req_id, (resp_url, "GET/XHR".into(), status, mime));
                        }
                    } else if method == "Network.loadingFinished" {
                        let req_id = params.get("requestId").and_then(|v| v.as_str()).unwrap_or("");
                        if let Some((r_url, r_method, status, mime)) = req_meta.remove(req_id) {
                            if let Ok(body_res) = client
                                .call("Network.getResponseBody", serde_json::json!({ "requestId": req_id }))
                                .await
                            {
                                let body = body_res
                                    .get("body")
                                    .and_then(|b| b.as_str())
                                    .unwrap_or("")
                                    .chars()
                                    .take(4096)
                                    .collect::<String>();
                                let _ = app_clone.emit(
                                    EVENT_RECORDED_NET,
                                    CapturedNetworkCall {
                                        url: r_url,
                                        method: r_method,
                                        status,
                                        content_type: mime,
                                        body_preview: body,
                                    },
                                );
                            }
                        }
                    }
                }
            }
        }
        if let Ok(mut g) = shared.lock() {
            if let Some(mut h) = g.recorder.take() {
                if let Some(mut c) = h.child.take() {
                    let _ = c.kill();
                }
            }
        }
        let _ = app_clone.emit(
            EVENT_RECORDER_STATE,
            RecorderStatus {
                active: false,
                extract_mode: false,
                target_url: String::new(),
                port: None,
            },
        );
    });

    Ok(RecorderStatus {
        active: true,
        extract_mode: false,
        target_url: target,
        port: Some(port),
    })
}

#[tauri::command]
pub async fn set_recorder_extract_mode(
    enabled: bool,
    state: tauri::State<'_, BrowserAutoState>,
) -> Result<RecorderStatus, String> {
    let mut g = state.inner.lock().map_err(|_| "State lock poisoned".to_string())?;
    let Some(rec) = g.recorder.as_mut() else {
        return Err("Recorder is not running".into());
    };
    rec.extract_mode = enabled;
    let _ = rec.eval_tx.send(format!(
        "window.__dhExtractMode = {}; true;",
        if enabled { "true" } else { "false" }
    ));
    Ok(RecorderStatus {
        active: true,
        extract_mode: rec.extract_mode,
        target_url: rec.target_url.clone(),
        port: Some(rec.port),
    })
}

#[tauri::command]
pub fn stop_browser_recorder(state: tauri::State<'_, BrowserAutoState>) -> Result<RecorderStatus, String> {
    let handle = {
        let mut g = state.inner.lock().map_err(|_| "State lock poisoned".to_string())?;
        g.recorder.take()
    };
    if let Some(mut h) = handle {
        let _ = h.eval_tx.send("window.__dhRecordingActive = false; window.__dhExtractMode = false;".into());
        if let Some(tx) = h.shutdown_tx.take() {
            let _ = tx.send(());
        }
        if let Some(mut c) = h.child.take() {
            let _ = c.kill();
        }
    }
    Ok(RecorderStatus {
        active: false,
        extract_mode: false,
        target_url: String::new(),
        port: None,
    })
}

#[tauri::command]
pub fn recorder_status(state: tauri::State<'_, BrowserAutoState>) -> Result<RecorderStatus, String> {
    let g = state.inner.lock().map_err(|_| "State lock poisoned".to_string())?;
    Ok(RecorderStatus {
        active: g.recorder.is_some(),
        extract_mode: g.recorder.as_ref().map(|r| r.extract_mode).unwrap_or(false),
        target_url: g.recorder.as_ref().map(|r| r.target_url.clone()).unwrap_or_default(),
        port: g.recorder.as_ref().map(|r| r.port),
    })
}

// ============================================================================
// Core Flow Runner (Manual / Recorded / Headless Scheduler / API Trigger)
// ============================================================================

fn resolve_template(
    app: &AppHandle,
    input: &str,
    vars: &HashMap<String, String>,
) -> (String, bool) {
    let mut out = input.to_string();
    let mut used_secret = false;
    for (k, v) in vars {
        let token = format!("{{{{{k}}}}}");
        if out.contains(&token) {
            out = out.replace(&token, v);
        }
    }
    while let Some(start) = out.find("{{vault:") {
        let rest = &out[start + 8..];
        let Some(end_rel) = rest.find("}}") else { break };
        let key = rest[..end_rel].trim().to_string();
        let secret = super::credentials::vault_get_secret(app.clone(), key)
            .ok()
            .flatten()
            .unwrap_or_default();
        let full_token = format!("{{{{vault:{}}}}}", &rest[..end_rel]);
        out = out.replace(&full_token, &secret);
        used_secret = true;
    }
    (out, used_secret)
}

fn js_lookup_snippet(selector: &str) -> String {
    let sel_json = serde_json::to_string(selector).unwrap_or_else(|_| "\"\"".into());
    format!(
        r#"(() => {{
          const s = {sel_json};
          if (!s) return null;
          if (s.startsWith('text=')) {{
            const needle = s.slice(5).trim().toLowerCase();
            return Array.from(document.querySelectorAll('a,button,label,span,div,td,th,h1,h2,h3,li')).find(el => (el.innerText || '').trim().toLowerCase().includes(needle)) || null;
          }}
          if (s.startsWith('xpath=')) {{
            const res = document.evaluate(s.slice(6), document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null);
            return res.singleNodeValue;
          }}
          return document.querySelector(s);
        }})()"#
    )
}

async fn check_human_gate(client: &CdpClient) -> Option<String> {
    let check_js = r#"(() => {
      const txt = (document.body?.innerText || '').toLowerCase();
      if (document.querySelector('iframe[src*="recaptcha"], iframe[src*="hcaptcha"], iframe[src*="turnstile"], #challenge-form')) {
        return 'Detected interactive verification / CAPTCHA frame';
      }
      if (txt.includes('verify you are human') || txt.includes('checking your browser before accessing')) {
        return 'Detected human verification gate';
      }
      return null;
    })()"#;
    client
        .eval_json(check_js)
        .await
        .ok()
        .and_then(|v| v.as_str().map(String::from))
}

pub async fn execute_flow_core(
    app: &AppHandle,
    flow: &AutomationFlow,
    extra_vars: HashMap<String, String>,
    headless_override: Option<bool>,
    browser_path: Option<String>,
    target_ws_url: Option<String>,
) -> Result<AutomationRunResult, String> {
    let run_id = uuid::Uuid::new_v4().to_string();
    let started_ms = now_ms();
    let timer = Instant::now();
    let attached_existing = target_ws_url.as_ref().is_some_and(|s| !s.trim().is_empty());
    let headless = if attached_existing { false } else { headless_override.unwrap_or(flow.headless) };

    let mut vars = flow.default_vars.clone();
    vars.extend(extra_vars);

    let (resolved_start, _) = resolve_template(app, &flow.start_url, &vars);

    let (ws_url, mut child_opt) = if let Some(ws) = target_ws_url.filter(|s| !s.trim().is_empty()) {
        (ws, None)
    } else {
        let bin = find_browser_binary(browser_path.as_deref())?;
        let port = allocate_free_port().await?;
        let profile = profile_dir(app, "runner")?;

        let mut args = vec![
            format!("--remote-debugging-port={port}"),
            "--remote-allow-origins=*".to_string(),
            format!("--user-data-dir={}", profile.to_string_lossy()),
            "--no-first-run".to_string(),
            "--no-default-browser-check".to_string(),
        ];
        if headless {
            args.push("--headless=new".into());
            args.push("--disable-gpu".into());
        }
        args.push("about:blank".into());

        let mut child = spawn_browser_process(&bin, &args, headless)?;

        let ws_url = match fetch_cdp_ws_url(port).await {
            Ok(u) => u,
            Err(e) => {
                let _ = child.kill();
                return Err(e);
            }
        };
        (ws_url, Some(child))
    };

    let mut client = match CdpClient::connect(&ws_url).await {
        Ok(c) => c,
        Err(e) => {
            if let Some(mut child) = child_opt {
                let _ = child.kill();
            }
            return Err(e);
        }
    };

    if attached_existing {
        let _ = client.call("Page.bringToFront", serde_json::json!({})).await;
    }
    let _ = client.call("Page.enable", serde_json::json!({})).await;
    let _ = client.call("Runtime.enable", serde_json::json!({})).await;
    let _ = client.call("Network.enable", serde_json::json!({})).await;

    let mut step_logs = Vec::new();
    let mut extracted = serde_json::Map::new();
    let mut net_calls: Vec<CapturedNetworkCall> = Vec::new();
    let mut console_errors: Vec<String> = Vec::new();
    let mut pending_net: HashMap<String, (String, String, u16, String)> = HashMap::new();
    let mut final_status = "completed".to_string();
    let mut run_error: Option<String> = None;

    if !attached_existing && !resolved_start.trim().is_empty() {
        let st = Instant::now();
        let nav_res = client
            .call("Page.navigate", serde_json::json!({ "url": resolved_start }))
            .await;
        tokio::time::sleep(Duration::from_millis(1200)).await;
        step_logs.push(StepLog {
            step_id: "start".into(),
            kind: "goto".into(),
            label: format!("Navigate to {resolved_start}"),
            ok: nav_res.is_ok(),
            duration_ms: st.elapsed().as_millis(),
            detail: nav_res.err().unwrap_or_else(|| "Loaded".into()),
        });
    }

    // Helper closure via macro-like block to collect network/console events
    async fn flush_cdp_events(
        client: &mut CdpClient,
        pending_net: &mut HashMap<String, (String, String, u16, String)>,
        net_calls: &mut Vec<CapturedNetworkCall>,
        console_errors: &mut Vec<String>,
    ) {
        for ev in client.drain_events() {
            let method = ev.get("method").and_then(|v| v.as_str()).unwrap_or("");
            let params = ev.get("params").cloned().unwrap_or(serde_json::Value::Null);
            if method == "Runtime.exceptionThrown" {
                let msg = params
                    .get("exceptionDetails")
                    .and_then(|d| d.get("text"))
                    .and_then(|t| t.as_str())
                    .unwrap_or("Runtime exception")
                    .to_string();
                console_errors.push(msg);
            } else if method == "Network.responseReceived" {
                let req_id = params.get("requestId").and_then(|v| v.as_str()).unwrap_or("").to_string();
                let resp = params.get("response").cloned().unwrap_or(serde_json::Value::Null);
                let u = resp.get("url").and_then(|v| v.as_str()).unwrap_or("").to_string();
                let status = resp.get("status").and_then(|v| v.as_u64()).unwrap_or(0) as u16;
                let mime = resp.get("mimeType").and_then(|v| v.as_str()).unwrap_or("").to_string();
                if mime.contains("json") && !req_id.is_empty() {
                    pending_net.insert(req_id, (u, "XHR".into(), status, mime));
                }
            } else if method == "Network.loadingFinished" {
                let req_id = params.get("requestId").and_then(|v| v.as_str()).unwrap_or("");
                if let Some((u, m, status, mime)) = pending_net.remove(req_id) {
                    if net_calls.len() < 60 {
                        let body = client
                            .call("Network.getResponseBody", serde_json::json!({ "requestId": req_id }))
                            .await
                            .ok()
                            .and_then(|b| b.get("body").and_then(|s| s.as_str()).map(String::from))
                            .unwrap_or_default()
                            .chars()
                            .take(8192)
                            .collect();
                        net_calls.push(CapturedNetworkCall {
                            url: u,
                            method: m,
                            status,
                            content_type: mime,
                            body_preview: body,
                        });
                    }
                }
            }
        }
    }

    for step in flow.steps.iter().filter(|s| s.enabled) {
        if let Some(gate_msg) = check_human_gate(&client).await {
            final_status = "paused_human_check".into();
            run_error = Some(format!(
                "{gate_msg}. DevHelper never bypasses CAPTCHAs/verification gates — run in visible mode to sign in manually."
            ));
            break;
        }

        let st_timer = Instant::now();
        let (val_resolved, used_vault) = resolve_template(app, &step.value, &vars);
        let (sel_resolved, _) = resolve_template(app, &step.selector, &vars);
        let out_key = if step.output_key.trim().is_empty() {
            step.id.clone()
        } else {
            step.output_key.trim().to_string()
        };

        let step_res: Result<String, String> = match step.kind.as_str() {
            "goto" => {
                let r = client
                    .call("Page.navigate", serde_json::json!({ "url": val_resolved }))
                    .await;
                tokio::time::sleep(Duration::from_millis(900)).await;
                r.map(|_| format!("Navigated to {val_resolved}"))
            }
            "wait" => {
                let ms = val_resolved.trim().parse::<u64>().unwrap_or(1000).min(30_000);
                tokio::time::sleep(Duration::from_millis(ms)).await;
                Ok(format!("Waited {ms} ms"))
            }
            "wait_for_selector" => {
                let deadline = Instant::now() + Duration::from_millis(step.timeout_ms.max(5000).min(30_000));
                let lookup = js_lookup_snippet(&sel_resolved);
                let mut found = false;
                while Instant::now() < deadline {
                    if let Ok(v) = client.eval_json(&format!("Boolean({lookup})")).await {
                        if v.as_bool() == Some(true) {
                            found = true;
                            break;
                        }
                    }
                    tokio::time::sleep(Duration::from_millis(200)).await;
                }
                if found {
                    Ok(format!("Element appeared: {sel_resolved}"))
                } else {
                    Err(format!("Timed out waiting for selector: {sel_resolved}"))
                }
            }
            "click" => {
                let lookup = js_lookup_snippet(&sel_resolved);
                let js = format!(
                    "(() => {{ const el = {lookup}; if (!el) throw new Error('Selector not found: ' + {}); el.scrollIntoView({{block:'center'}}); el.click(); return true; }})()",
                    serde_json::to_string(&sel_resolved).unwrap_or_default()
                );
                let r = client.eval_json(&js).await;
                tokio::time::sleep(Duration::from_millis(450)).await;
                r.map(|_| format!("Clicked {sel_resolved}"))
            }
            "fill" => {
                let lookup = js_lookup_snippet(&sel_resolved);
                let val_json = serde_json::to_string(&val_resolved).unwrap_or_else(|_| "\"\"".into());
                let js = format!(
                    r#"(() => {{
                      const el = {lookup};
                      if (!el) throw new Error('Input not found');
                      el.focus();
                      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
                        || Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set;
                      if (setter && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) setter.call(el, {val_json});
                      else el.value = {val_json};
                      el.dispatchEvent(new Event('input', {{ bubbles: true }}));
                      el.dispatchEvent(new Event('change', {{ bubbles: true }}));
                      return true;
                    }})()"#
                );
                let r = client.eval_json(&js).await;
                let shown = if step.sensitive || used_vault { "***REDACTED***".into() } else { val_resolved };
                r.map(|_| format!("Filled {sel_resolved} = {shown}"))
            }
            "select" => {
                let lookup = js_lookup_snippet(&sel_resolved);
                let val_json = serde_json::to_string(&val_resolved).unwrap_or_else(|_| "\"\"".into());
                let js = format!(
                    r#"(() => {{
                      const el = {lookup};
                      if (!el) throw new Error('Select element not found');
                      el.value = {val_json};
                      el.dispatchEvent(new Event('change', {{ bubbles: true }}));
                      return true;
                    }})()"#
                );
                client.eval_json(&js).await.map(|_| format!("Selected {val_resolved}"))
            }
            "press" => {
                let lookup = js_lookup_snippet(&sel_resolved);
                let key_json = serde_json::to_string(if val_resolved.is_empty() { "Enter" } else { &val_resolved }).unwrap_or_else(|_| "\"Enter\"".into());
                let js = format!(
                    r#"(() => {{
                      const el = ({lookup}) || document.activeElement || document.body;
                      const k = {key_json};
                      el.dispatchEvent(new KeyboardEvent('keydown', {{ key: k, code: k, bubbles: true }}));
                      el.dispatchEvent(new KeyboardEvent('keyup', {{ key: k, code: k, bubbles: true }}));
                      if (k === 'Enter' && el.form) el.form.requestSubmit ? el.form.requestSubmit() : el.form.submit();
                      return true;
                    }})()"#
                );
                let r = client.eval_json(&js).await;
                tokio::time::sleep(Duration::from_millis(600)).await;
                r.map(|_| format!("Pressed {key_json}"))
            }
            "extract_text" => {
                let lookup = js_lookup_snippet(&sel_resolved);
                let js = format!("(() => {{ const el = {lookup}; return el ? (el.innerText || el.textContent || '').trim() : null; }})()");
                match client.eval_json(&js).await {
                    Ok(v) => {
                        extracted.insert(out_key.clone(), v.clone());
                        Ok(format!("Extracted `{out_key}`"))
                    }
                    Err(e) => Err(e),
                }
            }
            "extract_attr" => {
                let lookup = js_lookup_snippet(&sel_resolved);
                let attr_json = serde_json::to_string(if step.attribute.is_empty() { "href" } else { &step.attribute }).unwrap_or_else(|_| "\"href\"".into());
                let js = format!("(() => {{ const el = {lookup}; return el ? el.getAttribute({attr_json}) : null; }})()");
                match client.eval_json(&js).await {
                    Ok(v) => {
                        extracted.insert(out_key.clone(), v);
                        Ok(format!("Extracted attribute `{out_key}`"))
                    }
                    Err(e) => Err(e),
                }
            }
            "extract_list" => {
                let sel_json = serde_json::to_string(&sel_resolved).unwrap_or_else(|_| "\"\"".into());
                let js = format!("(() => Array.from(document.querySelectorAll({sel_json})).slice(0, 500).map(e => (e.innerText || '').trim()))()");
                match client.eval_json(&js).await {
                    Ok(v) => {
                        let count = v.as_array().map(|a| a.len()).unwrap_or(0);
                        extracted.insert(out_key.clone(), v);
                        Ok(format!("Extracted {count} list items into `{out_key}`"))
                    }
                    Err(e) => Err(e),
                }
            }
            "extract_table" => {
                let lookup = js_lookup_snippet(&sel_resolved);
                let js = format!(
                    r#"(() => {{
                      const tbl = {lookup};
                      if (!tbl) return [];
                      const rows = Array.from(tbl.querySelectorAll('tr'));
                      if (rows.length === 0) return [];
                      const headers = Array.from(rows[0].querySelectorAll('th,td')).map((c, i) => (c.innerText || '').trim() || `col_${{i+1}}`);
                      return rows.slice(1, 500).map(tr => {{
                        const cells = Array.from(tr.querySelectorAll('td,th')).map(c => (c.innerText || '').trim());
                        const obj = {{}};
                        headers.forEach((h, i) => obj[h] = cells[i] ?? '');
                        return obj;
                      }});
                    }})()"#
                );
                match client.eval_json(&js).await {
                    Ok(v) => {
                        let count = v.as_array().map(|a| a.len()).unwrap_or(0);
                        extracted.insert(out_key.clone(), v);
                        Ok(format!("Extracted {count} table rows into `{out_key}`"))
                    }
                    Err(e) => Err(e),
                }
            }
            "eval_js" => match client.eval_json(&val_resolved).await {
                Ok(v) => {
                    extracted.insert(out_key.clone(), v);
                    Ok(format!("Evaluated JS into `{out_key}`"))
                }
                Err(e) => Err(e),
            },
            "capture_network" => {
                flush_cdp_events(&mut client, &mut pending_net, &mut net_calls, &mut console_errors).await;
                let needle = val_resolved.to_lowercase();
                let matched: Vec<serde_json::Value> = net_calls
                    .iter()
                    .filter(|c| needle.is_empty() || c.url.to_lowercase().contains(&needle))
                    .map(|c| {
                        serde_json::from_str::<serde_json::Value>(&c.body_preview)
                            .unwrap_or_else(|_| serde_json::Value::String(c.body_preview.clone()))
                    })
                    .collect();
                let count = matched.len();
                extracted.insert(out_key.clone(), serde_json::Value::Array(matched));
                Ok(format!("Captured {count} JSON network payload(s) into `{out_key}`"))
            }
            "hover" => {
                let lookup = js_lookup_snippet(&sel_resolved);
                let js = format!(
                    r#"(() => {{
                      const el = {lookup};
                      if (!el) throw new Error('Element not found for hover');
                      el.scrollIntoView({{ block: 'center' }});
                      for (const evt of ['mouseover', 'mouseenter', 'mousemove']) {{
                        el.dispatchEvent(new MouseEvent(evt, {{ bubbles: true, cancelable: true, view: window }}));
                      }}
                      return true;
                    }})()"#
                );
                let r = client.eval_json(&js).await;
                tokio::time::sleep(Duration::from_millis(300)).await;
                r.map(|_| format!("Hovered {sel_resolved}"))
            }
            "scroll_to" => {
                let js = if !sel_resolved.trim().is_empty() {
                    let lookup = js_lookup_snippet(&sel_resolved);
                    format!("(() => {{ const el = {lookup}; if (!el) throw new Error('Element not found'); el.scrollIntoView({{ behavior: 'smooth', block: 'center' }}); return true; }})()")
                } else if val_resolved.trim().eq_ignore_ascii_case("bottom") {
                    "(() => { window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }); return true; })()".into()
                } else if val_resolved.trim().eq_ignore_ascii_case("top") {
                    "(() => { window.scrollTo({ top: 0, behavior: 'smooth' }); return true; })()".into()
                } else {
                    let px = val_resolved.trim().parse::<i64>().unwrap_or(600);
                    format!("(() => {{ window.scrollBy({{ top: {px}, behavior: 'smooth' }}); return true; }})()")
                };
                let r = client.eval_json(&js).await;
                tokio::time::sleep(Duration::from_millis(400)).await;
                r.map(|_| "Scrolled page".into())
            }
            "handle_dialog" => {
                let accept = !val_resolved.trim().eq_ignore_ascii_case("dismiss");
                let prompt_text = if accept && !val_resolved.trim().is_empty() && !val_resolved.trim().eq_ignore_ascii_case("accept") {
                    Some(val_resolved.clone())
                } else {
                    None
                };
                let mut params = serde_json::json!({ "accept": accept });
                if let Some(txt) = prompt_text {
                    params["promptText"] = serde_json::Value::String(txt);
                }
                let _ = client.call("Page.handleJavaScriptDialog", params).await;
                Ok(format!("Dialog handler ({})", if accept { "accept" } else { "dismiss" }))
            }
            "dismiss_popup" => {
                let custom = if sel_resolved.trim().is_empty() {
                    "[aria-label*='close' i], [aria-label*='dismiss' i], button.close, .modal-close, [data-dismiss='modal'], #onetrust-accept-btn-handler, button[id*='accept' i], button[class*='cookie' i]".to_string()
                } else {
                    sel_resolved.clone()
                };
                let sel_json = serde_json::to_string(&custom).unwrap_or_else(|_| "\"\"".into());
                let js = format!(
                    r#"(() => {{
                      const list = Array.from(document.querySelectorAll({sel_json}));
                      let clicked = 0;
                      for (const el of list.slice(0, 5)) {{
                        const rect = el.getBoundingClientRect();
                        if (rect.width > 0 && rect.height > 0) {{ el.click(); clicked++; }}
                      }}
                      document.dispatchEvent(new KeyboardEvent('keydown', {{ key: 'Escape', code: 'Escape', bubbles: true }}));
                      return clicked;
                    }})()"#
                );
                let r = client.eval_json(&js).await;
                tokio::time::sleep(Duration::from_millis(300)).await;
                r.map(|v| format!("Dismissed popup(s) (clicked {})", v.as_i64().unwrap_or(0)))
            }
            "switch_tab" => {
                let port = ws_url
                    .split("://")
                    .nth(1)
                    .and_then(|rest| rest.split('/').next())
                    .and_then(|host_port| host_port.rsplit(':').next())
                    .and_then(|p| p.parse::<u16>().ok())
                    .unwrap_or(9222);
                let tabs = query_cdp_tabs_on_port(port).await;
                let needle = val_resolved.trim().to_lowercase();
                let target_ws: Option<String> = tabs
                    .into_iter()
                    .find(|t| {
                        if t.ws_url.is_empty() { return false; }
                        if needle.is_empty() { return t.ws_url != ws_url; }
                        t.title.to_lowercase().contains(&needle) || t.url.to_lowercase().contains(&needle)
                    })
                    .map(|t| t.ws_url);
                if let Some(new_ws) = target_ws {
                    client = CdpClient::connect(&new_ws).await?;
                    let _ = client.call("Page.bringToFront", serde_json::json!({})).await;
                    let _ = client.call("Page.enable", serde_json::json!({})).await;
                    let _ = client.call("Runtime.enable", serde_json::json!({})).await;
                    let _ = client.call("Network.enable", serde_json::json!({})).await;
                    Ok(format!("Switched active tab to {new_ws}"))
                } else {
                    Err("No matching open tab/popup found".into())
                }
            }
            "extract_images" => {
                let target_sel = if sel_resolved.trim().is_empty() { "img" } else { sel_resolved.trim() };
                let sel_json = serde_json::to_string(target_sel).unwrap_or_else(|_| "\"img\"".into());
                let js = format!(
                    r#"(() => Array.from(document.querySelectorAll({sel_json})).slice(0, 300).map(img => ({{
                      src: img.currentSrc || img.src || img.getAttribute('data-src') || '',
                      alt: (img.alt || '').trim(),
                      width: img.naturalWidth || img.width || 0,
                      height: img.naturalHeight || img.height || 0
                    }})).filter(i => i.src))()"#
                );
                match client.eval_json(&js).await {
                    Ok(v) => {
                        let count = v.as_array().map(|a| a.len()).unwrap_or(0);
                        extracted.insert(out_key.clone(), v);
                        Ok(format!("Extracted {count} image(s) into `{out_key}`"))
                    }
                    Err(e) => Err(e),
                }
            }
            "extract_links" => {
                let target_sel = if sel_resolved.trim().is_empty() { "a[href]" } else { sel_resolved.trim() };
                let sel_json = serde_json::to_string(target_sel).unwrap_or_else(|_| "\"a[href]\"".into());
                let js = format!(
                    r#"(() => Array.from(document.querySelectorAll({sel_json})).slice(0, 400).map(a => ({{
                      label: (a.innerText || a.getAttribute('aria-label') || '').trim(),
                      href: a.href || a.getAttribute('href') || ''
                    }})).filter(l => l.href))()"#
                );
                match client.eval_json(&js).await {
                    Ok(v) => {
                        let count = v.as_array().map(|a| a.len()).unwrap_or(0);
                        extracted.insert(out_key.clone(), v);
                        Ok(format!("Extracted {count} link(s) into `{out_key}`"))
                    }
                    Err(e) => Err(e),
                }
            }
            "extract_metadata" => {
                let js = r#"(() => {
                  const og = {};
                  document.querySelectorAll('meta[property^="og:"], meta[name]').forEach(m => {
                    const k = m.getAttribute('property') || m.getAttribute('name');
                    const v = m.getAttribute('content');
                    if (k && v) og[k] = v;
                  });
                  const jsonLd = Array.from(document.querySelectorAll('script[type="application/ld+json"]')).map(s => {
                    try { return JSON.parse(s.textContent || '{}'); } catch { return s.textContent; }
                  });
                  return {
                    title: document.title,
                    url: location.href,
                    canonical: document.querySelector('link[rel="canonical"]')?.href || '',
                    meta: og,
                    jsonLd
                  };
                })()"#;
                match client.eval_json(js).await {
                    Ok(v) => {
                        extracted.insert(out_key.clone(), v);
                        Ok(format!("Extracted page metadata into `{out_key}`"))
                    }
                    Err(e) => Err(e),
                }
            }
            other => Err(format!("Unsupported step kind: {other}")),
        };

        flush_cdp_events(&mut client, &mut pending_net, &mut net_calls, &mut console_errors).await;

        match step_res {
            Ok(detail) => step_logs.push(StepLog {
                step_id: step.id.clone(),
                kind: step.kind.clone(),
                label: step.label.clone(),
                ok: true,
                duration_ms: st_timer.elapsed().as_millis(),
                detail,
            }),
            Err(err_msg) => {
                step_logs.push(StepLog {
                    step_id: step.id.clone(),
                    kind: step.kind.clone(),
                    label: step.label.clone(),
                    ok: false,
                    duration_ms: st_timer.elapsed().as_millis(),
                    detail: err_msg.clone(),
                });
                final_status = "failed".into();
                run_error = Some(err_msg);
                break;
            }
        }
    }

    flush_cdp_events(&mut client, &mut pending_net, &mut net_calls, &mut console_errors).await;

    let final_url = client
        .eval_json("location.href")
        .await
        .ok()
        .and_then(|v| v.as_str().map(String::from))
        .unwrap_or(resolved_start);
    let page_title = client
        .eval_json("document.title")
        .await
        .ok()
        .and_then(|v| v.as_str().map(String::from))
        .unwrap_or_default();
    let screenshot_b64 = client
        .call("Page.captureScreenshot", serde_json::json!({ "format": "png" }))
        .await
        .ok()
        .and_then(|v| v.get("data").and_then(|d| d.as_str()).map(String::from))
        .unwrap_or_default();

    // Only kill automated browser if spawned by DevHelper and not paused on human check
    if let Some(mut child) = child_opt.take() {
        if headless || final_status != "paused_human_check" {
            drop(client);
            let _ = child.kill();
        } else {
            std::mem::forget(client);
        }
    } else {
        drop(client);
    }

    let extracted_value = serde_json::Value::Object(extracted);
    let extracted_str = serde_json::to_string(&extracted_value).unwrap_or_else(|_| "{}".into());
    let content_hash = compute_sha256_hex(&extracted_str);

    let (changed_from_prev, diff_summary) = save_run_and_diff(
        app,
        &AutomationRunResult {
            id: run_id.clone(),
            flow_id: flow.id.clone(),
            flow_name: flow.name.clone(),
            status: final_status.clone(),
            started_at: started_ms,
            duration_ms: timer.elapsed().as_millis(),
            final_url: final_url.clone(),
            page_title: page_title.clone(),
            extracted_data: extracted_value.clone(),
            network_calls: net_calls.clone(),
            step_logs: step_logs.clone(),
            console_errors: console_errors.clone(),
            content_hash: content_hash.clone(),
            changed_from_prev: false,
            diff_summary: String::new(),
            screenshot_b64: screenshot_b64.clone(),
            error: run_error.clone(),
        },
    )?;

    let final_result = AutomationRunResult {
        id: run_id,
        flow_id: flow.id.clone(),
        flow_name: flow.name.clone(),
        status: final_status,
        started_at: started_ms,
        duration_ms: timer.elapsed().as_millis(),
        final_url,
        page_title,
        extracted_data: extracted_value,
        network_calls: net_calls,
        step_logs,
        console_errors,
        content_hash,
        changed_from_prev,
        diff_summary,
        screenshot_b64,
        error: run_error,
    };
    let _ = app.emit(EVENT_RUN_COMPLETE, &final_result);
    Ok(final_result)
}

pub fn compute_sha256_hex(input: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(input.as_bytes());
    let bytes = hasher.finalize();
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn save_run_and_diff(app: &AppHandle, run: &AutomationRunResult) -> Result<(bool, String), String> {
    let conn = open_db(app)?;
    let prev_hash: Option<(String, String)> = conn
        .query_row(
            "SELECT content_hash, extracted_json FROM automation_runs WHERE flow_id = ?1 AND status = 'completed' ORDER BY started_at DESC LIMIT 1",
            params![run.flow_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .ok();

    let (changed, diff_summary) = match prev_hash {
        None => (false, "Baseline run captured.".into()),
        Some((old_h, _)) if old_h == run.content_hash => (false, "No data change since previous run.".into()),
        Some((old_h, old_json)) => (
            true,
            format!(
                "Extracted output changed (hash {} -> {}, prev {} bytes).",
                &old_h[..8.min(old_h.len())],
                &run.content_hash[..8.min(run.content_hash.len())],
                old_json.len()
            ),
        ),
    };

    conn.execute(
        "INSERT INTO automation_runs (id, flow_id, flow_name, status, started_at, duration_ms, final_url, page_title, extracted_json, network_json, step_logs_json, console_errors_json, content_hash, changed_from_prev, diff_summary, screenshot_b64, error)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17)",
        params![
            run.id,
            run.flow_id,
            run.flow_name,
            run.status,
            run.started_at as i64,
            run.duration_ms as i64,
            run.final_url,
            run.page_title,
            serde_json::to_string(&run.extracted_data).unwrap_or_else(|_| "{}".into()),
            serde_json::to_string(&run.network_calls).unwrap_or_else(|_| "[]".into()),
            serde_json::to_string(&run.step_logs).unwrap_or_else(|_| "[]".into()),
            serde_json::to_string(&run.console_errors).unwrap_or_else(|_| "[]".into()),
            run.content_hash,
            if changed { 1 } else { 0 },
            diff_summary,
            run.screenshot_b64,
            run.error
        ],
    )
    .map_err(|e| format!("Failed saving automation run: {e}"))?;

    Ok((changed, diff_summary))
}

#[tauri::command]
pub async fn run_browser_flow(
    app: AppHandle,
    flow: AutomationFlow,
    vars: Option<HashMap<String, String>>,
    headless: Option<bool>,
    browser_path: Option<String>,
    target_ws_url: Option<String>,
) -> Result<AutomationRunResult, String> {
    execute_flow_core(
        &app,
        &flow,
        vars.unwrap_or_default(),
        headless,
        browser_path,
        target_ws_url,
    )
    .await
}

// ============================================================================
// SQLite Flow & Run Persistence Commands
// ============================================================================

#[tauri::command]
pub fn save_automation_flow(app: AppHandle, mut flow: AutomationFlow) -> Result<AutomationFlow, String> {
    flow.updated_at = now_ms();
    let conn = open_db(&app)?;
    let json_def = serde_json::to_string(&flow).map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO automation_flows (id, name, json_def, schedule_enabled, schedule_minutes, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT(id) DO UPDATE SET name=excluded.name, json_def=excluded.json_def, schedule_enabled=excluded.schedule_enabled, schedule_minutes=excluded.schedule_minutes, updated_at=excluded.updated_at",
        params![
            flow.id,
            flow.name,
            json_def,
            if flow.schedule_enabled { 1 } else { 0 },
            flow.schedule_minutes as i64,
            flow.updated_at as i64
        ],
    )
    .map_err(|e| format!("Failed saving flow: {e}"))?;
    Ok(flow)
}

#[tauri::command]
pub fn list_automation_flows(app: AppHandle) -> Result<Vec<AutomationFlow>, String> {
    let conn = open_db(&app)?;
    let mut stmt = conn
        .prepare("SELECT json_def FROM automation_flows ORDER BY updated_at DESC")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| r.get::<_, String>(0))
        .map_err(|e| e.to_string())?;
    let mut flows = Vec::new();
    for row in rows.flatten() {
        if let Ok(f) = serde_json::from_str::<AutomationFlow>(&row) {
            flows.push(f);
        }
    }
    Ok(flows)
}

#[tauri::command]
pub fn delete_automation_flow(app: AppHandle, id: String) -> Result<(), String> {
    let conn = open_db(&app)?;
    conn.execute("DELETE FROM automation_flows WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn list_automation_runs(app: AppHandle, flow_id: Option<String>, limit: Option<usize>) -> Result<Vec<AutomationRunResult>, String> {
    let conn = open_db(&app)?;
    let cap = limit.unwrap_or(50).min(200) as i64;
    let sql = if flow_id.is_some() {
        "SELECT id, flow_id, flow_name, status, started_at, duration_ms, final_url, page_title, extracted_json, network_json, step_logs_json, console_errors_json, content_hash, changed_from_prev, diff_summary, screenshot_b64, error
         FROM automation_runs WHERE flow_id = ?1 ORDER BY started_at DESC LIMIT ?2"
    } else {
        "SELECT id, flow_id, flow_name, status, started_at, duration_ms, final_url, page_title, extracted_json, network_json, step_logs_json, console_errors_json, content_hash, changed_from_prev, diff_summary, screenshot_b64, error
         FROM automation_runs ORDER BY started_at DESC LIMIT ?1"
    };

    let mut stmt = conn.prepare(sql).map_err(|e| e.to_string())?;
    let mapper = |r: &rusqlite::Row<'_>| -> rusqlite::Result<AutomationRunResult> {
        let ext_s: String = r.get(8)?;
        let net_s: String = r.get(9)?;
        let log_s: String = r.get(10)?;
        let err_s: String = r.get(11)?;
        let changed: i64 = r.get(13)?;
        Ok(AutomationRunResult {
            id: r.get(0)?,
            flow_id: r.get(1)?,
            flow_name: r.get(2)?,
            status: r.get(3)?,
            started_at: r.get::<_, i64>(4)? as u64,
            duration_ms: r.get::<_, i64>(5)? as u128,
            final_url: r.get(6)?,
            page_title: r.get(7)?,
            extracted_data: serde_json::from_str(&ext_s).unwrap_or(serde_json::Value::Null),
            network_calls: serde_json::from_str(&net_s).unwrap_or_default(),
            step_logs: serde_json::from_str(&log_s).unwrap_or_default(),
            console_errors: serde_json::from_str(&err_s).unwrap_or_default(),
            content_hash: r.get(12)?,
            changed_from_prev: changed != 0,
            diff_summary: r.get(14)?,
            screenshot_b64: r.get(15)?,
            error: r.get(16)?,
        })
    };

    let mut out = Vec::new();
    if let Some(fid) = flow_id {
        let rows = stmt.query_map(params![fid, cap], mapper).map_err(|e| e.to_string())?;
        for item in rows.flatten() {
            out.push(item);
        }
    } else {
        let rows = stmt.query_map(params![cap], mapper).map_err(|e| e.to_string())?;
        for item in rows.flatten() {
            out.push(item);
        }
    }
    Ok(out)
}

#[tauri::command]
pub fn clear_automation_runs(app: AppHandle, flow_id: Option<String>) -> Result<(), String> {
    let conn = open_db(&app)?;
    if let Some(fid) = flow_id {
        conn.execute("DELETE FROM automation_runs WHERE flow_id = ?1", params![fid])
            .map_err(|e| e.to_string())?;
    } else {
        conn.execute("DELETE FROM automation_runs", [])
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

// ============================================================================
// Background Collector Scheduler & Local HTTP Trigger API (:9380)
// ============================================================================

#[tauri::command]
pub fn start_automation_scheduler(
    app: AppHandle,
    state: tauri::State<'_, BrowserAutoState>,
) -> Result<BackgroundServiceStatus, String> {
    let mut g = state.inner.lock().map_err(|_| "State lock poisoned".to_string())?;
    if g.scheduler_running {
        return Ok(BackgroundServiceStatus {
            running: true,
            port: None,
            detail: "Background collector scheduler already active".into(),
        });
    }
    let (tx, mut rx) = oneshot::channel::<()>();
    g.scheduler_tx = Some(tx);
    g.scheduler_running = true;
    let shared = state.inner.clone();

    tokio::spawn(async move {
        let mut last_triggered: HashMap<String, u64> = HashMap::new();
        loop {
            tokio::select! {
                _ = &mut rx => break,
                _ = tokio::time::sleep(Duration::from_secs(20)) => {
                    if let Ok(flows) = list_automation_flows(app.clone()) {
                        let now = now_ms();
                        for flow in flows.into_iter().filter(|f| f.schedule_enabled && f.schedule_minutes > 0) {
                            let interval_ms = flow.schedule_minutes * 60_000;
                            let prev = last_triggered.get(&flow.id).copied().unwrap_or(0);
                            if now.saturating_sub(prev) >= interval_ms {
                                last_triggered.insert(flow.id.clone(), now);
                                let app_run = app.clone();
                                tokio::spawn(async move {
                                    let _ = execute_flow_core(&app_run, &flow, HashMap::new(), Some(true), None, None).await;
                                });
                            }
                        }
                    }
                }
            }
        }
        if let Ok(mut g) = shared.lock() {
            g.scheduler_running = false;
            g.scheduler_tx = None;
        }
    });

    Ok(BackgroundServiceStatus {
        running: true,
        port: None,
        detail: "Background collector scheduler started (20s polling cadence)".into(),
    })
}

#[tauri::command]
pub fn stop_automation_scheduler(state: tauri::State<'_, BrowserAutoState>) -> Result<BackgroundServiceStatus, String> {
    let tx = {
        let mut g = state.inner.lock().map_err(|_| "State lock poisoned".to_string())?;
        g.scheduler_running = false;
        g.scheduler_tx.take()
    };
    if let Some(ch) = tx {
        let _ = ch.send(());
    }
    Ok(BackgroundServiceStatus {
        running: false,
        port: None,
        detail: "Background collector scheduler stopped".into(),
    })
}

#[tauri::command]
pub fn automation_scheduler_status(state: tauri::State<'_, BrowserAutoState>) -> Result<BackgroundServiceStatus, String> {
    let g = state.inner.lock().map_err(|_| "State lock poisoned".to_string())?;
    Ok(BackgroundServiceStatus {
        running: g.scheduler_running,
        port: None,
        detail: if g.scheduler_running { "Running".into() } else { "Stopped".into() },
    })
}

#[tauri::command]
pub async fn start_automation_api_server(
    app: AppHandle,
    port: u16,
    state: tauri::State<'_, BrowserAutoState>,
) -> Result<BackgroundServiceStatus, String> {
    if port == 0 {
        return Err("API server port must be > 0".into());
    }
    {
        let g = state.inner.lock().map_err(|_| "State lock poisoned".to_string())?;
        if g.api_port.is_some() {
            return Err("Automation HTTP Trigger API is already running".into());
        }
    }

    let listener = TcpListener::bind(("127.0.0.1", port))
        .await
        .map_err(|e| format!("Failed binding automation API on 127.0.0.1:{port}: {e}"))?;
    let actual_port = listener.local_addr().map(|a| a.port()).unwrap_or(port);
    let (tx, mut rx) = oneshot::channel::<()>();

    {
        let mut g = state.inner.lock().map_err(|_| "State lock poisoned".to_string())?;
        g.api_port = Some(actual_port);
        g.api_tx = Some(tx);
    }

    let shared = state.inner.clone();
    tokio::spawn(async move {
        loop {
            tokio::select! {
                _ = &mut rx => break,
                accepted = listener.accept() => {
                    let Ok((stream, _)) = accepted else { break };
                    let app_clone = app.clone();
                    tokio::spawn(async move {
                        let _ = handle_api_request(stream, app_clone).await;
                    });
                }
            }
        }
        if let Ok(mut g) = shared.lock() {
            g.api_port = None;
            g.api_tx = None;
        }
    });

    Ok(BackgroundServiceStatus {
        running: true,
        port: Some(actual_port),
        detail: format!("http://127.0.0.1:{actual_port}/run/<flow_id>"),
    })
}

#[tauri::command]
pub fn stop_automation_api_server(state: tauri::State<'_, BrowserAutoState>) -> Result<BackgroundServiceStatus, String> {
    let tx = {
        let mut g = state.inner.lock().map_err(|_| "State lock poisoned".to_string())?;
        g.api_port = None;
        g.api_tx.take()
    };
    if let Some(ch) = tx {
        let _ = ch.send(());
    }
    Ok(BackgroundServiceStatus {
        running: false,
        port: None,
        detail: "Stopped".into(),
    })
}

#[tauri::command]
pub fn automation_api_status(state: tauri::State<'_, BrowserAutoState>) -> Result<BackgroundServiceStatus, String> {
    let g = state.inner.lock().map_err(|_| "State lock poisoned".to_string())?;
    Ok(BackgroundServiceStatus {
        running: g.api_port.is_some(),
        port: g.api_port,
        detail: g
            .api_port
            .map(|p| format!("http://127.0.0.1:{p}/run/<flow_id>"))
            .unwrap_or_else(|| "Stopped".into()),
    })
}

async fn handle_api_request(mut stream: TcpStream, app: AppHandle) -> std::io::Result<()> {
    let mut buf = vec![0u8; 65_536];
    let n = stream.read(&mut buf).await?;
    if n == 0 {
        return Ok(());
    }
    let raw = String::from_utf8_lossy(&buf[..n]);
    let (head, body) = raw.split_once("\r\n\r\n").unwrap_or((&raw, ""));
    let line0 = head.lines().next().unwrap_or("");
    let mut parts = line0.split_whitespace();
    let method = parts.next().unwrap_or("GET");
    let path = parts.next().unwrap_or("/");

    if path == "/flows" {
        let flows = list_automation_flows(app).unwrap_or_default();
        let json = serde_json::to_string_pretty(&flows).unwrap_or_else(|_| "[]".into());
        return write_json_response(&mut stream, 200, &json).await;
    }

    if method.eq_ignore_ascii_case("POST") {
        if let Some(flow_id) = path.strip_prefix("/run/") {
            let flow_id = flow_id.split('?').next().unwrap_or("").trim();
            let flows = list_automation_flows(app.clone()).unwrap_or_default();
            if let Some(flow) = flows.into_iter().find(|f| f.id == flow_id) {
                let req_body: serde_json::Value = serde_json::from_str(body.trim()).unwrap_or(serde_json::Value::Null);
                let mut vars = HashMap::new();
                if let Some(obj) = req_body.get("vars").and_then(|v| v.as_object()) {
                    for (k, v) in obj {
                        if let Some(s) = v.as_str() {
                            vars.insert(k.clone(), s.to_string());
                        } else {
                            vars.insert(k.clone(), v.to_string());
                        }
                    }
                }
                let headless = req_body.get("headless").and_then(|v| v.as_bool()).or(Some(true));
                match execute_flow_core(&app, &flow, vars, headless, None, None).await {
                    Ok(res) => {
                        let json = serde_json::to_string_pretty(&res).unwrap_or_else(|_| "{}".into());
                        return write_json_response(&mut stream, 200, &json).await;
                    }
                    Err(e) => {
                        let json = serde_json::json!({ "error": e }).to_string();
                        return write_json_response(&mut stream, 500, &json).await;
                    }
                }
            } else {
                let json = serde_json::json!({ "error": format!("Flow '{flow_id}' not found") }).to_string();
                return write_json_response(&mut stream, 404, &json).await;
            }
        }
    }

    let help = serde_json::json!({
        "service": "DevHelper Browser Automation API",
        "endpoints": ["GET /flows", "POST /run/<flow_id>"]
    })
    .to_string();
    write_json_response(&mut stream, 200, &help).await
}

async fn write_json_response(stream: &mut TcpStream, status: u16, json: &str) -> std::io::Result<()> {
    let reason = if status == 200 { "OK" } else if status == 404 { "Not Found" } else { "Error" };
    let resp = format!(
        "HTTP/1.1 {status} {reason}\r\nContent-Type: application/json\r\nAccess-Control-Allow-Origin: *\r\nContent-Length: {}\r\n\r\n{}",
        json.len(),
        json
    );
    stream.write_all(resp.as_bytes()).await
}

// ============================================================================
// 1-Click CDP Web Performance, Console, Cookie, Security Header & A11y Audit
// ============================================================================

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AuditFinding {
    pub category: String, // Performance | Security | Cookies | Accessibility | Network
    pub severity: String, // pass | warn | fail
    pub message: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WebAuditReport {
    pub url: String,
    pub final_url: String,
    pub title: String,
    pub score: u8,
    pub duration_ms: u128,
    pub ttfb_ms: f64,
    pub dom_content_loaded_ms: f64,
    pub load_ms: f64,
    pub console_errors: Vec<String>,
    pub failed_requests: Vec<String>,
    pub security_headers: HashMap<String, String>,
    pub cookie_count: usize,
    pub insecure_cookies: Vec<String>,
    pub a11y_issues: Vec<String>,
    pub findings: Vec<AuditFinding>,
    pub screenshot_b64: String,
}

#[tauri::command]
pub async fn audit_webpage(
    app: AppHandle,
    url: String,
    browser_path: Option<String>,
) -> Result<WebAuditReport, String> {
    let target = url.trim().to_string();
    if target.is_empty() {
        return Err("Target URL is required".into());
    }
    let timer = Instant::now();
    let bin = find_browser_binary(browser_path.as_deref())?;
    let port = allocate_free_port().await?;
    let profile = profile_dir(&app, "audit")?;

    let args = vec![
        format!("--remote-debugging-port={port}"),
        "--remote-allow-origins=*".to_string(),
        format!("--user-data-dir={}", profile.to_string_lossy()),
        "--no-first-run".to_string(),
        "--no-default-browser-check".to_string(),
        "--headless=new".to_string(),
        "--disable-gpu".to_string(),
        "about:blank".to_string(),
    ];
    let mut child = spawn_browser_process(&bin, &args, true)?;

    let ws_url = match fetch_cdp_ws_url(port).await {
        Ok(u) => u,
        Err(e) => {
            let _ = child.kill();
            return Err(e);
        }
    };

    let mut client = match CdpClient::connect(&ws_url).await {
        Ok(c) => c,
        Err(e) => {
            let _ = child.kill();
            return Err(e);
        }
    };

    let _ = client.call("Page.enable", serde_json::json!({})).await;
    let _ = client.call("Runtime.enable", serde_json::json!({})).await;
    let _ = client.call("Network.enable", serde_json::json!({})).await;

    let _ = client
        .call("Page.navigate", serde_json::json!({ "url": target }))
        .await?;
    tokio::time::sleep(Duration::from_millis(2400)).await;

    let mut console_errors = Vec::new();
    let mut failed_requests = Vec::new();
    let mut security_headers: HashMap<String, String> = HashMap::new();

    for ev in client.drain_events() {
        let method = ev.get("method").and_then(|v| v.as_str()).unwrap_or("");
        let params = ev.get("params").cloned().unwrap_or(serde_json::Value::Null);
        if method == "Runtime.exceptionThrown" {
            let txt = params
                .get("exceptionDetails")
                .and_then(|d| d.get("text"))
                .and_then(|t| t.as_str())
                .unwrap_or("Uncaught JS exception")
                .to_string();
            console_errors.push(txt);
        } else if method == "Network.responseReceived" {
            let resp = params.get("response").cloned().unwrap_or(serde_json::Value::Null);
            let status = resp.get("status").and_then(|v| v.as_u64()).unwrap_or(0);
            let r_url = resp.get("url").and_then(|v| v.as_str()).unwrap_or("");
            let r_type = params.get("type").and_then(|v| v.as_str()).unwrap_or("");
            if status >= 400 {
                failed_requests.push(format!("HTTP {status} — {r_url}"));
            }
            if r_type == "Document" && security_headers.is_empty() {
                if let Some(hdrs) = resp.get("headers").and_then(|h| h.as_object()) {
                    for (k, v) in hdrs {
                        let kl = k.to_ascii_lowercase();
                        if matches!(
                            kl.as_str(),
                            "content-security-policy"
                                | "strict-transport-security"
                                | "x-frame-options"
                                | "x-content-type-options"
                                | "referrer-policy"
                                | "permissions-policy"
                        ) {
                            security_headers.insert(k.clone(), v.as_str().unwrap_or("").to_string());
                        }
                    }
                }
            }
        }
    }

    let dom_audit_js = r#"(() => {
      const nav = performance.getEntriesByType('navigation')[0];
      const ttfb = nav ? Math.max(0, nav.responseStart - nav.requestStart) : 0;
      const dcl = nav ? Math.max(0, nav.domContentLoadedEventEnd - nav.startTime) : 0;
      const load = nav ? Math.max(0, nav.loadEventEnd - nav.startTime) : 0;

      const issues = [];
      if (!document.title || !document.title.trim()) issues.push('Missing document <title>');
      if (!document.documentElement.lang) issues.push('Missing <html lang="..."> attribute');
      const noAlt = Array.from(document.querySelectorAll('img')).filter(i => !i.hasAttribute('alt')).length;
      if (noAlt > 0) issues.push(`${noAlt} <img> element(s) missing alt attribute`);
      const unlabeledInputs = Array.from(document.querySelectorAll('input:not([type=hidden]),select,textarea'))
        .filter(el => !el.id && !el.getAttribute('aria-label') && !el.getAttribute('placeholder')).length;
      if (unlabeledInputs > 0) issues.push(`${unlabeledInputs} form input(s) missing label/aria-label`);
      const emptyBtns = Array.from(document.querySelectorAll('button')).filter(b => !(b.innerText || b.getAttribute('aria-label') || '').trim()).length;
      if (emptyBtns > 0) issues.push(`${emptyBtns} <button> element(s) have empty accessible label`);

      return {
        finalUrl: location.href,
        title: document.title || '',
        ttfb, dcl, load,
        issues
      };
    })()"#;

    let audit_val = client.eval_json(dom_audit_js).await.unwrap_or(serde_json::Value::Null);
    let final_url = audit_val.get("finalUrl").and_then(|v| v.as_str()).unwrap_or(&target).to_string();
    let title = audit_val.get("title").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let ttfb_ms = audit_val.get("ttfb").and_then(|v| v.as_f64()).unwrap_or(0.0);
    let dom_content_loaded_ms = audit_val.get("dcl").and_then(|v| v.as_f64()).unwrap_or(0.0);
    let load_ms = audit_val.get("load").and_then(|v| v.as_f64()).unwrap_or(0.0);
    let a11y_issues: Vec<String> = audit_val
        .get("issues")
        .and_then(|v| v.as_array())
        .map(|arr| arr.iter().filter_map(|x| x.as_str().map(String::from)).collect())
        .unwrap_or_default();

    let cookies_val = client.call("Network.getCookies", serde_json::json!({})).await.unwrap_or(serde_json::Value::Null);
    let cookies = cookies_val.get("cookies").and_then(|v| v.as_array()).cloned().unwrap_or_default();
    let cookie_count = cookies.len();
    let mut insecure_cookies = Vec::new();
    for c in cookies {
        let name = c.get("name").and_then(|v| v.as_str()).unwrap_or("cookie");
        let http_only = c.get("httpOnly").and_then(|v| v.as_bool()).unwrap_or(false);
        let secure = c.get("secure").and_then(|v| v.as_bool()).unwrap_or(false);
        if !http_only || (!secure && final_url.starts_with("https://")) {
            insecure_cookies.push(format!("{name} (httpOnly={http_only}, secure={secure})"));
        }
    }

    let screenshot_b64 = client
        .call("Page.captureScreenshot", serde_json::json!({ "format": "png" }))
        .await
        .ok()
        .and_then(|v| v.get("data").and_then(|d| d.as_str()).map(String::from))
        .unwrap_or_default();

    drop(client);
    let _ = child.kill();

    let mut score: i32 = 100;
    let mut findings = Vec::new();

    if !console_errors.is_empty() {
        score -= (console_errors.len() as i32 * 8).min(24);
        findings.push(AuditFinding {
            category: "Console".into(),
            severity: "fail".into(),
            message: format!("{} uncaught JavaScript exception(s)", console_errors.len()),
        });
    } else {
        findings.push(AuditFinding {
            category: "Console".into(),
            severity: "pass".into(),
            message: "Zero runtime JavaScript exceptions".into(),
        });
    }

    if !failed_requests.is_empty() {
        score -= (failed_requests.len() as i32 * 6).min(24);
        findings.push(AuditFinding {
            category: "Network".into(),
            severity: "fail".into(),
            message: format!("{} HTTP >=400 asset/API failure(s)", failed_requests.len()),
        });
    }

    for hdr in ["content-security-policy", "x-content-type-options", "x-frame-options"] {
        if !security_headers.keys().any(|k| k.eq_ignore_ascii_case(hdr)) {
            score -= 5;
            findings.push(AuditFinding {
                category: "Security".into(),
                severity: "warn".into(),
                message: format!("Missing recommended response header: {hdr}"),
            });
        }
    }

    if !insecure_cookies.is_empty() {
        score -= 8;
        findings.push(AuditFinding {
            category: "Cookies".into(),
            severity: "warn".into(),
            message: format!("{} cookie(s) missing HttpOnly or Secure flag", insecure_cookies.len()),
        });
    }

    if !a11y_issues.is_empty() {
        score -= (a11y_issues.len() as i32 * 5).min(20);
        for iss in &a11y_issues {
            findings.push(AuditFinding {
                category: "Accessibility".into(),
                severity: "warn".into(),
                message: iss.clone(),
            });
        }
    } else {
        findings.push(AuditFinding {
            category: "Accessibility".into(),
            severity: "pass".into(),
            message: "All baseline accessibility checks passed".into(),
        });
    }

    if ttfb_ms > 800.0 {
        score -= 6;
        findings.push(AuditFinding {
            category: "Performance".into(),
            severity: "warn".into(),
            message: format!("Slow TTFB ({ttfb_ms:.0} ms)"),
        });
    } else {
        findings.push(AuditFinding {
            category: "Performance".into(),
            severity: "pass".into(),
            message: format!("Fast TTFB ({ttfb_ms:.0} ms), DOM loaded in {dom_content_loaded_ms:.0} ms"),
        });
    }

    Ok(WebAuditReport {
        url: target,
        final_url,
        title,
        score: score.clamp(0, 100) as u8,
        duration_ms: timer.elapsed().as_millis(),
        ttfb_ms,
        dom_content_loaded_ms,
        load_ms,
        console_errors,
        failed_requests,
        security_headers,
        cookie_count,
        insecure_cookies,
        a11y_issues,
        findings,
        screenshot_b64,
    })
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LiveElementMatch {
    pub selector: String,
    pub tag: String,
    pub text: String,
    pub input_type: String,
    pub href: String,
    pub src: String,
    pub placeholder: String,
    pub rect: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScannedTable {
    pub index: usize,
    pub selector: String,
    pub headers: Vec<String>,
    pub rows: Vec<serde_json::Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScannedImage {
    pub src: String,
    pub alt: String,
    pub width: u64,
    pub height: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScannedLink {
    pub label: String,
    pub href: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScannedList {
    pub index: usize,
    pub selector: String,
    pub items: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScannedPageData {
    pub url: String,
    pub title: String,
    pub tables: Vec<ScannedTable>,
    pub images: Vec<ScannedImage>,
    pub links: Vec<ScannedLink>,
    pub lists: Vec<ScannedList>,
    pub headings: Vec<String>,
    pub text_blocks: Vec<String>,
    pub metadata: serde_json::Value,
}

#[tauri::command]
pub async fn inspect_live_elements(
    tab_ws_url: String,
    query: String,
    highlight: Option<bool>,
) -> Result<Vec<LiveElementMatch>, String> {
    let client = CdpClient::connect(&tab_ws_url).await?;
    let _ = client.call("Runtime.enable", serde_json::json!({})).await;
    let q_json = serde_json::to_string(query.trim()).unwrap_or_else(|_| "\"\"".into());
    let do_hl = highlight.unwrap_or(true);

    let js = format!(
        r#"(() => {{
          const q = {q_json};
          const qLower = q.toLowerCase();
          const makeSelector = (el) => {{
            if (el.id) return '#' + CSS.escape(el.id);
            const dt = el.getAttribute('data-testid');
            if (dt) return `[data-testid="${{dt}}"]`;
            const name = el.getAttribute('name');
            if (name) return `${{el.tagName.toLowerCase()}}[name="${{name}}"]`;
            const parts = [];
            let cur = el;
            while (cur && cur.nodeType === 1 && parts.length < 4) {{
              let seg = cur.tagName.toLowerCase();
              const cls = (typeof cur.className === 'string' ? cur.className : '').trim().split(/\s+/).filter(Boolean).slice(0, 2);
              if (cls.length) seg += '.' + cls.map(c => CSS.escape(c)).join('.');
              const parent = cur.parentElement;
              if (parent) {{
                const sibs = Array.from(parent.children).filter(c => c.tagName === cur.tagName);
                if (sibs.length > 1) seg += `:nth-of-type(${{sibs.indexOf(cur) + 1}})`;
              }}
              parts.unshift(seg);
              cur = parent;
            }}
            return parts.join(' > ');
          }};

          let matched = [];
          if (!q) {{
            matched = Array.from(document.querySelectorAll('a, button, input, select, textarea, h1, h2, table, img')).slice(0, 40);
          }} else if (q.startsWith('//')) {{
            const snap = document.evaluate(q, document, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
            for (let i = 0; i < Math.min(40, snap.snapshotLength); i++) matched.push(snap.snapshotItem(i));
          }} else {{
            try {{
              matched = Array.from(document.querySelectorAll(q)).slice(0, 40);
            }} catch {{ matched = []; }}
            if (matched.length === 0) {{
              const all = Array.from(document.querySelectorAll('a, button, input, select, textarea, label, h1, h2, h3, p, span, div, li, td, th, img'));
              matched = all.filter(el => {{
                const txt = (el.innerText || el.value || el.getAttribute('placeholder') || el.getAttribute('aria-label') || el.getAttribute('alt') || '').toLowerCase();
                return txt.includes(qLower) || el.tagName.toLowerCase() === qLower;
              }}).slice(0, 40);
            }}
          }}

          if ({do_hl}) {{
            document.querySelectorAll('[data-devhelper-hl]').forEach(el => {{
              el.style.outline = '';
              el.removeAttribute('data-devhelper-hl');
            }});
            matched.slice(0, 5).forEach((el, idx) => {{
              if (el && el.style) {{
                el.setAttribute('data-devhelper-hl', '1');
                el.style.outline = idx === 0 ? '3px solid #22c55e' : '2px dashed #38bdf8';
                if (idx === 0) el.scrollIntoView({{ block: 'center', behavior: 'smooth' }});
              }}
            }});
          }}

          return matched.filter(Boolean).map(el => {{
            const r = el.getBoundingClientRect ? el.getBoundingClientRect() : {{ width: 0, height: 0 }};
            return {{
              selector: makeSelector(el),
              tag: (el.tagName || '').toLowerCase(),
              text: (el.innerText || el.textContent || el.value || el.getAttribute?.('aria-label') || el.alt || '').trim().slice(0, 140),
              inputType: el.getAttribute?.('type') || '',
              href: el.href || el.getAttribute?.('href') || '',
              src: el.currentSrc || el.src || '',
              placeholder: el.getAttribute?.('placeholder') || '',
              rect: `${{Math.round(r.width)}}x${{Math.round(r.height)}}`
            }};
          }});
        }})()"#
    );

    let val = client.eval_json(&js).await?;
    serde_json::from_value(val).map_err(|e| format!("Failed to parse element matches: {e}"))
}

#[tauri::command]
pub async fn scan_page_data(tab_ws_url: String) -> Result<ScannedPageData, String> {
    let client = CdpClient::connect(&tab_ws_url).await?;
    let _ = client.call("Runtime.enable", serde_json::json!({})).await;

    let js = r#"(() => {
      const tables = Array.from(document.querySelectorAll('table')).slice(0, 20).map((tbl, index) => {
        const rows = Array.from(tbl.querySelectorAll('tr'));
        if (rows.length === 0) return { index, selector: `table:nth-of-type(${index + 1})`, headers: [], rows: [] };
        const headers = Array.from(rows[0].querySelectorAll('th,td')).map((c, i) => (c.innerText || '').trim() || `col_${i + 1}`);
        const parsedRows = rows.slice(1, 200).map(tr => {
          const cells = Array.from(tr.querySelectorAll('td,th')).map(c => (c.innerText || '').trim());
          const obj = {};
          headers.forEach((h, i) => obj[h] = cells[i] ?? '');
          return obj;
        });
        return { index, selector: tbl.id ? `#${tbl.id}` : `table:nth-of-type(${index + 1})`, headers, rows: parsedRows };
      }).filter(t => t.headers.length > 0 || t.rows.length > 0);

      const images = Array.from(document.querySelectorAll('img')).slice(0, 150).map(img => ({
        src: img.currentSrc || img.src || img.getAttribute('data-src') || '',
        alt: (img.alt || '').trim(),
        width: Math.round(img.naturalWidth || img.width || 0),
        height: Math.round(img.naturalHeight || img.height || 0),
      })).filter(i => i.src);

      const seenLinks = new Set();
      const links = [];
      for (const a of Array.from(document.querySelectorAll('a[href]'))) {
        const href = a.href || '';
        const label = (a.innerText || a.getAttribute('aria-label') || '').trim();
        if (href && !seenLinks.has(href)) {
          seenLinks.add(href);
          links.push({ label: label || href, href });
          if (links.length >= 200) break;
        }
      }

      const lists = Array.from(document.querySelectorAll('ul, ol')).slice(0, 20).map((lst, index) => ({
        index,
        selector: lst.id ? `#${lst.id}` : `${lst.tagName.toLowerCase()}:nth-of-type(${index + 1})`,
        items: Array.from(lst.querySelectorAll('li')).slice(0, 50).map(li => (li.innerText || '').trim()).filter(Boolean)
      })).filter(l => l.items.length >= 2);

      const headings = Array.from(document.querySelectorAll('h1, h2, h3')).slice(0, 60).map(h => (h.innerText || '').trim()).filter(Boolean);
      const textBlocks = Array.from(document.querySelectorAll('p, article, blockquote')).slice(0, 80).map(p => (p.innerText || '').trim()).filter(t => t.length > 25);

      const meta = {};
      document.querySelectorAll('meta[property^="og:"], meta[name]').forEach(m => {
        const k = m.getAttribute('property') || m.getAttribute('name');
        const v = m.getAttribute('content');
        if (k && v) meta[k] = v;
      });

      return {
        url: location.href,
        title: document.title,
        tables,
        images,
        links,
        lists,
        headings,
        textBlocks,
        metadata: meta
      };
    })()"#;

    let val = client.eval_json(js).await?;
    serde_json::from_value(val).map_err(|e| format!("Failed to parse scanned page data: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn computes_deterministic_sha256() {
        let a = compute_sha256_hex(r#"{"price":100}"#);
        let b = compute_sha256_hex(r#"{"price":100}"#);
        let c = compute_sha256_hex(r#"{"price":101}"#);
        assert_eq!(a, b);
        assert_ne!(a, c);
        assert_eq!(a.len(), 64);
    }

    #[test]
    fn lookup_snippet_handles_text_and_css() {
        assert!(js_lookup_snippet("text=Sign In").contains("startsWith('text=')"));
        assert!(js_lookup_snippet("#submit-btn").contains("#submit-btn"));
    }
}
