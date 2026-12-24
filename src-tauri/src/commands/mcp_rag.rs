//! Local SQLite Codebase RAG Indexer + DevHelper MCP JSON-RPC Server (:9390).

use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Manager};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::oneshot;

const SKIP_DIRS: &[&str] = &[
    ".git",
    "node_modules",
    "target",
    "dist",
    "build",
    ".next",
    ".venv",
    "venv",
    "bin",
    "obj",
];

const INDEXABLE_EXTS: &[&str] = &[
    "ts", "tsx", "js", "jsx", "rs", "cs", "py", "go", "java", "sql", "md", "json", "toml", "yaml", "yml",
];

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RagIndexStats {
    pub chunk_count: usize,
    pub file_count: usize,
    pub root_path: String,
    pub indexed_at: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RagSearchHit {
    pub id: i64,
    pub path: String,
    pub rel_path: String,
    pub start_line: usize,
    pub end_line: usize,
    pub score: f64,
    pub content: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct McpServerStatus {
    pub running: bool,
    pub port: Option<u16>,
    pub endpoint: String,
    pub request_count: usize,
}

#[derive(Default)]
pub struct McpInner {
    pub port: Option<u16>,
    pub request_count: usize,
    shutdown_tx: Option<oneshot::Sender<()>>,
}

#[derive(Default, Clone)]
pub struct McpRagState {
    pub mcp: Arc<Mutex<McpInner>>,
}

fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn open_rag_db(app: &AppHandle) -> Result<Connection, String> {
    let dir = app
        .path()
        .app_local_data_dir()
        .map_err(|e| format!("Cannot resolve app data dir: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("Cannot create app data dir: {e}"))?;
    let conn = Connection::open(dir.join("code_rag.db")).map_err(|e| format!("Open RAG DB failed: {e}"))?;
    conn.execute_batch(
        "
        CREATE TABLE IF NOT EXISTS rag_chunks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            root_path TEXT NOT NULL,
            path TEXT NOT NULL,
            rel_path TEXT NOT NULL,
            start_line INTEGER NOT NULL,
            end_line INTEGER NOT NULL,
            content TEXT NOT NULL,
            indexed_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_rag_root ON rag_chunks(root_path);
        ",
    )
    .map_err(|e| e.to_string())?;
    Ok(conn)
}

pub fn chunk_text_lines(text: &str, chunk_lines: usize, overlap: usize) -> Vec<(usize, usize, String)> {
    let lines: Vec<&str> = text.lines().collect();
    if lines.is_empty() {
        return Vec::new();
    }
    let step = chunk_lines.saturating_sub(overlap).max(1);
    let mut chunks = Vec::new();
    let mut start = 0usize;
    while start < lines.len() {
        let end = (start + chunk_lines).min(lines.len());
        let body = lines[start..end].join("\n");
        if !body.trim().is_empty() {
            chunks.push((start + 1, end, body));
        }
        if end == lines.len() {
            break;
        }
        start += step;
    }
    chunks
}

#[tauri::command]
pub fn rag_index_workspace(app: AppHandle, root: String) -> Result<RagIndexStats, String> {
    let base = PathBuf::from(&root);
    if !base.is_dir() {
        return Err(format!("Directory not found: {root}"));
    }

    let mut conn = open_rag_db(&app)?;
    conn.execute("DELETE FROM rag_chunks", []).map_err(|e| e.to_string())?;

    let tx = conn.transaction().map_err(|e| e.to_string())?;
    let ts = now_ms() as i64;
    let mut chunk_count = 0usize;
    let mut file_count = 0usize;

    let mut stack = vec![(base.clone(), 0usize)];
    while let Some((dir, depth)) = stack.pop() {
        if depth > 8 || chunk_count > 12_000 {
            continue;
        }
        let Ok(rd) = fs::read_dir(&dir) else { continue };
        for item in rd.flatten() {
            let p = item.path();
            let name = item.file_name().to_string_lossy().to_string();
            let Ok(meta) = item.metadata() else { continue };
            if meta.is_dir() {
                if !SKIP_DIRS.iter().any(|s| s.eq_ignore_ascii_case(&name)) {
                    stack.push((p, depth + 1));
                }
                continue;
            }
            if meta.len() > 400_000 {
                continue;
            }
            let ext = p
                .extension()
                .map(|e| e.to_string_lossy().to_lowercase())
                .unwrap_or_default();
            if !INDEXABLE_EXTS.contains(&ext.as_str()) {
                continue;
            }
            let Ok(text) = fs::read_to_string(&p) else { continue };
            let rel = p
                .strip_prefix(&base)
                .map(|r| r.to_string_lossy().to_string())
                .unwrap_or_else(|_| p.to_string_lossy().to_string());
            let chunks = chunk_text_lines(&text, 45, 8);
            if !chunks.is_empty() {
                file_count += 1;
            }
            for (s_line, e_line, content) in chunks {
                tx.execute(
                    "INSERT INTO rag_chunks (root_path, path, rel_path, start_line, end_line, content, indexed_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                    params![root, p.to_string_lossy().to_string(), rel, s_line as i64, e_line as i64, content, ts],
                )
                .map_err(|e| e.to_string())?;
                chunk_count += 1;
            }
        }
    }
    tx.commit().map_err(|e| e.to_string())?;

    Ok(RagIndexStats {
        chunk_count,
        file_count,
        root_path: root,
        indexed_at: ts as u64,
    })
}

pub fn rag_query_internal(app: &AppHandle, query: &str, top_k: usize) -> Result<Vec<RagSearchHit>, String> {
    let conn = open_rag_db(app)?;
    let terms: Vec<String> = query
        .to_lowercase()
        .split(|c: char| !c.is_alphanumeric() && c != '_' && c != '-')
        .filter(|t| t.len() >= 2)
        .map(String::from)
        .collect();
    if terms.is_empty() {
        return Ok(Vec::new());
    }

    let mut stmt = conn
        .prepare("SELECT id, path, rel_path, start_line, end_line, content FROM rag_chunks")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| {
            Ok((
                r.get::<_, i64>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, i64>(3)? as usize,
                r.get::<_, i64>(4)? as usize,
                r.get::<_, String>(5)?,
            ))
        })
        .map_err(|e| e.to_string())?;

    let full_q = query.trim().to_lowercase();
    let mut scored: Vec<RagSearchHit> = Vec::new();
    for row in rows.flatten() {
        let (id, path, rel_path, start_line, end_line, content) = row;
        let hay = format!("{} {}", rel_path.to_lowercase(), content.to_lowercase());
        let mut score = 0.0f64;
        if hay.contains(&full_q) {
            score += 6.0;
        }
        for term in &terms {
            let count = hay.matches(term).count();
            if count > 0 {
                score += 1.5 + (count.min(6) as f64) * 0.4;
                if rel_path.to_lowercase().contains(term) {
                    score += 2.0;
                }
            }
        }
        if score > 0.0 {
            scored.push(RagSearchHit {
                id,
                path,
                rel_path,
                start_line,
                end_line,
                score,
                content: content.chars().take(1800).collect(),
            });
        }
    }

    scored.sort_by(|a, b| b.score.partial_cmp(&a.score).unwrap_or(std::cmp::Ordering::Equal));
    scored.truncate(top_k.clamp(1, 25));
    Ok(scored)
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StarRagChunkInput {
    pub id: String,
    pub content: String,
}

#[tauri::command]
pub fn rag_index_star_chunks(app: AppHandle, chunks: Vec<StarRagChunkInput>) -> Result<RagIndexStats, String> {
    let mut conn = open_rag_db(&app)?;
    let ts = now_ms() as i64;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    tx.execute("DELETE FROM rag_chunks WHERE root_path = 'star://tools'", [])
        .map_err(|e| e.to_string())?;
    let mut count = 0usize;
    for ch in chunks {
        let p = format!("star://tools/{}", ch.id);
        tx.execute(
            "INSERT INTO rag_chunks (root_path, path, rel_path, start_line, end_line, content, indexed_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params!["star://tools", p, ch.id, 1i64, 1i64, ch.content, ts],
        )
        .map_err(|e| e.to_string())?;
        count += 1;
    }
    tx.commit().map_err(|e| e.to_string())?;
    Ok(RagIndexStats {
        chunk_count: count,
        file_count: count,
        root_path: "star://tools".into(),
        indexed_at: ts as u64,
    })
}

#[tauri::command]
pub fn rag_query_workspace(app: AppHandle, query: String, top_k: Option<usize>) -> Result<Vec<RagSearchHit>, String> {
    rag_query_internal(&app, &query, top_k.unwrap_or(8))
}

#[tauri::command]
pub fn rag_index_stats(app: AppHandle) -> Result<RagIndexStats, String> {
    let conn = open_rag_db(&app)?;
    let chunk_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM rag_chunks", [], |r| r.get(0))
        .unwrap_or(0);
    let file_count: i64 = conn
        .query_row("SELECT COUNT(DISTINCT path) FROM rag_chunks", [], |r| r.get(0))
        .unwrap_or(0);
    let (root_path, indexed_at): (String, i64) = conn
        .query_row("SELECT root_path, indexed_at FROM rag_chunks LIMIT 1", [], |r| Ok((r.get(0)?, r.get(1)?)))
        .unwrap_or_else(|_| (String::new(), 0));
    Ok(RagIndexStats {
        chunk_count: chunk_count as usize,
        file_count: file_count as usize,
        root_path,
        indexed_at: indexed_at as u64,
    })
}

#[tauri::command]
pub fn rag_clear_index(app: AppHandle) -> Result<(), String> {
    let conn = open_rag_db(&app)?;
    conn.execute("DELETE FROM rag_chunks", []).map_err(|e| e.to_string())?;
    Ok(())
}

// ============================================================================
// Local DevHelper MCP JSON-RPC HTTP Endpoint (:9390/mcp)
// ============================================================================

#[tauri::command]
pub async fn start_mcp_server(
    app: AppHandle,
    port: u16,
    state: tauri::State<'_, McpRagState>,
) -> Result<McpServerStatus, String> {
    if port == 0 {
        return Err("MCP server port must be > 0".into());
    }
    {
        let g = state.mcp.lock().map_err(|_| "MCP lock poisoned".to_string())?;
        if g.port.is_some() {
            return Err("DevHelper MCP Server is already running".into());
        }
    }
    let listener = TcpListener::bind(("127.0.0.1", port))
        .await
        .map_err(|e| format!("Failed binding MCP server on 127.0.0.1:{port}: {e}"))?;
    let actual_port = listener.local_addr().map(|a| a.port()).unwrap_or(port);
    let (tx, mut rx) = oneshot::channel::<()>();
    {
        let mut g = state.mcp.lock().map_err(|_| "MCP lock poisoned".to_string())?;
        g.port = Some(actual_port);
        g.shutdown_tx = Some(tx);
    }

    let shared = state.mcp.clone();
    tokio::spawn(async move {
        loop {
            tokio::select! {
                _ = &mut rx => break,
                accepted = listener.accept() => {
                    let Ok((stream, _)) = accepted else { break };
                    let app_clone = app.clone();
                    let s = shared.clone();
                    tokio::spawn(async move {
                        let _ = handle_mcp_conn(stream, app_clone, s).await;
                    });
                }
            }
        }
        if let Ok(mut g) = shared.lock() {
            g.port = None;
            g.shutdown_tx = None;
        }
    });

    mcp_server_status(state)
}

async fn handle_mcp_conn(
    mut stream: TcpStream,
    app: AppHandle,
    shared: Arc<Mutex<McpInner>>,
) -> std::io::Result<()> {
    let mut buf = vec![0u8; 131_072];
    let n = stream.read(&mut buf).await?;
    if n == 0 {
        return Ok(());
    }
    let raw = String::from_utf8_lossy(&buf[..n]);
    let (head, body) = raw.split_once("\r\n\r\n").unwrap_or((&raw, ""));
    let line0 = head.lines().next().unwrap_or("");
    let method = line0.split_whitespace().next().unwrap_or("GET");

    if method.eq_ignore_ascii_case("OPTIONS") {
        let resp = "HTTP/1.1 204 No Content\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Allow-Headers: *\r\nAccess-Control-Allow-Methods: POST, GET, OPTIONS\r\n\r\n";
        return stream.write_all(resp.as_bytes()).await;
    }

    if let Ok(mut g) = shared.lock() {
        g.request_count += 1;
    }

    let rpc_req: serde_json::Value = serde_json::from_str(body.trim()).unwrap_or(serde_json::Value::Null);
    let rpc_id = rpc_req.get("id").cloned().unwrap_or(serde_json::json!(1));
    let rpc_method = rpc_req.get("method").and_then(|v| v.as_str()).unwrap_or("");
    let rpc_params = rpc_req.get("params").cloned().unwrap_or(serde_json::Value::Null);

    let result_val = match rpc_method {
        "initialize" => serde_json::json!({
            "protocolVersion": "2024-11-05",
            "serverInfo": { "name": "devhelper-mcp", "version": "0.1.0" },
            "capabilities": { "tools": {} }
        }),
        "tools/list" => serde_json::json!({
            "tools": [
                {
                    "name": "devhelper_rag_search",
                    "description": "Search the locally indexed workspace codebase chunks",
                    "inputSchema": {
                        "type": "object",
                        "properties": { "query": { "type": "string" }, "top_k": { "type": "integer" } },
                        "required": ["query"]
                    }
                },
                {
                    "name": "devhelper_workspace_grep",
                    "description": "Search text across files in a workspace root",
                    "inputSchema": {
                        "type": "object",
                        "properties": { "root": { "type": "string" }, "query": { "type": "string" } },
                        "required": ["root", "query"]
                    }
                },
                {
                    "name": "devhelper_live_metrics",
                    "description": "Read current CPU, RAM, disk and network metrics",
                    "inputSchema": { "type": "object", "properties": {} }
                },
                {
                    "name": "devhelper_list_flows",
                    "description": "List saved DevHelper Browser Automation flows",
                    "inputSchema": { "type": "object", "properties": {} }
                }
            ]
        }),
        "tools/call" => {
            let name = rpc_params.get("name").and_then(|v| v.as_str()).unwrap_or("");
            let args = rpc_params.get("arguments").cloned().unwrap_or(serde_json::json!({}));
            let tool_text = match name {
                "devhelper_rag_search" => {
                    let q = args.get("query").and_then(|v| v.as_str()).unwrap_or("");
                    let k = args.get("top_k").and_then(|v| v.as_u64()).unwrap_or(6) as usize;
                    match rag_query_internal(&app, q, k) {
                        Ok(hits) => serde_json::to_string_pretty(&hits).unwrap_or_default(),
                        Err(e) => format!("Error: {e}"),
                    }
                }
                "devhelper_workspace_grep" => {
                    let root = args.get("root").and_then(|v| v.as_str()).unwrap_or(".");
                    let q = args.get("query").and_then(|v| v.as_str()).unwrap_or("");
                    match super::devtools::workspace_grep(root.into(), q.into(), false, false, None, Some(40)) {
                        Ok(hits) => serde_json::to_string_pretty(&hits).unwrap_or_default(),
                        Err(e) => format!("Error: {e}"),
                    }
                }
                "devhelper_live_metrics" => {
                    let m = super::devtools::live_system_metrics();
                    serde_json::to_string_pretty(&m).unwrap_or_default()
                }
                "devhelper_list_flows" => match super::browser_auto::list_automation_flows(app.clone()) {
                    Ok(flows) => serde_json::to_string_pretty(&flows).unwrap_or_default(),
                    Err(e) => format!("Error: {e}"),
                },
                other => format!("Unknown DevHelper MCP tool: {other}"),
            };
            serde_json::json!({
                "content": [{ "type": "text", "text": tool_text }]
            })
        }
        _ => serde_json::json!({
            "service": "DevHelper MCP Server",
            "tools": ["devhelper_rag_search", "devhelper_workspace_grep", "devhelper_live_metrics", "devhelper_list_flows"]
        }),
    };

    let response_json = serde_json::json!({
        "jsonrpc": "2.0",
        "id": rpc_id,
        "result": result_val
    })
    .to_string();

    let resp = format!(
        "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nAccess-Control-Allow-Origin: *\r\nContent-Length: {}\r\n\r\n{}",
        response_json.len(),
        response_json
    );
    stream.write_all(resp.as_bytes()).await
}

#[tauri::command]
pub fn stop_mcp_server(state: tauri::State<'_, McpRagState>) -> Result<McpServerStatus, String> {
    let tx = {
        let mut g = state.mcp.lock().map_err(|_| "MCP lock poisoned".to_string())?;
        g.port = None;
        g.shutdown_tx.take()
    };
    if let Some(ch) = tx {
        let _ = ch.send(());
    }
    mcp_server_status(state)
}

#[tauri::command]
pub fn mcp_server_status(state: tauri::State<'_, McpRagState>) -> Result<McpServerStatus, String> {
    let g = state.mcp.lock().map_err(|_| "MCP lock poisoned".to_string())?;
    Ok(McpServerStatus {
        running: g.port.is_some(),
        port: g.port,
        endpoint: g
            .port
            .map(|p| format!("http://127.0.0.1:{p}/mcp"))
            .unwrap_or_else(|| "Stopped".into()),
        request_count: g.request_count,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn chunks_lines_with_overlap() {
        let txt = (1..=10).map(|i| format!("line {i}")).collect::<Vec<_>>().join("\n");
        let chunks = chunk_text_lines(&txt, 4, 1);
        assert_eq!(chunks.len(), 3);
        assert_eq!(chunks[0].0, 1);
        assert_eq!(chunks[0].1, 4);
        assert_eq!(chunks[1].0, 4);
    }
}
