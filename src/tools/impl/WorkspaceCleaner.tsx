import { useMemo, useState } from "react";
import { FolderSearch, FolderOpen, Trash2 } from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { toast } from "@/components/ui/toast";
import { invokeNative, isTauri } from "@/lib/platform";
import { usePlatformStore } from "@/stores/usePlatformStore";

interface ArtifactEntry {
  name: string;
  path: string;
  size_bytes: number;
  kind: string;
  modified_ms: number;
}

interface DiskNode {
  name: string;
  path: string;
  size_bytes: number;
  is_dir: boolean;
  item_count: number;
}

function fmtSize(bytes: number): string {
  if (bytes > 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (bytes > 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

export function WorkspaceCleaner() {
  const { recordAudit, executionMode } = usePlatformStore();

  const [rootPath, setRootPath] = useState("D:\\WORK ZONE");
  const [excludeText, setExcludeText] = useState(".git");
  const [artifacts, setArtifacts] = useState<ArtifactEntry[]>([]);
  const [diskNodes, setDiskNodes] = useState<DiskNode[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [cleanupLogs, setCleanupLogs] = useState<string[]>([]);
  const [scanning, setScanning] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const scan = async () => {
    if (!isTauri()) return toast.error("Workspace Cleaner requires DevHelper Desktop (Tauri).");
    setScanning(true);
    try {
      const [res, tree] = await Promise.all([
        invokeNative<ArtifactEntry[]>("scan_build_artifacts", { root: rootPath }),
        invokeNative<DiskNode[]>("analyze_folder_sizes", { root: rootPath }).catch(() => []),
      ]);
      const exclusions = excludeText.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
      const filtered = res.filter((a) => !exclusions.some((ex) => a.path.toLowerCase().includes(ex)));
      setArtifacts(filtered);
      setDiskNodes(tree);
      setSelected(new Set(filtered.map((f) => f.path)));
      toast.success(`Found ${filtered.length} build artifact directories`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setScanning(false);
    }
  };

  const totalSelectedBytes = useMemo(
    () => artifacts.filter((a) => selected.has(a.path)).reduce((acc, a) => acc + a.size_bytes, 0),
    [artifacts, selected]
  );

  const runDelete = async () => {
    setConfirmOpen(false);
    const paths = [...selected];
    try {
      const removed = await invokeNative<number>("delete_artifact_dirs", { paths, confirmed: true });
      setCleanupLogs((prev) => [
        `[${new Date().toLocaleTimeString()}] Deleted ${removed} artifact folder(s), reclaimed ~${fmtSize(totalSelectedBytes)}`,
        ...prev,
      ]);
      recordAudit({
        actor: "user",
        toolId: "workspace-cleaner",
        action: "delete_build_artifacts",
        detail: `Deleted ${removed} directories (${fmtSize(totalSelectedBytes)})`,
        mode: executionMode,
        status: "completed",
      });
      toast.success(`Deleted ${removed} build artifact folders`);
      await scan();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const togglePath = (p: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(p)) next.delete(p);
      else next.add(p);
      return next;
    });
  };

  return (
    <ToolShell
      toolId="workspace-cleaner"
      title="Build Artifact & Workspace Cleaner"
      description="Scan workspaces for node_modules, bin, obj, target, .venv & __pycache__, calculate disk usage, and remove approved caches"
      requiresNative
      actions={
        <div className="flex items-center gap-2">
          <Badge variant="outline">Reclaimable: {fmtSize(totalSelectedBytes)}</Badge>
          <Button size="sm" variant="destructive" disabled={selected.size === 0} onClick={() => setConfirmOpen(true)}>
            <Trash2 className="mr-1 size-3.5" /> Clean Selected ({selected.size})
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2 rounded-lg border border-border bg-card p-3">
          <Input value={rootPath} onChange={(e) => setRootPath(e.target.value)} placeholder="Workspace root folder path" className="flex-1 font-mono text-xs" />
          {isTauri() && (
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                try {
                  const picked = await invokeNative<string | null>("pick_folder", { title: "Select Workspace Root to Scan" });
                  if (picked) setRootPath(picked);
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : String(e));
                }
              }}
              title="Browse workspace folder"
            >
              <FolderOpen className="mr-1 size-3.5" /> Browse
            </Button>
          )}
          <Input value={excludeText} onChange={(e) => setExcludeText(e.target.value)} placeholder="Exclude patterns (comma separated)" className="w-64 text-xs" />
          <Button size="sm" disabled={scanning} onClick={scan}>
            <FolderSearch className="mr-1 size-3.5" /> {scanning ? "Scanning..." : "Scan Artifacts"}
          </Button>
        </div>

        <div className="rounded-lg border border-border bg-card overflow-hidden">
          {artifacts.length === 0 ? (
            <p className="py-10 text-center text-xs text-muted-foreground">Select a workspace root and click Scan Artifacts.</p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/40">
                <tr>
                  <th className="p-2.5">Keep/Clean</th>
                  <th className="p-2.5">Artifact</th>
                  <th className="p-2.5">Type</th>
                  <th className="p-2.5">Disk Size</th>
                  <th className="p-2.5">Path</th>
                </tr>
              </thead>
              <tbody>
                {artifacts.map((a) => (
                  <tr key={a.path} className="border-b border-border/50 last:border-0">
                    <td className="p-2.5">
                      <input type="checkbox" checked={selected.has(a.path)} onChange={() => togglePath(a.path)} />
                    </td>
                    <td className="p-2.5 font-mono font-medium">{a.name}</td>
                    <td className="p-2.5"><Badge variant="outline">{a.kind}</Badge></td>
                    <td className="p-2.5 font-mono text-amber-400">{fmtSize(a.size_bytes)}</td>
                    <td className="p-2.5 font-mono text-muted-foreground truncate max-w-md">{a.path}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {diskNodes.length > 0 && (
          <div className="rounded-lg border border-border bg-card p-3 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold">Folder Disk Space Breakdown (Top Children)</span>
              <span className="font-mono text-muted-foreground">
                Total shown: {fmtSize(diskNodes.reduce((s, d) => s + d.size_bytes, 0))}
              </span>
            </div>
            <div className="space-y-1.5">
              {diskNodes.slice(0, 12).map((d) => {
                const maxBytes = diskNodes[0]?.size_bytes || 1;
                const pct = Math.max(2, (d.size_bytes / maxBytes) * 100);
                return (
                  <div key={d.path} className="space-y-0.5 text-xs">
                    <div className="flex items-center justify-between font-mono text-[11px]">
                      <span className="truncate">{d.is_dir ? "📁" : "📄"} {d.name}</span>
                      <span className="shrink-0 text-amber-400">{fmtSize(d.size_bytes)}</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                      <div className="h-full bg-primary/80" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {cleanupLogs.length > 0 && (
          <div className="rounded-lg border border-border bg-card p-3 text-xs font-mono space-y-1">
            <div className="font-sans font-semibold">Cleanup Log</div>
            {cleanupLogs.map((l, i) => (
              <div key={i} className="text-muted-foreground">{l}</div>
            ))}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Confirm Build Artifact Deletion"
        description={`Permanently delete ${selected.size} build artifact folder(s) totaling ${fmtSize(totalSelectedBytes)}? Source files outside matched artifact directories are never touched.`}
        confirmLabel="Delete Selected Artifacts"
        destructive
        onCancel={() => setConfirmOpen(false)}
        onConfirm={runDelete}
      />
    </ToolShell>
  );
}
