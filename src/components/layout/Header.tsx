import { useEffect, useState } from "react";
import { Search, Moon, Sun, Settings, Terminal, Info, Columns2, Clipboard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAppStore } from "@/stores/useAppStore";
import { useProjectStore } from "@/stores/useProjectStore";
import { usePlatformStore } from "@/stores/usePlatformStore";
import { TOOLS } from "@/tools/registry";
import { toast } from "@/components/ui/toast";
import { getLogs, subscribeLogs } from "@/lib/logBus";
import { cn } from "@/lib/utils";
import { AboutModal } from "@/components/AboutModal";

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
      <header className="flex h-11 shrink-0 items-center gap-2 border-b border-border bg-background/80 px-2 backdrop-blur">
        <button
          onClick={onOpenPalette}
          aria-label="Open command palette"
          className="group flex h-7 max-w-sm flex-1 items-center gap-2 rounded-md border border-border bg-secondary/40 px-2 text-xs text-muted-foreground transition-all duration-150 hover:border-primary/40 hover:bg-secondary hover:text-foreground focus-visible:border-primary/40"
        >
          <Search className="size-3.5 transition-colors group-hover:text-primary" />
          <span>Search tools &amp; actions…</span>
          <kbd className="ml-auto rounded border border-border bg-background px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">Ctrl K</kbd>
        </button>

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
    </>
  );
}
