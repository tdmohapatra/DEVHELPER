import { useMemo, useState } from "react";
import { Clipboard, Plus, Trash2, ArrowUpRight } from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { CopyButton } from "@/components/CopyButton";
import { EmptyState } from "@/components/ui/empty-state";
import { useAppStore } from "@/stores/useAppStore";

type ClipboardKind = "json" | "jwt" | "sql" | "curl" | "text";

function detectClipboardKind(raw: string): ClipboardKind {
  const t = raw.trim();
  if (!t) return "text";
  if ((t.startsWith("{") && t.endsWith("}")) || (t.startsWith("[") && t.endsWith("]"))) {
    try {
      JSON.parse(t);
      return "json";
    } catch {
      // not valid json
    }
  }
  if (/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(t)) return "jwt";
  if (/^curl\s+/i.test(t)) return "curl";
  if (/^\s*(SELECT|INSERT|UPDATE|DELETE|WITH|CREATE|ALTER)\b/i.test(t)) return "sql";
  return "text";
}

interface ClipEntry {
  id: string;
  text: string;
  kind: ClipboardKind;
  at: number;
}

const STORAGE_KEY = "devhelper:clipboard:history";

function loadClips(): ClipEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function ClipboardHistoryTool() {
  const openTool = useAppStore((s) => s.openTool);
  const [clips, setClips] = useState<ClipEntry[]>(() => loadClips());
  const [filter, setFilter] = useState("");
  const [draft, setDraft] = useState("");

  const saveClips = (next: ClipEntry[]) => {
    setClips(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next.slice(0, 100)));
    } catch {
      // ignore storage errors
    }
  };

  const addClip = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const entry: ClipEntry = {
      id: String(Date.now() + Math.random()),
      text: trimmed,
      kind: detectClipboardKind(trimmed),
      at: Date.now(),
    };
    saveClips([entry, ...clips.filter((c) => c.text !== trimmed)]);
    setDraft("");
  };

  const captureFromNavigator = async () => {
    try {
      const txt = await navigator.clipboard.readText();
      if (txt) addClip(txt);
    } catch {
      // fallback to manual paste
    }
  };

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return clips;
    return clips.filter((c) => c.text.toLowerCase().includes(q) || c.kind.includes(q));
  }, [clips, filter]);

  const targetToolFor = (kind: ClipboardKind): { id: string; label: string } | null => {
    if (kind === "json") return { id: "json-formatter", label: "Open in JSON Formatter" };
    if (kind === "jwt") return { id: "jwt-decoder", label: "Open in JWT Decoder" };
    if (kind === "sql") return { id: "sql-formatter", label: "Open in SQL Formatter" };
    if (kind === "curl") return { id: "api-tester", label: "Open in API Tester" };
    return null;
  };

  return (
    <ToolShell
      toolId="clipboard-history"
      title="Smart Clipboard History"
      description="Searchable clipboard history with auto-detection for JSON, JWT, SQL, and cURL"
      actions={
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant="secondary" onClick={() => void captureFromNavigator()}>
            <Clipboard className="size-3.5" /> Capture Clipboard
          </Button>
          {clips.length > 0 && (
            <Button size="sm" variant="ghost" onClick={() => saveClips([])}>
              <Trash2 className="size-3.5" /> Clear
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <Input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addClip(draft)}
            placeholder="Paste JSON, JWT, SQL, or cURL to save…"
            className="flex-1 font-mono text-xs"
          />
          <Button size="sm" onClick={() => addClip(draft)} disabled={!draft.trim()}>
            <Plus className="size-3.5" /> Save
          </Button>
        </div>

        <Input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Search history or type (json, jwt, sql, curl)…"
          className="max-w-md text-xs"
        />

        {filtered.length === 0 ? (
          <EmptyState
            icon={Clipboard}
            title="No clipboard items yet"
            description="Click Capture Clipboard or paste any JSON, JWT, SQL, or cURL snippet above."
            actionLabel="Capture Clipboard"
            onAction={() => void captureFromNavigator()}
          />
        ) : (
          <div className="space-y-2">
            {filtered.map((c) => {
              const target = targetToolFor(c.kind);
              return (
                <div key={c.id} className="rounded-lg border border-border bg-card p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <Badge variant="secondary" className="uppercase">{c.kind}</Badge>
                      <span className="text-[11px] text-muted-foreground">{new Date(c.at).toLocaleTimeString()}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      {target && (
                        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => openTool(target.id)}>
                          {target.label} <ArrowUpRight className="size-3" />
                        </Button>
                      )}
                      <CopyButton value={c.text} label="Copy" />
                    </div>
                  </div>
                  <pre className="max-h-28 overflow-auto rounded bg-secondary/30 p-2 font-mono text-[11px] whitespace-pre-wrap break-all">
                    {c.text}
                  </pre>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </ToolShell>
  );
}
