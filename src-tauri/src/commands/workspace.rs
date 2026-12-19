use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

#[derive(Clone, Debug, Serialize)]
pub struct WorkspaceEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub size: u64,
    pub modified_ms: u64,
    pub extension: String,
    pub is_hidden: bool,
    pub is_sensitive: bool,
}

#[derive(Clone, Debug, Serialize)]
pub struct SearchHit {
    pub path: String,
    pub line: usize,
    pub preview: String,
    pub match_kind: String, // "filename" | "content"
}

#[derive(Clone, Debug, Serialize)]
pub struct ProjectSummary {
    pub root: String,
    pub detected_stacks: Vec<String>,
    pub config_files: Vec<String>,
    pub sensitive_files: Vec<String>,
    pub artifact_dirs: Vec<ArtifactEntry>,
    pub total_files_sampled: usize,
}

#[derive(Clone, Debug, Serialize)]
pub struct ArtifactEntry {
    pub name: String,
    pub path: String,
    pub size_bytes: u64,
    pub kind: String,
    pub modified_ms: u64,
}

#[derive(Clone, Debug, Serialize)]
pub struct WinServiceInfo {
    pub name: String,
    pub display_name: String,
    pub status: String,
    pub start_type: String,
}

const SENSITIVE_NAMES: &[&str] = &[
    ".env",
    ".env.local",
    ".env.production",
    "secrets.json",
    "appsettings.secrets.json",
    "id_rsa",
    "id_ed25519",
    "vault.json",
];

const SENSITIVE_EXTS: &[&str] = &["pfx", "p12", "pem", "key", "jks", "kdbx"];

const ARTIFACT_NAMES: &[&str] = &[
    "node_modules",
    "bin",
    "obj",
    "target",
    ".venv",
    "venv",
    "__pycache__",
    ".next",
    "dist",
    ".turbo",
];

fn is_sensitive_name(name: &str, ext: &str) -> bool {
    let lower = name.to_lowercase();
    SENSITIVE_NAMES.iter().any(|s| lower == *s || lower.starts_with(".env."))
        || SENSITIVE_EXTS.contains(&ext.to_lowercase().as_str())
}

fn modified_epoch_ms(meta: &fs::Metadata) -> u64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

#[tauri::command]
pub fn list_dir_entries(path: String) -> Result<Vec<WorkspaceEntry>, String> {
    let root = Path::new(&path);
    if !root.exists() {
        return Err(format!("Path does not exist: {path}"));
    }
    let read = fs::read_dir(root).map_err(|e| format!("Cannot read directory: {e}"))?;
    let mut entries = Vec::new();
    for item in read.flatten() {
        let meta = match item.metadata() {
            Ok(m) => m,
            Err(_) => continue,
        };
        let p = item.path();
        let name = item.file_name().to_string_lossy().to_string();
        let is_dir = meta.is_dir();
        let ext = if is_dir {
            String::new()
        } else {
            p.extension().map(|e| e.to_string_lossy().to_string()).unwrap_or_default()
        };
        entries.push(WorkspaceEntry {
            is_hidden: name.starts_with('.'),
            is_sensitive: !is_dir && is_sensitive_name(&name, &ext),
            name,
            path: p.to_string_lossy().to_string(),
            is_dir,
            size: if is_dir { 0 } else { meta.len() },
            modified_ms: modified_epoch_ms(&meta),
            extension: ext,
        });
    }
    entries.sort_by(|a, b| b.is_dir.cmp(&a.is_dir).then(a.name.to_lowercase().cmp(&b.name.to_lowercase())));
    Ok(entries)
}

#[tauri::command]
pub fn fs_create_dir(path: String) -> Result<(), String> {
    fs::create_dir_all(&path).map_err(|e| format!("Failed to create directory: {e}"))
}

#[tauri::command]
pub fn fs_rename_path(old_path: String, new_path: String) -> Result<(), String> {
    fs::rename(&old_path, &new_path).map_err(|e| format!("Rename/move failed: {e}"))
}

#[tauri::command]
pub fn fs_write_text_file(path: String, content: String) -> Result<(), String> {
    fs::write(&path, content).map_err(|e| format!("Write failed: {e}"))
}

#[tauri::command]
pub fn fs_delete_path(path: String, confirmed: bool) -> Result<(), String> {
    if !confirmed {
        return Err("Deletion blocked until explicitly confirmed by user".into());
    }
    let p = Path::new(&path);
    if p.parent().is_none() {
        return Err("Refusing to delete drive/filesystem root".into());
    }
    if p.is_dir() {
        fs::remove_dir_all(p).map_err(|e| format!("Remove folder failed: {e}"))
    } else {
        fs::remove_file(p).map_err(|e| format!("Remove file failed: {e}"))
    }
}

fn dir_size_bounded(path: &Path, depth: usize) -> u64 {
    if depth > 12 {
        return 0;
    }
    let mut total = 0u64;
    let Ok(rd) = fs::read_dir(path) else {
        return 0;
    };
    for item in rd.flatten() {
        let Ok(meta) = item.metadata() else { continue };
        if meta.is_dir() {
            total = total.saturating_add(dir_size_bounded(&item.path(), depth + 1));
        } else {
            total = total.saturating_add(meta.len());
        }
    }
    total
}

#[tauri::command]
pub fn scan_build_artifacts(root: String) -> Result<Vec<ArtifactEntry>, String> {
    let base = Path::new(&root);
    if !base.is_dir() {
        return Err("Selected root is not a valid directory".into());
    }
    let mut found = Vec::new();
    let mut stack = vec![(base.to_path_buf(), 0usize)];
    while let Some((dir, depth)) = stack.pop() {
        if depth > 6 {
            continue;
        }
        let Ok(rd) = fs::read_dir(&dir) else { continue };
        for item in rd.flatten() {
            let Ok(meta) = item.metadata() else { continue };
            if !meta.is_dir() {
                continue;
            }
            let name = item.file_name().to_string_lossy().to_string();
            if name == ".git" {
                continue;
            }
            let p = item.path();
            if ARTIFACT_NAMES.contains(&name.as_str()) {
                found.push(ArtifactEntry {
                    kind: match name.as_str() {
                        "node_modules" => "Node/JS dependencies".into(),
                        "bin" | "obj" => ".NET build output".into(),
                        "target" => "Rust/Java build cache".into(),
                        ".venv" | "venv" | "__pycache__" => "Python environment/cache".into(),
                        _ => "Frontend build output".into(),
                    },
                    size_bytes: dir_size_bounded(&p, 0),
                    modified_ms: modified_epoch_ms(&meta),
                    name,
                    path: p.to_string_lossy().to_string(),
                });
            } else {
                stack.push((p, depth + 1));
            }
        }
    }
    found.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
    Ok(found)
}

#[tauri::command]
pub fn delete_artifact_dirs(paths: Vec<String>, confirmed: bool) -> Result<usize, String> {
    if !confirmed {
        return Err("Artifact cleanup requires explicit confirmation".into());
    }
    let mut removed = 0usize;
    for raw in paths {
        let p = PathBuf::from(&raw);
        let Some(name) = p.file_name().map(|n| n.to_string_lossy().to_string()) else {
            continue;
        };
        if !ARTIFACT_NAMES.contains(&name.as_str()) {
            return Err(format!("Safety check blocked deletion of non-artifact directory: {raw}"));
        }
        if p.is_dir() {
            fs::remove_dir_all(&p).map_err(|e| format!("Failed deleting {raw}: {e}"))?;
            removed += 1;
        }
    }
    Ok(removed)
}

#[tauri::command]
pub fn search_workspace(
    root: String,
    query: String,
    search_content: bool,
    max_results: usize,
) -> Result<Vec<SearchHit>, String> {
    let q = query.trim().to_lowercase();
    if q.is_empty() {
        return Ok(Vec::new());
    }
    let limit = max_results.clamp(1, 300);
    let mut hits = Vec::new();
    let mut stack = vec![(PathBuf::from(&root), 0usize)];

    while let Some((dir, depth)) = stack.pop() {
        if hits.len() >= limit || depth > 8 {
            continue;
        }
        let Ok(rd) = fs::read_dir(&dir) else { continue };
        for item in rd.flatten() {
            if hits.len() >= limit {
                break;
            }
            let name = item.file_name().to_string_lossy().to_string();
            let p = item.path();
            let Ok(meta) = item.metadata() else { continue };
            if meta.is_dir() {
                if name == ".git" || ARTIFACT_NAMES.contains(&name.as_str()) {
                    continue;
                }
                if name.to_lowercase().contains(&q) {
                    hits.push(SearchHit {
                        path: p.to_string_lossy().to_string(),
                        line: 0,
                        preview: "[folder]".into(),
                        match_kind: "filename".into(),
                    });
                }
                stack.push((p, depth + 1));
                continue;
            }

            if name.to_lowercase().contains(&q) {
                hits.push(SearchHit {
                    path: p.to_string_lossy().to_string(),
                    line: 0,
                    preview: format!("{} ({} bytes)", name, meta.len()),
                    match_kind: "filename".into(),
                });
            }

            if search_content && meta.len() < 512_000 {
                if let Ok(text) = fs::read_to_string(&p) {
                    for (idx, line) in text.lines().enumerate() {
                        if line.to_lowercase().contains(&q) {
                            hits.push(SearchHit {
                                path: p.to_string_lossy().to_string(),
                                line: idx + 1,
                                preview: line.trim().chars().take(160).collect(),
                                match_kind: "content".into(),
                            });
                            break;
                        }
                    }
                }
            }
        }
    }
    Ok(hits)
}

#[tauri::command]
pub fn detect_project_meta(root: String) -> Result<ProjectSummary, String> {
    let base = Path::new(&root);
    if !base.is_dir() {
        return Err("Not a directory".into());
    }
    let mut stacks = Vec::new();
    let mut configs = Vec::new();
    let mut sensitives = Vec::new();
    let mut sampled = 0usize;

    let mut stack = vec![(base.to_path_buf(), 0usize)];
    while let Some((dir, depth)) = stack.pop() {
        if depth > 4 || sampled > 1500 {
            continue;
        }
        let Ok(rd) = fs::read_dir(&dir) else { continue };
        for item in rd.flatten() {
            sampled += 1;
            let name = item.file_name().to_string_lossy().to_string();
            let p = item.path();
            let Ok(meta) = item.metadata() else { continue };
            if meta.is_dir() {
                if name == ".git" || ARTIFACT_NAMES.contains(&name.as_str()) {
                    continue;
                }
                stack.push((p, depth + 1));
                continue;
            }
            let ext = p.extension().map(|e| e.to_string_lossy().to_string()).unwrap_or_default();
            if is_sensitive_name(&name, &ext) {
                sensitives.push(p.to_string_lossy().to_string());
            }
            match name.as_str() {
                "package.json" => {
                    configs.push(p.to_string_lossy().to_string());
                    if let Ok(raw) = fs::read_to_string(&p) {
                        if raw.contains("\"react\"") && !stacks.contains(&"React".into()) {
                            stacks.push("React".into());
                        }
                        if raw.contains("\"@angular/core\"") && !stacks.contains(&"Angular".into()) {
                            stacks.push("Angular".into());
                        }
                        if !stacks.contains(&"Node.js".into()) {
                            stacks.push("Node.js".into());
                        }
                    }
                }
                "Cargo.toml" => {
                    configs.push(p.to_string_lossy().to_string());
                    if !stacks.contains(&"Rust".into()) {
                        stacks.push("Rust".into());
                    }
                }
                "requirements.txt" | "pyproject.toml" => {
                    configs.push(p.to_string_lossy().to_string());
                    if !stacks.contains(&"Python".into()) {
                        stacks.push("Python".into());
                    }
                }
                "appsettings.json" | "global.json" => {
                    configs.push(p.to_string_lossy().to_string());
                    if !stacks.contains(&".NET".into()) {
                        stacks.push(".NET".into());
                    }
                }
                _ => {
                    if ext == "csproj" || ext == "sln" {
                        configs.push(p.to_string_lossy().to_string());
                        if !stacks.contains(&".NET".into()) {
                            stacks.push(".NET".into());
                        }
                    }
                }
            }
        }
    }

    let artifacts = scan_build_artifacts(root.clone()).unwrap_or_default();
    Ok(ProjectSummary {
        root,
        detected_stacks: stacks,
        config_files: configs.into_iter().take(40).collect(),
        sensitive_files: sensitives.into_iter().take(40).collect(),
        artifact_dirs: artifacts,
        total_files_sampled: sampled,
    })
}

fn is_destructive_git(args: &[String]) -> bool {
    let sub = args.first().map(String::as_str).unwrap_or("");
    let has = |flag: &str| args.iter().any(|a| a == flag);
    match sub {
        "reset" => has("--hard") || has("--merge"),
        "branch" => has("-D"),
        "checkout" => has("--") || has("--force") || has("-f"),
        "restore" => !has("--staged") || has("--worktree"),
        "clean" => true,
        "push" => has("--force") || has("-f") || has("--force-with-lease") || has("--delete"),
        "stash" => matches!(args.get(1).map(String::as_str), Some("drop" | "clear")),
        "rebase" | "merge" => has("--abort"),
        _ => false,
    }
}

#[tauri::command]
pub fn git_exec(repo_path: String, args: Vec<String>, confirmed: bool) -> Result<String, String> {
    let sub = args.first().map(String::as_str).unwrap_or("");
    let allowed_ro = ["status", "branch", "log", "diff", "show", "blame", "rev-parse", "stash", "remote", "tag", "fetch"];
    let allowed_rw = [
        "add",
        "restore",
        "reset",
        "commit",
        "checkout",
        "switch",
        "merge",
        "pull",
        "push",
        "cherry-pick",
        "revert",
        "rebase",
        "clean",
        "init",
    ];
    let allowed_config_ro = sub == "config" && args.iter().any(|a| a == "--list" || a == "--get");
    if !allowed_ro.contains(&sub) && !allowed_rw.contains(&sub) && !allowed_config_ro {
        return Err(format!("Disallowed git subcommand: {sub}"));
    }
    if is_destructive_git(&args) && !confirmed {
        return Err("Destructive Git operation blocked until user confirms".into());
    }

    let out = super::hidden_command("git")
        .arg("-C")
        .arg(&repo_path)
        .args(&args)
        .output()
        .map_err(|e| format!("Failed to invoke git: {e}"))?;
    let stdout = String::from_utf8_lossy(&out.stdout).to_string();
    let stderr = String::from_utf8_lossy(&out.stderr).to_string();
    if out.status.success() {
        Ok(if stdout.trim().is_empty() && !stderr.trim().is_empty() { stderr } else { stdout })
    } else {
        Err(format!("{stderr}\n{stdout}").trim().to_string())
    }
}

/// Apply a single diff hunk patch via `git apply` (with optional `--cached` for hunk-level staging).
#[tauri::command]
pub fn git_apply_patch(repo_path: String, patch: String, cached: bool) -> Result<String, String> {
    use std::io::Write;
    use std::process::Stdio;

    let mut cmd = super::hidden_command("git");
    cmd.arg("-C").arg(&repo_path).arg("apply");
    if cached {
        cmd.arg("--cached");
    }
    cmd.arg("--unidiff-zero").arg("-");
    cmd.stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    let mut child = cmd.spawn().map_err(|e| format!("Failed to spawn git apply: {e}"))?;
    if let Some(mut stdin) = child.stdin.take() {
        stdin
            .write_all(patch.as_bytes())
            .map_err(|e| format!("Failed to write patch to git apply stdin: {e}"))?;
    }
    let out = child.wait_with_output().map_err(|e| format!("git apply failed: {e}"))?;
    if out.status.success() {
        Ok("Applied hunk".into())
    } else {
        Err(String::from_utf8_lossy(&out.stderr).trim().to_string())
    }
}

#[tauri::command]
pub fn list_windows_services() -> Result<Vec<WinServiceInfo>, String> {
    #[cfg(target_os = "windows")]
    {
        let script = "Get-Service | Select-Object -First 150 Name,DisplayName,@{N='Status';E={$_.Status.ToString()}},@{N='StartType';E={$_.StartType.ToString()}} | ConvertTo-Json -Compress";
        let out = super::hidden_command("powershell")
            .args(["-NoProfile", "-Command", script])
            .output()
            .map_err(|e| format!("PowerShell error: {e}"))?;
        if !out.status.success() {
            return Err(String::from_utf8_lossy(&out.stderr).to_string());
        }
        let raw = String::from_utf8_lossy(&out.stdout);
        let parsed: serde_json::Value = serde_json::from_str(raw.trim()).map_err(|e| e.to_string())?;
        let arr = parsed.as_array().cloned().unwrap_or_default();
        Ok(arr
            .into_iter()
            .map(|v| WinServiceInfo {
                name: v["Name"].as_str().unwrap_or("").to_string(),
                display_name: v["DisplayName"].as_str().unwrap_or("").to_string(),
                status: v["Status"].as_str().unwrap_or("").to_string(),
                start_type: v["StartType"].as_str().unwrap_or("").to_string(),
            })
            .collect())
    }
    #[cfg(not(target_os = "windows"))]
    {
        Ok(Vec::new())
    }
}

#[tauri::command]
pub fn control_windows_service(name: String, action: String, confirmed: bool) -> Result<String, String> {
    if !confirmed {
        return Err("Service control action requires explicit confirmation".into());
    }
    if name.chars().any(|c| !c.is_alphanumeric() && !matches!(c, '_' | '-' | '.' | '$')) {
        return Err("Invalid service name".into());
    }
    let ps_cmd = match action.as_str() {
        "start" => format!("Start-Service -Name '{}' -ErrorAction Stop", name),
        "stop" => format!("Stop-Service -Name '{}' -ErrorAction Stop", name),
        "restart" => format!("Restart-Service -Name '{}' -ErrorAction Stop", name),
        _ => return Err("Unsupported service action".into()),
    };
    let out = super::hidden_command("powershell")
        .args(["-NoProfile", "-Command", &ps_cmd])
        .output()
        .map_err(|e| format!("Service command failed: {e}"))?;
    if out.status.success() {
        Ok(format!("Service '{name}' {action} completed"))
    } else {
        Err(String::from_utf8_lossy(&out.stderr).trim().to_string())
    }
}

pub fn hosts_path() -> &'static str {
    #[cfg(target_os = "windows")]
    {
        r"C:\Windows\System32\drivers\etc\hosts"
    }
    #[cfg(not(target_os = "windows"))]
    {
        "/etc/hosts"
    }
}

#[tauri::command]
pub fn read_hosts_file() -> Result<String, String> {
    fs::read_to_string(hosts_path()).map_err(|e| format!("Failed to read hosts file: {e}"))
}

#[tauri::command]
pub fn write_hosts_file(content: String, confirmed: bool) -> Result<String, String> {
    if !confirmed {
        return Err("Editing hosts file requires explicit user confirmation".into());
    }
    fs::write(hosts_path(), content).map_err(|e| {
        format!("Write failed (administrator privileges may be required to modify hosts): {e}")
    })?;
    Ok("Hosts file updated".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn flags_sensitive_extensions_and_dotfiles() {
        assert!(is_sensitive_name(".env", ""));
        assert!(is_sensitive_name(".env.production", "production"));
        assert!(is_sensitive_name("cert.pfx", "pfx"));
        assert!(!is_sensitive_name("README.md", "md"));
    }

    #[test]
    fn blocks_unconfirmed_destructive_ops() {
        assert!(fs_delete_path("C:\\temp\\test.txt".into(), false).is_err());
        assert!(delete_artifact_dirs(vec!["C:\\proj\\node_modules".into()], false).is_err());
        assert!(delete_artifact_dirs(vec!["C:\\proj\\src".into()], true).is_err());
        assert!(git_exec(".".into(), vec!["reset".into(), "--hard".into()], false).is_err());
        assert!(git_exec(".".into(), vec!["push".into(), "--force".into()], false).is_err());
        assert!(git_exec(".".into(), vec!["clean".into(), "-fd".into()], false).is_err());
        assert!(git_exec(".".into(), vec!["restore".into(), "src/main.rs".into()], false).is_err());
        assert!(!is_destructive_git(&["restore".into(), "--staged".into(), "a.ts".into()]));
    }
}
