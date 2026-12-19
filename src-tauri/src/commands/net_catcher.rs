//! Local SMTP Email Catcher (:1025) and Raw TCP / MLLP Socket Workbench.

use serde::{Deserialize, Serialize};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::oneshot;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CapturedEmail {
    pub id: String,
    pub received_at: u64,
    pub from: String,
    pub to: Vec<String>,
    pub subject: String,
    pub date_hdr: String,
    pub text_body: String,
    pub html_body: String,
    pub raw_source: String,
    pub extracted_otps: Vec<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SmtpCatcherStatus {
    pub running: bool,
    pub port: Option<u16>,
    pub email_count: usize,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TcpFrameCapture {
    pub id: String,
    pub at: u64,
    pub peer: String,
    pub text_preview: String,
    pub hex_preview: String,
    pub byte_len: usize,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TcpExchangeResult {
    pub ok: bool,
    pub duration_ms: u128,
    pub sent_bytes: usize,
    pub response_text: String,
    pub response_hex: String,
    pub response_bytes: usize,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TcpListenerStatus {
    pub running: bool,
    pub port: Option<u16>,
    pub capture_count: usize,
}

#[derive(Default)]
pub struct SmtpInner {
    pub port: Option<u16>,
    pub emails: Vec<CapturedEmail>,
    shutdown_tx: Option<oneshot::Sender<()>>,
}

#[derive(Default)]
pub struct TcpInner {
    pub port: Option<u16>,
    pub captures: Vec<TcpFrameCapture>,
    pub echo_reply: String,
    shutdown_tx: Option<oneshot::Sender<()>>,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct WebhookCapture {
    pub id: u64,
    pub method: String,
    pub path: String,
    pub headers: String,
    pub body: String,
    pub timestamp_ms: u64,
}

#[derive(Default)]
pub struct WebhookInner {
    pub port: Option<u16>,
    pub status_code: u16,
    pub response_body: String,
    pub content_type: String,
    pub captures: Vec<WebhookCapture>,
    pub next_id: u64,
    pub shutdown_tx: Option<oneshot::Sender<()>>,
}

#[derive(Default, Clone)]
pub struct NetCatcherState {
    pub smtp: Arc<Mutex<SmtpInner>>,
    pub tcp: Arc<Mutex<TcpInner>>,
    pub webhook: Arc<Mutex<WebhookInner>>,
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn bytes_to_hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect::<Vec<_>>().join(" ")
}

fn hex_to_bytes(hex: &str) -> Result<Vec<u8>, String> {
    let clean: String = hex.chars().filter(|c| !c.is_whitespace()).collect();
    if clean.len() % 2 != 0 {
        return Err("Hex payload must have an even number of characters".into());
    }
    let mut out = Vec::with_capacity(clean.len() / 2);
    for i in (0..clean.len()).step_by(2) {
        let byte = u8::from_str_radix(&clean[i..i + 2], 16)
            .map_err(|_| format!("Invalid hex byte: {}", &clean[i..i + 2]))?;
        out.push(byte);
    }
    Ok(out)
}

pub fn parse_raw_email(raw: &str, envelope_from: &str, envelope_to: Vec<String>) -> CapturedEmail {
    let (head, body) = raw
        .split_once("\r\n\r\n")
        .or_else(|| raw.split_once("\n\n"))
        .unwrap_or((raw, ""));

    let mut from = envelope_from.to_string();
    let mut to = envelope_to;
    let mut subject = "(No Subject)".to_string();
    let mut date_hdr = String::new();
    let mut content_type = String::new();

    for line in head.lines() {
        if let Some((k, v)) = line.split_once(':') {
            let val = v.trim();
            match k.trim().to_ascii_lowercase().as_str() {
                "from" if !val.is_empty() => from = val.to_string(),
                "to" if to.is_empty() && !val.is_empty() => {
                    to = val.split(',').map(|x| x.trim().to_string()).collect();
                }
                "subject" if !val.is_empty() => subject = val.to_string(),
                "date" => date_hdr = val.to_string(),
                "content-type" => content_type = val.to_string(),
                _ => {}
            }
        }
    }

    let (text_body, html_body) = extract_email_bodies(&content_type, body);
    let extracted_otps = find_otp_codes(&format!("{subject} {text_body}"));

    CapturedEmail {
        id: uuid::Uuid::new_v4().to_string(),
        received_at: now_ms(),
        from,
        to,
        subject,
        date_hdr,
        text_body,
        html_body,
        raw_source: raw.chars().take(65536).collect(),
        extracted_otps,
    }
}

fn extract_email_bodies(content_type: &str, body: &str) -> (String, String) {
    let lower_ct = content_type.to_ascii_lowercase();
    if let Some(b_idx) = lower_ct.find("boundary=") {
        let rest = &content_type[b_idx + 9..];
        let boundary = rest
            .split(';')
            .next()
            .unwrap_or("")
            .trim()
            .trim_matches('"')
            .to_string();
        if !boundary.is_empty() {
            let marker = format!("--{boundary}");
            let mut text_part = String::new();
            let mut html_part = String::new();
            for chunk in body.split(&marker) {
                let c = chunk.trim();
                if c.is_empty() || c == "--" {
                    continue;
                }
                let (p_head, p_body) = c
                    .split_once("\r\n\r\n")
                    .or_else(|| c.split_once("\n\n"))
                    .unwrap_or(("", c));
                let ph_low = p_head.to_ascii_lowercase();
                if ph_low.contains("text/html") {
                    html_part = p_body.trim().to_string();
                } else if ph_low.contains("text/plain") || text_part.is_empty() {
                    text_part = p_body.trim().to_string();
                }
            }
            if !text_part.is_empty() || !html_part.is_empty() {
                return (text_part, html_part);
            }
        }
    }
    if lower_ct.contains("text/html") {
        (String::new(), body.trim().to_string())
    } else {
        (body.trim().to_string(), String::new())
    }
}

fn find_otp_codes(text: &str) -> Vec<String> {
    let mut out = Vec::new();
    for tok in text.split(|c: char| !c.is_ascii_alphanumeric()) {
        if (tok.len() == 6 || tok.len() == 4 || tok.len() == 8) && tok.chars().all(|c| c.is_ascii_digit()) {
            let s = tok.to_string();
            if !out.contains(&s) {
                out.push(s);
            }
        }
    }
    out.truncate(5);
    out
}

#[tauri::command]
pub async fn start_smtp_catcher(
    port: u16,
    state: tauri::State<'_, NetCatcherState>,
) -> Result<SmtpCatcherStatus, String> {
    if port == 0 {
        return Err("SMTP port must be > 0".into());
    }
    {
        let g = state.smtp.lock().map_err(|_| "SMTP lock poisoned".to_string())?;
        if g.port.is_some() {
            return Err("SMTP Catcher is already running".into());
        }
    }
    let listener = TcpListener::bind(("127.0.0.1", port))
        .await
        .map_err(|e| format!("Failed binding SMTP catcher on 127.0.0.1:{port}: {e}"))?;
    let actual_port = listener.local_addr().map(|a| a.port()).unwrap_or(port);
    let (tx, mut rx) = oneshot::channel::<()>();
    {
        let mut g = state.smtp.lock().map_err(|_| "SMTP lock poisoned".to_string())?;
        g.port = Some(actual_port);
        g.shutdown_tx = Some(tx);
    }

    let shared = state.smtp.clone();
    tokio::spawn(async move {
        loop {
            tokio::select! {
                _ = &mut rx => break,
                accepted = listener.accept() => {
                    let Ok((stream, _)) = accepted else { break };
                    let s = shared.clone();
                    tokio::spawn(async move {
                        let _ = handle_smtp_conn(stream, s).await;
                    });
                }
            }
        }
        if let Ok(mut g) = shared.lock() {
            g.port = None;
            g.shutdown_tx = None;
        }
    });

    smtp_catcher_status(state)
}

async fn handle_smtp_conn(stream: TcpStream, shared: Arc<Mutex<SmtpInner>>) -> std::io::Result<()> {
    let (read_half, mut write_half) = stream.into_split();
    let mut reader = BufReader::new(read_half);
    write_half
        .write_all(b"220 devhelper.local ESMTP Service Ready\r\n")
        .await?;

    let mut mail_from = String::new();
    let mut rcpt_to: Vec<String> = Vec::new();
    let mut in_data = false;
    let mut data_buf = String::new();
    let mut line = String::new();

    loop {
        line.clear();
        let n = reader.read_line(&mut line).await?;
        if n == 0 {
            break;
        }
        let trimmed = line.trim_end_matches(|c| c == '\r' || c == '\n');

        if in_data {
            if trimmed == "." {
                in_data = false;
                let parsed = parse_raw_email(&data_buf, &mail_from, rcpt_to.clone());
                if let Ok(mut g) = shared.lock() {
                    g.emails.insert(0, parsed);
                    if g.emails.len() > 200 {
                        g.emails.truncate(200);
                    }
                }
                data_buf.clear();
                mail_from.clear();
                rcpt_to.clear();
                write_half.write_all(b"250 2.0.0 Ok: queued in DevHelper Inbox\r\n").await?;
            } else {
                let unstuffed = trimmed.strip_prefix("..").unwrap_or(trimmed);
                data_buf.push_str(unstuffed);
                data_buf.push_str("\r\n");
            }
            continue;
        }

        let upper = trimmed.to_ascii_uppercase();
        if upper.starts_with("EHLO") {
            write_half
                .write_all(b"250-devhelper.local\r\n250-SIZE 10485760\r\n250-AUTH PLAIN LOGIN\r\n250 OK\r\n")
                .await?;
        } else if upper.starts_with("HELO") || upper.starts_with("NOOP") || upper.starts_with("RSET") {
            if upper.starts_with("RSET") {
                mail_from.clear();
                rcpt_to.clear();
            }
            write_half.write_all(b"250 OK\r\n").await?;
        } else if upper.starts_with("AUTH") {
            write_half.write_all(b"235 2.7.0 Authentication successful\r\n").await?;
        } else if upper.starts_with("MAIL FROM:") {
            mail_from = trimmed[10..].trim().trim_matches(|c| c == '<' || c == '>').to_string();
            write_half.write_all(b"250 2.1.0 Ok\r\n").await?;
        } else if upper.starts_with("RCPT TO:") {
            let addr = trimmed[8..].trim().trim_matches(|c| c == '<' || c == '>').to_string();
            rcpt_to.push(addr);
            write_half.write_all(b"250 2.1.5 Ok\r\n").await?;
        } else if upper == "DATA" {
            in_data = true;
            data_buf.clear();
            write_half.write_all(b"354 End data with <CR><LF>.<CR><LF>\r\n").await?;
        } else if upper == "QUIT" {
            write_half.write_all(b"221 2.0.0 Bye\r\n").await?;
            break;
        } else {
            write_half.write_all(b"250 OK\r\n").await?;
        }
    }
    Ok(())
}

#[tauri::command]
pub fn stop_smtp_catcher(state: tauri::State<'_, NetCatcherState>) -> Result<SmtpCatcherStatus, String> {
    let tx = {
        let mut g = state.smtp.lock().map_err(|_| "SMTP lock poisoned".to_string())?;
        g.port = None;
        g.shutdown_tx.take()
    };
    if let Some(ch) = tx {
        let _ = ch.send(());
    }
    smtp_catcher_status(state)
}

#[tauri::command]
pub fn smtp_catcher_status(state: tauri::State<'_, NetCatcherState>) -> Result<SmtpCatcherStatus, String> {
    let g = state.smtp.lock().map_err(|_| "SMTP lock poisoned".to_string())?;
    Ok(SmtpCatcherStatus {
        running: g.port.is_some(),
        port: g.port,
        email_count: g.emails.len(),
    })
}

#[tauri::command]
pub fn list_captured_emails(state: tauri::State<'_, NetCatcherState>) -> Result<Vec<CapturedEmail>, String> {
    let g = state.smtp.lock().map_err(|_| "SMTP lock poisoned".to_string())?;
    Ok(g.emails.clone())
}

#[tauri::command]
pub fn clear_captured_emails(state: tauri::State<'_, NetCatcherState>) -> Result<(), String> {
    let mut g = state.smtp.lock().map_err(|_| "SMTP lock poisoned".to_string())?;
    g.emails.clear();
    Ok(())
}

#[tauri::command]
pub async fn send_test_smtp_email(port: u16) -> Result<(), String> {
    let mut stream = TcpStream::connect(("127.0.0.1", port))
        .await
        .map_err(|e| format!("Could not connect to SMTP on 127.0.0.1:{port}: {e}"))?;
    let mut buf = [0u8; 512];
    let _ = stream.read(&mut buf).await;
    for cmd in [
        "EHLO localhost\r\n",
        "MAIL FROM:<noreply@devhelper.local>\r\n",
        "RCPT TO:<developer@localhost>\r\n",
        "DATA\r\n",
    ] {
        stream.write_all(cmd.as_bytes()).await.map_err(|e| e.to_string())?;
        let _ = stream.read(&mut buf).await;
    }
    let body = "From: DevHelper Auth <noreply@devhelper.local>\r\n\
                To: developer@localhost\r\n\
                Subject: Your DevHelper Verification Code: 482910\r\n\
                Content-Type: text/html; charset=utf-8\r\n\r\n\
                <div style='font-family:sans-serif;padding:16px'><h2>Verification Code</h2><p>Use code <b>482910</b> to finish signing in.</p></div>\r\n.\r\n";
    stream.write_all(body.as_bytes()).await.map_err(|e| e.to_string())?;
    let _ = stream.read(&mut buf).await;
    let _ = stream.write_all(b"QUIT\r\n").await;
    Ok(())
}

// ============================================================================
// Raw TCP / HL7 MLLP Socket Client & Capture Listener
// ============================================================================

#[tauri::command]
pub async fn raw_tcp_exchange(
    host: String,
    port: u16,
    payload: String,
    is_hex: bool,
    mllp_wrap: bool,
    timeout_ms: Option<u64>,
) -> Result<TcpExchangeResult, String> {
    let mut bytes = if is_hex {
        hex_to_bytes(&payload)?
    } else {
        payload.into_bytes()
    };
    if mllp_wrap {
        let mut wrapped = Vec::with_capacity(bytes.len() + 3);
        wrapped.push(0x0B); // <VT>
        wrapped.extend_from_slice(&bytes);
        wrapped.push(0x1C); // <FS>
        wrapped.push(0x0D); // <CR>
        bytes = wrapped;
    }

    let started = Instant::now();
    let wait = Duration::from_millis(timeout_ms.unwrap_or(3000).clamp(200, 15000));
    let mut stream = tokio::time::timeout(wait, TcpStream::connect((host.trim(), port)))
        .await
        .map_err(|_| format!("TCP connect to {host}:{port} timed out"))?
        .map_err(|e| format!("TCP connect failed: {e}"))?;

    let sent_bytes = bytes.len();
    stream
        .write_all(&bytes)
        .await
        .map_err(|e| format!("TCP write failed: {e}"))?;

    let mut resp = vec![0u8; 65536];
    let n = tokio::time::timeout(wait, stream.read(&mut resp))
        .await
        .ok()
        .and_then(|r| r.ok())
        .unwrap_or(0);
    let slice = &resp[..n];

    Ok(TcpExchangeResult {
        ok: true,
        duration_ms: started.elapsed().as_millis(),
        sent_bytes,
        response_text: String::from_utf8_lossy(slice).to_string(),
        response_hex: bytes_to_hex(slice),
        response_bytes: n,
    })
}

#[tauri::command]
pub async fn start_tcp_echo_listener(
    port: u16,
    reply_text: Option<String>,
    state: tauri::State<'_, NetCatcherState>,
) -> Result<TcpListenerStatus, String> {
    if port == 0 {
        return Err("TCP port must be > 0".into());
    }
    {
        let g = state.tcp.lock().map_err(|_| "TCP lock poisoned".to_string())?;
        if g.port.is_some() {
            return Err("TCP Listener is already running".into());
        }
    }
    let listener = TcpListener::bind(("127.0.0.1", port))
        .await
        .map_err(|e| format!("Failed binding TCP listener on 127.0.0.1:{port}: {e}"))?;
    let actual_port = listener.local_addr().map(|a| a.port()).unwrap_or(port);
    let (tx, mut rx) = oneshot::channel::<()>();
    {
        let mut g = state.tcp.lock().map_err(|_| "TCP lock poisoned".to_string())?;
        g.port = Some(actual_port);
        g.echo_reply = reply_text.unwrap_or_default();
        g.shutdown_tx = Some(tx);
    }

    let shared = state.tcp.clone();
    tokio::spawn(async move {
        loop {
            tokio::select! {
                _ = &mut rx => break,
                accepted = listener.accept() => {
                    let Ok((mut stream, addr)) = accepted else { break };
                    let s = shared.clone();
                    tokio::spawn(async move {
                        let mut buf = vec![0u8; 65536];
                        if let Ok(n) = stream.read(&mut buf).await {
                            if n > 0 {
                                let slice = &buf[..n];
                                let reply = {
                                    let mut g = s.lock().ok();
                                    if let Some(ref mut inner) = g {
                                        inner.captures.insert(0, TcpFrameCapture {
                                            id: uuid::Uuid::new_v4().to_string(),
                                            at: now_ms(),
                                            peer: addr.to_string(),
                                            text_preview: String::from_utf8_lossy(slice).to_string(),
                                            hex_preview: bytes_to_hex(slice),
                                            byte_len: n,
                                        });
                                        if inner.captures.len() > 200 {
                                            inner.captures.truncate(200);
                                        }
                                        if inner.echo_reply.is_empty() {
                                            slice.to_vec()
                                        } else {
                                            inner.echo_reply.as_bytes().to_vec()
                                        }
                                    } else {
                                        slice.to_vec()
                                    }
                                };
                                let _ = stream.write_all(&reply).await;
                            }
                        }
                    });
                }
            }
        }
        if let Ok(mut g) = shared.lock() {
            g.port = None;
            g.shutdown_tx = None;
        }
    });

    tcp_echo_status(state)
}

#[tauri::command]
pub fn stop_tcp_echo_listener(state: tauri::State<'_, NetCatcherState>) -> Result<TcpListenerStatus, String> {
    let tx = {
        let mut g = state.tcp.lock().map_err(|_| "TCP lock poisoned".to_string())?;
        g.port = None;
        g.shutdown_tx.take()
    };
    if let Some(ch) = tx {
        let _ = ch.send(());
    }
    tcp_echo_status(state)
}

#[tauri::command]
pub fn tcp_echo_status(state: tauri::State<'_, NetCatcherState>) -> Result<TcpListenerStatus, String> {
    let g = state.tcp.lock().map_err(|_| "TCP lock poisoned".to_string())?;
    Ok(TcpListenerStatus {
        running: g.port.is_some(),
        port: g.port,
        capture_count: g.captures.len(),
    })
}

#[tauri::command]
pub fn list_tcp_captures(state: tauri::State<'_, NetCatcherState>) -> Result<Vec<TcpFrameCapture>, String> {
    let g = state.tcp.lock().map_err(|_| "TCP lock poisoned".to_string())?;
    Ok(g.captures.clone())
}

#[tauri::command]
pub fn clear_tcp_captures(state: tauri::State<'_, NetCatcherState>) -> Result<(), String> {
    let mut g = state.tcp.lock().map_err(|_| "TCP lock poisoned".to_string())?;
    g.captures.clear();
    Ok(())
}

#[tauri::command]
pub async fn start_webhook_mock(
    state: tauri::State<'_, NetCatcherState>,
    port: u16,
    status_code: Option<u16>,
    response_body: Option<String>,
    content_type: Option<String>,
) -> Result<String, String> {
    let listener = TcpListener::bind(("127.0.0.1", port))
        .await
        .map_err(|e| format!("Cannot bind webhook mock on 127.0.0.1:{port}: {e}"))?;

    let (tx, mut rx) = oneshot::channel::<()>();
    {
        let mut g = state.webhook.lock().map_err(|_| "Webhook lock poisoned".to_string())?;
        if let Some(prev) = g.shutdown_tx.take() {
            let _ = prev.send(());
        }
        g.port = Some(port);
        g.status_code = status_code.unwrap_or(200);
        g.response_body = response_body.unwrap_or_else(|| r#"{"ok":true,"mock":true}"#.to_string());
        g.content_type = content_type.unwrap_or_else(|| "application/json".to_string());
        g.shutdown_tx = Some(tx);
    }

    let shared = state.webhook.clone();
    tauri::async_runtime::spawn(async move {
        loop {
            tokio::select! {
                _ = &mut rx => break,
                accepted = listener.accept() => {
                    let Ok((mut stream, _)) = accepted else { break; };
                    let shared_conn = shared.clone();
                    tauri::async_runtime::spawn(async move {
                        let mut buf = vec![0u8; 65536];
                        let n = stream.read(&mut buf).await.unwrap_or(0);
                        if n == 0 { return; }
                        let raw = String::from_utf8_lossy(&buf[..n]).to_string();
                        let (head, body) = raw.split_once("\r\n\r\n").unwrap_or((&raw, ""));
                        let mut lines = head.lines();
                        let req_line = lines.next().unwrap_or("GET / HTTP/1.1");
                        let mut parts = req_line.split_whitespace();
                        let method = parts.next().unwrap_or("GET").to_string();
                        let path = parts.next().unwrap_or("/").to_string();
                        let headers = lines.collect::<Vec<_>>().join("\n");

                        let (status, resp_body, ctype) = {
                            let mut g = match shared_conn.lock() {
                                Ok(g) => g,
                                Err(_) => return,
                            };
                            g.next_id += 1;
                            let id = g.next_id;
                            g.captures.insert(0, WebhookCapture {
                                id,
                                method,
                                path,
                                headers,
                                body: body.to_string(),
                                timestamp_ms: now_ms(),
                            });
                            g.captures.truncate(100);
                            (g.status_code, g.response_body.clone(), g.content_type.clone())
                        };

                        let http_resp = format!(
                            "HTTP/1.1 {status} OK\r\nContent-Type: {ctype}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{resp_body}",
                            resp_body.len()
                        );
                        let _ = stream.write_all(http_resp.as_bytes()).await;
                    });
                }
            }
        }
        if let Ok(mut g) = shared.lock() {
            g.port = None;
            g.shutdown_tx = None;
        }
    });

    Ok(format!("http://127.0.0.1:{port}"))
}

#[tauri::command]
pub fn stop_webhook_mock(state: tauri::State<'_, NetCatcherState>) -> Result<(), String> {
    let tx = {
        let mut g = state.webhook.lock().map_err(|_| "Webhook lock poisoned".to_string())?;
        g.port = None;
        g.shutdown_tx.take()
    };
    if let Some(ch) = tx {
        let _ = ch.send(());
    }
    Ok(())
}

#[tauri::command]
pub fn list_webhook_captures(state: tauri::State<'_, NetCatcherState>) -> Result<Vec<WebhookCapture>, String> {
    let g = state.webhook.lock().map_err(|_| "Webhook lock poisoned".to_string())?;
    Ok(g.captures.clone())
}

#[tauri::command]
pub fn clear_webhook_captures(state: tauri::State<'_, NetCatcherState>) -> Result<(), String> {
    let mut g = state.webhook.lock().map_err(|_| "Webhook lock poisoned".to_string())?;
    g.captures.clear();
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_multipart_email_and_extracts_otp() {
        let raw = "From: Auth <auth@demo.io>\r\n\
                   To: dev@localhost\r\n\
                   Subject: Login OTP\r\n\
                   Content-Type: multipart/alternative; boundary=\"b1\"\r\n\r\n\
                   --b1\r\nContent-Type: text/plain\r\n\r\nYour code is 739104\r\n\
                   --b1\r\nContent-Type: text/html\r\n\r\n<p>Code <b>739104</b></p>\r\n--b1--\r\n";
        let email = parse_raw_email(raw, "", vec![]);
        assert_eq!(email.subject, "Login OTP");
        assert!(email.text_body.contains("739104"));
        assert!(email.html_body.contains("<b>739104</b>"));
        assert_eq!(email.extracted_otps, vec!["739104".to_string()]);
    }

    #[test]
    fn converts_hex_roundtrip() {
        let bytes = hex_to_bytes("0b 4d 53 48 1c 0d").unwrap();
        assert_eq!(bytes, vec![0x0b, 0x4d, 0x53, 0x48, 0x1c, 0x0d]);
        assert_eq!(bytes_to_hex(&bytes), "0b 4d 53 48 1c 0d");
    }
}
