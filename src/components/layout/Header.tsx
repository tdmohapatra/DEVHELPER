import { useEffect, useState } from "react";
import { Search, Moon, Sun, Settings, Terminal, Info, Columns2, Clipboard, AlertTriangle, Wifi, Cpu, Clock, Mic } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAppStore } from "@/stores/useAppStore";
import { useProjectStore } from "@/stores/useProjectStore";
import { usePlatformStore } from "@/stores/usePlatformStore";
import { TOOLS } from "@/tools/registry";
import { toast } from "@/components/ui/toast";
import { getLogs, subscribeLogs } from "@/lib/logBus";
import { cn } from "@/lib/utils";
import { AboutModal } from "@/components/AboutModal";
import { StarWorkspace } from "@/components/StarWorkspace";

const SPLIT_DEFAULTS = [
  "terminal",
  "log-viewer",
  "git-workbench",
  "browser-automation",
  "api-tester",
  "http-proxy",
  "database-toolkit",
  "ai-assistant",
  "scratchpad",
];

function detectToolForClipboard(raw: string): { toolId: string; label: string } {
  const s = raw.trim();
  if (/^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(s)) return { toolId: "jwt-decoder", label: "JWT Token" };
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) return { toolId: "guid-generator", label: "UUID / GUID" };
  if (/^\d{10}(\d{3})?$/.test(s)) return { toolId: "unix-timestamp", label: "Unix Timestamp" };
  if (/^https?:\/\//i.test(s)) return { toolId: "api-tester", label: "URL / HTTP Endpoint" };
  if (s.startsWith("{") || s.startsWith("[")) return { toolId: "json-formatter", label: "JSON Payload" };
  if (s.startsWith("<")) return { toolId: "xml-tools", label: "XML / HTML" };
  if (/^\s*(SELECT|INSERT|UPDATE|DELETE|CREATE|ALTER)\b/i.test(s)) return { toolId: "sql-formatter", label: "SQL Query" };
  return { toolId: "scratchpad", label: "Scratchpad" };
}

export function Header({ onOpenPalette }: { onOpenPalette: () => void }) {
  const theme = useAppStore((s) => s.theme);
  const toggleTheme = useAppStore((s) => s.toggleTheme);
  const openView = useAppStore((s) => s.openView);
  const openTool = useAppStore((s) => s.openTool);
  const showTopTelemetry = useAppStore((s) => s.showTopTelemetry);
  const toggleTopTelemetry = useAppStore((s) => s.toggleTopTelemetry);
  const networkRefreshMs = useAppStore((s) => s.networkRefreshMs);
  const setNetworkRefreshMs = useAppStore((s) => s.setNetworkRefreshMs);
  const systemLoadRefreshMs = useAppStore((s) => s.systemLoadRefreshMs);
  const setSystemLoadRefreshMs = useAppStore((s) => s.setSystemLoadRefreshMs);
  const appOpenCount = useAppStore((s) => s.appOpenCount);
  const [floatPos, setFloatPos] = useState<{ x: number; y: number } | null>(null);
  const [telemetryMenuOpen, setTelemetryMenuOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const logDock = useAppStore((s) => s.logDock);
  const setLogDock = useAppStore((s) => s.setLogDock);
  const splitToolId = useAppStore((s) => s.splitToolId);
  const setSplitTool = useAppStore((s) => s.setSplitTool);
  const profiles = useProjectStore((s) => s.profiles);
  const activeProjectId = useProjectStore((s) => s.activeId);
  const setActiveProject = useProjectStore((s) => s.setActive);
  const setActiveProfile = usePlatformStore((s) => s.setActiveProfile);
  const [aboutOpen, setAboutOpen] = useState(false);

  // Badge the button so a failure is visible even with the dock hidden.
  const [errors, setErrors] = useState(() => getLogs().filter((e) => e.level === "error").length);
  useEffect(() => subscribeLogs((list) => setErrors(list.filter((e) => e.level === "error").length)), []);

  // Minimal floating telemetry: UTC time, network speed, system load + warning indicator
  const [utcTime, setUtcTime] = useState(() => new Date().toISOString().slice(11, 19));
  const [netInfo, setNetInfo] = useState<{ online: boolean; mbps: string }>(() => {
    const conn = (navigator as Navigator & { connection?: { downlink?: number } }).connection;
    return {
      online: typeof navigator !== "undefined" ? navigator.onLine : true,
      mbps: conn?.downlink ? `${conn.downlink} Mbps` : "Online",
    };
  });
  const [loadPct, setLoadPct] = useState(12);

  useEffect(() => {
    if (!showTopTelemetry) return;
    const id = setInterval(() => {
      setUtcTime(new Date().toISOString().slice(11, 19));
    }, 1000);
    return () => clearInterval(id);
  }, [showTopTelemetry]);

  useEffect(() => {
    if (!showTopTelemetry) return;
    const id = setInterval(() => {
      const conn = (navigator as Navigator & { connection?: { downlink?: number } }).connection;
      setNetInfo({
        online: navigator.onLine,
        mbps: !navigator.onLine ? "Offline" : conn?.downlink ? `${conn.downlink} Mbps` : "Online",
      });
    }, networkRefreshMs);
    return () => clearInterval(id);
  }, [showTopTelemetry, networkRefreshMs]);

  useEffect(() => {
    if (!showTopTelemetry) return;
    const id = setInterval(() => {
      const mem = (performance as Performance & { memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number } }).memory;
      if (mem && mem.jsHeapSizeLimit > 0) {
        setLoadPct(Math.min(99, Math.max(4, Math.round((mem.usedJSHeapSize / mem.jsHeapSizeLimit) * 100))));
      }
    }, systemLoadRefreshMs);
    return () => clearInterval(id);
  }, [showTopTelemetry, systemLoadRefreshMs]);

  const hasWarning = !netInfo.online || loadPct >= 80 || errors > 0;

  const smartClipboardInspect = async () => {
    try {
      const txt = await navigator.clipboard.readText();
      if (!txt.trim()) return toast.info("Clipboard is empty.");
      const match = detectToolForClipboard(txt);
      openTool(match.toolId);
      toast.info(`Detected ${match.label} — opened tool`);
    } catch {
      openTool("scratchpad");
      toast.info("Opened Clipboard & Scratchpad");
    }
  };

  return (
    <>
      <header className="relative flex h-11 shrink-0 items-center gap-2 border-b border-border bg-background/80 px-2 backdrop-blur">
        {/* Animated theme top edge */}
        {showTopTelemetry && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[2px] animate-pulse bg-gradient-to-r from-transparent via-primary to-transparent opacity-80"
          />
        )}
        <button
          onClick={onOpenPalette}
          aria-label="Open command palette"
          className="group flex h-7 max-w-sm flex-1 items-center gap-2 rounded-md border border-border bg-secondary/40 px-2 text-xs text-muted-foreground transition-all duration-150 hover:border-primary/40 hover:bg-secondary hover:text-foreground focus-visible:border-primary/40"
        >
          <Search className="size-3.5 transition-colors group-hover:text-primary" />
          <span>Search tools &amp; actions…</span>
          <kbd className="ml-auto rounded border border-border bg-background px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">Ctrl K</kbd>
        </button>

        <Button
          size="icon"
          variant={voiceOpen ? "secondary" : "ghost"}
          className="h-7 w-7 shrink-0"
          onClick={() => setVoiceOpen((v) => !v)}
          title="STAR — Voice & Text Agent"
          aria-label="STAR Voice & Text Agent"
        >
          <Mic className="size-3.5" />
        </Button>

        {/* Floatable Telemetry Pill (or minimal top-right pill when disabled) */}
        {!showTopTelemetry ? (
          <button
            type="button"
            onClick={(e) => {
              if (e.detail === 3) {
                toggleTopTelemetry();
                toast.info("Telemetry enabled");
              }
            }}
            className="hidden items-center gap-1.5 rounded-full border border-border/50 bg-secondary/20 px-2.5 py-1 text-[10px] text-muted-foreground/60 hover:text-muted-foreground lg:flex"
            title="Telemetry disabled — triple-click to enable"
          >
            <span className="size-1.5 rounded-full bg-muted-foreground/40" />
          </button>
        ) : (
          <div
            style={floatPos ? { position: "fixed", left: floatPos.x, top: floatPos.y, zIndex: 9999 } : undefined}
            className="relative z-[9999] hidden lg:flex"
          >
            <div
              role="button"
              tabIndex={0}
              onMouseDown={(e) => {
                if (e.button !== 0 || e.detail >= 2) return;
                const startX = e.clientX;
                const startY = e.clientY;
                const rect = e.currentTarget.getBoundingClientRect();
                const origX = floatPos?.x ?? rect.left;
                const origY = floatPos?.y ?? rect.top;
                const onMove = (ev: MouseEvent) => {
                  if (Math.abs(ev.clientX - startX) + Math.abs(ev.clientY - startY) > 4) {
                    setFloatPos({
                      x: Math.max(8, Math.min(window.innerWidth - 260, origX + (ev.clientX - startX))),
                      y: Math.max(8, Math.min(window.innerHeight - 40, origY + (ev.clientY - startY))),
                    });
                  }
                };
                const onUp = () => {
                  window.removeEventListener("mousemove", onMove);
                  window.removeEventListener("mouseup", onUp);
                };
                window.addEventListener("mousemove", onMove);
                window.addEventListener("mouseup", onUp);
              }}
              onClick={(e) => {
                if (e.detail === 3) {
                  setTelemetryMenuOpen((v) => !v);
                }
              }}
              className={cn(
                "flex cursor-grab active:cursor-grabbing items-center gap-2.5 rounded-full border px-2.5 py-1 font-mono text-[10px] shadow-sm transition-all hover:border-primary/50",
                hasWarning
                  ? "border-amber-500/60 bg-amber-500/10 text-amber-400"
                  : "border-border/70 bg-background/90 text-muted-foreground backdrop-blur",
              )}
              title="Drag to float · Triple-click for refresh rate & disable"
            >
              <span className="inline-flex items-center gap-1 text-foreground/90">
                <Clock className="size-3 text-primary" /> {utcTime} UTC
              </span>
              <span className="inline-flex items-center gap-1">
                <Wifi className={cn("size-3", netInfo.online ? "text-emerald-400" : "text-rose-400")} /> {netInfo.mbps}
              </span>
              <span className="inline-flex items-center gap-1">
                <Cpu className="size-3 text-sky-400" /> {loadPct}%
              </span>
              <span className="inline-flex items-center gap-1 text-foreground/80" title="Total application opens">
                #{appOpenCount}
              </span>
              {hasWarning && (
                <AlertTriangle className="size-3 animate-bounce text-amber-400" aria-label="System warning" />
              )}
            </div>

            {telemetryMenuOpen && (
              <div className="absolute right-0 top-8 z-[9999] w-52 rounded-lg border border-border bg-popover p-2 text-xs shadow-xl">
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Network Refresh
                </div>
                <div className="grid grid-cols-4 gap-1 mb-2">
                  {[500, 1000, 2000, 5000].map((ms) => (
                    <button
                      key={`net-${ms}`}
                      type="button"
                      onClick={() => setNetworkRefreshMs(ms)}
                      className={cn(
                        "rounded px-1.5 py-1 font-mono text-[10px] border",
                        networkRefreshMs === ms ? "border-primary bg-primary/15 text-primary" : "border-border hover:bg-secondary",
                      )}
                    >
                      {ms >= 1000 ? `${ms / 1000}s` : `${ms}ms`}
                    </button>
                  ))}
                </div>
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                  System Load Refresh
                </div>
                <div className="grid grid-cols-4 gap-1 mb-2">
                  {[500, 1000, 2000, 5000].map((ms) => (
                    <button
                      key={`sys-${ms}`}
                      type="button"
                      onClick={() => setSystemLoadRefreshMs(ms)}
                      className={cn(
                        "rounded px-1.5 py-1 font-mono text-[10px] border",
                        systemLoadRefreshMs === ms ? "border-primary bg-primary/15 text-primary" : "border-border hover:bg-secondary",
                      )}
                    >
                      {ms >= 1000 ? `${ms / 1000}s` : `${ms}ms`}
                    </button>
                  ))}
                </div>
                {floatPos && (
                  <button
                    type="button"
                    onClick={() => {
                      setFloatPos(null);
                      setTelemetryMenuOpen(false);
                    }}
                    className="mb-1 w-full rounded px-2 py-1 text-left text-[11px] hover:bg-secondary"
                  >
                    Dock to Top Right
                  </button>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    setTelemetryMenuOpen(false);
                    try {
                      const { WebviewWindow } = await import("@tauri-apps/api/webviewWindow");
                      new WebviewWindow(`telemetry-${Date.now()}`, {
                        url: "/#/telemetry-widget",
                        title: "DevHelper Telemetry",
                        width: 340,
                        height: 46,
                        decorations: false,
                        alwaysOnTop: true,
                        resizable: false,
                      });
                    } catch {
                      window.open(`${window.location.origin}/#/telemetry-widget`, "_blank", "width=340,height=60");
                    }
                  }}
                  className="mb-1 w-full rounded px-2 py-1 text-left text-[11px] text-primary hover:bg-secondary"
                >
                  Pop Out (Desktop Widget)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTelemetryMenuOpen(false);
                    setFloatPos(null);
                    toggleTopTelemetry();
                  }}
                  className="w-full rounded px-2 py-1 text-left text-[11px] text-rose-400 hover:bg-secondary"
                >
                  Disable Telemetry
                </button>
              </div>
            )}
          </div>
        )}

        <div className="hidden items-center gap-1 md:flex">
          <Columns2 className={cn("size-3.5", splitToolId ? "text-primary" : "text-muted-foreground")} />
          <select
            value={splitToolId ?? ""}
            onChange={(e) => setSplitTool(e.target.value || null)}
            className="h-7 rounded-md border border-border bg-secondary/40 px-2 text-[11px] text-foreground outline-none"
            title="Pin a second tool in Side-by-Side Split Pane"
            aria-label="Split pane tool selector"
          >
            <option value="">Split Pane: Off</option>
            {SPLIT_DEFAULTS.map((id) => {
              const t = TOOLS.find((x) => x.id === id);
              return t ? (
                <option key={t.id} value={t.id}>
                  Pin: {t.name}
                </option>
              ) : null;
            })}
          </select>
          {profiles.length > 0 && (
            <select
              value={activeProjectId ?? ""}
              onChange={(e) => {
                const id = e.target.value || null;
                setActiveProject(id);
                const p = profiles.find((x) => x.id === id);
                setActiveProfile(p ? { name: p.name, path: p.workspacePath } : null);
                if (p) toast.success(`Switched context to ${p.name}`);
              }}
              className="h-7 max-w-[140px] rounded-md border border-border bg-secondary/40 px-2 text-[11px] text-foreground outline-none"
              title="Switch active project context"
              aria-label="Project context switcher"
            >
              <option value="">Context: None</option>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          )}
        </div>

        <div className="ml-auto flex items-center gap-0.5">
          <Button
            variant="ghost"
            size="icon"
            className="size-7 text-muted-foreground hover:text-foreground"
            title="Smart Clipboard Inspect (detect JWT/JSON/URL/UUID/SQL)"
            aria-label="Smart Clipboard Inspect"
            onClick={() => void smartClipboardInspect()}
          >
            <Clipboard className="size-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-7 text-muted-foreground hover:text-foreground"
            title="About TDM-DEV-HELPER & Developer Info"
            aria-label="About TDM-DEV-HELPER"
            onClick={() => setAboutOpen(true)}
          >
            <Info className="size-3.5 text-primary" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="relative size-7"
            title="Activity log (Ctrl+`)"
            aria-label="Toggle the activity log"
            aria-pressed={logDock === "open"}
            onClick={() => setLogDock(logDock === "open" ? "hidden" : "open")}
          >
            <Terminal className={cn(logDock === "open" && "text-primary")} />
            {errors > 0 && (
              <span className="absolute right-1 top-1 size-1.5 rounded-full bg-destructive" aria-hidden />
            )}
          </Button>
          <Button variant="ghost" size="icon" className="size-7" title="Toggle theme" aria-label="Toggle theme" onClick={toggleTheme}>
            {theme === "dark" ? <Sun /> : <Moon />}
          </Button>
          <Button variant="ghost" size="icon" className="size-7" title="Settings" aria-label="Settings" onClick={() => openView({ kind: "settings" })}>
            <Settings />
          </Button>
        </div>
      </header>
      <AboutModal open={aboutOpen} onClose={() => setAboutOpen(false)} />

      {voiceOpen && (
        <div className="fixed right-4 top-12 z-[9998] h-[440px] w-[520px] max-w-[95vw] overflow-hidden rounded-xl border border-border bg-popover shadow-2xl">
          <div className="flex items-center justify-end border-b border-border/60 bg-card/40 px-2 py-1">
            <button
              type="button"
              onClick={async () => {
                setVoiceOpen(false);
                try {
                  const { WebviewWindow } = await import("@tauri-apps/api/webviewWindow");
                  new WebviewWindow(`star-${Date.now()}`, {
                    url: "/#/star-workspace",
                    title: "STAR — Live Agent",
                    width: 760,
                    height: 560,
                    alwaysOnTop: true,
                  });
                } catch {
                  window.open(`${window.location.origin}/#/star-workspace`, "_blank", "width=760,height=560");
                }
              }}
              className="rounded px-2 py-0.5 text-[10px] font-semibold text-primary hover:bg-secondary"
            >
              Pop Out STAR Screen
            </button>
          </div>
          <div className="h-[calc(100%-28px)]">
            <StarWorkspace onClose={() => setVoiceOpen(false)} />
          </div>
        </div>
      )}
    </>
  );
}
