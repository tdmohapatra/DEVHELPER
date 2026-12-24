import { create } from "zustand";
import { persist } from "zustand/middleware";

export type Theme = "dark" | "light";
export type DensityMode = "comfortable" | "compact";
export type ThemePreset = "default" | "midnight" | "tokyo-night" | "nord" | "high-contrast" | "cyber-neon" | "apple-glass";
export type AccentColor = "default" | "blue" | "emerald" | "violet" | "amber" | "rose";
export type CodeFontSize = 12 | 13 | 14 | 16;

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
  density: DensityMode;
  themePreset: ThemePreset;
  accentColor: AccentColor;
  codeFontSize: CodeFontSize;
  reduceMotion: boolean;
  showTopTelemetry: boolean;
  telemetryRefreshMs: number;
  networkRefreshMs: number;
  systemLoadRefreshMs: number;
  appOpenCount: number;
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
  hiddenCategories: string[];
  hiddenTools: string[];

  toggleTheme: () => void;
  setTheme: (t: Theme) => void;
  setDensity: (d: DensityMode) => void;
  setThemePreset: (p: ThemePreset) => void;
  setAccentColor: (a: AccentColor) => void;
  setCodeFontSize: (s: CodeFontSize) => void;
  setReduceMotion: (r: boolean) => void;
  toggleTopTelemetry: () => void;
  setTelemetryRefreshMs: (ms: number) => void;
  setNetworkRefreshMs: (ms: number) => void;
  setSystemLoadRefreshMs: (ms: number) => void;
  incrementAppOpenCount: () => void;
  toggleCategoryVisibility: (catId: string) => void;
  showAllCategories: () => void;
  toggleToolVisibility: (toolId: string) => void;
  showAllTools: () => void;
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
      density: "comfortable",
      themePreset: "default",
      accentColor: "default",
      codeFontSize: 13,
      reduceMotion: false,
      showTopTelemetry: true,
      telemetryRefreshMs: 1000,
      networkRefreshMs: 2000,
      systemLoadRefreshMs: 2000,
      appOpenCount: 0,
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
      hiddenCategories: [],
      hiddenTools: [],

      toggleTheme: () => {
        const next = get().theme === "dark" ? "light" : "dark";
        get().setTheme(next);
      },
      setTheme: (t) => {
        set({ theme: t });
        document.documentElement.classList.toggle("dark", t === "dark");
      },
      setDensity: (density) => {
        set({ density });
        if (typeof document !== "undefined") {
          document.documentElement.dataset.density = density;
        }
      },
      setThemePreset: (themePreset) => {
        set({ themePreset });
        if (typeof document !== "undefined") {
          document.documentElement.dataset.preset = themePreset;
        }
      },
      setAccentColor: (accentColor) => {
        set({ accentColor });
        if (typeof document !== "undefined") {
          document.documentElement.dataset.accent = accentColor;
        }
      },
      setCodeFontSize: (codeFontSize) => {
        set({ codeFontSize });
        if (typeof document !== "undefined") {
          document.documentElement.style.setProperty("--code-font-size", `${codeFontSize}px`);
        }
      },
      setReduceMotion: (reduceMotion) => {
        set({ reduceMotion });
        if (typeof document !== "undefined") {
          document.documentElement.dataset.reduceMotion = reduceMotion ? "true" : "false";
        }
      },
      toggleCategoryVisibility: (catId) =>
        set((s) => ({
          hiddenCategories: s.hiddenCategories.includes(catId)
            ? s.hiddenCategories.filter((id) => id !== catId)
            : [...s.hiddenCategories, catId],
        })),
      showAllCategories: () => set({ hiddenCategories: [] }),
      toggleTopTelemetry: () => set((s) => ({ showTopTelemetry: !s.showTopTelemetry })),
      setTelemetryRefreshMs: (telemetryRefreshMs) => set({ telemetryRefreshMs }),
      setNetworkRefreshMs: (networkRefreshMs) => set({ networkRefreshMs }),
      setSystemLoadRefreshMs: (systemLoadRefreshMs) => set({ systemLoadRefreshMs }),
      incrementAppOpenCount: () => set((s) => ({ appOpenCount: s.appOpenCount + 1 })),
      toggleToolVisibility: (toolId) =>
        set((s) => ({
          hiddenTools: s.hiddenTools.includes(toolId)
            ? s.hiddenTools.filter((id) => id !== toolId)
            : [...s.hiddenTools, toolId],
        })),
      showAllTools: () => set({ hiddenCategories: [], hiddenTools: [] }),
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
