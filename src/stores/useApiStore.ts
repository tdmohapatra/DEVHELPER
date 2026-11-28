import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { ApiRequest, ApiFolder, ApiCollection, Environment, KeyValue } from "@/tools/lib/apiTypes";

export interface HistoryEntry {
  id: string;
  method: string;
  url: string;
  status: number;
  timeMs: number;
  at: number;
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

      saveRequest: (req) => set((s) => ({ requests: { ...s.requests, [req.id]: req } })),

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

      deleteRequest: (id) =>
        set((s) => {
          const { [id]: _, ...rest } = s.requests;
          return {
            requests: rest,
            folders: s.folders.map((f) => ({ ...f, requestIds: f.requestIds.filter((r) => r !== id) })),
            collections: s.collections.map((c) => ({ ...c, requestIds: c.requestIds.filter((r) => r !== id) })),
          };
        }),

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
      updateEnvironment: (env) => set((s) => ({ environments: s.environments.map((e) => (e.id === env.id ? env : e)) })),
      deleteEnvironment: (id) =>
        set((s) => ({
          environments: s.environments.filter((e) => e.id !== id),
          activeEnvId: s.activeEnvId === id ? null : s.activeEnvId,
        })),
      setActiveEnv: (id) => set({ activeEnvId: id }),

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
    { name: "devhelper-api" },
  ),
);
