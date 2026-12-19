use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Instant;
use sysinfo::{Disks, Networks, System};

const SKIP_DIRS: &[&str] = &[
    ".git",
    "node_modules",
    "target",
    "dist",
    "build",
    ".next",
    ".nuxt",
    ".venv",
    "venv",
    "__pycache__",
    "bin",
    "obj",
];

#[derive(Clone, Debug, Serialize)]
pub struct GrepHit {
    pub path: String,
    pub rel_path: String,
    pub line: usize,
    pub column: usize,
    pub line_text: String,
}

#[derive(Clone, Debug, Serialize)]
pub struct ReplaceResult {
    pub files_modified: usize,
    pub replacements: usize,
}

#[derive(Clone, Debug, Serialize)]
pub struct DetectedTask {
    pub id: String,
    pub label: String,
    pub runner: String,
    pub args: Vec<String>,
    pub cwd: String,
    pub kind: String,
    pub source: String,
}

#[derive(Clone, Debug, Serialize)]
pub struct TaskExecResult {
    pub ok: bool,
    pub exit_code: i32,
    pub stdout: String,
    pub stderr: String,
    pub duration_ms: u128,
}

#[derive(Clone, Debug, Serialize)]
pub struct DependencyItem {
    pub manifest: String,
    pub ecosystem: String,
    pub name: String,
    pub version: String,
    pub dev: bool,
}

#[derive(Clone, Debug, Serialize)]
pub struct EnvEntry {
    pub key: String,
    pub value: String,
    pub line: usize,
    pub sensitive: bool,
}

#[derive(Clone, Debug, Serialize)]
pub struct EnvFileInfo {
    pub path: String,
    pub name: String,
    pub entries: Vec<EnvEntry>,
}

#[derive(Clone, Debug, Serialize)]
pub struct DiskNode {
    pub name: String,
    pub path: String,
    pub size_bytes: u64,
    pub is_dir: bool,
    pub item_count: usize,
}

#[derive(Clone, Debug, Serialize)]
pub struct DiskMountInfo {
    pub name: String,
    pub mount_point: String,
    pub total_bytes: u64,
    pub available_bytes: u64,
}

#[derive(Clone, Debug, Serialize)]
pub struct SystemMetricsSnapshot {
    pub cpu_usage_pct: f32,
    pub cpu_cores: usize,
    pub total_mem_bytes: u64,
    pub used_mem_bytes: u64,
    pub total_swap_bytes: u64,
    pub used_swap_bytes: u64,
    pub net_rx_bytes: u64,
    pub net_tx_bytes: u64,
    pub uptime_secs: u64,
    pub os_name: String,
    pub disks: Vec<DiskMountInfo>,
}

#[derive(Clone, Debug, Serialize)]
pub struct CliExecResult {
    pub ok: bool,
    pub exit_code: i32,
    pub stdout: String,
    pub stderr: String,
    pub duration_ms: u128,
}

fn should_skip_dir(name: &str) -> bool {
    SKIP_DIRS.iter().any(|d| d.eq_ignore_ascii_case(name))
}

fn is_whole_word_match(line: &str, byte_idx: usize, pat_len: usize) -> bool {
    let before_ok = line[..byte_idx]
        .chars()
        .next_back()
        .map(|c| !(c.is_alphanumeric() || c == '_'))
        .unwrap_or(true);
    let after_ok = line[byte_idx + pat_len..]
        .chars()
        .next()
        .map(|c| !(c.is_alphanumeric() || c == '_'))
        .unwrap_or(true);
    before_ok && after_ok
}

fn matches_ext(path: &Path, include_exts: &[String]) -> bool {
    if include_exts.is_empty() {
        return true;
    }
    let ext = path
        .extension()
        .map(|e| e.to_string_lossy().to_lowercase())
        .unwrap_or_default();
    include_exts.iter().any(|wanted| wanted.trim_start_matches('.') == ext)
}

#[tauri::command]
pub fn workspace_grep(
    root: String,
    query: String,
    case_sensitive: bool,
    whole_word: bool,
    include_ext: Option<String>,
    max_results: Option<usize>,
) -> Result<Vec<GrepHit>, String> {
    let raw_query = query.trim();
    if raw_query.is_empty() {
        return Ok(Vec::new());
    }
    let base = PathBuf::from(&root);
    if !base.is_dir() {
        return Err(format!("Root directory not found: {root}"));
    }

    let exts: Vec<String> = include_ext
        .unwrap_or_default()
        .split(',')
        .map(|s| s.trim().to_lowercase())
        .filter(|s| !s.is_empty())
        .collect();

    let limit = max_results.unwrap_or(300).clamp(1, 1000);
    let needle_lower = raw_query.to_lowercase();
    let mut hits = Vec::new();
    let mut stack = vec![(base.clone(), 0usize)];

    while let Some((dir, depth)) = stack.pop() {
        if hits.len() >= limit || depth > 10 {
            continue;
        }
        let Ok(rd) = fs::read_dir(&dir) else { continue };
        for item in rd.flatten() {
            if hits.len() >= limit {
                break;
            }
            let p = item.path();
            let name = item.file_name().to_string_lossy().to_string();
            let Ok(meta) = item.metadata() else { continue };
            if meta.is_dir() {
                if !should_skip_dir(&name) {
                    stack.push((p, depth + 1));
                }
                continue;
            }
            if meta.len() > 1_000_000 || !matches_ext(&p, &exts) {
                continue;
            }
            let Ok(bytes) = fs::read(&p) else { continue };
            if bytes.contains(&0) {
                continue; // skip binary files
            }
            let Ok(text) = String::from_utf8(bytes) else { continue };
            let rel = p
                .strip_prefix(&base)
                .map(|r| r.to_string_lossy().to_string())
                .unwrap_or_else(|_| p.to_string_lossy().to_string());

            for (idx, line) in text.lines().enumerate() {
                if hits.len() >= limit {
                    break;
                }
                let found_pos = if case_sensitive {
                    line.find(raw_query)
                } else {
                    line.to_lowercase().find(&needle_lower)
                };
                if let Some(pos) = found_pos {
                    let word_len = if case_sensitive { raw_query.len() } else { needle_lower.len() };
                    let target_line = if case_sensitive { line.to_string() } else { line.to_lowercase() };
                    if whole_word && !is_whole_word_match(&target_line, pos, word_len) {
                        continue;
                    }
                    hits.push(GrepHit {
                        path: p.to_string_lossy().to_string(),
                        rel_path: rel.clone(),
                        line: idx + 1,
                        column: pos + 1,
                        line_text: line.chars().take(240).collect(),
                    });
                }
            }
        }
    }

    Ok(hits)
}

#[tauri::command]
pub fn workspace_replace(
    paths: Vec<String>,
    find: String,
    replace_with: String,
    case_sensitive: bool,
    confirmed: bool,
) -> Result<ReplaceResult, String> {
    if find.is_empty() {
        return Err("Search string cannot be empty".into());
    }
    if paths.len() > 1 && !confirmed {
        return Err("Bulk replace across multiple files requires confirmation.".into());
    }

    let mut files_modified = 0usize;
    let mut replacements = 0usize;

    for raw in paths {
        let p = PathBuf::from(&raw);
        if !p.is_file() {
            continue;
        }
        let Ok(content) = fs::read_to_string(&p) else { continue };
        let (next, count) = replace_text_occurrences(&content, &find, &replace_with, case_sensitive);
        if count > 0 {
            fs::write(&p, next).map_err(|e| format!("Failed writing {raw}: {e}"))?;
            files_modified += 1;
            replacements += count;
        }
    }

    Ok(ReplaceResult {
        files_modified,
        replacements,
    })
}

fn replace_text_occurrences(src: &str, find: &str, rep: &str, case_sensitive: bool) -> (String, usize) {
    if case_sensitive {
        let count = src.matches(find).count();
        if count == 0 {
            return (src.to_string(), 0);
        }
        return (src.replace(find, rep), count);
    }
    let lower_src = src.to_lowercase();
    let lower_find = find.to_lowercase();
    if lower_find.is_empty() {
        return (src.to_string(), 0);
    }
    let mut out = String::with_capacity(src.len());
    let mut last = 0usize;
    let mut count = 0usize;
    while let Some(offset) = lower_src[last..].find(&lower_find) {
        let start = last + offset;
        let end = start + lower_find.len();
        if end > src.len() || !src.is_char_boundary(start) || !src.is_char_boundary(end) {
            break;
        }
        out.push_str(&src[last..start]);
        out.push_str(rep);
        last = end;
        count += 1;
    }
    out.push_str(&src[last..]);
    (out, count)
}

#[tauri::command]
pub fn scan_project_tasks(root: String) -> Result<Vec<DetectedTask>, String> {
    let base = PathBuf::from(&root);
    if !base.is_dir() {
        return Err(format!("Directory does not exist: {root}"));
    }
    let mut tasks = Vec::new();
    let mut visited = 0usize;
    let mut stack = vec![(base.clone(), 0usize)];

    while let Some((dir, depth)) = stack.pop() {
        if depth > 2 || visited > 400 {
            continue;
        }
        let Ok(rd) = fs::read_dir(&dir) else { continue };
        for item in rd.flatten() {
            visited += 1;
            let p = item.path();
            let name = item.file_name().to_string_lossy().to_string();
            let Ok(meta) = item.metadata() else { continue };
            if meta.is_dir() {
                if !should_skip_dir(&name) {
                    stack.push((p, depth + 1));
                }
                continue;
            }
            let dir_str = dir.to_string_lossy().to_string();
            if name == "package.json" {
                if let Ok(raw) = fs::read_to_string(&p) {
                    if let Ok(json) = serde_json::from_str::<serde_json::Value>(&raw) {
                        if let Some(scripts) = json.get("scripts").and_then(|v| v.as_object()) {
                            for (script_name, cmd_val) in scripts {
                                let kind = if script_name.contains("test") {
                                    "test"
                                } else if script_name.contains("build") {
                                    "build"
                                } else if script_name.contains("lint") || script_name.contains("check") {
                                    "lint"
                                } else {
                                    "script"
                                };
                                tasks.push(DetectedTask {
                                    id: format!("npm:{}:{}", dir_str, script_name),
                                    label: format!("npm run {script_name}"),
                                    runner: "npm".into(),
                                    args: vec!["run".into(), script_name.clone()],
                                    cwd: dir_str.clone(),
                                    kind: kind.into(),
                                    source: cmd_val.as_str().unwrap_or("").to_string(),
                                });
                            }
                        }
                    }
                }
            } else if name == "Cargo.toml" {
                tasks.push(DetectedTask {
                    id: format!("cargo:{dir_str}:test"),
                    label: "cargo test --lib".into(),
                    runner: "cargo".into(),
                    args: vec!["test".into(), "--lib".into()],
                    cwd: dir_str.clone(),
                    kind: "test".into(),
                    source: p.to_string_lossy().to_string(),
                });
                tasks.push(DetectedTask {
                    id: format!("cargo:{dir_str}:check"),
                    label: "cargo check".into(),
                    runner: "cargo".into(),
                    args: vec!["check".into()],
                    cwd: dir_str.clone(),
                    kind: "build".into(),
                    source: p.to_string_lossy().to_string(),
                });
            } else if name.ends_with(".csproj") || name.ends_with(".sln") {
                tasks.push(DetectedTask {
                    id: format!("dotnet:{dir_str}:{name}:test"),
                    label: format!("dotnet test {name}"),
                    runner: "dotnet".into(),
                    args: vec!["test".into(), name.clone()],
                    cwd: dir_str.clone(),
                    kind: "test".into(),
                    source: p.to_string_lossy().to_string(),
                });
                tasks.push(DetectedTask {
                    id: format!("dotnet:{dir_str}:{name}:build"),
                    label: format!("dotnet build {name}"),
                    runner: "dotnet".into(),
                    args: vec!["build".into(), name.clone()],
                    cwd: dir_str.clone(),
                    kind: "build".into(),
                    source: p.to_string_lossy().to_string(),
                });
            } else if name == "pyproject.toml" || name == "pytest.ini" {
                tasks.push(DetectedTask {
                    id: format!("pytest:{dir_str}"),
                    label: "pytest".into(),
                    runner: "pytest".into(),
                    args: vec![],
                    cwd: dir_str.clone(),
                    kind: "test".into(),
                    source: p.to_string_lossy().to_string(),
                });
            }
        }
    }

    Ok(tasks)
}

#[tauri::command]
pub fn run_project_task(runner: String, args: Vec<String>, cwd: String) -> Result<TaskExecResult, String> {
    const ALLOWED_RUNNERS: &[&str] = &["npm", "pnpm", "yarn", "npx", "dotnet", "cargo", "pytest", "python"];
    if !ALLOWED_RUNNERS.contains(&runner.as_str()) {
        return Err(format!("Task runner '{runner}' is not in the allowlist."));
    }
    if !Path::new(&cwd).is_dir() {
        return Err(format!("Working directory not found: {cwd}"));
    }

    let started = Instant::now();
    #[cfg(windows)]
    let output = if matches!(runner.as_str(), "npm" | "pnpm" | "yarn" | "npx") {
        let mut full = vec!["/C".to_string(), runner];
        full.extend(args);
        super::hidden_command("cmd")
            .args(full)
            .current_dir(&cwd)
            .output()
            .map_err(|e| format!("Failed executing task: {e}"))?
    } else {
        super::hidden_command(&runner)
            .args(&args)
            .current_dir(&cwd)
            .output()
            .map_err(|e| format!("Failed executing {runner}: {e}"))?
    };

    #[cfg(not(windows))]
    let output = super::hidden_command(&runner)
        .args(&args)
        .current_dir(&cwd)
        .output()
        .map_err(|e| format!("Failed executing {runner}: {e}"))?;

    Ok(TaskExecResult {
        ok: output.status.success(),
        exit_code: output.status.code().unwrap_or(-1),
        stdout: String::from_utf8_lossy(&output.stdout).to_string(),
        stderr: String::from_utf8_lossy(&output.stderr).to_string(),
        duration_ms: started.elapsed().as_millis(),
    })
}

#[tauri::command]
pub fn audit_project_dependencies(root: String) -> Result<Vec<DependencyItem>, String> {
    let base = PathBuf::from(&root);
    if !base.is_dir() {
        return Err(format!("Directory does not exist: {root}"));
    }
    let mut deps = Vec::new();
    let mut stack = vec![(base.clone(), 0usize)];

    while let Some((dir, depth)) = stack.pop() {
        if depth > 3 {
            continue;
        }
        let Ok(rd) = fs::read_dir(&dir) else { continue };
        for item in rd.flatten() {
            let p = item.path();
            let name = item.file_name().to_string_lossy().to_string();
            let Ok(meta) = item.metadata() else { continue };
            if meta.is_dir() {
                if !should_skip_dir(&name) {
                    stack.push((p, depth + 1));
                }
                continue;
            }
            let manifest = p
                .strip_prefix(&base)
                .map(|r| r.to_string_lossy().to_string())
                .unwrap_or_else(|_| name.clone());

            if name == "package.json" {
                if let Ok(raw) = fs::read_to_string(&p) {
                    if let Ok(v) = serde_json::from_str::<serde_json::Value>(&raw) {
                        for (sec, is_dev) in [("dependencies", false), ("devDependencies", true)] {
                            if let Some(map) = v.get(sec).and_then(|x| x.as_object()) {
                                for (k, ver) in map {
                                    deps.push(DependencyItem {
                                        manifest: manifest.clone(),
                                        ecosystem: "npm".into(),
                                        name: k.clone(),
                                        version: ver.as_str().unwrap_or("*").to_string(),
                                        dev: is_dev,
                                    });
                                }
                            }
                        }
                    }
                }
            } else if name == "Cargo.toml" {
                if let Ok(raw) = fs::read_to_string(&p) {
                    deps.extend(parse_cargo_deps(&manifest, &raw));
                }
            } else if name.ends_with(".csproj") {
                if let Ok(raw) = fs::read_to_string(&p) {
                    deps.extend(parse_csproj_deps(&manifest, &raw));
                }
            } else if name == "requirements.txt" {
                if let Ok(raw) = fs::read_to_string(&p) {
                    for line in raw.lines() {
                        let clean = line.split('#').next().unwrap_or("").trim();
                        if clean.is_empty() || clean.starts_with('-') {
                            continue;
                        }
                        let (pkg, ver) = if let Some((a, b)) = clean.split_once("==") {
                            (a.trim(), format!("=={}", b.trim()))
                        } else if let Some((a, b)) = clean.split_once(">=") {
                            (a.trim(), format!(">={}", b.trim()))
                        } else {
                            (clean, "*".into())
                        };
                        deps.push(DependencyItem {
                            manifest: manifest.clone(),
                            ecosystem: "python".into(),
                            name: pkg.to_string(),
                            version: ver.to_string(),
                            dev: false,
                        });
                    }
                }
            }
        }
    }

    Ok(deps)
}

fn parse_cargo_deps(manifest: &str, raw: &str) -> Vec<DependencyItem> {
    let mut out = Vec::new();
    let mut section = "";
    for line in raw.lines() {
        let trim = line.trim();
        if trim.starts_with('#') || trim.is_empty() {
            continue;
        }
        if trim.starts_with('[') && trim.ends_with(']') {
            section = trim.trim_matches(|c| c == '[' || c == ']');
            continue;
        }
        if section == "dependencies" || section == "dev-dependencies" || section == "build-dependencies" {
            if let Some((k, v)) = trim.split_once('=') {
                let ver = v
                    .trim()
                    .trim_matches('"')
                    .to_string();
                out.push(DependencyItem {
                    manifest: manifest.to_string(),
                    ecosystem: "cargo".into(),
                    name: k.trim().to_string(),
                    version: ver,
                    dev: section != "dependencies",
                });
            }
        }
    }
    out
}

fn parse_csproj_deps(manifest: &str, raw: &str) -> Vec<DependencyItem> {
    let mut out = Vec::new();
    for line in raw.lines() {
        let t = line.trim();
        if !t.contains("PackageReference") {
            continue;
        }
        let pkg = extract_xml_attr(t, "Include");
        let ver = extract_xml_attr(t, "Version");
        if let Some(name) = pkg {
            out.push(DependencyItem {
                manifest: manifest.to_string(),
                ecosystem: "nuget".into(),
                name,
                version: ver.unwrap_or_else(|| "*".into()),
                dev: false,
            });
        }
    }
    out
}

fn extract_xml_attr(tag: &str, attr: &str) -> Option<String> {
    let pat = format!(r#"{attr}=""#);
    let idx = tag.find(&pat)?;
    let rest = &tag[idx + pat.len()..];
    let end = rest.find('"')?;
    Some(rest[..end].to_string())
}

fn is_sensitive_env_key(key: &str) -> bool {
    let k = key.to_ascii_lowercase();
    k.contains("secret")
        || k.contains("password")
        || k.contains("passwd")
        || k.contains("token")
        || k.contains("key")
        || k.contains("conn")
        || k.contains("dsn")
        || k.contains("auth")
}

#[tauri::command]
pub fn scan_env_files(root: String) -> Result<Vec<EnvFileInfo>, String> {
    let base = PathBuf::from(&root);
    if !base.is_dir() {
        return Err(format!("Directory does not exist: {root}"));
    }
    let mut files = Vec::new();
    let mut stack = vec![(base, 0usize)];

    while let Some((dir, depth)) = stack.pop() {
        if depth > 4 {
            continue;
        }
        let Ok(rd) = fs::read_dir(&dir) else { continue };
        for item in rd.flatten() {
            let p = item.path();
            let name = item.file_name().to_string_lossy().to_string();
            let Ok(meta) = item.metadata() else { continue };
            if meta.is_dir() {
                if !should_skip_dir(&name) {
                    stack.push((p, depth + 1));
                }
                continue;
            }
            if name == ".env" || name.starts_with(".env.") {
                if let Ok(raw) = fs::read_to_string(&p) {
                    let mut entries = Vec::new();
                    for (idx, line) in raw.lines().enumerate() {
                        let t = line.trim();
                        if t.is_empty() || t.starts_with('#') {
                            continue;
                        }
                        if let Some((k, v)) = t.split_once('=') {
                            let clean_k = k.trim().trim_start_matches("export ").to_string();
                            let clean_v = v.trim().trim_matches('"').trim_matches('\'').to_string();
                            entries.push(EnvEntry {
                                sensitive: is_sensitive_env_key(&clean_k),
                                key: clean_k,
                                value: clean_v,
                                line: idx + 1,
                            });
                        }
                    }
                    files.push(EnvFileInfo {
                        path: p.to_string_lossy().to_string(),
                        name,
                        entries,
                    });
                }
            }
        }
    }

    files.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(files)
}

#[tauri::command]
pub fn analyze_folder_sizes(root: String) -> Result<Vec<DiskNode>, String> {
    let base = PathBuf::from(&root);
    if !base.is_dir() {
        return Err(format!("Directory does not exist: {root}"));
    }
    let Ok(rd) = fs::read_dir(&base) else {
        return Err(format!("Unable to read directory: {root}"));
    };

    let mut nodes = Vec::new();
    for item in rd.flatten() {
        let p = item.path();
        let name = item.file_name().to_string_lossy().to_string();
        let Ok(meta) = item.metadata() else { continue };
        if meta.is_dir() {
            let (sz, count) = dir_size_bounded(&p, 0);
            nodes.push(DiskNode {
                name,
                path: p.to_string_lossy().to_string(),
                size_bytes: sz,
                is_dir: true,
                item_count: count,
            });
        } else {
            nodes.push(DiskNode {
                name,
                path: p.to_string_lossy().to_string(),
                size_bytes: meta.len(),
                is_dir: false,
                item_count: 1,
            });
        }
    }
    nodes.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
    nodes.truncate(60);
    Ok(nodes)
}

fn dir_size_bounded(dir: &Path, depth: usize) -> (u64, usize) {
    if depth > 6 {
        return (0, 0);
    }
    let Ok(rd) = fs::read_dir(dir) else { return (0, 0) };
    let mut total = 0u64;
    let mut count = 0usize;
    for item in rd.flatten() {
        let Ok(meta) = item.metadata() else { continue };
        if meta.is_dir() {
            let (s, c) = dir_size_bounded(&item.path(), depth + 1);
            total = total.saturating_add(s);
            count += c;
        } else {
            total = total.saturating_add(meta.len());
            count += 1;
        }
    }
    (total, count)
}

#[tauri::command]
pub fn live_system_metrics() -> SystemMetricsSnapshot {
    let mut sys = System::new_all();
    sys.refresh_cpu_usage();
    sys.refresh_memory();

    let disks = Disks::new_with_refreshed_list();
    let disk_list = disks
        .list()
        .iter()
        .map(|d| DiskMountInfo {
            name: d.name().to_string_lossy().to_string(),
            mount_point: d.mount_point().to_string_lossy().to_string(),
            total_bytes: d.total_space(),
            available_bytes: d.available_space(),
        })
        .collect();

    let networks = Networks::new_with_refreshed_list();
    let mut rx = 0u64;
    let mut tx = 0u64;
    for (_name, data) in networks.list() {
        rx = rx.saturating_add(data.total_received());
        tx = tx.saturating_add(data.total_transmitted());
    }

    SystemMetricsSnapshot {
        cpu_usage_pct: sys.global_cpu_usage(),
        cpu_cores: sys.cpus().len(),
        total_mem_bytes: sys.total_memory(),
        used_mem_bytes: sys.used_memory(),
        total_swap_bytes: sys.total_swap(),
        used_swap_bytes: sys.used_swap(),
        net_rx_bytes: rx,
        net_tx_bytes: tx,
        uptime_secs: System::uptime(),
        os_name: System::long_os_version().unwrap_or_else(|| std::env::consts::OS.into()),
        disks: disk_list,
    }
}

#[tauri::command]
pub fn exec_cli_tool(tool: String, args: Vec<String>, cwd: Option<String>) -> Result<CliExecResult, String> {
    const ALLOWED: &[&str] = &["kubectl", "helm", "az", "aws", "grpcurl"];
    if !ALLOWED.contains(&tool.as_str()) {
        return Err(format!("CLI tool '{tool}' is not in the allowlist ({}).", ALLOWED.join(", ")));
    }
    let started = Instant::now();
    let mut cmd = super::hidden_command(&tool);
    cmd.args(&args);
    if let Some(dir) = cwd.filter(|d| Path::new(d).is_dir()) {
        cmd.current_dir(dir);
    }
    let output = cmd.output().map_err(|e| format!("Failed launching {tool}: {e} (is it installed on PATH?)"))?;
    Ok(CliExecResult {
        ok: output.status.success(),
        exit_code: output.status.code().unwrap_or(-1),
        stdout: String::from_utf8_lossy(&output.stdout).to_string(),
        stderr: String::from_utf8_lossy(&output.stderr).to_string(),
        duration_ms: started.elapsed().as_millis(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_cargo_and_csproj_dependencies() {
        let cargo = "[package]\nname=\"demo\"\n[dependencies]\nserde = \"1\"\ntokio = { version = \"1\" }\n[dev-dependencies]\nproptest = \"1\"\n";
        let deps = parse_cargo_deps("Cargo.toml", cargo);
        assert_eq!(deps.len(), 3);
        assert!(deps.iter().any(|d| d.name == "serde" && !d.dev));
        assert!(deps.iter().any(|d| d.name == "proptest" && d.dev));

        let csproj = r#"<ItemGroup><PackageReference Include="Dapper" Version="2.1.35" /></ItemGroup>"#;
        let nuget = parse_csproj_deps("App.csproj", csproj);
        assert_eq!(nuget.len(), 1);
        assert_eq!(nuget[0].name, "Dapper");
        assert_eq!(nuget[0].version, "2.1.35");
    }

    #[test]
    fn case_insensitive_replace_counts_correctly() {
        let (out, count) = replace_text_occurrences("Hello foo and FOO bar", "foo", "baz", false);
        assert_eq!(count, 2);
        assert_eq!(out, "Hello baz and baz bar");
    }
}
