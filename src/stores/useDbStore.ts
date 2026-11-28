import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { DbConnection } from "@/tools/lib/dbTypes";
import {
  findCredential,
  forgetCredential,
  rememberCredential,
  type Credential,
  type CredentialVault,
} from "@/tools/lib/credentials";
import { dbVaultKey, vaultDeleteSecret, vaultGetSecret, vaultListKeys, vaultSetSecret } from "@/lib/vault";

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.floor(performance.now())));

export interface DbHistoryEntry {
  id: string;
  connId: string;
  sql: string;
  at: number;
  ok: boolean;
  rowCount?: number;
}

const HISTORY_LIMIT = 50;

interface DbState {
  connections: DbConnection[];
  activeId: string | null;
  history: DbHistoryEntry[];
  /**
   * Decrypted passwords held in memory for the current session. NEVER persisted to localStorage.
   * When persisted on desktop, encrypted via Windows DPAPI in the native vault.
   */
  passwords: Record<string, string>;
  /** Connection IDs that have an encrypted secret stored in the OS DPAPI vault. */
  vaultedIds: string[];
  /**
   * Verified passwords keyed by server account (`engine://user@host:port`), so one entry
   * unlocks every connection to that server. Memory only.
   */
  credentials: CredentialVault;

  upsert: (c: Omit<DbConnection, "id"> & { id?: string }) => string;
  remove: (id: string) => void;
  duplicate: (id: string) => string | null;
  setActive: (id: string | null) => void;
  setPassword: (id: string, password: string) => void;
  getPassword: (id: string) => string;
  clearPasswords: () => void;

  /** Persist a password encrypted via Windows DPAPI (desktop) or memory vault (web). */
  persistVaultPassword: (connId: string, password: string) => Promise<void>;
  /** Remove a saved encrypted password from the DPAPI vault. */
  deleteVaultPassword: (connId: string) => Promise<void>;
  /** Hydrate any DPAPI-encrypted passwords for saved connections into session memory. */
  hydrateVaultPasswords: () => Promise<void>;

  /** Record a password that just opened a connection, and keep it on that connection. */
  rememberCredential: (conn: DbConnection, password: string) => void;
  /** Password already verified for this connection's server account, if any. */
  credentialFor: (conn: DbConnection) => Credential | undefined;
  /** Apply a stored credential to a connection. Returns true when one was found. */
  applyCredential: (conn: DbConnection) => boolean;
  forgetCredential: (key: string) => void;
  clearCredentials: () => void;
  pushHistory: (e: Omit<DbHistoryEntry, "id" | "at">) => void;
  clearHistory: (connId: string) => void;
  importConnections: (items: DbConnection[]) => number;
}

export const useDbStore = create<DbState>()(
  persist(
    (set, get) => ({
      connections: [],
      activeId: null,
      history: [],
      passwords: {},
      vaultedIds: [],
      credentials: {},

      upsert: (c) => {
        const id = c.id ?? uid();
        const record: DbConnection = { ...c, id };
        set((s) => {
          const exists = s.connections.some((x) => x.id === id);
          return {
            connections: exists ? s.connections.map((x) => (x.id === id ? record : x)) : [...s.connections, record],
            activeId: s.activeId ?? id,
          };
        });
        return id;
      },
      remove: (id) => {
        void vaultDeleteSecret(dbVaultKey(id)).catch(() => {});
        set((s) => {
          const { [id]: _drop, ...restPw } = s.passwords;
          return {
            connections: s.connections.filter((c) => c.id !== id),
            activeId: s.activeId === id ? null : s.activeId,
            passwords: restPw,
            vaultedIds: s.vaultedIds.filter((v) => v !== id),
          };
        });
      },
      duplicate: (id) => {
        const src = get().connections.find((c) => c.id === id);
        if (!src) return null;
        const newId = uid();
        set((s) => ({ connections: [...s.connections, { ...src, id: newId, name: `${src.name} (copy)` }] }));
        return newId;
      },
      setActive: (id) => set({ activeId: id }),
      setPassword: (id, password) => set((s) => ({ passwords: { ...s.passwords, [id]: password } })),
      getPassword: (id) => get().passwords[id] ?? "",
      clearPasswords: () => set({ passwords: {}, credentials: {} }),

      persistVaultPassword: async (connId, password) => {
        const key = dbVaultKey(connId);
        if (!password) {
          await vaultDeleteSecret(key);
          set((s) => ({ vaultedIds: s.vaultedIds.filter((v) => v !== connId) }));
          return;
        }
        const savedNative = await vaultSetSecret(key, password);
        set((s) => ({
          passwords: { ...s.passwords, [connId]: password },
          vaultedIds: savedNative ? [...new Set([...s.vaultedIds, connId])] : s.vaultedIds,
        }));
      },

      deleteVaultPassword: async (connId) => {
        await vaultDeleteSecret(dbVaultKey(connId));
        set((s) => {
          const { [connId]: _drop, ...restPw } = s.passwords;
          return {
            passwords: restPw,
            vaultedIds: s.vaultedIds.filter((v) => v !== connId),
          };
        });
      },

      hydrateVaultPasswords: async () => {
        try {
          const keys = await vaultListKeys();
          const dbKeys = keys.filter((k) => k.startsWith("db:conn:"));
          const ids: string[] = [];
          const loaded: Record<string, string> = {};
          for (const k of dbKeys) {
            const connId = k.slice("db:conn:".length);
            const secret = await vaultGetSecret(k);
            if (secret !== null) {
              loaded[connId] = secret;
              ids.push(connId);
            }
          }
          if (ids.length > 0) {
            set((s) => ({
              passwords: { ...loaded, ...s.passwords },
              vaultedIds: [...new Set([...s.vaultedIds, ...ids])],
            }));
          }
        } catch {
          // Best-effort vault hydration
        }
      },

      rememberCredential: (conn, password) =>
        set((s) => ({
          passwords: { ...s.passwords, [conn.id]: password },
          credentials: rememberCredential(s.credentials, conn, password, Date.now()),
        })),
      credentialFor: (conn) => findCredential(get().credentials, conn),
      applyCredential: (conn) => {
        const cred = findCredential(get().credentials, conn);
        if (!cred) return false;
        set((s) => ({ passwords: { ...s.passwords, [conn.id]: cred.password } }));
        return true;
      },
      forgetCredential: (key) => set((s) => ({ credentials: forgetCredential(s.credentials, key) })),
      clearCredentials: () => set({ credentials: {} }),
      pushHistory: (e) =>
        set((s) => ({
          history: [{ ...e, id: uid(), at: Date.now() }, ...s.history].slice(0, HISTORY_LIMIT),
        })),
      clearHistory: (connId) => set((s) => ({ history: s.history.filter((h) => h.connId !== connId) })),
      importConnections: (items) => {
        const withIds = items.map((c) => ({ ...c, id: uid(), rawConnString: undefined }));
        set((s) => ({ connections: [...s.connections, ...withIds] }));
        return withIds.length;
      },
    }),
    {
      name: "devhelper-db",
      // Persist connection metadata + query history ONLY. Passwords, the credential vault,
      // raw connection strings, and vaultedIds never touch localStorage in plaintext.
      partialize: (s) => ({
        connections: s.connections.map(({ rawConnString: _raw, ...c }) => c),
        history: s.history,
      }),
    },
  ),
);
