//! Multimedia Studio native backend:
//!   - Native OS folder picker (`FolderBrowserDialog` on Windows)
//!   - Safe directory scanning for video, audio and image files
//!   - Token-authenticated local HTTP Range server (127.0.0.1:0) that streams ONLY
//!     files inside user-approved root folders (canonicalized to block path traversal).

use serde::Serialize;
use std::collections::HashSet;
use std::fs;
use std::io::SeekFrom;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Arc, Mutex};
use std::time::UNIX_EPOCH;
use tauri::State;
use tokio::io::{AsyncReadExt, AsyncSeekExt, AsyncWriteExt};
use tokio::net::TcpListener;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaItem {
    pub name: String,
    pub path: String,
    pub rel_path: String,
    pub ext: String,
    pub kind: String,
    pub size_bytes: u64,
    pub modified_ms: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaScanResult {
    pub root: String,
    pub folders: Vec<String>,
    pub items: Vec<MediaItem>,
    pub server_port: u16,
    pub server_token: String,
}

pub struct MediaServerState {
    inner: Mutex<Option<ServerHandle>>,
    roots: Arc<Mutex<HashSet<PathBuf>>>,
}

struct ServerHandle {
    port: u16,
    token: String,
}

impl Default for MediaServerState {
    fn default() -> Self {
        Self {
            inner: Mutex::new(None),
            roots: Arc::new(Mutex::new(HashSet::new())),
        }
    }
}

fn classify_ext(ext: &str) -> Option<&'static str> {
    match ext {
        "mp4" | "webm" | "mkv" | "mov" | "avi" | "m4v" => Some("video"),
        "mp3" | "wav" | "ogg" | "flac" | "m4a" | "aac" | "opus" => Some("audio"),
        "png" | "jpg" | "jpeg" | "gif" | "webp" | "svg" | "bmp" | "ico" => Some("image"),
        _ => None,
    }
}

fn content_type(ext: &str) -> &'static str {
    match ext {
        "mp4" | "m4v" => "video/mp4",
        "webm" => "video/webm",
        "mkv" => "video/x-matroska",
        "mov" => "video/quicktime",
        "avi" => "video/x-msvideo",
        "mp3" => "audio/mpeg",
        "wav" => "audio/wav",
        "ogg" | "opus" => "audio/ogg",
        "flac" => "audio/flac",
        "m4a" | "aac" => "audio/mp4",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "svg" => "image/svg+xml",
        "bmp" => "image/bmp",
        _ => "application/octet-stream",
    }
}

fn url_decode(s: &str) -> String {
    let mut out = Vec::with_capacity(s.len());
    let bytes = s.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(val) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                out.push(val);
                i += 3;
                continue;
            }
        } else if bytes[i] == b'+' {
            out.push(b' ');
            i += 1;
            continue;
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).to_string()
}

async fn ensure_server(state: &MediaServerState) -> Result<(u16, String), String> {
    {
        let guard = state.inner.lock().map_err(|_| "Media server lock poisoned")?;
        if let Some(h) = guard.as_ref() {
            return Ok((h.port, h.token.clone()));
        }
    }

    let listener = TcpListener::bind("127.0.0.1:0")
        .await
        .map_err(|e| format!("Failed to bind media server: {e}"))?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let token = uuid::Uuid::new_v4().to_string();
    let token_clone = token.clone();
    let roots = state.roots.clone();

    tauri::async_runtime::spawn(async move {
        loop {
            let Ok((mut socket, _)) = listener.accept().await else {
                continue;
            };
            let tok = token_clone.clone();
            let roots_ref = roots.clone();
            tauri::async_runtime::spawn(async move {
                let mut buf = [0u8; 8192];
                let Ok(n) = socket.read(&mut buf).await else { return };
                if n == 0 { return; }
                let req = String::from_utf8_lossy(&buf[..n]);
                let first_line = req.lines().next().unwrap_or("");
                let mut parts = first_line.split_whitespace();
                let method = parts.next().unwrap_or("");
                let target = parts.next().unwrap_or("");
                if method != "GET" && method != "HEAD" {
                    let _ = socket.write_all(b"HTTP/1.1 405 Method Not Allowed\r\nConnection: close\r\n\r\n").await;
                    return;
                }

                let query = target.splitn(2, '?').nth(1).unwrap_or("");
                let mut q_token = None;
                let mut q_path = None;
                for pair in query.split('&') {
                    let mut kv = pair.splitn(2, '=');
                    let k = kv.next().unwrap_or("");
                    let v = kv.next().unwrap_or("");
                    if k == "token" { q_token = Some(url_decode(v)); }
                    if k == "path" { q_path = Some(url_decode(v)); }
                }

                if q_token.as_deref() != Some(tok.as_str()) {
                    let _ = socket.write_all(b"HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n").await;
                    return;
                }

                let Some(raw_path) = q_path else {
                    let _ = socket.write_all(b"HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n").await;
                    return;
                };

                let Ok(canon) = fs::canonicalize(&raw_path) else {
                    let _ = socket.write_all(b"HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n").await;
                    return;
                };

                let allowed = {
                    let Ok(guard) = roots_ref.lock() else { return };
                    guard.iter().any(|r| canon.starts_with(r))
                };
                if !allowed || !canon.is_file() {
                    let _ = socket.write_all(b"HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n").await;
                    return;
                }

                let ext = canon.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();
                let mime = content_type(&ext);

                let Ok(mut file) = tokio::fs::File::open(&canon).await else {
                    let _ = socket.write_all(b"HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n").await;
                    return;
                };
                let Ok(meta) = file.metadata().await else { return };
                let total = meta.len();

                let range_header = req
                    .lines()
                    .find(|l| l.to_ascii_lowercase().starts_with("range:"))
                    .and_then(|l| l.splitn(2, ':').nth(1))
                    .map(str::trim);

                let (start, end, is_partial) = if let Some(rh) = range_header.and_then(|s| s.strip_prefix("bytes=")) {
                    let mut se = rh.splitn(2, '-');
                    let s = se.next().unwrap_or("").parse::<u64>().unwrap_or(0);
                    let e = se.next().and_then(|v| if v.is_empty() { None } else { v.parse::<u64>().ok() }).unwrap_or_else(|| total.saturating_sub(1));
                    let end_clamped = e.min(total.saturating_sub(1));
                    if s > end_clamped || total == 0 {
                        let _ = socket.write_all(b"HTTP/1.1 416 Range Not Satisfiable\r\nConnection: close\r\n\r\n").await;
                        return;
                    }
                    (s, end_clamped, true)
                } else {
                    (0, total.saturating_sub(1), false)
                };

                let len = if total == 0 { 0 } else { end - start + 1 };
                let header = if is_partial {
                    format!(
                        "HTTP/1.1 206 Partial Content\r\nContent-Type: {mime}\r\nAccept-Ranges: bytes\r\nContent-Range: bytes {start}-{end}/{total}\r\nContent-Length: {len}\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n"
                    )
                } else {
                    format!(
                        "HTTP/1.1 200 OK\r\nContent-Type: {mime}\r\nAccept-Ranges: bytes\r\nContent-Length: {len}\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n"
                    )
                };

                if socket.write_all(header.as_bytes()).await.is_err() {
                    return;
                }
                if method == "HEAD" || len == 0 {
                    return;
                }
                if file.seek(SeekFrom::Start(start)).await.is_err() {
                    return;
                }
                let mut remaining = len;
                let mut chunk = vec![0u8; 65536];
                while remaining > 0 {
                    let to_read = (remaining as usize).min(chunk.len());
                    match file.read(&mut chunk[..to_read]).await {
                        Ok(0) | Err(_) => break,
                        Ok(read_n) => {
                            if socket.write_all(&chunk[..read_n]).await.is_err() {
                                break;
                            }
                            remaining -= read_n as u64;
                        }
                    }
                }
            });
        }
    });

    let mut guard = state.inner.lock().map_err(|_| "Media server lock poisoned")?;
    *guard = Some(ServerHandle { port, token: token.clone() });
    Ok((port, token))
}

#[tauri::command]
pub async fn pick_media_folder() -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        #[cfg(target_os = "windows")]
        {
            let script = r#"
Add-Type -AssemblyName System.Windows.Forms
$dlg = New-Object System.Windows.Forms.FolderBrowserDialog
$dlg.Description = 'Select a folder for DevHelper Multimedia Studio'
$dlg.ShowNewFolderButton = $false
if ($dlg.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
  Write-Output $dlg.SelectedPath
}
"#;
            let out = Command::new("powershell")
                .args(["-NoProfile", "-STA", "-Command", script])
                .output()
                .map_err(|e| format!("Failed to open folder dialog: {e}"))?;
            if !out.status.success() {
                return Ok(None);
            }
            let path = String::from_utf8_lossy(&out.stdout).trim().to_string();
            Ok(if path.is_empty() { None } else { Some(path) })
        }
        #[cfg(not(target_os = "windows"))]
        {
            Ok(None)
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

fn walk_dir(root: &Path, current: &Path, depth: usize, max_depth: usize, folders: &mut Vec<String>, items: &mut Vec<MediaItem>) {
    if depth > max_depth || items.len() >= 2500 {
        return;
    }
    let Ok(entries) = fs::read_dir(current) else { return };
    for entry in entries.flatten() {
        let path = entry.path();
        let Ok(meta) = entry.metadata() else { continue };
        if meta.is_dir() {
            if let Ok(rel) = path.strip_prefix(root) {
                folders.push(rel.to_string_lossy().to_string());
            }
            walk_dir(root, &path, depth + 1, max_depth, folders, items);
        } else if meta.is_file() {
            let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();
            let Some(kind) = classify_ext(&ext) else { continue };
            let modified_ms = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0);
            let rel_path = path.strip_prefix(root).map(|r| r.to_string_lossy().to_string()).unwrap_or_default();
            let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("").to_string();
            items.push(MediaItem {
                name,
                path: path.to_string_lossy().to_string(),
                rel_path,
                ext,
                kind: kind.to_string(),
                size_bytes: meta.len(),
                modified_ms,
            });
        }
    }
}

#[tauri::command]
pub async fn scan_media_dir(state: State<'_, MediaServerState>, path: String, max_depth: Option<usize>) -> Result<MediaScanResult, String> {
    let canon = fs::canonicalize(path.trim()).map_err(|e| format!("Cannot access folder: {e}"))?;
    if !canon.is_dir() {
        return Err("Selected path is not a directory".into());
    }

    {
        let mut guard = state.roots.lock().map_err(|_| "Media roots lock poisoned")?;
        guard.insert(canon.clone());
    }

    let (server_port, server_token) = ensure_server(&state).await?;
    let depth = max_depth.unwrap_or(3).min(6);
    let root_str = canon.to_string_lossy().to_string();

    let (folders, items) = tauri::async_runtime::spawn_blocking(move || {
        let mut folders = Vec::new();
        let mut items = Vec::new();
        walk_dir(&canon, &canon, 0, depth, &mut folders, &mut items);
        folders.sort();
        (folders, items)
    })
    .await
    .map_err(|e| e.to_string())?;

    Ok(MediaScanResult {
        root: root_str,
        folders,
        items,
        server_port,
        server_token,
    })
}
