import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface MediaRecord {
  name: string;
  path: string;
  kind: "video" | "audio" | "image";
  sizeBytes: number;
  at: number;
}

interface MediaState {
  recentFolders: string[];
  recentFiles: MediaRecord[];
  favorites: MediaRecord[];
  collections: Record<string, string[]>; // collectionName -> filePaths

  addRecentFolder: (folder: string) => void;
  pushRecentFile: (file: Omit<MediaRecord, "at">) => void;
  toggleFavorite: (file: Omit<MediaRecord, "at">) => void;
  addToCollection: (colName: string, filePath: string) => void;
  removeFromCollection: (colName: string, filePath: string) => void;
}

export const useMediaStore = create<MediaState>()(
  persist(
    (set) => ({
      recentFolders: [],
      recentFiles: [],
      favorites: [],
      collections: { Watchlist: [], Music: [], Reference: [] },

      addRecentFolder: (folder) =>
        set((s) => ({
          recentFolders: [folder, ...s.recentFolders.filter((f) => f !== folder)].slice(0, 10),
        })),

      pushRecentFile: (file) =>
        set((s) => ({
          recentFiles: [{ ...file, at: Date.now() }, ...s.recentFiles.filter((f) => f.path !== file.path)].slice(0, 25),
        })),

      toggleFavorite: (file) =>
        set((s) => {
          const exists = s.favorites.some((f) => f.path === file.path);
          return {
            favorites: exists
              ? s.favorites.filter((f) => f.path !== file.path)
              : [{ ...file, at: Date.now() }, ...s.favorites],
          };
        }),

      addToCollection: (colName, filePath) =>
        set((s) => {
          const key = colName.trim();
          if (!key) return s;
          const existing = s.collections[key] ?? [];
          if (existing.includes(filePath)) return s;
          return { collections: { ...s.collections, [key]: [...existing, filePath] } };
        }),

      removeFromCollection: (colName, filePath) =>
        set((s) => ({
          collections: {
            ...s.collections,
            [colName]: (s.collections[colName] ?? []).filter((p) => p !== filePath),
          },
        })),
    }),
    { name: "devhelper-media" },
  ),
);
