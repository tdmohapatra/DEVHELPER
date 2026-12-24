import { Suspense, useEffect, useState } from "react";
import { Loader2, X } from "lucide-react";
import { Sidebar } from "@/components/layout/Sidebar";
import { StatusBar } from "@/components/layout/StatusBar";
import { Header } from "@/components/layout/Header";
import { CommandPalette } from "@/components/CommandPalette";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { LogDock } from "@/components/LogDock";
import { log, setLogContext } from "@/lib/logBus";
import { isTauri } from "@/lib/platform";
import { Toaster } from "@/components/ui/toast";
import { Dashboard } from "@/pages/Dashboard";
import { ToolList } from "@/pages/ToolList";
import { Settings } from "@/pages/Settings";
import { StarWorkspace } from "@/components/StarWorkspace";
import { useAppStore, viewFromHash } from "@/stores/useAppStore";
import { clickElementByText, fillElementByText } from "@/lib/agentEngine";
import { getTool, TOOLS } from "@/tools/registry";

/** Build active map of "Ctrl+Shift+X" shortcut strings to tool ids, respecting user overrides. */
function buildShortcutMap(custom: Record<string, string>): Map<string, string> {
  const m = new Map<string, string>();
  for (const t of TOOLS) {
    const combo = t.id in custom ? custom[t.id] : t.shortcut;
    if (combo) m.set(combo.toUpperCase(), t.id);
  }
  return m;
}

function Content() {
  const view = useAppStore((s) => s.view);
  switch (view.kind) {
    case "dashboard":
      return <Dashboard />;
    case "favorites":
      return <ToolList mode="favorites" />;
    case "recent":
      return <ToolList mode="recent" />;
    case "settings":
      return <Settings />;
    case "tool": {
      const tool = getTool(view.toolId);
      if (!tool) return <Dashboard />;
      const Component = tool.component;
      return <Component />;
    }
  }
}

function TelemetryWidget() {
  const appOpenCount = useAppStore((s) => s.appOpenCount);
  const [utc, setUtc] = useState(() => new Date().toISOString().slice(11, 19));
  const [online, setOnline] = useState(() => navigator.onLine);
  const [loadPct, setLoadPct] = useState(12);

  useEffect(() => {
    const id = setInterval(() => {
      setUtc(new Date().toISOString().slice(11, 19));
      setOnline(navigator.onLine);
      const mem = (performance as Performance & { memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number } }).memory;
      if (mem && mem.jsHeapSizeLimit > 0) {
        setLoadPct(Math.min(99, Math.max(4, Math.round((mem.usedJSHeapSize / mem.jsHeapSizeLimit) * 100))));
      }
    }, 1000);
    return () => clearInterval(id);
  }, []);

  const startDrag = async (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest("button")) return;
    try {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      await getCurrentWindow().startDragging();
    } catch {
      // ignore in browser
    }
  };

  return (
    <div
      data-tauri-drag-region
      onMouseDown={startDrag}
      className="flex h-screen w-screen cursor-grab active:cursor-grabbing items-center justify-between gap-2 rounded-full border border-border bg-background/95 px-3 font-mono text-[11px] text-foreground shadow-xl select-none"
    >
      <span className="pointer-events-none font-semibold text-primary">{utc} UTC</span>
      <span className={online ? "pointer-events-none text-emerald-400" : "pointer-events-none text-rose-400"}>
        {online ? "Online" : "Offline"}
      </span>
      <span className="pointer-events-none text-sky-400">{loadPct}%</span>
      <span className="pointer-events-none text-foreground/80">#{appOpenCount}</span>
      <button
        type="button"
        onClick={async () => {
          try {
            const { getCurrentWindow } = await import("@tauri-apps/api/window");
            await getCurrentWindow().close();
          } catch {
            window.close();
          }
        }}
        className="rounded px-1 text-muted-foreground hover:text-rose-400"
        title="Close widget"
      >
        ×
      </button>
    </div>
  );
}

export default function App() {
  const [paletteOpen, setPaletteOpen] = useState(false);
  const openTool = useAppStore((s) => s.openTool);
  const openView = useAppStore((s) => s.openView);

  // Deep-linking: honour the URL hash on load and on manual hash changes.
  useEffect(() => {
    useAppStore.getState().incrementAppOpenCount();
    const apply = () => {
      const v = viewFromHash();
      if (v) v.kind === "tool" ? openTool(v.toolId) : openView(v);
    };
    apply();
    window.addEventListener("hashchange", apply);
    return () => window.removeEventListener("hashchange", apply);
  }, [openTool, openView]);

  // Allow any component (e.g. the Home CTA) to open the palette via a DOM event.
  useEffect(() => {
    const open = () => setPaletteOpen(true);
    window.addEventListener("devhelper:open-palette", open);
    return () => window.removeEventListener("devhelper:open-palette", open);
  }, []);

  // Nothing else catches these, and a tool that dies silently is the worst case to debug.
  useEffect(() => {
    const onError = (e: ErrorEvent) => log.error("app", e.message, e.error?.stack ?? `${e.filename}:${e.lineno}`);
    const onRejection = (e: PromiseRejectionEvent) =>
      log.error("app", `Unhandled rejection: ${e.reason instanceof Error ? e.reason.message : String(e.reason)}`,
        e.reason instanceof Error ? e.reason.stack : undefined);
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Ctrl+` → activity log dock.
      if (e.ctrlKey && (e.key === "`" || e.code === "Backquote")) {
        e.preventDefault();
        useAppStore.getState().toggleLogDock();
        return;
      }
      // Ctrl+B → show or hide the sidebar, for when the screen is needed.
      if (e.ctrlKey && !e.shiftKey && (e.key === "b" || e.code === "KeyB")) {
        e.preventDefault();
        useAppStore.getState().toggleSidebar();
        return;
      }
      // Ctrl+K or Ctrl+Space → command palette.
      if (e.ctrlKey && (e.key === "k" || e.code === "Space")) {
        e.preventDefault();
        setPaletteOpen((o) => !o);
        return;
      }
      // Ctrl+Shift+<letter> → tool shortcuts.
      if (e.ctrlKey && e.shiftKey && e.key.length === 1) {
        const combo = `CTRL+SHIFT+${e.key.toUpperCase()}`;
        const shortcuts = buildShortcutMap(useAppStore.getState().customShortcuts);
        const toolId = shortcuts.get(combo);
        if (toolId) {
          e.preventDefault();
          openTool(toolId);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openTool]);

  // System tray quick actions: listen for Tauri open-tool events.
  useEffect(() => {
    if (!isTauri()) return;
    let unlisten: (() => void) | undefined;
    import("@tauri-apps/api/event")
      .then(({ listen }) =>
        listen<string>("devhelper://open-tool", (ev) => {
          if (typeof ev.payload === "string") openTool(ev.payload);
        }),
      )
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});
    return () => {
      if (unlisten) unlisten();
    };
  }, [openTool]);

  // Listen for remote actions from the pop-out STAR Agent window.
  useEffect(() => {
    if (!isTauri()) return;
    if (window.location.hash === "#/star-workspace" || window.location.hash === "#/telemetry-widget") return;
    let unlisten: (() => void) | null = null;
    import("@tauri-apps/api/event")
      .then(({ listen }) =>
        listen<{ kind?: string; toolId?: string; preset?: string; theme?: "dark" | "light"; target?: string; value?: string }>(
          "star:remote-action",
          (ev) => {
            const p = ev.payload;
            if (!p) return;
            const store = useAppStore.getState();
            if (p.kind === "open_tool" && p.toolId) store.openTool(p.toolId);
            else if (p.kind === "split_tool" && p.toolId) store.setSplitTool(p.toolId);
            else if (p.kind === "click_element" && p.target) {
              setTimeout(() => {
                try {
                  clickElementByText(p.target!);
                } catch {
                  // ignore if element not mounted yet
                }
              }, 300);
            } else if (p.kind === "fill_element" && p.target !== undefined) {
              setTimeout(() => {
                try {
                  fillElementByText(p.target!, p.value ?? "");
                } catch {
                  // ignore
                }
              }, 300);
            } else if (p.kind === "set_theme") {
              if (p.preset) store.setThemePreset(p.preset as any);
              if (p.theme === "dark" || p.theme === "light") store.setTheme(p.theme);
            }
          },
        ),
      )
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});
    return () => {
      if (unlisten) unlisten();
    };
  }, []);

  const view = useAppStore((s) => s.view);
  const splitToolId = useAppStore((s) => s.splitToolId);
  const setSplitTool = useAppStore((s) => s.setSplitTool);
  const splitTool = splitToolId ? getTool(splitToolId) : undefined;
  const viewKey = view.kind === "tool" ? `tool:${view.toolId}` : view.kind;

  if (typeof window !== "undefined" && window.location.hash === "#/telemetry-widget") {
    return <TelemetryWidget />;
  }
  if (typeof window !== "undefined" && window.location.hash === "#/star-workspace") {
    return (
      <div className="h-screen w-screen overflow-hidden bg-background text-foreground">
        <StarWorkspace standalone />
      </div>
    );
  }

  // Tag every subsequent log entry with the screen it came from.
  useEffect(() => {
    setLogContext(view.kind === "tool" ? view.toolId : undefined);
  }, [view]);

  return (
    <div className="flex h-screen w-screen overflow-hidden">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header onOpenPalette={() => setPaletteOpen(true)} />
        <main className="min-h-0 flex-1 overflow-hidden">
          <Suspense
            fallback={
              <div className="flex h-full items-center justify-center text-muted-foreground">
                <Loader2 className="size-5 animate-spin" />
              </div>
            }
          >
            <div className={splitTool ? "grid h-full min-h-0 grid-cols-1 divide-x divide-border lg:grid-cols-2" : "h-full"}>
              <ErrorBoundary key={viewKey} onHome={() => openView({ kind: "dashboard" })}>
                <div className="h-full min-h-0 overflow-hidden animate-fade-in">
                  <Content />
                </div>
              </ErrorBoundary>
              {splitTool && (
                <ErrorBoundary key={`split:${splitTool.id}`} onHome={() => setSplitTool(null)}>
                  <div className="relative flex h-full min-h-0 flex-col overflow-hidden animate-fade-in">
                    <div className="flex h-8 shrink-0 items-center justify-between border-b border-border bg-muted/40 px-2.5 text-xs">
                      <span className="font-medium text-muted-foreground">
                        Split Pane: <strong className="text-foreground">{splitTool.name}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => setSplitTool(null)}
                        className="rounded p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
                        title="Close split pane"
                      >
                        <X className="size-3.5" />
                      </button>
                    </div>
                    <div className="min-h-0 flex-1 overflow-hidden">
                      <splitTool.component />
                    </div>
                  </div>
                </ErrorBoundary>
              )}
            </div>
          </Suspense>
        </main>
        <LogDock />
        <StatusBar />
      </div>
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <Toaster />
    </div>
  );
}
