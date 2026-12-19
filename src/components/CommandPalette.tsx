import { useEffect, useMemo, useRef, useState, type ComponentType, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { Search, Star, History, CornerDownLeft, LayoutDashboard, Settings as SettingsIcon, Moon, Sun, Hash, ArrowUp, ArrowDown, Zap } from "lucide-react";
import { TOOLS } from "@/tools/registry";
import { CATEGORY_COLORS } from "@/tools/categoryColors";
import { useAppStore } from "@/stores/useAppStore";
import { generateGuids } from "@/tools/lib/guid";
import { scoreTool, fuzzyMatch } from "@/lib/fuzzy";
import { copyToClipboard } from "@/lib/utils";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import type { CategoryId } from "@/tools/types";

interface Command {
  id: string;
  name: string;
  description: string;
  icon: ComponentType<{ className?: string }>;
  category?: CategoryId;
  shortcut?: string;
  group: "Action" | "Tool";
  isFavorite?: boolean;
  isRecent?: boolean;
  score: number;
  positions: number[];
  run: () => void;
}

/** Render a label with fuzzy-matched characters emphasized. */
function highlight(text: string, positions: number[]): ReactNode {
  if (positions.length === 0) return text;
  const set = new Set(positions);
  return [...text].map((ch, i) =>
    set.has(i) ? <span key={i} className="font-semibold text-primary">{ch}</span> : <span key={i}>{ch}</span>,
  );
}

function evaluateSpotlightInline(raw: string, openTool: (id: string) => void, onClose: () => void): Command | null {
  const s = raw.trim();
  if (!s) return null;

  // Inline JWT decode
  if (/^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*$/.test(s)) {
    try {
      const b64 = s.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
      const json = atob(b64.padEnd(b64.length + ((4 - (b64.length % 4)) % 4), "="));
      return {
        id: "inline-jwt",
        name: `JWT Claims: ${json.slice(0, 70)}…`,
        description: "Press Enter to copy decoded claims JSON",
        icon: Zap,
        group: "Action",
        score: 9999,
        positions: [],
        run: async () => {
          await copyToClipboard(json);
          toast.success("Copied decoded JWT claims");
          onClose();
        },
      };
    } catch {
      return null;
    }
  }

  // Inline Unix timestamp converter
  if (/^\d{10}(\d{3})?$/.test(s)) {
    const ms = s.length === 10 ? Number(s) * 1000 : Number(s);
    const iso = new Date(ms).toISOString();
    const local = new Date(ms).toLocaleString();
    return {
      id: "inline-epoch",
      name: `Epoch → ${iso}`,
      description: `Local: ${local} (Enter to copy ISO UTC)`,
      icon: Zap,
      group: "Action",
      score: 9999,
      positions: [],
      run: async () => {
        await copyToClipboard(iso);
        toast.success(`Copied ${iso}`);
        onClose();
      },
    };
  }

  // Port shortcut ":8080"
  const portM = s.match(/^:?(\d{2,5})$/);
  if (portM && Number(portM[1]) > 0 && Number(portM[1]) <= 65535 && s.startsWith(":")) {
    return {
      id: "inline-port",
      name: `Inspect Port ${portM[1]} in Port Checker`,
      description: "Find and manage process listening on TCP port",
      icon: Zap,
      group: "Action",
      score: 9999,
      positions: [],
      run: () => {
        openTool("port-checker");
        onClose();
      },
    };
  }

  // Safe arithmetic "= 1024 * 64"
  if (s.startsWith("=")) {
    const expr = s.slice(1).trim();
    if (/^[0-9+\-*/().\s]+$/.test(expr)) {
      try {
        const val = Function(`"use strict"; return (${expr});`)() as unknown;
        if (typeof val === "number" && Number.isFinite(val)) {
          return {
            id: "inline-math",
            name: `${expr} = ${val}`,
            description: "Press Enter to copy evaluated result",
            icon: Zap,
            group: "Action",
            score: 9999,
            positions: [],
            run: async () => {
              await copyToClipboard(String(val));
              toast.success(`Copied ${val}`);
              onClose();
            },
          };
        }
      } catch {
        return null;
      }
    }
  }

  return null;
}

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const openTool = useAppStore((s) => s.openTool);
  const openView = useAppStore((s) => s.openView);
  const toggleTheme = useAppStore((s) => s.toggleTheme);
  const theme = useAppStore((s) => s.theme);
  const favorites = useAppStore((s) => s.favorites);
  const recent = useAppStore((s) => s.recent);
  const customShortcuts = useAppStore((s) => s.customShortcuts);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActive(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const commands = useMemo<Command[]>(() => {
    const q = query.trim();

    // Global navigation / utility actions.
    const rawActions: Omit<Command, "score" | "positions">[] = [
      { id: "act-dashboard", name: "Go to Dashboard", description: "Home", icon: LayoutDashboard, group: "Action", run: () => { openView({ kind: "dashboard" }); onClose(); } },
      { id: "act-favorites", name: "Open Favorites", description: "Your starred tools", icon: Star, group: "Action", run: () => { openView({ kind: "favorites" }); onClose(); } },
      { id: "act-recent", name: "Open Recent", description: "Recently used tools", icon: History, group: "Action", run: () => { openView({ kind: "recent" }); onClose(); } },
      { id: "act-settings", name: "Open Settings", description: "Preferences, AI, sound", icon: SettingsIcon, group: "Action", run: () => { openView({ kind: "settings" }); onClose(); } },
      { id: "act-theme", name: `Switch to ${theme === "dark" ? "light" : "dark"} theme`, description: "Toggle appearance", icon: theme === "dark" ? Sun : Moon, group: "Action", run: () => { toggleTheme(); onClose(); } },
      {
        id: "act-guid", name: "Generate a GUID → clipboard", description: "Create one UUID v4 and copy it", icon: Hash, group: "Action",
        run: async () => { const [g] = generateGuids({ count: 1, uppercase: false, hyphens: true, braces: false }); await copyToClipboard(g); toast.success(`Copied ${g}`); onClose(); },
      },
    ];

    const actions: Command[] = rawActions
      .map((a): Command | null => {
        const r = q ? fuzzyMatch(q, a.name) : { score: 0, positions: [] };
        return r ? { ...a, score: r.score, positions: r.positions } : null;
      })
      .filter((c): c is Command => c !== null);

    // Tools, fuzzy-scored with favorite/recent boosts.
    const tools: Command[] = TOOLS.map((t): Command | null => {
      const r = scoreTool(q, t.name, t.keywords, t.description);
      if (!r) return null;
      const fav = favorites.includes(t.id);
      const rec = recent.indexOf(t.id);
      let score = r.score;
      if (!q) {
        // Empty query: order by recent, then favorites.
        score = (rec >= 0 ? 1000 - rec : 0) + (fav ? 200 : 0);
      } else {
        if (fav) score += 4;
        if (rec >= 0) score += 3;
      }
      const shortcut = t.id in customShortcuts ? (customShortcuts[t.id] || undefined) : t.shortcut;
      return { id: t.id, name: t.name, description: t.description, icon: t.icon, category: t.category, shortcut, group: "Tool" as const, isFavorite: fav, isRecent: rec >= 0, score, positions: r.positions, run: () => { openTool(t.id); onClose(); } };
    }).filter((c): c is Command => c !== null);

    const sortByScore = (a: Command, b: Command) => b.score - a.score || a.name.localeCompare(b.name);
    actions.sort(sortByScore);
    tools.sort(sortByScore);

    // Empty query surfaces a compact, useful set; a real query shows everything ranked.
    const inline = evaluateSpotlightInline(q, openTool, onClose);
    const limitedTools = q ? tools : tools.slice(0, 8);
    const merged = q ? [...actions, ...tools] : [...limitedTools, ...actions];
    return inline ? [inline, ...merged] : merged;
  }, [query, favorites, recent, customShortcuts, theme, openTool, openView, toggleTheme, onClose]);

  useEffect(() => setActive(0), [query]);

  // Keep the active row scrolled into view.
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-idx="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  if (!open) return null;

  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, commands.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); commands[active]?.run(); }
    else if (e.key === "Escape") { e.preventDefault(); onClose(); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 pt-[12vh] animate-fade-in backdrop-blur-sm" onClick={onClose}>
      <div
        className="w-full max-w-2xl overflow-hidden rounded-xl border border-border bg-card shadow-premium animate-scale-in"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={onKeyDown}
        role="dialog"
        aria-label="Command palette"
      >
        <div className="flex items-center gap-2.5 border-b border-border px-4">
          <Search className="size-4 text-muted-foreground" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search tools and actions…"
            className="h-12 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            aria-label="Search tools and actions"
          />
          <kbd className="rounded border border-border px-1.5 py-0.5 text-[10px] text-muted-foreground">Esc</kbd>
        </div>

        <ul ref={listRef} className="max-h-[22rem] overflow-y-auto p-2">
          {commands.length === 0 && <li className="px-3 py-8 text-center text-sm text-muted-foreground">No results for “{query}”.</li>}
          {commands.map((c, i) => {
            const Icon = c.icon;
            const color = c.category ? CATEGORY_COLORS[c.category] : null;
            return (
              <li key={c.id} data-idx={i}>
                <button
                  onMouseMove={() => active !== i && setActive(i)}
                  onClick={c.run}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors",
                    i === active ? "bg-secondary" : "hover:bg-secondary/60",
                  )}
                >
                  <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-md", color ? cn(color.bg, color.text) : "bg-primary/10 text-primary")}>
                    <Icon className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-sm">
                      <span className="truncate">{highlight(c.name, c.positions)}</span>
                      {c.group === "Action" && <span className="rounded bg-secondary px-1 text-[9px] uppercase tracking-wide text-muted-foreground">cmd</span>}
                      {c.isFavorite && <Star className="size-3 shrink-0 fill-warning text-warning" />}
                      {c.isRecent && !c.isFavorite && <History className="size-3 shrink-0 text-muted-foreground" />}
                    </div>
                    <div className="truncate text-xs text-muted-foreground">{c.description}</div>
                  </div>
                  {c.shortcut && <kbd className="hidden rounded border border-border px-1.5 py-0.5 text-[10px] text-muted-foreground sm:block">{c.shortcut}</kbd>}
                  {i === active && <CornerDownLeft className="size-3.5 shrink-0 text-muted-foreground" />}
                </button>
              </li>
            );
          })}
        </ul>

        <div className="flex items-center gap-4 border-t border-border px-4 py-2 text-[11px] text-muted-foreground">
          <span className="flex items-center gap-1"><ArrowUp className="size-3" /><ArrowDown className="size-3" /> navigate</span>
          <span className="flex items-center gap-1"><CornerDownLeft className="size-3" /> open</span>
          <span className="ml-auto">{commands.length} result{commands.length === 1 ? "" : "s"}</span>
        </div>
      </div>
    </div>
  );
}
