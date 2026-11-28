use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;
use tokio::sync::oneshot;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct MockRoute {
    pub id: String,
    pub method: String,
    pub path: String,
    pub status: u16,
    pub delay_ms: u64,
    pub content_type: String,
    pub body: String,
    pub enabled: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct CapturedWebhook {
    pub id: String,
    pub received_at: u64,
    pub method: String,
    pub path: String,
    pub query: String,
    pub headers: HashMap<String, String>,
    pub body: String,
    pub matched_route: Option<String>,
    pub response_status: u16,
}

#[derive(Clone, Debug, Serialize)]
pub struct MockServerStatus {
    pub running: bool,
    pub port: Option<u16>,
    pub routes_count: usize,
    pub captured_count: usize,
}

pub struct MockServerInner {
    pub port: Option<u16>,
    pub routes: Vec<MockRoute>,
    pub captured: Vec<CapturedWebhook>,
    shutdown_tx: Option<oneshot::Sender<()>>,
}

impl Default for MockServerInner {
    fn default() -> Self {
        Self {
            port: None,
            routes: vec![MockRoute {
                id: "default-health".into(),
                method: "GET".into(),
                path: "/health".into(),
                status: 200,
                delay_ms: 0,
                content_type: "application/json".into(),
                body: r#"{"status":"ok","service":"DevHelper Mock Server"}"#.into(),
                enabled: true,
            }],
            captured: Vec::new(),
            shutdown_tx: None,
        }
    }
}

pub struct MockServerState(pub Arc<Mutex<MockServerInner>>);

impl Default for MockServerState {
    fn default() -> Self {
        Self(Arc::new(Mutex::new(MockServerInner::default())))
    }
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

pub fn parse_http_request(raw: &[u8]) -> (String, String, String, HashMap<String, String>, String) {
    let text = String::from_utf8_lossy(raw);
    let mut sections = text.splitn(2, "\r\n\r\n");
    let head = sections.next().unwrap_or("");
    let body = sections.next().unwrap_or("").to_string();

    let mut lines = head.lines();
    let req_line = lines.next().unwrap_or("GET / HTTP/1.1");
    let mut parts = req_line.split_whitespace();
    let method = parts.next().unwrap_or("GET").to_uppercase();
    let full_target = parts.next().unwrap_or("/");
    let (path, query) = match full_target.split_once('?') {
        Some((p, q)) => (p.to_string(), q.to_string()),
        None => (full_target.to_string(), String::new()),
    };

    let mut headers = HashMap::new();
    for line in lines {
        if let Some((k, v)) = line.split_once(':') {
            headers.insert(k.trim().to_string(), v.trim().to_string());
        }
    }
    (method, path, query, headers, body)
}

pub fn find_matching_route<'a>(
    routes: &'a [MockRoute],
    method: &str,
    path: &str,
) -> Option<&'a MockRoute> {
    routes.iter().find(|r| {
        r.enabled
            && (r.method == "*" || r.method.eq_ignore_ascii_case(method))
            && (r.path == path || (r.path.ends_with('*') && path.starts_with(r.path.trim_end_matches('*'))))
    })
}

fn reason_phrase(status: u16) -> &'static str {
    match status {
        200 => "OK",
        201 => "Created",
        204 => "No Content",
        400 => "Bad Request",
        401 => "Unauthorized",
        403 => "Forbidden",
        404 => "Not Found",
        500 => "Internal Server Error",
        _ => "OK",
    }
}

#[tauri::command]
pub async fn start_mock_server(
    port: u16,
    state: tauri::State<'_, MockServerState>,
) -> Result<MockServerStatus, String> {
    if port < 1024 {
        return Err("Please use an unprivileged port >= 1024 (e.g. 5099)".into());
    }
    // Stop any previous listener cleanly
    {
        let mut guard = state.0.lock().map_err(|_| "State lock failed")?;
        if let Some(tx) = guard.shutdown_tx.take() {
            let _ = tx.send(());
        }
        guard.port = None;
    }

    let listener = TcpListener::bind(("127.0.0.1", port))
        .await
        .map_err(|e| format!("Failed to bind 127.0.0.1:{port}: {e}"))?;
    let bound_port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let (tx, mut rx) = oneshot::channel::<()>();

    let shared = state.0.clone();
    {
        let mut guard = shared.lock().map_err(|_| "State lock failed")?;
        guard.port = Some(bound_port);
        guard.shutdown_tx = Some(tx);
    }

    tokio::spawn(async move {
        loop {
            tokio::select! {
                _ = &mut rx => {
                    break;
                }
                accepted = listener.accept() => {
                    let Ok((mut stream, _)) = accepted else { break };
                    let inner = shared.clone();
                    tokio::spawn(async move {
                        let mut buf = vec![0u8; 65536];
                        let n = stream.read(&mut buf).await.unwrap_or(0);
                        if n == 0 { return; }
                        let (method, path, query, headers, body) = parse_http_request(&buf[..n]);

                        let (matched, delay_ms, status, content_type, resp_body) = {
                            let guard = inner.lock().ok();
                            if let Some(g) = guard {
                                if let Some(r) = find_matching_route(&g.routes, &method, &path) {
                                    (Some(r.id.clone()), r.delay_ms, r.status, r.content_type.clone(), r.body.clone())
                                } else {
                                    (None, 0, 200, "application/json".to_string(), format!(
                                        r#"{{"captured":true,"method":"{}","path":"{}"}}"#,
                                        method, path
                                    ))
                                }
                            } else {
                                (None, 0, 500, "text/plain".to_string(), "State error".to_string())
                            }
                        };

                        if delay_ms > 0 {
                            tokio::time::sleep(Duration::from_millis(delay_ms.min(15000))).await;
                        }

                        if let Ok(mut g) = inner.lock() {
                            g.captured.insert(0, CapturedWebhook {
                                id: uuid::Uuid::new_v4().to_string(),
                                received_at: now_ms(),
                                method,
                                path,
                                query,
                                headers,
                                body,
                                matched_route: matched,
                                response_status: status,
                            });
                            if g.captured.len() > 100 {
                                g.captured.truncate(100);
                            }
                        }

                        let resp = format!(
                            "HTTP/1.1 {} {}\r\nContent-Type: {}\r\nAccess-Control-Allow-Origin: *\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                            status,
                            reason_phrase(status),
                            content_type,
                            resp_body.len(),
                            resp_body
                        );
                        let _ = stream.write_all(resp.as_bytes()).await;
                    });
                }
            }
        }
    });

    mock_server_status(state)
}

#[tauri::command]
pub fn stop_mock_server(state: tauri::State<'_, MockServerState>) -> Result<MockServerStatus, String> {
    {
        let mut g = state.0.lock().map_err(|_| "State lock failed")?;
        if let Some(tx) = g.shutdown_tx.take() {
            let _ = tx.send(());
        }
        g.port = None;
    }
    mock_server_status(state)
}

#[tauri::command]
pub fn mock_server_status(state: tauri::State<'_, MockServerState>) -> Result<MockServerStatus, String> {
    let g = state.0.lock().map_err(|_| "State lock failed")?;
    Ok(MockServerStatus {
        running: g.port.is_some(),
        port: g.port,
        routes_count: g.routes.len(),
        captured_count: g.captured.len(),
    })
}

#[tauri::command]
pub fn list_mock_routes(state: tauri::State<'_, MockServerState>) -> Result<Vec<MockRoute>, String> {
    let g = state.0.lock().map_err(|_| "State lock failed")?;
    Ok(g.routes.clone())
}

#[tauri::command]
pub fn upsert_mock_route(route: MockRoute, state: tauri::State<'_, MockServerState>) -> Result<Vec<MockRoute>, String> {
    let mut g = state.0.lock().map_err(|_| "State lock failed")?;
    if let Some(existing) = g.routes.iter_mut().find(|r| r.id == route.id) {
        *existing = route;
    } else {
        g.routes.push(route);
    }
    Ok(g.routes.clone())
}

#[tauri::command]
pub fn delete_mock_route(id: String, state: tauri::State<'_, MockServerState>) -> Result<Vec<MockRoute>, String> {
    let mut g = state.0.lock().map_err(|_| "State lock failed")?;
    g.routes.retain(|r| r.id != id);
    Ok(g.routes.clone())
}

#[tauri::command]
pub fn list_captured_webhooks(state: tauri::State<'_, MockServerState>) -> Result<Vec<CapturedWebhook>, String> {
    let g = state.0.lock().map_err(|_| "State lock failed")?;
    Ok(g.captured.clone())
}

#[tauri::command]
pub fn clear_captured_webhooks(state: tauri::State<'_, MockServerState>) -> Result<(), String> {
    let mut g = state.0.lock().map_err(|_| "State lock failed")?;
    g.captured.clear();
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_http_request_and_matches_route() {
        let raw = b"POST /hooks/stripe?env=dev HTTP/1.1\r\nHost: localhost:5099\r\nContent-Type: application/json\r\n\r\n{\"event\":\"paid\"}";
        let (method, path, query, headers, body) = parse_http_request(raw);
        assert_eq!(method, "POST");
        assert_eq!(path, "/hooks/stripe");
        assert_eq!(query, "env=dev");
        assert_eq!(headers.get("Content-Type").map(String::as_str), Some("application/json"));
        assert_eq!(body, "{\"event\":\"paid\"}");

        let routes = vec![MockRoute {
            id: "r1".into(),
            method: "POST".into(),
            path: "/hooks/*".into(),
            status: 201,
            delay_ms: 0,
            content_type: "application/json".into(),
            body: "{}".into(),
            enabled: true,
        }];
        let matched = find_matching_route(&routes, &method, &path);
        assert_eq!(matched.map(|m| m.status), Some(201));
    }
}
