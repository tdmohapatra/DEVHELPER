//! Encrypted local credential vault.
//!
//! On Windows, secrets are encrypted at rest using Windows DPAPI (`CryptProtectData` /
//! `CryptUnprotectData`), binding the ciphertext to the current Windows user account.
//! Secrets are stored in the application's local data directory (`vault.json`) as
//! hex-encoded ciphertext blobs and are never logged or returned in list calls.

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

#[derive(Default, Serialize, Deserialize)]
struct VaultFile {
    version: u32,
    entries: BTreeMap<String, String>,
}

fn hex_encode(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(bytes.len() * 2);
    for &b in bytes {
        out.push(HEX[(b >> 4) as usize] as char);
        out.push(HEX[(b & 0x0f) as usize] as char);
    }
    out
}

fn hex_decode(s: &str) -> Result<Vec<u8>, String> {
    if s.len() % 2 != 0 {
        return Err("Corrupt vault entry length".into());
    }
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len() / 2);
    for i in (0..bytes.len()).step_by(2) {
        let hi = (bytes[i] as char).to_digit(16).ok_or("Invalid hex in vault")?;
        let lo = (bytes[i + 1] as char).to_digit(16).ok_or("Invalid hex in vault")?;
        out.push(((hi << 4) | lo) as u8);
    }
    Ok(out)
}

#[cfg(target_os = "windows")]
mod dpapi {
    use core::ffi::c_void;
    use std::ptr;

    const CRYPTPROTECT_UI_FORBIDDEN: u32 = 0x1;
    const ENTROPY: &[u8] = b"DevHelper-DPAPI-Vault-v1";

    #[repr(C)]
    #[allow(non_snake_case)]
    struct DATA_BLOB {
        cbData: u32,
        pbData: *mut u8,
    }

    #[link(name = "crypt32")]
    extern "system" {
        fn CryptProtectData(
            pDataIn: *const DATA_BLOB,
            szDataDescr: *const u16,
            pOptionalEntropy: *const DATA_BLOB,
            pvReserved: *mut c_void,
            pPromptStruct: *mut c_void,
            dwFlags: u32,
            pDataOut: *mut DATA_BLOB,
        ) -> i32;

        fn CryptUnprotectData(
            pDataIn: *const DATA_BLOB,
            ppszDataDescr: *mut *mut u16,
            pOptionalEntropy: *const DATA_BLOB,
            pvReserved: *mut c_void,
            pPromptStruct: *mut c_void,
            dwFlags: u32,
            pDataOut: *mut DATA_BLOB,
        ) -> i32;
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn LocalFree(hMem: *mut c_void) -> *mut c_void;
    }

    pub fn protect(plain: &[u8]) -> Result<Vec<u8>, String> {
        let mut input = DATA_BLOB {
            cbData: u32::try_from(plain.len()).map_err(|_| "Secret too large")?,
            pbData: plain.as_ptr() as *mut u8,
        };
        let entropy = DATA_BLOB {
            cbData: ENTROPY.len() as u32,
            pbData: ENTROPY.as_ptr() as *mut u8,
        };
        let mut output = DATA_BLOB { cbData: 0, pbData: ptr::null_mut() };

        let ok = unsafe {
            CryptProtectData(
                &mut input,
                ptr::null(),
                &entropy,
                ptr::null_mut(),
                ptr::null_mut(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut output,
            )
        };
        if ok == 0 {
            return Err(format!("DPAPI CryptProtectData failed: {}", std::io::Error::last_os_error()));
        }
        let result = unsafe { std::slice::from_raw_parts(output.pbData, output.cbData as usize) }.to_vec();
        unsafe { LocalFree(output.pbData as *mut c_void) };
        Ok(result)
    }

    pub fn unprotect(cipher: &[u8]) -> Result<Vec<u8>, String> {
        let mut input = DATA_BLOB {
            cbData: u32::try_from(cipher.len()).map_err(|_| "Ciphertext too large")?,
            pbData: cipher.as_ptr() as *mut u8,
        };
        let entropy = DATA_BLOB {
            cbData: ENTROPY.len() as u32,
            pbData: ENTROPY.as_ptr() as *mut u8,
        };
        let mut output = DATA_BLOB { cbData: 0, pbData: ptr::null_mut() };

        let ok = unsafe {
            CryptUnprotectData(
                &mut input,
                ptr::null_mut(),
                &entropy,
                ptr::null_mut(),
                ptr::null_mut(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut output,
            )
        };
        if ok == 0 {
            return Err(format!("DPAPI CryptUnprotectData failed: {}", std::io::Error::last_os_error()));
        }
        let result = unsafe { std::slice::from_raw_parts(output.pbData, output.cbData as usize) }.to_vec();
        unsafe { LocalFree(output.pbData as *mut c_void) };
        Ok(result)
    }
}

#[cfg(not(target_os = "windows"))]
mod dpapi {
    const KEY: &[u8] = b"DevHelper-Local-Fallback-Key-v1";

    pub fn protect(plain: &[u8]) -> Result<Vec<u8>, String> {
        Ok(plain
            .iter()
            .enumerate()
            .map(|(i, b)| b ^ KEY[i % KEY.len()])
            .collect())
    }

    pub fn unprotect(cipher: &[u8]) -> Result<Vec<u8>, String> {
        protect(cipher)
    }
}

fn vault_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_local_data_dir()
        .map_err(|e| format!("Cannot resolve app data dir: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("Cannot create app data dir: {e}"))?;
    Ok(dir.join("vault.json"))
}

fn read_vault(path: &PathBuf) -> Result<VaultFile, String> {
    if !path.exists() {
        return Ok(VaultFile { version: 1, entries: BTreeMap::new() });
    }
    let raw = fs::read_to_string(path).map_err(|e| format!("Cannot read vault: {e}"))?;
    serde_json::from_str(&raw).map_err(|e| format!("Corrupt vault file: {e}"))
}

fn write_vault(path: &PathBuf, vault: &VaultFile) -> Result<(), String> {
    let json = serde_json::to_string_pretty(vault).map_err(|e| e.to_string())?;
    fs::write(path, json).map_err(|e| format!("Cannot write vault: {e}"))
}

#[tauri::command]
pub fn vault_set_secret(app: AppHandle, key: String, value: String) -> Result<(), String> {
    if key.trim().is_empty() {
        return Err("Vault key cannot be empty".into());
    }
    let path = vault_path(&app)?;
    let mut vault = read_vault(&path)?;
    vault.version = 1;
    let encrypted = dpapi::protect(value.as_bytes())?;
    vault.entries.insert(key, hex_encode(&encrypted));
    write_vault(&path, &vault)
}

#[tauri::command]
pub fn vault_get_secret(app: AppHandle, key: String) -> Result<Option<String>, String> {
    let path = vault_path(&app)?;
    let vault = read_vault(&path)?;
    let Some(hex_blob) = vault.entries.get(&key) else {
        return Ok(None);
    };
    let cipher = hex_decode(hex_blob)?;
    let plain = dpapi::unprotect(&cipher)?;
    let text = String::from_utf8(plain).map_err(|_| "Decrypted secret is not valid UTF-8".to_string())?;
    Ok(Some(text))
}

#[tauri::command]
pub fn vault_delete_secret(app: AppHandle, key: String) -> Result<(), String> {
    let path = vault_path(&app)?;
    let mut vault = read_vault(&path)?;
    vault.entries.remove(&key);
    write_vault(&path, &vault)
}

#[tauri::command]
pub fn vault_list_keys(app: AppHandle) -> Result<Vec<String>, String> {
    let path = vault_path(&app)?;
    let vault = read_vault(&path)?;
    Ok(vault.entries.keys().cloned().collect())
}

#[tauri::command]
pub fn vault_clear(app: AppHandle) -> Result<(), String> {
    let path = vault_path(&app)?;
    if path.exists() {
        fs::remove_file(&path).map_err(|e| format!("Cannot clear vault: {e}"))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dpapi_roundtrip_encrypts_and_decrypts() {
        let secret = "Super$ecretDbPassw0rd!";
        let cipher = dpapi::protect(secret.as_bytes()).expect("protect should succeed");
        assert_ne!(cipher, secret.as_bytes());
        let plain = dpapi::unprotect(&cipher).expect("unprotect should succeed");
        assert_eq!(String::from_utf8(plain).unwrap(), secret);
    }

    #[test]
    fn hex_roundtrip() {
        let data = b"\x00\x01\xffhello";
        let encoded = hex_encode(data);
        let decoded = hex_decode(&encoded).unwrap();
        assert_eq!(decoded, data);
    }
}
