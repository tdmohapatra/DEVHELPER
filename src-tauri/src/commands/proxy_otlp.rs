use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{Instant, SystemTime, UNIX_EPOCH};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::oneshot;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct CapturedProxyExchange {
    pub id: String,
    pub at: u64,
    pub method: String,
    pub url: String,
    pub host: String,
    pub path: String,
    pub status: u16,
    pub duration_ms: u128,
    pub is_tunnel: bool,
    pub req_headers: HashMap<String, String>,
    pub req_body: String,
    pub res_headers: HashMap<String, String>,
    pub res_body: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ProxyStatus {
    pub running: bool,
    pub port: Option<u16>,
    pub captured_count: usize,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct CapturedOtlpSpan {
    pub trace_id: String,
    pub span_id: String,
    pub parent_span_id: String,
    pub service_name: String,
    pub name: String,
    pub kind: String,
    pub status_code: String,
    pub status_message: String,
    pub start_ms: u64,
    pub duration_ms: f64,
    pub attributes: HashMap<String, String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct OtlpCollectorStatus {
    pub running: bool,
    pub port: Option<u16>,
    pub span_count: usize,
}

#[derive(Default)]
pub struct ProxyInner {
    pub port: Option<u16>,
    pub exchanges: Vec<CapturedProxyExchange>,
    shutdown_tx: Option<oneshot::Sender<()>>,
}

#[derive(Default)]
pub struct OtlpInner {
    pub port: Option<u16>,
    pub spans: Vec<CapturedOtlpSpan>,
    shutdown_tx: Option<oneshot::Sender<()>>,
}

#[derive(Default, Clone)]
pub struct ProxyOtlpState {
    pub proxy: Arc<Mutex<ProxyInner>>,
    pub otlp: Arc<Mutex<OtlpInner>>,
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

#[tauri::command]
pub async fn start_http_proxy(
    port: u16,
    state: tauri::State<'_, ProxyOtlpState>,
) -> Result<ProxyStatus, String> {
    if port == 0 {
        return Err("Proxy port must be > 0".into());
    }
    {
        let guard = state.proxy.lock().map_err(|_| "Proxy state lock poisoned".to_string())?;
        if guard.port.is_some() {
            return Err("HTTP Proxy is already running".into());
        }
    }

    let listener = TcpListener::bind(("127.0.0.1", port))
        .await
        .map_err(|e| format!("Failed binding HTTP proxy on 127.0.0.1:{port}: {e}"))?;
    let actual_port = listener.local_addr().map(|a| a.port()).unwrap_or(port);
    let (tx, mut rx) = oneshot::channel::<()>();

    {
        let mut guard = state.proxy.lock().map_err(|_| "Proxy state lock poisoned".to_string())?;
        guard.port = Some(actual_port);
        guard.shutdown_tx = Some(tx);
    }

    let shared = state.proxy.clone();
    tokio::spawn(async move {
        loop {
            tokio::select! {
                _ = &mut rx => break,
                accepted = listener.accept() => {
                    let Ok((stream, _)) = accepted else { break };
                    let s = shared.clone();
                    tokio::spawn(async move {
                        let _ = handle_proxy_conn(stream, s).await;
                    });
                }
            }
        }
        if let Ok(mut g) = shared.lock() {
            g.port = None;
            g.shutdown_tx = None;
        }
    });

    http_proxy_status(state)
}

#[tauri::command]
pub fn stop_http_proxy(state: tauri::State<'_, ProxyOtlpState>) -> Result<ProxyStatus, String> {
    let tx = {
        let mut g = state.proxy.lock().map_err(|_| "Proxy state lock poisoned".to_string())?;
        g.port = None;
        g.shutdown_tx.take()
    };
    if let Some(ch) = tx {
        let _ = ch.send(());
    }
    http_proxy_status(state)
}

#[tauri::command]
pub fn http_proxy_status(state: tauri::State<'_, ProxyOtlpState>) -> Result<ProxyStatus, String> {
    let g = state.proxy.lock().map_err(|_| "Proxy state lock poisoned".to_string())?;
    Ok(ProxyStatus {
        running: g.port.is_some(),
        port: g.port,
        captured_count: g.exchanges.len(),
    })
}

#[tauri::command]
pub fn list_proxy_traffic(state: tauri::State<'_, ProxyOtlpState>) -> Result<Vec<CapturedProxyExchange>, String> {
    let g = state.proxy.lock().map_err(|_| "Proxy state lock poisoned".to_string())?;
    Ok(g.exchanges.clone())
}

#[tauri::command]
pub fn clear_proxy_traffic(state: tauri::State<'_, ProxyOtlpState>) -> Result<(), String> {
    let mut g = state.proxy.lock().map_err(|_| "Proxy state lock poisoned".to_string())?;
    g.exchanges.clear();
    Ok(())
}

async fn handle_proxy_conn(mut client: TcpStream, shared: Arc<Mutex<ProxyInner>>) -> std::io::Result<()> {
    let started = Instant::now();
    let mut buf = vec![0u8; 65536];
    let n = client.read(&mut buf).await?;
    if n == 0 {
        return Ok(());
    }
    let raw = String::from_utf8_lossy(&buf[..n]).to_string();
    let (head_part, req_body) = raw.split_once("\r\n\r\n").unwrap_or((&raw, ""));
    let mut lines = head_part.lines();
    let first = lines.next().unwrap_or("");
    let mut parts = first.split_whitespace();
    let method = parts.next().unwrap_or("GET").to_string();
    let target = parts.next().unwrap_or("/").to_string();

    let mut req_headers = HashMap::new();
    for line in lines {
        if let Some((k, v)) = line.split_once(':') {
            req_headers.insert(k.trim().to_string(), v.trim().to_string());
        }
    }

    if method.eq_ignore_ascii_case("CONNECT") {
        let host_port = if target.contains(':') {
            target.clone()
        } else {
            format!("{target}:443")
        };
        match TcpStream::connect(&host_port).await {
            Ok(mut upstream) => {
                client.write_all(b"HTTP/1.1 200 Connection Established\r\n\r\n").await?;
                let _ = tokio::io::copy_bidirectional(&mut client, &mut upstream).await;
                record_exchange(&shared, CapturedProxyExchange {
                    id: uuid::Uuid::new_v4().to_string(),
                    at: now_ms(),
                    method,
                    url: format!("https://{target}"),
                    host: target.clone(),
                    path: "/".into(),
                    status: 200,
                    duration_ms: started.elapsed().as_millis(),
                    is_tunnel: true,
                    req_headers,
                    req_body: "(TLS CONNECT tunnel)".into(),
                    res_headers: HashMap::new(),
                    res_body: "(Encrypted HTTPS tunnel bytes)".into(),
                });
            }
            Err(e) => {
                let _ = client.write_all(b"HTTP/1.1 502 Bad Gateway\r\n\r\n").await;
                record_exchange(&shared, CapturedProxyExchange {
                    id: uuid::Uuid::new_v4().to_string(),
                    at: now_ms(),
                    method,
                    url: target.clone(),
                    host: target,
                    path: "/".into(),
                    status: 502,
                    duration_ms: started.elapsed().as_millis(),
                    is_tunnel: true,
                    req_headers,
                    req_body: String::new(),
                    res_headers: HashMap::new(),
                    res_body: e.to_string(),
                });
            }
        }
        return Ok(());
    }

    // Plain HTTP proxy forwarding
    let (host_port, req_path) = parse_http_proxy_target(&target, req_headers.get("Host").map(String::as_str));
    let mut upstream = match TcpStream::connect(&host_port).await {
        Ok(s) => s,
        Err(e) => {
            let msg = format!("502 Bad Gateway: {e}");
            let _ = client
                .write_all(format!("HTTP/1.1 502 Bad Gateway\r\nContent-Length: {}\r\n\r\n{}", msg.len(), msg).as_bytes())
                .await;
            return Ok(());
        }
    };

    // Rewrite absolute-form request line into origin-form for upstream
    let mut forward = format!("{method} {req_path} HTTP/1.1\r\n");
    for (k, v) in &req_headers {
        if !k.eq_ignore_ascii_case("proxy-connection") && !k.eq_ignore_ascii_case("connection") {
            forward.push_str(&format!("{k}: {v}\r\n"));
        }
    }
    forward.push_str("Connection: close\r\n\r\n");
    forward.push_str(req_body);
    upstream.write_all(forward.as_bytes()).await?;

    let mut resp_bytes = Vec::new();
    let _ = tokio::time::timeout(
        std::time::Duration::from_secs(10),
        upstream.read_to_end(&mut resp_bytes),
    )
    .await;
    let _ = client.write_all(&resp_bytes).await;

    let resp_str = String::from_utf8_lossy(&resp_bytes);
    let (r_head, r_body) = resp_str.split_once("\r\n\r\n").unwrap_or((&resp_str, ""));
    let mut r_lines = r_head.lines();
    let status_line = r_lines.next().unwrap_or("");
    let status = status_line
        .split_whitespace()
        .nth(1)
        .and_then(|s| s.parse::<u16>().ok())
        .unwrap_or(502);
    let mut res_headers = HashMap::new();
    for line in r_lines {
        if let Some((k, v)) = line.split_once(':') {
            res_headers.insert(k.trim().to_string(), v.trim().to_string());
        }
    }

    record_exchange(&shared, CapturedProxyExchange {
        id: uuid::Uuid::new_v4().to_string(),
        at: now_ms(),
        method,
        url: target,
        host: host_port,
        path: req_path,
        status,
        duration_ms: started.elapsed().as_millis(),
        is_tunnel: false,
        req_headers,
        req_body: req_body.chars().take(8192).collect(),
        res_headers,
        res_body: r_body.chars().take(16384).collect(),
    });
    Ok(())
}

fn parse_http_proxy_target(target: &str, host_hdr: Option<&str>) -> (String, String) {
    let stripped = target
        .strip_prefix("http://")
        .or_else(|| target.strip_prefix("https://"));
    if let Some(rest) = stripped {
        let (host_part, path_part) = match rest.find('/') {
            Some(i) => (&rest[..i], &rest[i..]),
            None => (rest, "/"),
        };
        let host_port = if host_part.contains(':') {
            host_part.to_string()
        } else {
            format!("{host_part}:80")
        };
        return (host_port, path_part.to_string());
    }
    let h = host_hdr.unwrap_or("127.0.0.1:80");
    let host_port = if h.contains(':') { h.to_string() } else { format!("{h}:80") };
    (host_port, target.to_string())
}

fn record_exchange(shared: &Arc<Mutex<ProxyInner>>, item: CapturedProxyExchange) {
    if let Ok(mut g) = shared.lock() {
        g.exchanges.insert(0, item);
        if g.exchanges.len() > 250 {
            g.exchanges.truncate(250);
        }
    }
}

// =========================================================================
// Local OTLP HTTP/JSON Trace Collector (:4318)
// =========================================================================

#[tauri::command]
pub async fn start_otlp_collector(
    port: u16,
    state: tauri::State<'_, ProxyOtlpState>,
) -> Result<OtlpCollectorStatus, String> {
    if port == 0 {
        return Err("Collector port must be > 0".into());
    }
    {
        let guard = state.otlp.lock().map_err(|_| "OTLP state lock poisoned".to_string())?;
        if guard.port.is_some() {
            return Err("OTLP Collector is already running".into());
        }
    }
    let listener = TcpListener::bind(("127.0.0.1", port))
        .await
        .map_err(|e| format!("Failed binding OTLP collector on 127.0.0.1:{port}: {e}"))?;
    let actual_port = listener.local_addr().map(|a| a.port()).unwrap_or(port);
    let (tx, mut rx) = oneshot::channel::<()>();
    {
        let mut g = state.otlp.lock().map_err(|_| "OTLP state lock poisoned".to_string())?;
        g.port = Some(actual_port);
        g.shutdown_tx = Some(tx);
    }

    let shared = state.otlp.clone();
    tokio::spawn(async move {
        loop {
            tokio::select! {
                _ = &mut rx => break,
                accepted = listener.accept() => {
                    let Ok((stream, _)) = accepted else { break };
                    let s = shared.clone();
                    tokio::spawn(async move {
                        let _ = handle_otlp_conn(stream, s).await;
                    });
                }
            }
        }
        if let Ok(mut g) = shared.lock() {
            g.port = None;
            g.shutdown_tx = None;
        }
    });

    otlp_collector_status(state)
}

#[tauri::command]
pub fn stop_otlp_collector(state: tauri::State<'_, ProxyOtlpState>) -> Result<OtlpCollectorStatus, String> {
    let tx = {
        let mut g = state.otlp.lock().map_err(|_| "OTLP state lock poisoned".to_string())?;
        g.port = None;
        g.shutdown_tx.take()
    };
    if let Some(ch) = tx {
        let _ = ch.send(());
    }
    otlp_collector_status(state)
}

#[tauri::command]
pub fn otlp_collector_status(state: tauri::State<'_, ProxyOtlpState>) -> Result<OtlpCollectorStatus, String> {
    let g = state.otlp.lock().map_err(|_| "OTLP state lock poisoned".to_string())?;
    Ok(OtlpCollectorStatus {
        running: g.port.is_some(),
        port: g.port,
        span_count: g.spans.len(),
    })
}

#[tauri::command]
pub fn list_otlp_spans(state: tauri::State<'_, ProxyOtlpState>) -> Result<Vec<CapturedOtlpSpan>, String> {
    let g = state.otlp.lock().map_err(|_| "OTLP state lock poisoned".to_string())?;
    Ok(g.spans.clone())
}

#[tauri::command]
pub fn clear_otlp_spans(state: tauri::State<'_, ProxyOtlpState>) -> Result<(), String> {
    let mut g = state.otlp.lock().map_err(|_| "OTLP state lock poisoned".to_string())?;
    g.spans.clear();
    Ok(())
}

#[tauri::command]
pub fn ingest_otlp_json(payload: String, state: tauri::State<'_, ProxyOtlpState>) -> Result<usize, String> {
    let spans = parse_otlp_traces_json(&payload)?;
    let count = spans.len();
    let mut g = state.otlp.lock().map_err(|_| "OTLP state lock poisoned".to_string())?;
    for s in spans.into_iter().rev() {
        g.spans.insert(0, s);
    }
    g.spans.truncate(500);
    Ok(count)
}

async fn handle_otlp_conn(mut stream: TcpStream, shared: Arc<Mutex<OtlpInner>>) -> std::io::Result<()> {
    let mut buf = vec![0u8; 262_144];
    let n = stream.read(&mut buf).await?;
    if n == 0 {
        return Ok(());
    }
    let raw = String::from_utf8_lossy(&buf[..n]);
    let (head, body) = raw.split_once("\r\n\r\n").unwrap_or((&raw, ""));
    let line0 = head.lines().next().unwrap_or("");
    let method = line0.split_whitespace().next().unwrap_or("GET");
    let path = line0.split_whitespace().nth(1).unwrap_or("/");

    if method.eq_ignore_ascii_case("OPTIONS") {
        let resp = "HTTP/1.1 204 No Content\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Allow-Headers: *\r\nAccess-Control-Allow-Methods: POST, OPTIONS\r\n\r\n";
        stream.write_all(resp.as_bytes()).await?;
        return Ok(());
    }

    if path.starts_with("/v1/traces") || path.starts_with("/v1/logs") {
        let parsed = parse_otlp_traces_json(body).unwrap_or_default();
        if !parsed.is_empty() {
            if let Ok(mut g) = shared.lock() {
                for s in parsed.into_iter().rev() {
                    g.spans.insert(0, s);
                }
                g.spans.truncate(500);
            }
        }
        let ok_body = "{}";
        let resp = format!(
            "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nAccess-Control-Allow-Origin: *\r\nContent-Length: {}\r\n\r\n{}",
            ok_body.len(),
            ok_body
        );
        stream.write_all(resp.as_bytes()).await?;
        return Ok(());
    }

    let resp = "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: 15\r\n\r\n{\"status\":\"ok\"}";
    stream.write_all(resp.as_bytes()).await?;
    Ok(())
}

pub fn parse_otlp_traces_json(raw: &str) -> Result<Vec<CapturedOtlpSpan>, String> {
    let root: serde_json::Value = serde_json::from_str(raw).map_err(|e| format!("Invalid OTLP JSON: {e}"))?;
    let mut out = Vec::new();

    if let Some(res_spans) = root.get("resourceSpans").and_then(|v| v.as_array()) {
        for rs in res_spans {
            let service_name = extract_otlp_attr(rs.get("resource").and_then(|r| r.get("attributes")), "service.name")
                .unwrap_or_else(|| "unknown-service".into());
            let scopes = rs.get("scopeSpans").and_then(|v| v.as_array());
            if let Some(scope_list) = scopes {
                for sc in scope_list {
                    if let Some(spans) = sc.get("spans").and_then(|v| v.as_array()) {
                        for sp in spans {
                            let start_ns = parse_nano(sp.get("startTimeUnixNano"));
                            let end_ns = parse_nano(sp.get("endTimeUnixNano"));
                            let dur_ms = if end_ns > start_ns {
                                (end_ns - start_ns) as f64 / 1_000_000.0
                            } else {
                                0.0
                            };
                            let mut attrs = HashMap::new();
                            if let Some(arr) = sp.get("attributes").and_then(|v| v.as_array()) {
                                for a in arr {
                                    if let Some(k) = a.get("key").and_then(|x| x.as_str()) {
                                        if let Some(val) = any_otlp_val(a.get("value")) {
                                            attrs.insert(k.to_string(), val);
                                        }
                                    }
                                }
                            }
                            let st_code = sp
                                .get("status")
                                .and_then(|s| s.get("code"))
                                .map(|c| match c.as_u64() {
                                    Some(1) => "OK".to_string(),
                                    Some(2) => "ERROR".to_string(),
                                    _ => c.as_str().unwrap_or("UNSET").to_string(),
                                })
                                .unwrap_or_else(|| "UNSET".into());
                            let st_msg = sp
                                .get("status")
                                .and_then(|s| s.get("message"))
                                .and_then(|m| m.as_str())
                                .unwrap_or("")
                                .to_string();

                            out.push(CapturedOtlpSpan {
                                trace_id: sp.get("traceId").and_then(|v| v.as_str()).unwrap_or("").to_string(),
                                span_id: sp.get("spanId").and_then(|v| v.as_str()).unwrap_or("").to_string(),
                                parent_span_id: sp.get("parentSpanId").and_then(|v| v.as_str()).unwrap_or("").to_string(),
                                service_name: service_name.clone(),
                                name: sp.get("name").and_then(|v| v.as_str()).unwrap_or("span").to_string(),
                                kind: format!("{}", sp.get("kind").unwrap_or(&serde_json::json!("INTERNAL"))),
                                status_code: st_code,
                                status_message: st_msg,
                                start_ms: (start_ns / 1_000_000) as u64,
                                duration_ms: dur_ms,
                                attributes: attrs,
                            });
                        }
                    }
                }
            }
        }
    }

    Ok(out)
}

fn parse_nano(v: Option<&serde_json::Value>) -> u128 {
    match v {
        Some(serde_json::Value::String(s)) => s.parse::<u128>().unwrap_or(0),
        Some(serde_json::Value::Number(n)) => n.as_u64().map(u128::from).unwrap_or(0),
        _ => 0,
    }
}

fn extract_otlp_attr(attrs: Option<&serde_json::Value>, key: &str) -> Option<String> {
    let arr = attrs?.as_array()?;
    for item in arr {
        if item.get("key").and_then(|k| k.as_str()) == Some(key) {
            return any_otlp_val(item.get("value"));
        }
    }
    None
}

fn any_otlp_val(v: Option<&serde_json::Value>) -> Option<String> {
    let obj = v?.as_object()?;
    for k in ["stringValue", "intValue", "doubleValue", "boolValue"] {
        if let Some(val) = obj.get(k) {
            return Some(match val {
                serde_json::Value::String(s) => s.clone(),
                other => other.to_string(),
            });
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_otlp_trace_payload() {
        let json = r#"{
          "resourceSpans": [{
            "resource": { "attributes": [{ "key": "service.name", "value": { "stringValue": "orders-api" } }] },
            "scopeSpans": [{
              "spans": [{
                "traceId": "abc123",
                "spanId": "sp1",
                "parentSpanId": "",
                "name": "GET /orders",
                "startTimeUnixNano": "1700000000000000000",
                "endTimeUnixNano": "1700000000042000000",
                "status": { "code": 1 },
                "attributes": [{ "key": "http.status_code", "value": { "intValue": "200" } }]
              }]
            }]
          }]
        }"#;
        let spans = parse_otlp_traces_json(json).expect("valid otlp json");
        assert_eq!(spans.len(), 1);
        assert_eq!(spans[0].service_name, "orders-api");
        assert_eq!(spans[0].trace_id, "abc123");
        assert!((spans[0].duration_ms - 42.0).abs() < 0.01);
        assert_eq!(spans[0].attributes.get("http.status_code").map(String::as_str), Some("200"));
    }
}
