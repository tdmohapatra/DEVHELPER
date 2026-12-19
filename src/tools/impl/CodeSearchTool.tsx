import { useMemo, useState } from "react";
import {
  FileCode2,
  FolderOpen,
  Replace,
  Search,
  Sparkles,
  TerminalSquare,
  CheckSquare,
  Square,
} from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { NativeNotice } from "@/components/NativeNotice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { toast } from "@/components/ui/toast";
import { invokeNative, isTauri } from "@/lib/platform";
import { useAppStore } from "@/stores/useAppStore";
import { usePlatformStore } from "@/stores/usePlatformStore";

interface GrepHit {
  path: string;
  rel_path: string;
  line: number;
  column: number;
  line_text: string;
}

interface ReplaceResult {
  files_modified: number;
  replacements: number;
}

export function CodeSearchTool() {
  const openTool = useAppStore((s) => s.openTool);
  const { activeProfile, dispatchHandoff, setContextualAiOpen, setAiDrawerPromptDraft, setToolSnapshot } =
    usePlatformStore();

  const [rootPath, setRootPath] = useState(
    () => activeProfile?.path || "D:\\WORK ZONE\\MY PROJ\\DEV HELPER TOOL\\DEVHELPER",
  );
  const [query, setQuery] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [includeExt, setIncludeExt] = useState("ts,tsx,rs,cs,py,json");
  const [hits, setHits] = useState<GrepHit[]>([]);
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set());
  const [searching, setSearching] = useState(false);
  const [previewPath, setPreviewPath] = useState<string | null>(null);
  const [previewContent, setPreviewContent] = useState("");
  const [confirmReplaceOpen, setConfirmReplaceOpen] = useState(false);

  const grouped = useMemo(() => {
    const map = new Map<string, { rel: string; items: GrepHit[] }>();
    for (const h of hits) {
      const existing = map.get(h.path);
      if (existing) existing.items.push(h);
      else map.set(h.path, { rel: h.rel_path, items: [h] });
    }
    return Array.from(map.entries());
  }, [hits]);

  const runSearch = async () => {
    if (!isTauri()) return toast.error("Find in Files requires DevHelper Desktop (Tauri).");
    if (!query.trim()) return toast.error("Enter a search query.");
    setSearching(true);
    try {
      const res = await invokeNative<GrepHit[]>("workspace_grep", {
        root: rootPath,
        query,
        caseSensitive,
        wholeWord,
        includeExt: includeExt.trim() || null,
        maxResults: 500,
      });
      setHits(res);
      const fileSet = new Set(res.map((r) => r.path));
      setSelectedPaths(fileSet);
      setToolSnapshot("code-search", {
        summary: `Code search "${query}" -> ${res.length} matches in ${fileSet.size} files`,
        payload: res.slice(0, 30).map((h) => `${h.rel_path}:${h.line}  ${h.line_text}`).join("\n"),
      });
      if (res.length === 0) toast.info("No matches found.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setSearching(false);
    }
  };

  const inspectFile = async (path: string) => {
    setPreviewPath(path);
    try {
      const txt = await invokeNative<string>("read_text_file", { path, maxBytes: 200_000 });
      setPreviewContent(txt);
    } catch (e) {
      setPreviewContent(e instanceof Error ? e.message : String(e));
    }
  };

  const executeReplace = async () => {
    setConfirmReplaceOpen(false);
    const paths = Array.from(selectedPaths);
    if (paths.length === 0) return;
    try {
      const res = await invokeNative<ReplaceResult>("workspace_replace", {
        paths,
        find: query,
        replaceWith: replaceText,
        caseSensitive,
        confirmed: true,
      });
      toast.success(`Replaced ${res.replacements} occurrence(s) across ${res.files_modified} file(s).`);
      await runSearch();
      if (previewPath && paths.includes(previewPath)) {
        await inspectFile(previewPath);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const toggleFile = (p: string) => {
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(p)) next.delete(p);
      else next.add(p);
      return next;
    });
  };

  return (
    <ToolShell
      toolId="code-search"
      title="Find & Replace in Files"
      description="Fast cross-file codebase search, extension filters, inline code preview, and bulk replace with confirmation guard."
      requiresNative
      fullBleed
      actions={
        <div className="flex items-center gap-1.5">
          <Badge variant="outline">
            {hits.length} match{hits.length === 1 ? "" : "es"} / {grouped.length} file{grouped.length === 1 ? "" : "s"}
          </Badge>
          <Button
            size="sm"
            variant="outline"
            disabled={hits.length === 0}
            onClick={() => {
              setAiDrawerPromptDraft(
                `Analyze these search matches for "${query}" across ${grouped.length} files and explain how they relate or any refactoring opportunities:\n\n${hits
                  .slice(0, 35)
                  .map((h) => `${h.rel_path}:${h.line}: ${h.line_text}`)
                  .join("\n")}`,
              );
              setContextualAiOpen(true);
            }}
          >
            <Sparkles className="size-3.5 text-fuchsia-400" /> AI Summarize Matches
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              dispatchHandoff({ kind: "open-terminal", cwd: rootPath });
              openTool("terminal");
            }}
            title="Open root in Terminal"
          >
            <TerminalSquare className="size-3.5" />
          </Button>
        </div>
      }
    >
      <div className="flex h-full min-h-0 flex-col">
        {!isTauri() && (
          <div className="p-3 pb-0">
            <NativeNotice what="Cross-file workspace search & replace" />
          </div>
        )}

        {/* Search & Replace Controls */}
        <div className="space-y-2 border-b border-border bg-card/40 p-3">
          <div className="flex flex-wrap gap-2">
            <Input
              value={rootPath}
              onChange={(e) => setRootPath(e.target.value)}
              placeholder="Workspace root folder"
              className="h-8 min-w-[240px] flex-1 font-mono text-xs"
            />
            {isTauri() && (
              <Button
                size="sm"
                variant="outline"
                className="h-8"
                onClick={async () => {
                  const picked = await invokeNative<string | null>("pick_folder", { title: "Select Folder to Search" });
                  if (picked) setRootPath(picked);
                }}
              >
                <FolderOpen className="size-3.5" /> Browse
              </Button>
            )}
            <Input
              value={includeExt}
              onChange={(e) => setIncludeExt(e.target.value)}
              placeholder="Extensions (e.g. ts,tsx,rs,cs)"
              className="h-8 w-52 font-mono text-xs"
              title="Comma-separated extensions (leave empty for all text files)"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void runSearch()}
              placeholder="Find text across workspace…"
              className="h-8 min-w-[200px] flex-1 font-mono text-xs"
            />
            <Input
              value={replaceText}
              onChange={(e) => setReplaceText(e.target.value)}
              placeholder="Replace with…"
              className="h-8 min-w-[180px] flex-1 font-mono text-xs"
            />
            <Button
              size="sm"
              variant={caseSensitive ? "default" : "outline"}
              className="h-8 px-2.5 text-xs font-mono"
              onClick={() => setCaseSensitive((v) => !v)}
              title="Match Case"
            >
              Aa
            </Button>
            <Button
              size="sm"
              variant={wholeWord ? "default" : "outline"}
              className="h-8 px-2.5 text-xs font-mono"
              onClick={() => setWholeWord((v) => !v)}
              title="Match Whole Word"
            >
              \b
            </Button>
            <Button size="sm" className="h-8" disabled={searching || !query.trim()} onClick={() => void runSearch()}>
              <Search className="size-3.5" /> {searching ? "Searching…" : "Search"}
            </Button>
            <Button
              size="sm"
              variant="destructive"
              className="h-8"
              disabled={!query.trim() || selectedPaths.size === 0 || hits.length === 0}
              onClick={() => setConfirmReplaceOpen(true)}
            >
              <Replace className="size-3.5" /> Replace Selected ({selectedPaths.size})
            </Button>
          </div>
        </div>

        {/* Results & File Preview */}
        <div className="grid min-h-0 flex-1 lg:grid-cols-[440px_1fr]">
          <div className="min-h-0 overflow-y-auto border-r border-border p-2 space-y-2">
            {grouped.length === 0 ? (
              <div className="py-12 text-center text-xs text-muted-foreground">
                Enter a search term above to search across your codebase (`node_modules`, `.git`, `target`, `bin`, `obj` are automatically skipped).
              </div>
            ) : (
              grouped.map(([filePath, group]) => {
                const checked = selectedPaths.has(filePath);
                return (
                  <div key={filePath} className="rounded-md border border-border/70 bg-card/50">
                    <div className="flex items-center gap-1.5 border-b border-border/50 px-2 py-1.5 text-xs">
                      <button type="button" onClick={() => toggleFile(filePath)} className="text-muted-foreground hover:text-foreground">
                        {checked ? <CheckSquare className="size-3.5 text-primary" /> : <Square className="size-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => void inspectFile(filePath)}
                        className="min-w-0 flex-1 truncate text-left font-mono font-medium hover:text-primary"
                        title={filePath}
                      >
                        {group.rel}
                      </button>
                      <Badge variant="secondary" className="text-[10px]">
                        {group.items.length}
                      </Badge>
                    </div>
                    <div className="divide-y divide-border/30">
                      {group.items.slice(0, 15).map((h, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => void inspectFile(h.path)}
                          className="flex w-full items-start gap-2 px-2.5 py-1 text-left font-mono text-[11px] hover:bg-secondary/60"
                        >
                          <span className="shrink-0 text-amber-400">:{h.line}</span>
                          <span className="min-w-0 flex-1 truncate text-foreground/85">{h.line_text.trim()}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="flex min-h-0 flex-col bg-zinc-950/80">
            <div className="flex items-center justify-between border-b border-border/60 bg-card/50 px-3 py-1.5 text-xs">
              <div className="flex items-center gap-1.5 truncate font-mono">
                <FileCode2 className="size-3.5 text-primary shrink-0" />
                <span className="truncate">{previewPath ?? "Select a match on the left to inspect file contents"}</span>
              </div>
              {previewPath && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-6 px-2 text-[11px]"
                  onClick={() => {
                    setAiDrawerPromptDraft(`Explain this file (${previewPath}):\n\n${previewContent.slice(0, 8000)}`);
                    setContextualAiOpen(true);
                  }}
                >
                  <Sparkles className="size-3 text-fuchsia-400" /> Explain File
                </Button>
              )}
            </div>
            <div className="min-h-0 flex-1 overflow-auto p-3 font-mono text-[12px]">
              {previewContent ? (
                previewContent.split(/\r?\n/).map((line, i) => {
                  const hit =
                    query.trim() &&
                    (caseSensitive
                      ? line.includes(query)
                      : line.toLowerCase().includes(query.toLowerCase()));
                  return (
                    <div key={i} className={hit ? "bg-amber-500/15 px-1.5 leading-5" : "px-1.5 leading-5 text-foreground/85"}>
                      <span className="mr-3 inline-block w-9 select-none text-right text-[10px] text-zinc-600">{i + 1}</span>
                      {line || " "}
                    </div>
                  );
                })
              ) : (
                <div className="py-12 text-center text-xs text-muted-foreground">File preview appears here.</div>
              )}
            </div>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmReplaceOpen}
        title={`Replace "${query}" across ${selectedPaths.size} file(s)?`}
        description={`Replaces occurrences with "${replaceText}" in ${selectedPaths.size} selected file(s).`}
        confirmLabel="Replace All Selected"
        destructive
        onCancel={() => setConfirmReplaceOpen(false)}
        onConfirm={() => void executeReplace()}
      />
    </ToolShell>
  );
}
