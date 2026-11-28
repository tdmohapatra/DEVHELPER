import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { BrowserViewMode } from "../tools/lib/browserParser";

export interface BrowserBookmark {
  id: string;
  title: string;
  url: string;
  addedAt: number;
}

export interface BrowserHistoryEntry {
  id: string;
  title: string;
  url: string;
  mode: BrowserViewMode;
  visitedAt: number;
}

interface BrowserState {
  homeUrl: string;
  defaultMode: BrowserViewMode;
  bookmarks: BrowserBookmark[];
  history: BrowserHistoryEntry[];
  setHomeUrl: (url: string) => void;
  setDefaultMode: (mode: BrowserViewMode) => void;
  addBookmark: (title: string, url: string) => void;
  removeBookmark: (url: string) => void;
  pushHistory: (entry: Omit<BrowserHistoryEntry, "id" | "visitedAt">) => void;
  clearHistory: () => void;
}

const DEFAULT_BOOKMARKS: BrowserBookmark[] = [
  {
    id: "bm-mdn",
    title: "MDN Web Docs",
    url: "https://developer.mozilla.org/en-US/docs/Web",
    addedAt: 1700000000000,
  },
  {
    id: "bm-dotnet",
    title: ".NET Documentation",
    url: "https://learn.microsoft.com/en-us/dotnet/",
    addedAt: 1700000000001,
  },
  {
    id: "bm-python",
    title: "Python Documentation",
    url: "https://docs.python.org/3/",
    addedAt: 1700000000002,
  },
  {
    id: "bm-react",
    title: "React Docs",
    url: "https://react.dev/learn",
    addedAt: 1700000000003,
  },
  {
    id: "bm-httpbin",
    title: "Example Domain",
    url: "https://example.com/",
    addedAt: 1700000000004,
  },
];

export const useBrowserStore = create<BrowserState>()(
  persist(
    (set) => ({
      homeUrl: "https://example.com/",
      defaultMode: "text",
      bookmarks: DEFAULT_BOOKMARKS,
      history: [],
      setHomeUrl: (url) => set({ homeUrl: url }),
      setDefaultMode: (mode) => set({ defaultMode: mode }),
      addBookmark: (title, url) =>
        set((s) => {
          if (s.bookmarks.some((b) => b.url === url)) return s;
          return {
            bookmarks: [
              { id: crypto.randomUUID(), title: title || url, url, addedAt: Date.now() },
              ...s.bookmarks,
            ],
          };
        }),
      removeBookmark: (url) =>
        set((s) => ({
          bookmarks: s.bookmarks.filter((b) => b.url !== url),
        })),
      pushHistory: (entry) =>
        set((s) => ({
          history: [
            { ...entry, id: crypto.randomUUID(), visitedAt: Date.now() },
            ...s.history.filter((h) => h.url !== entry.url),
          ].slice(0, 80),
        })),
      clearHistory: () => set({ history: [] }),
    }),
    {
      name: "devhelper.browser.v1",
      version: 1,
    }
  )
);
