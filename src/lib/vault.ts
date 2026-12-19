import { invokeNative, isTauri } from "./platform";

/**
 * OS-protected secret vault wrapper.
 *
 * In the Tauri desktop build, secrets are encrypted at rest via Windows DPAPI
 * (`CryptProtectData` / `CryptUnprotectData`) in `%LOCALAPPDATA%`.
 * In browser dev mode (no Tauri), secrets stay in memory only and are never
 * written to `localStorage` in plaintext.
 */
const memoryFallback = new Map<string, string>();

export async function vaultSetSecret(key: string, value: string): Promise<boolean> {
  if (!key.trim()) return false;
  if (!isTauri()) {
    memoryFallback.set(key, value);
    return false;
  }
  await invokeNative("vault_set_secret", { key, value });
  return true;
}

export async function vaultGetSecret(key: string): Promise<string | null> {
  if (!key.trim()) return null;
  if (!isTauri()) {
    return memoryFallback.get(key) ?? null;
  }
  return invokeNative<string | null>("vault_get_secret", { key });
}

export async function vaultDeleteSecret(key: string): Promise<void> {
  if (!key.trim()) return;
  if (!isTauri()) {
    memoryFallback.delete(key);
    return;
  }
  await invokeNative("vault_delete_secret", { key });
}

export async function vaultListKeys(): Promise<string[]> {
  if (!isTauri()) {
    return [...memoryFallback.keys()];
  }
  return invokeNative<string[]>("vault_list_keys");
}

export async function vaultClear(): Promise<void> {
  if (!isTauri()) {
    memoryFallback.clear();
    return;
  }
  await invokeNative("vault_clear");
}

export function dbVaultKey(connId: string): string {
  return `db:conn:${connId}`;
}

export function aiVaultKey(provider: string): string {
  return `ai:key:${provider}`;
}

export function envVaultKey(envId: string, varKey: string): string {
  return `env:var:${envId}:${varKey}`;
}

export function reqVaultKey(reqId: string): string {
  return `api:req:${reqId}`;
}
