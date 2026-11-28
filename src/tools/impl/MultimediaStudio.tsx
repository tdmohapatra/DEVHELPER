import { useMemo, useRef, useState } from "react";
import {
  FolderOpen,
  Film,
  Music,
  Image as ImageIcon,
  Star,
  History,
  Search,
  ZoomIn,
  ZoomOut,
  RotateCw,
  ChevronLeft,
  ChevronRight,
  FolderPlus,
  RefreshCw,
} from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { invokeNative, isTauri } from "@/lib/platform";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { useMediaStore } from "@/stores/useMediaStore";

interface MediaItem {
  name: string;
  path: string;
  relPath: string;
  ext: string;
  kind: "video" | "audio" | "image";
  sizeBytes: number;
  modifiedMs: number;
  objectUrl?: string;
}

interface ScanResult {
  root: string;
  folders: string[];
  items: MediaItem[];
  serverPort: number;
  serverToken: string;
}

type KindFilter = "all" | "video" | "audio" | "image";
type SortBy = "name" | "size" | "date" | "kind";

function formatSize(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function classifyBrowserExt(name: string): MediaItem["kind"] | null {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (["mp4", "webm", "mkv", "mov", "avi", "m4v"].includes(ext)) return "video";
  if (["mp3", "wav", "ogg", "flac", "m4a", "aac", "opus"].includes(ext)) return "audio";
  if (["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp"].includes(ext)) return "image";
  return null;
}

export function MultimediaStudio() {
  const store = useMediaStore();

  const [folderPath, setFolderPath] = useState("");
  const [folders, setFolders] = useState<string[]>([]);
  const [activeSubfolder, setActiveSubfolder] = useState<string>("__all__");
  const [items, setItems] = useState<MediaItem[]>([]);
  const [streamAuth, setStreamAuth] = useState<{ port: number; token: string } | null>(null);
  const [selected, setSelected] = useState<MediaItem | null>(null);
  const [loading, setLoading] = useState(false);

  const [search, setSearch] = useState("");
  const [kindFilter, setKindFilter] = useState<KindFilter>("all");
  const [sortBy, setSortBy] = useState<SortBy>("name");
  const [sideMode, setSideMode] = useState<"explorer" | "favorites" | "recent" | "collections">("explorer");
  const [newColName, setNewColName] = useState("");
  const [imgZoom, setImgZoom] = useState(1);
  const [imgRot, setImgRot] = useState(0);

  const webDirRef = useRef<HTMLInputElement>(null);

  const scanFolder = async (path: string) => {
    const clean = path.trim();
    if (!clean) return;
    setLoading(true);
    try {
      const res = await invokeNative<ScanResult>("scan_media_dir", { path: clean, maxDepth: 4 });
      setFolderPath(res.root);
      setFolders(res.folders);
      setItems(res.items);
      setStreamAuth({ port: res.serverPort, token: res.serverToken });
      setActiveSubfolder("__all__");
      store.addRecentFolder(res.root);
      toast.success(`Loaded ${res.items.length} media file(s)`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const pickNativeFolder = async () => {
    if (!isTauri()) {
      webDirRef.current?.click();
      return;
    }
    try {
      const picked = await invokeNative<string | null>("pick_media_folder");
      if (picked) await scanFolder(picked);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const onWebFolderPicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    const mediaItems: MediaItem[] = [];
    const folderSet = new Set<string>();
    for (const f of files) {
      const kind = classifyBrowserExt(f.name);
      if (!kind) continue;
      const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
      const parts = rel.split("/");
      if (parts.length > 2) folderSet.add(parts.slice(1, -1).join("/"));
      mediaItems.push({
        name: f.name,
        path: rel,
        relPath: parts.slice(1).join("/") || f.name,
        ext: f.name.split(".").pop()?.toLowerCase() ?? "",
        kind,
        sizeBytes: f.size,
        modifiedMs: f.lastModified,
        objectUrl: URL.createObjectURL(f),
      });
    }
    setFolderPath(files[0] ? ((files[0] as File & { webkitRelativePath?: string }).webkitRelativePath?.split("/")[0] || "Selected Folder") : "Selected Folder");
    setFolders([...folderSet].sort());
    setItems(mediaItems);
    setActiveSubfolder("__all__");
    toast.success(`Loaded ${mediaItems.length} media file(s) with browser permission`);
    e.target.value = "";
  };

  const mediaUrl = (item: MediaItem): string => {
    if (item.objectUrl) return item.objectUrl;
    if (!streamAuth) return "";
    return `http://127.0.0.1:${streamAuth.port}/stream?token=${encodeURIComponent(streamAuth.token)}&path=${encodeURIComponent(item.path)}`;
  };

  const selectItem = (item: MediaItem) => {
    setSelected(item);
    setImgZoom(1);
    setImgRot(0);
    store.pushRecentFile({ name: item.name, path: item.path, kind: item.kind, sizeBytes: item.sizeBytes });
  };

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items
      .filter((it) => {
        if (kindFilter !== "all" && it.kind !== kindFilter) return false;
        if (activeSubfolder !== "__all__") {
          const norm = it.relPath.replace(/\\/g, "/");
          if (!norm.startsWith(activeSubfolder.replace(/\\/g, "/") + "/")) return false;
        }
        if (q && !it.name.toLowerCase().includes(q) && !it.relPath.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => {
        if (sortBy === "size") return b.sizeBytes - a.sizeBytes;
        if (sortBy === "date") return b.modifiedMs - a.modifiedMs;
        if (sortBy === "kind") return a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name);
        return a.name.localeCompare(b.name);
      });
  }, [items, kindFilter, activeSubfolder, search, sortBy]);

  const stepSelected = (delta: -1 | 1) => {
    if (!selected || filteredItems.length === 0) return;
    const idx = filteredItems.findIndex((i) => i.path === selected.path);
    if (idx < 0) return;
    const next = filteredItems[(idx + delta + filteredItems.length) % filteredItems.length];
    if (next) selectItem(next);
  };

  const isFav = selected ? store.favorites.some((f) => f.path === selected.path) : false;

  return (
    <ToolShell
      toolId="multimedia-studio"
      title="Multimedia Studio"
      description="Browse permitted local media folders with streaming video/audio playback, image preview, search, favorites & collections."
      fullBleed
      actions={
        <div className="flex items-center gap-1.5">
          <input
            ref={webDirRef}
            type="file"
            className="hidden"
            multiple
            // @ts-expect-error webkitdirectory is supported in Chromium/WebView2
            webkitdirectory=""
            onChange={onWebFolderPicked}
          />
          <Button size="sm" onClick={pickNativeFolder} disabled={loading}>
            <FolderOpen className="size-3.5" /> Select Folder
          </Button>
          {folderPath && isTauri() && (
            <Button size="sm" variant="outline" onClick={() => scanFolder(folderPath)} disabled={loading}>
              <RefreshCw className={cn("size-3.5", loading && "animate-spin")} /> Rescan
            </Button>
          )}
        </div>
      }
    >
      <div className="flex h-full min-h-0 overflow-hidden">
        {/* Left Explorer & Organization Panel */}
        <aside className="flex w-80 shrink-0 flex-col border-r border-border bg-card/30">
          <div className="border-b border-border p-2 space-y-2">
            {isTauri() && (
              <div className="flex gap-1">
                <Input
                  className="h-7 text-xs font-mono"
                  value={folderPath}
                  onChange={(e) => setFolderPath(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && scanFolder(folderPath)}
                  placeholder="D:\Media or click Select Folder…"
                />
                <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => scanFolder(folderPath)}>Open</Button>
              </div>
            )}

            <div className="flex gap-0.5 rounded border border-border p-0.5 text-[11px]">
              {(
                [
                  ["explorer", "Files"],
                  ["favorites", "Favs"],
                  ["recent", "Recent"],
                  ["collections", "Albums"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => setSideMode(id)}
                  className={cn("flex-1 rounded px-1.5 py-0.5", sideMode === id ? "bg-primary/15 text-primary font-medium" : "text-muted-foreground")}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {sideMode === "explorer" && (
            <>
              <div className="border-b border-border p-2 space-y-1.5">
                <div className="flex items-center gap-1">
                  <Search className="size-3.5 text-muted-foreground" />
                  <Input className="h-7 text-xs" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search media…" />
                </div>
                <div className="flex items-center gap-1 text-[11px]">
                  {(["all", "video", "audio", "image"] as KindFilter[]).map((k) => (
                    <button
                      key={k}
                      onClick={() => setKindFilter(k)}
                      className={cn("rounded px-1.5 py-0.5 capitalize", kindFilter === k ? "bg-primary/15 text-primary font-medium" : "text-muted-foreground hover:bg-secondary")}
                    >
                      {k}
                    </button>
                  ))}
                  <select className="ml-auto h-6 rounded border border-border bg-transparent px-1 text-[10px]" value={sortBy} onChange={(e) => setSortBy(e.target.value as SortBy)}>
                    <option value="name">Name</option>
                    <option value="size">Size</option>
                    <option value="date">Date</option>
                    <option value="kind">Type</option>
                  </select>
                </div>
                {folders.length > 0 && (
                  <select className="h-7 w-full rounded border border-border bg-transparent px-1.5 text-xs" value={activeSubfolder} onChange={(e) => setActiveSubfolder(e.target.value)}>
                    <option value="__all__">All folders ({items.length})</option>
                    {folders.map((f) => <option key={f} value={f}>{f}</option>)}
                  </select>
                )}
              </div>

              <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
                {filteredItems.map((it) => {
                  const Icon = it.kind === "video" ? Film : it.kind === "audio" ? Music : ImageIcon;
                  return (
                    <button
                      key={it.path}
                      onClick={() => selectItem(it)}
                      className={cn(
                        "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs",
                        selected?.path === it.path ? "bg-primary/15 text-foreground font-medium" : "hover:bg-secondary text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <Icon className="size-3.5 shrink-0 text-amber-500" />
                      <span className="min-w-0 flex-1 truncate">{it.name}</span>
                      <span className="shrink-0 text-[10px] opacity-70">{formatSize(it.sizeBytes)}</span>
                    </button>
                  );
                })}
                {filteredItems.length === 0 && (
                  <div className="p-3 text-xs text-muted-foreground space-y-2">
                    <p>Select a folder to browse videos, audio, and images.</p>
                    {store.recentFolders.length > 0 && isTauri() && (
                      <div className="space-y-1">
                        <div className="font-semibold text-foreground">Recent Folders</div>
                        {store.recentFolders.map((rf) => (
                          <button key={rf} onClick={() => scanFolder(rf)} className="block w-full truncate rounded border border-border px-2 py-1 text-left font-mono text-[11px] hover:bg-secondary">
                            {rf}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          )}

          {sideMode === "favorites" && (
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {store.favorites.map((f) => (
                <button
                  key={f.path}
                  onClick={() => selectItem({ ...f, relPath: f.name, ext: f.name.split(".").pop() ?? "", modifiedMs: f.at })}
                  className="flex w-full items-center gap-2 rounded border border-border/60 px-2 py-1.5 text-left text-xs hover:bg-secondary"
                >
                  <Star className="size-3.5 fill-warning text-warning shrink-0" />
                  <span className="min-w-0 flex-1 truncate">{f.name}</span>
                  <Badge variant="outline" className="text-[10px]">{f.kind}</Badge>
                </button>
              ))}
              {store.favorites.length === 0 && <p className="p-2 text-xs text-muted-foreground">Star a media item to pin it here.</p>}
            </div>
          )}

          {sideMode === "recent" && (
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {store.recentFiles.map((f) => (
                <button
                  key={f.path}
                  onClick={() => selectItem({ ...f, relPath: f.name, ext: f.name.split(".").pop() ?? "", modifiedMs: f.at })}
                  className="flex w-full items-center gap-2 rounded border border-border/60 px-2 py-1.5 text-left text-xs hover:bg-secondary"
                >
                  <History className="size-3.5 text-muted-foreground shrink-0" />
                  <span className="min-w-0 flex-1 truncate">{f.name}</span>
                  <span className="text-[10px] text-muted-foreground">{formatSize(f.sizeBytes)}</span>
                </button>
              ))}
              {store.recentFiles.length === 0 && <p className="p-2 text-xs text-muted-foreground">Opened files appear here.</p>}
            </div>
          )}

          {sideMode === "collections" && (
            <div className="flex-1 overflow-y-auto p-2 space-y-2 text-xs">
              <div className="flex gap-1">
                <Input className="h-7 text-xs" value={newColName} onChange={(e) => setNewColName(e.target.value)} placeholder="New collection…" />
                <Button size="sm" variant="outline" className="h-7 px-2" onClick={() => {
                  if (selected && newColName.trim()) {
                    store.addToCollection(newColName, selected.path);
                    setNewColName("");
                  }
                }}>
                  <FolderPlus className="size-3.5" />
                </Button>
              </div>
              {Object.entries(store.collections).map(([col, paths]) => (
                <div key={col} className="rounded border border-border p-2 space-y-1">
                  <div className="flex items-center justify-between font-semibold">
                    <span>{col} ({paths.length})</span>
                    {selected && (
                      <Button size="sm" variant="ghost" className="h-5 px-1.5 text-[10px]" onClick={() => store.addToCollection(col, selected.path)}>
                        + Add current
                      </Button>
                    )}
                  </div>
                  {paths.map((p) => (
                    <div key={p} className="flex items-center gap-1 text-[11px] text-muted-foreground">
                      <span className="truncate flex-1">{p.split(/[\\/]/).pop()}</span>
                      <button onClick={() => store.removeFromCollection(col, p)} className="hover:text-destructive">×</button>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </aside>

        {/* Main Player / Viewer Workspace */}
        <div className="flex min-w-0 flex-1 flex-col bg-background">
          {!selected ? (
            <div className="grid h-full place-items-center p-6 text-center text-sm text-muted-foreground">
              <div>
                <Film className="mx-auto mb-2 size-8 opacity-40" />
                <p>Select a folder and pick a video, audio track, or image to play/preview.</p>
                <p className="mt-1 text-xs">Only user-selected folders are accessed — desktop streaming uses a token-protected localhost Range server.</p>
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2 text-xs">
                <Button size="icon" variant="ghost" className="size-7" onClick={() => stepSelected(-1)} title="Previous"><ChevronLeft className="size-4" /></Button>
                <Button size="icon" variant="ghost" className="size-7" onClick={() => stepSelected(1)} title="Next"><ChevronRight className="size-4" /></Button>
                <span className="font-semibold truncate max-w-md">{selected.name}</span>
                <Badge variant="secondary">{selected.ext.toUpperCase()}</Badge>
                <span className="text-muted-foreground">{formatSize(selected.sizeBytes)}</span>
                {selected.modifiedMs > 0 && (
                  <span className="text-muted-foreground hidden md:inline">· {new Date(selected.modifiedMs).toLocaleString()}</span>
                )}
                <div className="ml-auto flex items-center gap-1">
                  {selected.kind === "image" && (
                    <>
                      <Button size="icon" variant="ghost" className="size-7" onClick={() => setImgZoom((z) => Math.max(0.25, z - 0.25))} title="Zoom out"><ZoomOut className="size-3.5" /></Button>
                      <Button size="icon" variant="ghost" className="size-7" onClick={() => setImgZoom((z) => Math.min(4, z + 0.25))} title="Zoom in"><ZoomIn className="size-3.5" /></Button>
                      <Button size="icon" variant="ghost" className="size-7" onClick={() => setImgRot((r) => (r + 90) % 360)} title="Rotate"><RotateCw className="size-3.5" /></Button>
                    </>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => store.toggleFavorite({ name: selected.name, path: selected.path, kind: selected.kind, sizeBytes: selected.sizeBytes })}
                  >
                    <Star className={cn("size-3.5", isFav && "fill-warning text-warning")} />
                  </Button>
                </div>
              </div>

              <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-black/20 p-4">
                {selected.kind === "video" && (
                  <video key={selected.path} src={mediaUrl(selected)} controls autoPlay className="max-h-full max-w-full rounded-lg shadow-lg" />
                )}
                {selected.kind === "audio" && (
                  <div className="w-full max-w-lg rounded-xl border border-border bg-card p-6 text-center space-y-4 shadow-premium">
                    <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-primary/15 text-primary">
                      <Music className="size-8" />
                    </div>
                    <div className="font-semibold truncate">{selected.name}</div>
                    <audio key={selected.path} src={mediaUrl(selected)} controls autoPlay className="w-full" />
                  </div>
                )}
                {selected.kind === "image" && (
                  <img
                    src={mediaUrl(selected)}
                    alt={selected.name}
                    style={{ transform: `scale(${imgZoom}) rotate(${imgRot}deg)` }}
                    className="max-h-full max-w-full rounded object-contain transition-transform"
                  />
                )}
              </div>

              <div className="border-t border-border bg-card/40 px-4 py-1.5 text-[11px] text-muted-foreground flex items-center gap-3">
                <span className="truncate font-mono">{selected.path}</span>
              </div>
            </>
          )}
        </div>
      </div>
    </ToolShell>
  );
}
