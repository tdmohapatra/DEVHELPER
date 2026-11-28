//! Native security inspection utilities: TLS/X.509 certificate inspection & SHA-256 file hashing.

use serde::Serialize;
use sha2::{Digest, Sha256, Sha512};
use std::fs::File;
use std::io::Read;
use std::process::Command;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TlsCertInfo {
    pub host: String,
    pub port: u16,
    pub subject: String,
    pub issuer: String,
    pub not_before: String,
    pub not_after: String,
    pub thumbprint: String,
    pub serial_number: String,
    pub protocol: String,
    pub cipher: String,
    pub days_remaining: i64,
    pub is_valid_chain: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileHashes {
    pub path: String,
    pub size_bytes: u64,
    pub sha256: String,
    pub sha512: String,
}

fn hex(bytes: &[u8]) -> String {
    const H: &[u8; 16] = b"0123456789abcdef";
    let mut s = String::with_capacity(bytes.len() * 2);
    for &b in bytes {
        s.push(H[(b >> 4) as usize] as char);
        s.push(H[(b & 0x0f) as usize] as char);
    }
    s
}

#[tauri::command]
pub fn file_checksum(path: String) -> Result<FileHashes, String> {
    let mut file = File::open(&path).map_err(|e| format!("Cannot open file: {e}"))?;
    let meta = file.metadata().map_err(|e| format!("Cannot read metadata: {e}"))?;
    let mut h256 = Sha256::new();
    let mut h512 = Sha512::new();
    let mut buf = [0u8; 65536];
    loop {
        let n = file.read(&mut buf).map_err(|e| format!("Read error: {e}"))?;
        if n == 0 {
            break;
        }
        h256.update(&buf[..n]);
        h512.update(&buf[..n]);
    }
    Ok(FileHashes {
        path,
        size_bytes: meta.len(),
        sha256: hex(&h256.finalize()),
        sha512: hex(&h512.finalize()),
    })
}

/// Inspect a remote TLS endpoint's X.509 certificate and negotiated protocol.
#[tauri::command]
pub async fn inspect_tls(host: String, port: u16) -> Result<TlsCertInfo, String> {
    let clean_host = host
        .trim()
        .trim_start_matches("https://")
        .trim_start_matches("http://")
        .split('/')
        .next()
        .unwrap_or("")
        .split(':')
        .next()
        .unwrap_or("")
        .to_string();

    if clean_host.is_empty() || !clean_host.chars().all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-') {
        return Err("Invalid hostname".into());
    }

    let p = if port == 0 { 443 } else { port };

    tauri::async_runtime::spawn_blocking(move || inspect_tls_blocking(&clean_host, p))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(target_os = "windows")]
fn inspect_tls_blocking(host: &str, port: u16) -> Result<TlsCertInfo, String> {
    let script = format!(
        r#"
$ErrorActionPreference = 'Stop'
$tcp = New-Object System.Net.Sockets.TcpClient('{host}', {port})
$validChain = $true
$cb = [System.Net.Security.RemoteCertificateValidationCallback]{{
  param($sender, $cert, $chain, $errors)
  if ($errors -ne [System.Net.Security.SslPolicyErrors]::None) {{ $script:validChain = $false }}
  return $true
}}
$ssl = New-Object System.Net.Security.SslStream($tcp.GetStream(), $false, $cb)
$ssl.AuthenticateAsClient('{host}')
$cert = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2($ssl.RemoteCertificate)
$days = [math]::Floor(($cert.NotAfter - (Get-Date)).TotalDays)
$obj = [PSCustomObject]@{{
  subject = $cert.Subject
  issuer = $cert.Issuer
  notBefore = $cert.NotBefore.ToUniversalTime().ToString('o')
  notAfter = $cert.NotAfter.ToUniversalTime().ToString('o')
  thumbprint = $cert.Thumbprint
  serialNumber = $cert.SerialNumber
  protocol = $ssl.SslProtocol.ToString()
  cipher = $ssl.CipherAlgorithm.ToString()
  daysRemaining = [int64]$days
  isValidChain = [bool]$validChain
}}
$ssl.Close()
$tcp.Close()
$obj | ConvertTo-Json -Compress
"#,
        host = host.replace('\'', ""),
        port = port
    );

    let out = Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-Command", &script])
        .output()
        .map_err(|e| format!("PowerShell execution failed: {e}"))?;

    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
        return Err(if err.is_empty() { "TLS handshake failed".into() } else { err });
    }

    let raw = String::from_utf8_lossy(&out.stdout);
    let v: serde_json::Value = serde_json::from_str(raw.trim())
        .map_err(|e| format!("Failed to parse TLS inspection result: {e}"))?;

    Ok(TlsCertInfo {
        host: host.to_string(),
        port,
        subject: v["subject"].as_str().unwrap_or("").to_string(),
        issuer: v["issuer"].as_str().unwrap_or("").to_string(),
        not_before: v["notBefore"].as_str().unwrap_or("").to_string(),
        not_after: v["notAfter"].as_str().unwrap_or("").to_string(),
        thumbprint: v["thumbprint"].as_str().unwrap_or("").to_string(),
        serial_number: v["serialNumber"].as_str().unwrap_or("").to_string(),
        protocol: v["protocol"].as_str().unwrap_or("").to_string(),
        cipher: v["cipher"].as_str().unwrap_or("").to_string(),
        days_remaining: v["daysRemaining"].as_i64().unwrap_or(0),
        is_valid_chain: v["isValidChain"].as_bool().unwrap_or(false),
    })
}

#[cfg(not(target_os = "windows"))]
fn inspect_tls_blocking(host: &str, port: u16) -> Result<TlsCertInfo, String> {
    let out = Command::new("openssl")
        .args(["s_client", "-servername", host, "-connect", &format!("{host}:{port}"), "-brief"])
        .output()
        .map_err(|e| format!("openssl failed: {e}"))?;
    let text = String::from_utf8_lossy(&out.stdout).to_string() + &String::from_utf8_lossy(&out.stderr);
    Ok(TlsCertInfo {
        host: host.to_string(),
        port,
        subject: text.lines().find(|l| l.contains("subject=")).unwrap_or("").to_string(),
        issuer: text.lines().find(|l| l.contains("issuer=")).unwrap_or("").to_string(),
        not_before: String::new(),
        not_after: String::new(),
        thumbprint: String::new(),
        serial_number: String::new(),
        protocol: "TLS".into(),
        cipher: String::new(),
        days_remaining: 0,
        is_valid_chain: out.status.success(),
    })
}
