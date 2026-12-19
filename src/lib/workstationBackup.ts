import { isSecretKey } from "@/tools/lib/envCompare";

export const BACKUP_KEYS = [
  "devhelper-app",
  "devhelper-projects",
  "devhelper-snippets",
  "devhelper-learn",
  "devhelper-db",
  "devhelper-debug",
  "devhelper-map",
  "devhelper-media",
  "devhelper.browser.v1",
  "devhelper.scratchpad.v1",
  "devhelper.platform.v1",
  "devhelper-ai",
  "devhelper-api",
] as const;

const ALLOWED_KEYS = new Set<string>(BACKUP_KEYS);

export interface WorkstationBackup {
  app: "TDM-DEV-HELPER";
  version: 1;
  exportedAt: string;
  stores: Record<string, unknown>;
}

function sanitizeStorePayload(key: string, parsed: unknown): unknown {
  if (!parsed || typeof parsed !== "object") return parsed;
  const copy = structuredClone(parsed) as { state?: Record<string, unknown>; version?: number };
  if (!copy.state || typeof copy.state !== "object") return copy;

  if (key === "devhelper-ai") {
    for (const k of ["openaiKey", "anthropicKey", "geminiKey", "groqKey", "deepseekKey", "openrouterKey", "mistralKey"]) {
      if (k in copy.state) copy.state[k] = "";
    }
  }

  if (key === "devhelper-api") {
    const reqs = copy.state.requests as Record<string, { auth?: Record<string, unknown> }> | undefined;
    if (reqs && typeof reqs === "object") {
      for (const r of Object.values(reqs)) {
        if (r?.auth) {
          for (const sk of ["token", "password", "apiKeyValue", "clientSecret"]) {
            if (r.auth[sk]) r.auth[sk] = "";
          }
        }
      }
    }
    const envs = copy.state.environments as { variables?: { key: string; value: string }[] }[] | undefined;
    if (Array.isArray(envs)) {
      for (const env of envs) {
        if (Array.isArray(env.variables)) {
          env.variables = env.variables.map((v) =>
            v.key && isSecretKey(v.key) ? { ...v, value: "" } : v,
          );
        }
      }
    }
  }

  return copy;
}

export function exportWorkstationBackup(storage: Storage = localStorage): string {
  const stores: Record<string, unknown> = {};
  for (const key of BACKUP_KEYS) {
    const raw = storage.getItem(key);
    if (!raw) continue;
    try {
      stores[key] = sanitizeStorePayload(key, JSON.parse(raw));
    } catch {
      /* ignore corrupt entry */
    }
  }
  const bundle: WorkstationBackup = {
    app: "TDM-DEV-HELPER",
    version: 1,
    exportedAt: new Date().toISOString(),
    stores,
  };
  return JSON.stringify(bundle, null, 2);
}

export function importWorkstationBackup(jsonText: string, storage: Storage = localStorage): number {
  let parsed: Partial<WorkstationBackup>;
  try {
    parsed = JSON.parse(jsonText) as Partial<WorkstationBackup>;
  } catch (e) {
    throw new Error(`Invalid backup JSON: ${(e as Error).message}`);
  }
  if (parsed.app !== "TDM-DEV-HELPER" || parsed.version !== 1 || !parsed.stores || typeof parsed.stores !== "object") {
    throw new Error("Unrecognized DevHelper workstation backup format");
  }
  let count = 0;
  for (const [key, value] of Object.entries(parsed.stores)) {
    if (!ALLOWED_KEYS.has(key) || value === undefined) continue;
    storage.setItem(key, JSON.stringify(value));
    count += 1;
  }
  return count;
}
