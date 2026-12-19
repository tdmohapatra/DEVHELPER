import { useEffect, useMemo, useRef, useState } from "react";
import {
  FolderOpen,
  FileText,
  Search,
  Radio,
  ChevronLeft,
  ChevronRight,
  ArrowDownToLine,
  Sparkles,
  RefreshCw,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { AddToDebug } from "@/components/AddToDebug";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { invokeNative, isTauri } from "@/lib/platform";
import { usePlatformStore } from "@/stores/usePlatformStore";
import { toast } from "@/components/ui/toast";

const PAGE_SIZE = 300;
const LEVELS = ["ERROR", "WARN", "INFO", "DEBUG"] as const;
type Level = (typeof LEVELS)[number];

interface LogFileItem {
  name: string;
  path: string;
  relPath: string;
  sizeBytes: number;
  modifiedMs: number;
  /** Present in browser multi-file mode */
  browserContent?: string;
}

function levelOf(line: string): Level | null {
  const u = line.toUpperCase();
  if (u.includes("ERROR") || u.includes("FATAL") || u.includes("EXCEPTION")) return "ERROR";
  if (u.includes("WARN")) return "WARN";
  if (u.includes("DEBUG") || u.includes("TRACE")) return "DEBUG";
  if (u.includes("INFO")) return "INFO";
  return null;
}

const LEVEL_COLOR: Record<Level, string> = {
  ERROR: "text-destructive",
  WARN: "text-warning",
  INFO: "text-foreground",
  DEBUG: "text-muted-foreground",
};

function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export function LogViewer() {
  const [content, setContent] = useState("");
  const [path, setPath] = useState("");
  const [folderPath, setFolderPath] = useState("");
  const [folderFiles, setFolderFiles] = useState<LogFileItem[]>([]);
  const [fileFilter, setFileFilter] = useState("");
  const [folderOpen, setFolderOpen] = useState(true);
  const [scanningFolder, setScanningFolder] = useState(false);

  const [search, setSearch] = useState("");
  const [liveTail, setLiveTail] = useState(false);
  const [alertPattern, setAlertPattern] = useState("OutOfMemory|FATAL|502|Exception");
  const [alertEnabled, setAlertEnabled] = useState(false);
  const [lastAlertHash, setLastAlertHash] = useState("");
  const [page, setPage] = useState(0);
  const [active, setActive] = useState<Record<Level, boolean>>({ ERROR: true, WARN: true, INFO: true, DEBUG: true });
  const fileRef = useRef<HTMLInputElement>(null);
  const folderBrowserRef = useRef<HTMLInputElement>(null);

  const setToolSnapshot = usePlatformStore((s) => s.setToolSnapshot);
  const setContextualAiOpen = usePlatformStore((s) => s.setContextualAiOpen);
  const setAiDrawerPromptDraft = usePlatformStore((s) => s.setAiDrawerPromptDraft);
  const consumeHandoff = usePlatformStore((s) => s.consumeHandoff);
  const activeProfile = usePlatformStore((s) => s.activeProfile);

  const loadNativeFile = async (filePath: string) => {
    if (!filePath.trim()) return toast.error("Enter a file path");
    try {
      const text = await invokeNative<string>("read_text_file", { path: filePath.trim(), maxBytes: 2_000_000 });
      setPath(filePath.trim());
      setContent(text);
      setPage(0);
    } catch (e) {
      toast.error((e as Error).message);
      setLiveTail(false);
    }
  };

  const scanNativeFolder = async (dir: string) => {
    if (!dir.trim()) return toast.error("Enter a folder path");
    setScanningFolder(true);
    try {
      const list = await invokeNative<LogFileItem[]>("list_log_files", { dir: dir.trim(), recursive: true });
      setFolderPath(dir.trim());
      setFolderFiles(list);
      setFolderOpen(true);
      if (list.length > 0 && !path) {
        await loadNativeFile(list[0].path);
      }
      toast.success(`Found ${list.length} log file${list.length === 1 ? "" : "s"}`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setScanningFolder(false);
    }
  };

  const browseSingleFile = async () => {
    if (!isTauri()) return fileRef.current?.click();
    try {
      const picked = await invokeNative<string | null>("pick_file", {
        title: "Open Log File",
        filter: "Log & Text Files (*.log;*.txt;*.out;*.err;*.json;*.ndjson)|*.log;*.txt;*.out;*.err;*.json;*.ndjson|All Files (*.*)|*.*",
      });
      if (picked) {
        await loadNativeFile(picked);
        const parent = picked.split(/[\\/]/).slice(0, -1).join(picked.includes("\\") ? "\\" : "/");
        if (parent && !folderPath) setFolderPath(parent);
      }
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const browseLogFolder = async () => {
    if (!isTauri()) return folderBrowserRef.current?.click();
    try {
      const picked = await invokeNative<string | null>("pick_folder", { title: "Select Logs Folder" });
      if (picked) await scanNativeFolder(picked);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  // Honour handoff from File Explorer (single file or directory)
  useEffect(() => {
    const h = consumeHandoff("open-log");
    if (h && h.kind === "open-log") {
      if (h.isDir && isTauri()) {
        void scanNativeFolder(h.path);
      } else if (isTauri()) {
        void loadNativeFile(h.path);
      }
    } else if (activeProfile?.path && !folderPath && isTauri()) {
      setFolderPath(activeProfile.path);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!liveTail || !isTauri() || !path.trim()) return;
    const timer = setInterval(() => {
      void invokeNative<string>("read_text_file", { path: path.trim(), maxBytes: 2_000_000 })
        .then((next) => setContent(next))
        .catch(() => setLiveTail(false));
    }, 2000);
    return () => clearInterval(timer);
  }, [liveTail, path]);

  const onBrowserFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const arr = Array.from(files).filter((f) => f.size < 5_000_000);
    if (arr.length === 1 && !arr[0].webkitRelativePath) {
      const text = await arr[0].text();
      setPath(arr[0].name);
      setContent(text);
      setPage(0);
      return;
    }
    const items: LogFileItem[] = await Promise.all(
      arr.slice(0, 100).map(async (f) => ({
        name: f.name,
        path: f.webkitRelativePath || f.name,
        relPath: f.webkitRelativePath || f.name,
        sizeBytes: f.size,
        modifiedMs: f.lastModified,
        browserContent: await f.text(),
      })),
    );
    items.sort((a, b) => b.modifiedMs - a.modifiedMs);
    setFolderFiles(items);
    setFolderOpen(true);
    if (items.length > 0) {
      setPath(items[0].path);
      setContent(items[0].browserContent ?? "");
      setPage(0);
    }
    toast.success(`Loaded ${items.length} file${items.length === 1 ? "" : "s"}`);
  };

  const selectFolderFile = (item: LogFileItem) => {
    if (item.browserContent !== undefined) {
      setPath(item.path);
      setContent(item.browserContent);
      setPage(0);
    } else {
      void loadNativeFile(item.path);
    }
  };

  const visibleFolderFiles = useMemo(() => {
    const q = fileFilter.trim().toLowerCase();
    if (!q) return folderFiles;
    return folderFiles.filter((f) => f.name.toLowerCase().includes(q) || f.relPath.toLowerCase().includes(q));
  }, [folderFiles, fileFilter]);

  const lines = useMemo(() => content.split(/\r?\n/), [content]);
  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return lines
      .map((text, i) => ({ text, i, level: levelOf(text) }))
      .filter((l) => (l.level ? active[l.level] : true))
      .filter((l) => !q || l.text.toLowerCase().includes(q));
  }, [lines, active, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const clampedPage = Math.min(page, totalPages - 1);
  const visible = useMemo(
    () => filtered.slice(clampedPage * PAGE_SIZE, (clampedPage + 1) * PAGE_SIZE),
    [filtered, clampedPage],
  );

  const counts = useMemo(() => {
    const c: Record<Level, number> = { ERROR: 0, WARN: 0, INFO: 0, DEBUG: 0 };
    lines.forEach((l) => { const lv = levelOf(l); if (lv) c[lv]++; });
    return c;
  }, [lines]);

  useEffect(() => {
    if (!alertEnabled || !alertPattern.trim() || !content) return;
    try {
      const re = new RegExp(alertPattern.trim(), "i");
      const matched = lines.filter((l) => re.test(l));
      if (matched.length > 0) {
        const sig = `${matched.length}:${matched[matched.length - 1]}`;
        if (sig !== lastAlertHash) {
          setLastAlertHash(sig);
          toast.error(`Log Watch Alert (${matched.length} match): ${matched[matched.length - 1].slice(0, 90)}`);
        }
      }
    } catch {
      // ignore invalid regex while typing
    }
  }, [alertEnabled, alertPattern, content, lines, lastAlertHash]);

  useEffect(() => {
    const sampleErrors = filtered.filter((l) => l.level === "ERROR").slice(-10).map((l) => l.text).join("\n");
    setToolSnapshot("log-viewer", {
      summary: content ? `Log ${path || ""} (${lines.length} lines, ${counts.ERROR} errors, ${counts.WARN} warnings)` : "Log Viewer (empty)",
      error: sampleErrors || undefined,
      payload: sampleErrors || visible.slice(-20).map((l) => l.text).join("\n"),
    });
  }, [content, path, lines.length, counts.ERROR, counts.WARN, filtered, visible, setToolSnapshot]);

  return (
    <ToolShell
      toolId="log-viewer"
      title="Log Viewer & Folder Explorer"
      description="View all log files in a folder, live-tail files, filter levels, and diagnose errors."
      fullBleed
      actions={
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant="ghost" onClick={() => setFolderOpen((v) => !v)} title="Toggle folder file list">
            {folderOpen ? <PanelLeftClose className="size-4" /> : <PanelLeftOpen className="size-4" />}
            <span className="hidden sm:inline">Files ({folderFiles.length})</span>
          </Button>
          {content && (
            <AddToDebug
              label="Debug Errors"
              variant="ghost"
              makeEvent={() => {
                const errLines = filtered.filter((l) => l.level === "ERROR" || l.level === "WARN").slice(-25).map((l) => l.text);
                return {
                  source: "log",
                  status: counts.ERROR > 0 ? "error" : "info",
                  title: `${path ? path.split(/[\\/]/).pop() : "Log"} (${counts.ERROR} errors)`,
                  payload: (errLines.length > 0 ? errLines : visible.slice(0, 25).map((l) => l.text)).join("\n"),
                  error: counts.ERROR > 0 ? errLines.slice(0, 5).join("\n") : undefined,
                };
              }}
            />
          )}
          {counts.ERROR > 0 && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setAiDrawerPromptDraft("Analyze the latest ERROR lines in this log, identify the root cause, and suggest a fix.");
                setContextualAiOpen(true);
              }}
            >
              <Sparkles className="size-3.5 text-fuchsia-400" /> Explain Errors
            </Button>
          )}
          <div className="hidden items-center gap-1 md:flex">
            <Input
              value={alertPattern}
              onChange={(e) => setAlertPattern(e.target.value)}
              placeholder="Alert regex…"
              className="h-7 w-36 font-mono text-[11px]"
              title="Regex pattern for Live Log Alert Watcher"
            />
            <Button
              size="sm"
              variant={alertEnabled ? "destructive" : "outline"}
              className="h-7 text-[11px]"
              onClick={() => setAlertEnabled((v) => !v)}
            >
              {alertEnabled ? "Alert ON" : "Watch Alert"}
            </Button>
          </div>
        </div>
      }
    >
      <div className="flex h-full min-h-0 overflow-hidden">
        {folderOpen && (
          <aside className="flex w-72 shrink-0 flex-col border-r border-border bg-card/30">
            <div className="border-b border-border p-2.5 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span>Logs Folder</span>
                <div className="flex gap-1">
                  <Button size="sm" variant="outline" className="h-6 px-2 text-[11px]" onClick={() => void browseLogFolder()}>
                    <FolderOpen className="size-3" /> Folder
                  </Button>
                  <Button size="sm" variant="ghost" className="h-6 px-2 text-[11px]" onClick={() => void browseSingleFile()}>
                    <FileText className="size-3" /> File
                  </Button>
                </div>
              </div>
              {isTauri() && (
                <div className="flex gap-1">
                  <Input
                    className="h-7 flex-1 font-mono text-[11px]"
                    placeholder="C:\logs"
                    value={folderPath}
                    onChange={(e) => setFolderPath(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && void scanNativeFolder(folderPath)}
                  />
                  <Button
                    size="icon"
                    variant="outline"
                    className="size-7 shrink-0"
                    disabled={scanningFolder || !folderPath.trim()}
                    onClick={() => void scanNativeFolder(folderPath)}
                    title="Scan folder for log files"
                  >
                    <RefreshCw className={cn("size-3.5", scanningFolder && "animate-spin")} />
                  </Button>
                </div>
              )}
              <Input
                className="h-7 text-xs"
                placeholder="Filter files…"
                value={fileFilter}
                onChange={(e) => setFileFilter(e.target.value)}
              />
            </div>

            <div className="flex-1 overflow-y-auto p-1.5 space-y-1">
              {visibleFolderFiles.map((f) => {
                const activeFile = f.path === path;
                return (
                  <button
                    key={f.path}
                    type="button"
                    onClick={() => selectFolderFile(f)}
                    className={cn(
                      "flex w-full flex-col gap-0.5 rounded-md border px-2 py-1.5 text-left text-xs transition-colors",
                      activeFile ? "border-primary/50 bg-primary/15 text-foreground" : "border-transparent hover:bg-secondary/60 text-muted-foreground hover:text-foreground",
                    )}
                    title={f.path}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <FileText className="size-3.5 shrink-0 text-primary" />
                      <span className="truncate font-medium">{f.relPath || f.name}</span>
                    </div>
                    <div className="flex items-center justify-between text-[10px] opacity-75">
                      <span>{fmtBytes(f.sizeBytes)}</span>
                      <span>{f.modifiedMs ? new Date(f.modifiedMs).toLocaleString() : ""}</span>
                    </div>
                  </button>
                );
              })}
              {visibleFolderFiles.length === 0 && (
                <p className="p-3 text-center text-xs text-muted-foreground">
                  Pick a folder to list all `.log`, `.txt`, `.json`, and `.ndjson` files together.
                </p>
              )}
            </div>
          </aside>
        )}

        <div className="flex min-w-0 flex-1 flex-col p-3 gap-2">
          <input ref={fileRef} type="file" multiple accept=".log,.txt,.out,.err,.json,.ndjson,text/*" className="hidden" onChange={(e) => void onBrowserFiles(e.target.files)} />
          <input
            ref={folderBrowserRef}
            type="file"
            multiple
            // @ts-expect-error webkitdirectory is standard in Chromium/WebView2
            webkitdirectory=""
            className="hidden"
            onChange={(e) => void onBrowserFiles(e.target.files)}
          />

          <div className="flex flex-wrap items-center gap-2">
            {isTauri() ? (
              <>
                <Input className="max-w-sm font-mono text-xs h-8" placeholder="C:\logs\app.log" value={path} onChange={(e) => setPath(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void loadNativeFile(path)} />
                <Button size="sm" onClick={() => void loadNativeFile(path)}>Open</Button>
                <Button size="sm" variant="outline" onClick={() => void browseSingleFile()} title="Browse file">
                  <FolderOpen className="size-3.5" />
                </Button>
                <Button
                  size="sm"
                  variant={liveTail ? "default" : "outline"}
                  disabled={!path.trim()}
                  onClick={() => {
                    const next = !liveTail;
                    setLiveTail(next);
                    if (next) setPage(totalPages - 1);
                  }}
                >
                  <Radio className={cn("size-3.5", liveTail && "animate-pulse")} /> {liveTail ? "Tail On (2s)" : "Live Tail"}
                </Button>
              </>
            ) : (
              <>
                <Button size="sm" onClick={() => folderBrowserRef.current?.click()}><FolderOpen /> Open Folder</Button>
                <Button size="sm" variant="outline" onClick={() => fileRef.current?.click()}><FileText /> Open Files…</Button>
                {path && <Badge variant="outline" className="font-mono text-xs">{path}</Badge>}
              </>
            )}

            <div className="relative">
              <Search className="absolute left-2 top-2 size-3.5 text-muted-foreground" />
              <Input className="h-8 w-48 pl-7 text-xs" placeholder="Search lines…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(0); }} />
            </div>
            <div className="ml-auto flex gap-1">
              {LEVELS.map((lv) => (
                <button
                  key={lv}
                  onClick={() => { setActive((a) => ({ ...a, [lv]: !a[lv] })); setPage(0); }}
                  className={cn("rounded-md border px-2 py-1 text-xs", active[lv] ? "border-primary bg-primary/10" : "border-border opacity-50", LEVEL_COLOR[lv])}
                >
                  {lv} {counts[lv]}
                </button>
              ))}
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-auto rounded-md border border-border bg-muted/20">
            {content ? (
              <table className="w-full font-mono text-[12px]">
                <tbody>
                  {visible.map((l) => (
                    <tr key={l.i} className="align-top hover:bg-secondary/40">
                      <td className="w-12 select-none px-2 py-0.5 text-right text-muted-foreground">{l.i + 1}</td>
                      <td className={cn("whitespace-pre-wrap px-2 py-0.5", l.level && LEVEL_COLOR[l.level])}>{l.text || " "}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="flex h-full items-center justify-center p-6 text-sm text-muted-foreground">
                Open a log file or select a folder on the left to inspect all logs together.
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>
              Showing {filtered.length === 0 ? 0 : clampedPage * PAGE_SIZE + 1}–{Math.min((clampedPage + 1) * PAGE_SIZE, filtered.length)} of {filtered.length} matched ({lines.length} total lines)
            </span>
            {totalPages > 1 && (
              <div className="flex items-center gap-1">
                <Button size="sm" variant="outline" className="h-6 px-2 text-xs" disabled={clampedPage === 0} onClick={() => setPage(clampedPage - 1)}>
                  <ChevronLeft className="size-3.5" /> Prev
                </Button>
                <span>Page {clampedPage + 1}/{totalPages}</span>
                <Button size="sm" variant="outline" className="h-6 px-2 text-xs" disabled={clampedPage >= totalPages - 1} onClick={() => setPage(clampedPage + 1)}>
                  Next <ChevronRight className="size-3.5" />
                </Button>
                <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" disabled={clampedPage >= totalPages - 1} onClick={() => setPage(totalPages - 1)} title="Jump to end">
                  <ArrowDownToLine className="size-3.5" /> End
                </Button>
              </div>
            )}
          </div>
        </div>
      </div>
    </ToolShell>
  );
}
