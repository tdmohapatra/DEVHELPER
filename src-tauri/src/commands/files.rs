use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LogFileInfo {
    pub name: String,
    pub path: String,
    pub rel_path: String,
    pub size_bytes: u64,
    pub modified_ms: u64,
}

const LOG_EXTS: &[&str] = &["log", "txt", "out", "err", "json", "ndjson", "jsonl"];

/// Read a text file, capping the number of bytes returned (for large logs).
/// Returns the tail of the file when it exceeds max_bytes.
#[tauri::command]
pub fn read_text_file(path: String, max_bytes: u64) -> Result<String, String> {
    let meta = fs::metadata(&path).map_err(|e| format!("Cannot open file: {e}"))?;
    if !meta.is_file() {
        return Err("Path is not a file".into());
    }
    let bytes = fs::read(&path).map_err(|e| format!("Read failed: {e}"))?;
    let slice = if max_bytes > 0 && bytes.len() as u64 > max_bytes {
        &bytes[bytes.len() - max_bytes as usize..]
    } else {
        &bytes[..]
    };
    Ok(String::from_utf8_lossy(slice).to_string())
}

/// Native OS single-file picker (`OpenFileDialog` on Windows).
#[tauri::command]
pub async fn pick_file(title: Option<String>, filter: Option<String>) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(target_os = "windows")]
        {
            let safe_title = title
                .unwrap_or_else(|| "Select a file".into())
                .replace('\'', "''");
            let safe_filter = filter
                .unwrap_or_else(|| "All files (*.*)|*.*".into())
                .replace('\'', "''");
            let script = format!(
                r#"
Add-Type -AssemblyName System.Windows.Forms
$dlg = New-Object System.Windows.Forms.OpenFileDialog
$dlg.Title = '{safe_title}'
$dlg.Filter = '{safe_filter}'
if ($dlg.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {{
  Write-Output $dlg.FileName
}}
"#
            );
            let out = super::hidden_command("powershell")
                .args(["-NoProfile", "-STA", "-Command", &script])
                .output()
                .map_err(|e| format!("Failed to open file dialog: {e}"))?;
            let path = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if path.is_empty() {
                Ok(None)
            } else {
                Ok(Some(path))
            }
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = (title, filter);
            Err("Native file picker is currently supported on Windows".into())
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Native OS folder picker (`FolderBrowserDialog` on Windows).
#[tauri::command]
pub async fn pick_folder(title: Option<String>) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(target_os = "windows")]
        {
            let safe_title = title
                .unwrap_or_else(|| "Select a folder".into())
                .replace('\'', "''");
            let script = format!(
                r#"
Add-Type -AssemblyName System.Windows.Forms
$dlg = New-Object System.Windows.Forms.FolderBrowserDialog
$dlg.Description = '{safe_title}'
$dlg.ShowNewFolderButton = $true
if ($dlg.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {{
  Write-Output $dlg.SelectedPath
}}
"#
            );
            let out = super::hidden_command("powershell")
                .args(["-NoProfile", "-STA", "-Command", &script])
                .output()
                .map_err(|e| format!("Failed to open folder dialog: {e}"))?;
            let path = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if path.is_empty() {
                Ok(None)
            } else {
                Ok(Some(path))
            }
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = title;
            Err("Native folder picker is currently supported on Windows".into())
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

/// List all log/text files inside a folder (bounded depth), sorted newest modified first.
#[tauri::command]
pub fn list_log_files(dir: String, recursive: Option<bool>) -> Result<Vec<LogFileInfo>, String> {
    let root = Path::new(dir.trim());
    if !root.is_dir() {
        return Err(format!("Folder does not exist: {dir}"));
    }
    let max_depth = if recursive.unwrap_or(true) { 3 } else { 0 };
    let mut files: Vec<LogFileInfo> = Vec::new();
    let mut stack: Vec<(PathBuf, usize)> = vec![(root.to_path_buf(), 0)];

    while let Some((cur, depth)) = stack.pop() {
        let Ok(rd) = fs::read_dir(&cur) else {
            continue;
        };
        for item in rd.flatten() {
            let Ok(meta) = item.metadata() else {
                continue;
            };
            let path = item.path();
            let name = item.file_name().to_string_lossy().to_string();
            if meta.is_dir() {
                if depth < max_depth && name != ".git" && name != "node_modules" && name != "target" {
                    stack.push((path, depth + 1));
                }
                continue;
            }
            let ext = path
                .extension()
                .map(|e| e.to_string_lossy().to_lowercase())
                .unwrap_or_default();
            if !LOG_EXTS.contains(&ext.as_str()) && !name.to_lowercase().contains("log") {
                continue;
            }
            let modified_ms = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0);
            let rel_path = path
                .strip_prefix(root)
                .unwrap_or(&path)
                .to_string_lossy()
                .to_string();
            files.push(LogFileInfo {
                name,
                path: path.to_string_lossy().to_string(),
                rel_path,
                size_bytes: meta.len(),
                modified_ms,
            });
            if files.len() >= 500 {
                break;
            }
        }
    }

    files.sort_by(|a, b| b.modified_ms.cmp(&a.modified_ms).then(a.name.cmp(&b.name)));
    Ok(files)
}
