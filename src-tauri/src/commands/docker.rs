use serde::Serialize;

#[derive(Serialize)]
pub struct DockerContainer {
    pub id: String,
    pub name: String,
    pub image: String,
    pub status: String,
    pub ports: String,
}

#[derive(Serialize)]
pub struct DockerImage {
    pub repository: String,
    pub tag: String,
    pub id: String,
    pub size: String,
}

#[derive(Serialize)]
pub struct DockerVolume {
    pub driver: String,
    pub name: String,
    pub mountpoint: String,
}

#[derive(Serialize)]
pub struct DockerNetwork {
    pub id: String,
    pub name: String,
    pub driver: String,
    pub scope: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DockerSystemInfo {
    pub version: String,
    pub info: String,
}

fn run_docker(args: &[&str]) -> Result<String, String> {
    let output = super::hidden_command("docker")
        .args(args)
        .output()
        .map_err(|_| "Docker CLI not found. Is Docker installed and on PATH?".to_string())?;
    let stdout = String::from_utf8_lossy(&output.stdout).to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    if !output.status.success() {
        return Err(if stderr.is_empty() { stdout } else { stderr });
    }
    Ok(if stdout.trim().is_empty() && !stderr.is_empty() { stderr } else { stdout })
}

/// List containers (running + stopped) using a tab-delimited format string.
#[tauri::command]
pub fn docker_ps() -> Result<Vec<DockerContainer>, String> {
    let out = run_docker(&[
        "ps",
        "-a",
        "--format",
        "{{.ID}}\t{{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}",
    ])?;
    Ok(out
        .lines()
        .filter(|l| !l.trim().is_empty())
        .map(|line| {
            let c: Vec<&str> = line.split('\t').collect();
            DockerContainer {
                id: c.first().unwrap_or(&"").to_string(),
                name: c.get(1).unwrap_or(&"").to_string(),
                image: c.get(2).unwrap_or(&"").to_string(),
                status: c.get(3).unwrap_or(&"").to_string(),
                ports: c.get(4).unwrap_or(&"").to_string(),
            }
        })
        .collect())
}

#[tauri::command]
pub fn docker_images() -> Result<Vec<DockerImage>, String> {
    let out = run_docker(&[
        "images",
        "--format",
        "{{.Repository}}\t{{.Tag}}\t{{.ID}}\t{{.Size}}",
    ])?;
    Ok(out
        .lines()
        .filter(|l| !l.trim().is_empty())
        .map(|line| {
            let c: Vec<&str> = line.split('\t').collect();
            DockerImage {
                repository: c.first().unwrap_or(&"").to_string(),
                tag: c.get(1).unwrap_or(&"").to_string(),
                id: c.get(2).unwrap_or(&"").to_string(),
                size: c.get(3).unwrap_or(&"").to_string(),
            }
        })
        .collect())
}

#[tauri::command]
pub fn docker_volumes() -> Result<Vec<DockerVolume>, String> {
    let out = run_docker(&[
        "volume",
        "ls",
        "--format",
        "{{.Driver}}\t{{.Name}}\t{{.Mountpoint}}",
    ])?;
    Ok(out
        .lines()
        .filter(|l| !l.trim().is_empty())
        .map(|line| {
            let c: Vec<&str> = line.split('\t').collect();
            DockerVolume {
                driver: c.first().unwrap_or(&"").to_string(),
                name: c.get(1).unwrap_or(&"").to_string(),
                mountpoint: c.get(2).unwrap_or(&"").to_string(),
            }
        })
        .collect())
}

#[tauri::command]
pub fn docker_networks() -> Result<Vec<DockerNetwork>, String> {
    let out = run_docker(&[
        "network",
        "ls",
        "--format",
        "{{.ID}}\t{{.Name}}\t{{.Driver}}\t{{.Scope}}",
    ])?;
    Ok(out
        .lines()
        .filter(|l| !l.trim().is_empty())
        .map(|line| {
            let c: Vec<&str> = line.split('\t').collect();
            DockerNetwork {
                id: c.first().unwrap_or(&"").to_string(),
                name: c.get(1).unwrap_or(&"").to_string(),
                driver: c.get(2).unwrap_or(&"").to_string(),
                scope: c.get(3).unwrap_or(&"").to_string(),
            }
        })
        .collect())
}

#[tauri::command]
pub fn docker_version_info() -> Result<DockerSystemInfo, String> {
    let version = run_docker(&["version"])?;
    let info = run_docker(&["info"]).unwrap_or_else(|e| format!("docker info unavailable: {e}"));
    Ok(DockerSystemInfo { version, info })
}

/// action: one of start | stop | restart | pause | unpause | rm | rmi | rm-volume | rm-network
#[tauri::command]
pub fn docker_action(action: String, id: String) -> Result<(), String> {
    match action.as_str() {
        "start" | "stop" | "restart" | "pause" | "unpause" => {
            run_docker(&[action.as_str(), id.as_str()])?;
            Ok(())
        }
        "rm" => {
            run_docker(&["rm", "-f", id.as_str()])?;
            Ok(())
        }
        "rmi" => {
            run_docker(&["rmi", id.as_str()])?;
            Ok(())
        }
        "rm-volume" => {
            run_docker(&["volume", "rm", id.as_str()])?;
            Ok(())
        }
        "rm-network" => {
            run_docker(&["network", "rm", id.as_str()])?;
            Ok(())
        }
        _ => Err(format!("Unsupported action: {action}")),
    }
}

#[tauri::command]
pub fn docker_logs(id: String, tail: u32) -> Result<String, String> {
    run_docker(&["logs", "--tail", &tail.to_string(), &id])
}

#[tauri::command]
pub fn docker_exec(id: String, command: String) -> Result<String, String> {
    if command.trim().is_empty() {
        return Err("Command cannot be empty".into());
    }
    run_docker(&["exec", id.as_str(), "sh", "-c", command.as_str()])
}

#[tauri::command]
pub fn docker_run(image: String, name: Option<String>, ports: Option<String>) -> Result<String, String> {
    if image.trim().is_empty() {
        return Err("Image name is required".into());
    }
    let mut args = vec!["run".to_string(), "-d".to_string()];
    if let Some(n) = name.filter(|s| !s.trim().is_empty()) {
        args.push("--name".to_string());
        args.push(n.trim().to_string());
    }
    if let Some(p) = ports.filter(|s| !s.trim().is_empty()) {
        for mapping in p.split(',').map(|s| s.trim()).filter(|s| !s.is_empty()) {
            args.push("-p".to_string());
            args.push(mapping.to_string());
        }
    }
    args.push(image.trim().to_string());
    let refs: Vec<&str> = args.iter().map(|s| s.as_str()).collect();
    run_docker(&refs)
}

#[tauri::command]
pub fn docker_build(context_path: String, tag: String) -> Result<String, String> {
    if context_path.trim().is_empty() || tag.trim().is_empty() {
        return Err("Context path and image tag are required".into());
    }
    run_docker(&["build", "-t", tag.trim(), context_path.trim()])
}

#[tauri::command]
pub fn docker_compose(cwd: String, action: String) -> Result<String, String> {
    if cwd.trim().is_empty() {
        return Err("Project directory containing docker-compose.yml is required".into());
    }
    let mut args: Vec<&str> = vec!["compose"];
    match action.as_str() {
        "ps" => args.push("ps"),
        "up" => { args.push("up"); args.push("-d"); }
        "down" => args.push("down"),
        "restart" => args.push("restart"),
        "pull" => args.push("pull"),
        "logs" => { args.push("logs"); args.push("--tail"); args.push("150"); }
        _ => return Err(format!("Unsupported compose action: {action}")),
    }
    let output = super::hidden_command("docker")
        .args(&args)
        .current_dir(cwd.trim())
        .output()
        .map_err(|e| format!("Failed to run docker compose: {e}"))?;
    let stdout = String::from_utf8_lossy(&output.stdout).to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).to_string();
    if !output.status.success() {
        return Err(if stderr.trim().is_empty() { stdout } else { stderr });
    }
    Ok(format!("{stdout}{stderr}"))
}

#[tauri::command]
pub fn docker_prune(target: String) -> Result<String, String> {
    match target.as_str() {
        "containers" => run_docker(&["container", "prune", "-f"]),
        "images" => run_docker(&["image", "prune", "-f"]),
        "volumes" => run_docker(&["volume", "prune", "-f"]),
        "networks" => run_docker(&["network", "prune", "-f"]),
        "system" => run_docker(&["system", "prune", "-f"]),
        _ => Err(format!("Unsupported prune target: {target}")),
    }
}
