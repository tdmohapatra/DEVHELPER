import { create } from "zustand";
import { persist } from "zustand/middleware";

export type Theme = "dark" | "light";

/** A view is either a special page or a tool id. */
export type View =
  | { kind: "dashboard" }
  | { kind: "favorites" }
  | { kind: "recent" }
  | { kind: "settings" }
  | { kind: "tool"; toolId: string };

const DEFAULT_JUMPS = [
  "ai-assistant",
  "terminal",
  "database-toolkit",
  "api-tester",
  "file-explorer",
  "log-viewer",
  "nginx-studio",
  "security-toolkit",
  "json-formatter",
  "learn-hub",
];

interface DashboardSections {
  favorites: boolean;
  recent: boolean;
  quick: boolean;
}

interface AppState {
  theme: Theme;
  favorites: string[];
  recent: string[]; // most-recent first
  view: View;
  sidebarCollapsed: boolean;
  /**
   * Category groups expanded in the sidebar.
   *
   * Every group open at once makes the nav a long scroll that hides more than it
   * shows, so groups start closed and the one holding the current tool opens
   * itself. What the user opens deliberately is remembered.
   */
  openGroups: string[];
  /** Activity log dock: hidden entirely, collapsed to its status bar, or open. */
  logDock: "hidden" | "bar" | "open";
  dashboardSections: DashboardSections;
  pinnedJumps: string[];
  customShortcuts: Record<string, string>;
  splitToolId: string | null;

  toggleTheme: () => void;
  setTheme: (t: Theme) => void;
  toggleFavorite: (toolId: string) => void;
  isFavorite: (toolId: string) => boolean;
  openTool: (toolId: string) => void;
  openView: (view: View) => void;
  toggleSidebar: () => void;
  toggleGroup: (categoryId: string) => void;
  setGroupOpen: (categoryId: string, open: boolean) => void;
  setLogDock: (state: AppState["logDock"]) => void;
  /** Open the dock if it is not already, otherwise collapse it back to the bar. */
  toggleLogDock: () => void;
  setDashboardSection: (key: keyof DashboardSections, visible: boolean) => void;
  togglePinnedJump: (toolId: string) => void;
  resetDashboardLayout: () => void;
  setCustomShortcut: (toolId: string, combo: string | null) => void;
  resetShortcuts: () => void;
  setSplitTool: (toolId: string | null) => void;
}

const RECENT_LIMIT = 12;

/** Map a view to its URL hash (enables deep links / shareable routes). */
export function hashForView(view: View): string {
  if (view.kind === "tool") return `#/tools/${view.toolId}`;
  if (view.kind === "dashboard") return "#/";
  return `#/${view.kind}`;
}

/** Parse the current location hash into a view, or null if unrecognized. */
export function viewFromHash(): View | null {
  if (typeof window === "undefined") return null;
  const h = window.location.hash.replace(/^#\/?/, "");
  if (!h) return { kind: "dashboard" };
  if (h === "favorites" || h === "recent" || h === "settings") return { kind: h };
  const m = h.match(/^tools\/(.+)$/);
  if (m) return { kind: "tool", toolId: m[1] };
  return null;
}

function writeHash(view: View) {
  if (typeof window === "undefined") return;
  const h = hashForView(view);
  if (window.location.hash !== h) window.location.hash = h;
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      theme: "dark",
      favorites: [],
      recent: [],
      view: { kind: "dashboard" },
      sidebarCollapsed: false,
      openGroups: [],
      logDock: "bar",
      dashboardSections: { favorites: true, recent: true, quick: true },
      pinnedJumps: DEFAULT_JUMPS,
      customShortcuts: {},
      splitToolId: null,

      toggleTheme: () => {
        const next = get().theme === "dark" ? "light" : "dark";
        get().setTheme(next);
      },
      setTheme: (t) => {
        set({ theme: t });
        document.documentElement.classList.toggle("dark", t === "dark");
      },
      toggleFavorite: (toolId) =>
        set((s) => ({
          favorites: s.favorites.includes(toolId)
            ? s.favorites.filter((id) => id !== toolId)
            : [...s.favorites, toolId],
        })),
      isFavorite: (toolId) => get().favorites.includes(toolId),
      openTool: (toolId) => {
        writeHash({ kind: "tool", toolId });
        set((s) => ({
          view: { kind: "tool", toolId },
          recent: [toolId, ...s.recent.filter((id) => id !== toolId)].slice(0, RECENT_LIMIT),
        }));
      },
      openView: (view) => {
        writeHash(view);
        set({ view });
      },
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      toggleGroup: (categoryId) =>
        set((s) => ({
          openGroups: s.openGroups.includes(categoryId)
            ? s.openGroups.filter((g) => g !== categoryId)
            : [...s.openGroups, categoryId],
        })),
      setGroupOpen: (categoryId, open) =>
        set((s) => ({
          openGroups: open
            ? s.openGroups.includes(categoryId) ? s.openGroups : [...s.openGroups, categoryId]
            : s.openGroups.filter((g) => g !== categoryId),
        })),
      setLogDock: (logDock) => set({ logDock }),
      toggleLogDock: () => set((s) => ({ logDock: s.logDock === "open" ? "bar" : "open" })),
      setDashboardSection: (key, visible) =>
        set((s) => ({ dashboardSections: { ...s.dashboardSections, [key]: visible } })),
      togglePinnedJump: (toolId) =>
        set((s) => ({
          pinnedJumps: s.pinnedJumps.includes(toolId)
            ? s.pinnedJumps.filter((id) => id !== toolId)
            : [...s.pinnedJumps, toolId],
        })),
      resetDashboardLayout: () =>
        set({
          dashboardSections: { favorites: true, recent: true, quick: true },
          pinnedJumps: DEFAULT_JUMPS,
        }),
      setCustomShortcut: (toolId, combo) =>
        set((s) => {
          const next = { ...s.customShortcuts };
          if (combo) next[toolId] = combo;
          else next[toolId] = "";
          return { customShortcuts: next };
        }),
      resetShortcuts: () => set({ customShortcuts: {} }),
      setSplitTool: (splitToolId) => set({ splitToolId }),
    }),
    {
      name: "devhelper-app",
      partialize: (s) => ({
        theme: s.theme,
        favorites: s.favorites,
        recent: s.recent,
        sidebarCollapsed: s.sidebarCollapsed,
        openGroups: s.openGroups,
        logDock: s.logDock,
        dashboardSections: s.dashboardSections,
        pinnedJumps: s.pinnedJumps,
        customShortcuts: s.customShortcuts,
      }),
      onRehydrateStorage: () => (state) => {
        // Apply persisted theme to the <html> element on load.
        if (state) document.documentElement.classList.toggle("dark", state.theme === "dark");
      },
    },
  ),
);
