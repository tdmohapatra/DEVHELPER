import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { ApiRequest, ApiResponse, ApiFolder, ApiCollection, Environment, KeyValue } from "@/tools/lib/apiTypes";
import { isSecretKey } from "@/tools/lib/envCompare";
import { isTauri } from "@/lib/platform";
import { envVaultKey, reqVaultKey, vaultDeleteSecret, vaultGetSecret, vaultSetSecret } from "@/lib/vault";

interface ReqAuthSecrets {
  token?: string;
  password?: string;
  apiKeyValue?: string;
  clientSecret?: string;
}

function extractAuthSecrets(auth: ApiRequest["auth"]): ReqAuthSecrets | null {
  const s: ReqAuthSecrets = {};
  if (auth.token) s.token = auth.token;
  if (auth.password) s.password = auth.password;
  if (auth.apiKeyValue) s.apiKeyValue = auth.apiKeyValue;
  if (auth.clientSecret) s.clientSecret = auth.clientSecret;
  return Object.keys(s).length > 0 ? s : null;
}

function stripAuthSecrets(req: ApiRequest): ApiRequest {
  if (!extractAuthSecrets(req.auth)) return req;
  return {
    ...req,
    auth: {
      ...req.auth,
      token: req.auth.token ? "" : undefined,
      password: req.auth.password ? "" : undefined,
      apiKeyValue: req.auth.apiKeyValue ? "" : undefined,
      clientSecret: req.auth.clientSecret ? "" : undefined,
    },
  };
}

export interface HistoryEntry {
  id: string;
  method: string;
  url: string;
  status: number;
  timeMs: number;
  at: number;
  request?: ApiRequest;
  response?: ApiResponse;
}

const HISTORY_LIMIT = 50;

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.floor(performance.now())));

interface ApiState {
  collections: ApiCollection[];
  requests: Record<string, ApiRequest>;
  folders: ApiFolder[];
  environments: Environment[];
  activeEnvId: string | null;
  history: HistoryEntry[];

  addCollection: (name: string, description?: string) => string;
  renameCollection: (id: string, name: string) => void;
  deleteCollection: (id: string) => void;

  saveRequest: (req: ApiRequest) => void;
  duplicateRequest: (id: string) => string | null;
  deleteRequest: (id: string) => void;
  addFolder: (name: string, collectionId?: string | null) => string;
  renameFolder: (id: string, name: string) => void;
  deleteFolder: (id: string) => void;
  assignRequestToFolder: (requestId: string, folderId: string | null) => void;
  assignRequestToCollection: (requestId: string, collectionId: string | null) => void;

  addEnvironment: (name: string, isProduction: boolean) => string;
  updateEnvironment: (env: Environment) => void;
  deleteEnvironment: (id: string) => void;
  setActiveEnv: (id: string | null) => void;
  envVaultHydrated: boolean;
  hydrateEnvSecrets: () => Promise<void>;

  pushHistory: (e: Omit<HistoryEntry, "id" | "at">) => void;
  clearHistory: () => void;
  activeVars: () => Record<string, string>;
  activeEnv: () => Environment | undefined;
}

export const useApiStore = create<ApiState>()(
  persist(
    (set, get) => ({
      collections: [],
      requests: {},
      folders: [],
      environments: [],
      activeEnvId: null,
      history: [],
      envVaultHydrated: false,

      addCollection: (name, description) => {
        const id = uid();
        set((s) => ({
          collections: [...s.collections, { id, name: name.trim() || "New Collection", description, folderIds: [], requestIds: [] }],
        }));
        return id;
      },

      renameCollection: (id, name) =>
        set((s) => ({
          collections: s.collections.map((c) => (c.id === id ? { ...c, name: name.trim() || c.name } : c)),
        })),

      deleteCollection: (id) =>
        set((s) => {
          const target = s.collections.find((c) => c.id === id);
          if (!target) return s;
          const folderSet = new Set(target.folderIds);
          // Collect all requests directly in this collection OR inside its folders
          const reqToDelete = new Set(target.requestIds);
          for (const f of s.folders) {
            if (folderSet.has(f.id) || f.collectionId === id) {
              folderSet.add(f.id);
              for (const rid of f.requestIds) reqToDelete.add(rid);
            }
          }
          const nextRequests = { ...s.requests };
          for (const rid of reqToDelete) delete nextRequests[rid];
          return {
            collections: s.collections.filter((c) => c.id !== id),
            folders: s.folders.filter((f) => !folderSet.has(f.id)),
            requests: nextRequests,
          };
        }),

      saveRequest: (req) => {
        if (isTauri()) {
          const secrets = extractAuthSecrets(req.auth);
          const vk = reqVaultKey(req.id);
          if (secrets) void vaultSetSecret(vk, JSON.stringify(secrets));
          else void vaultDeleteSecret(vk);
        }
        set((s) => ({ requests: { ...s.requests, [req.id]: req } }));
      },

      duplicateRequest: (id) => {
        const src = get().requests[id];
        if (!src) return null;
        const newId = uid();
        const copy: ApiRequest = {
          ...structuredClone(src),
          id: newId,
          name: `${src.name} (copy)`,
        };
        set((s) => {
          // Place copy in the same folder/collection as original if applicable
          const folders = s.folders.map((f) =>
            f.requestIds.includes(id) ? { ...f, requestIds: [...f.requestIds, newId] } : f,
          );
          const collections = s.collections.map((c) =>
            c.requestIds.includes(id) ? { ...c, requestIds: [...c.requestIds, newId] } : c,
          );
          return {
            requests: { ...s.requests, [newId]: copy },
            folders,
            collections,
          };
        });
        return newId;
      },

      deleteRequest: (id) => {
        if (isTauri()) void vaultDeleteSecret(reqVaultKey(id));
        set((s) => {
          const { [id]: _, ...rest } = s.requests;
          return {
            requests: rest,
            folders: s.folders.map((f) => ({ ...f, requestIds: f.requestIds.filter((r) => r !== id) })),
            collections: s.collections.map((c) => ({ ...c, requestIds: c.requestIds.filter((r) => r !== id) })),
          };
        });
      },

      addFolder: (name, collectionId = null) => {
        const id = uid();
        set((s) => ({
          folders: [...s.folders, { id, name: name.trim() || "New Folder", requestIds: [], collectionId: collectionId ?? undefined }],
          collections: collectionId
            ? s.collections.map((c) => (c.id === collectionId ? { ...c, folderIds: [...c.folderIds, id] } : c))
            : s.collections,
        }));
        return id;
      },

      renameFolder: (id, name) =>
        set((s) => ({
          folders: s.folders.map((f) => (f.id === id ? { ...f, name: name.trim() || f.name } : f)),
        })),

      deleteFolder: (id) =>
        set((s) => {
          const target = s.folders.find((f) => f.id === id);
          const nextRequests = { ...s.requests };
          if (target) {
            for (const rid of target.requestIds) delete nextRequests[rid];
          }
          return {
            folders: s.folders.filter((f) => f.id !== id),
            collections: s.collections.map((c) => ({
              ...c,
              folderIds: c.folderIds.filter((fid) => fid !== id),
            })),
            requests: nextRequests,
          };
        }),

      assignRequestToFolder: (requestId, folderId) =>
        set((s) => ({
          folders: s.folders.map((f) => ({
            ...f,
            requestIds:
              f.id === folderId
                ? [...new Set([...f.requestIds, requestId])]
                : f.requestIds.filter((r) => r !== requestId),
          })),
          // If placed in a folder, remove from root collection requestIds so it isn't shown twice
          collections: folderId
            ? s.collections.map((c) => ({ ...c, requestIds: c.requestIds.filter((r) => r !== requestId) }))
            : s.collections,
        })),

      assignRequestToCollection: (requestId, collectionId) =>
        set((s) => ({
          folders: s.folders.map((f) => ({ ...f, requestIds: f.requestIds.filter((r) => r !== requestId) })),
          collections: s.collections.map((c) => ({
            ...c,
            requestIds:
              c.id === collectionId
                ? [...new Set([...c.requestIds, requestId])]
                : c.requestIds.filter((r) => r !== requestId),
          })),
        })),

      addEnvironment: (name, isProduction) => {
        const id = uid();
        const env: Environment = { id, name, isProduction, variables: [] };
        set((s) => ({ environments: [...s.environments, env], activeEnvId: s.activeEnvId ?? id }));
        return id;
      },
      updateEnvironment: (env) => {
        if (isTauri()) {
          for (const v of env.variables) {
            if (v.key && isSecretKey(v.key)) {
              const vk = envVaultKey(env.id, v.key);
              if (v.value) void vaultSetSecret(vk, v.value);
              else void vaultDeleteSecret(vk);
            }
          }
        }
        set((s) => ({ environments: s.environments.map((e) => (e.id === env.id ? env : e)) }));
      },
      deleteEnvironment: (id) => {
        const target = get().environments.find((e) => e.id === id);
        if (isTauri() && target) {
          for (const v of target.variables) {
            if (v.key && isSecretKey(v.key)) {
              void vaultDeleteSecret(envVaultKey(id, v.key));
            }
          }
        }
        set((s) => ({
          environments: s.environments.filter((e) => e.id !== id),
          activeEnvId: s.activeEnvId === id ? null : s.activeEnvId,
        }));
      },
      setActiveEnv: (id) => set({ activeEnvId: id }),

      hydrateEnvSecrets: async () => {
        if (get().envVaultHydrated || !isTauri()) return;
        const envs = get().environments;
        const updatedEnvs = await Promise.all(
          envs.map(async (env) => {
            const variables = await Promise.all(
              env.variables.map(async (v) => {
                if (!v.key || !isSecretKey(v.key)) return v;
                const secret = await vaultGetSecret(envVaultKey(env.id, v.key)).catch(() => null);
                return secret !== null ? { ...v, value: secret } : v;
              }),
            );
            return { ...env, variables };
          }),
        );
        const reqEntries = Object.entries(get().requests);
        const updatedReqs: Record<string, ApiRequest> = { ...get().requests };
        await Promise.all(
          reqEntries.map(async ([id, r]) => {
            const raw = await vaultGetSecret(reqVaultKey(id)).catch(() => null);
            if (!raw) return;
            try {
              const sec = JSON.parse(raw) as ReqAuthSecrets;
              updatedReqs[id] = { ...r, auth: { ...r.auth, ...sec } };
            } catch { /* ignore malformed */ }
          }),
        );
        set({ environments: updatedEnvs, requests: updatedReqs, envVaultHydrated: true });
      },

      pushHistory: (e) =>
        set((s) => ({
          history: [{ ...e, id: uid(), at: Date.now() }, ...s.history].slice(0, HISTORY_LIMIT),
        })),
      clearHistory: () => set({ history: [] }),

      activeEnv: () => get().environments.find((e) => e.id === get().activeEnvId),
      activeVars: () => {
        const env = get().environments.find((e) => e.id === get().activeEnvId);
        if (!env) return {};
        const vars: Record<string, string> = {};
        env.variables.forEach((v: KeyValue) => v.enabled && v.key && (vars[v.key] = v.value));
        return vars;
      },
    }),
    {
      name: "devhelper-api",
      partialize: (s) => ({
        collections: s.collections,
        requests: isTauri()
          ? Object.fromEntries(Object.entries(s.requests).map(([id, r]) => [id, stripAuthSecrets(r)]))
          : s.requests,
        folders: s.folders,
        activeEnvId: s.activeEnvId,
        history: isTauri()
          ? s.history.map((h) => (h.request ? { ...h, request: stripAuthSecrets(h.request) } : h))
          : s.history,
        environments: isTauri()
          ? s.environments.map((env) => ({
              ...env,
              variables: env.variables.map((v) =>
                v.key && isSecretKey(v.key) ? { ...v, value: "" } : v,
              ),
            }))
          : s.environments,
      }),
    },
  ),
);
