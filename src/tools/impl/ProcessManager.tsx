import { useEffect, useState } from "react";
import { RefreshCw, Skull, Search, Cpu, HardDrive, Activity } from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { NativeNotice } from "@/components/NativeNotice";
import { invokeNative, isTauri } from "@/lib/platform";
import { toast } from "@/components/ui/toast";

interface Proc { pid: number; name: string; cpu: number; memory_mb: number; exe?: string; }
interface SystemMetrics {
  cpu_usage_pct: number;
  cpu_cores: number;
  total_mem_bytes: number;
  used_mem_bytes: number;
  net_rx_bytes: number;
  net_tx_bytes: number;
  uptime_secs: number;
  os_name: string;
  disks: { name: string; mount_point: string; total_bytes: number; available_bytes: number }[];
}

function fmtGb(bytes: number): string {
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

export function ProcessManager() {
  const [filter, setFilter] = useState("");
  const [procs, setProcs] = useState<Proc[]>([]);
  const [metrics, setMetrics] = useState<SystemMetrics | null>(null);
  const [confirmPid, setConfirmPid] = useState<number | null>(null);

  const refresh = async () => {
    if (!isTauri()) return;
    try {
      const [list, sys] = await Promise.all([
        invokeNative<Proc[]>("list_processes", { filter: filter || null }),
        invokeNative<SystemMetrics>("live_system_metrics").catch(() => null),
      ]);
      setProcs(list);
      if (sys) setMetrics(sys);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => {
      if (isTauri()) {
        invokeNative<SystemMetrics>("live_system_metrics").then(setMetrics).catch(() => {});
      }
    }, 3000);
    return () => clearInterval(timer);
  }, []);

  const kill = async (pid: number) => {
    if (confirmPid !== pid) return setConfirmPid(pid);
    try {
      await invokeNative("kill_pid", { pid });
      toast.success(`Killed PID ${pid}`);
      setConfirmPid(null);
      refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <ToolShell toolId="process-manager" title="Process Manager" description="Search, inspect and kill running processes (top 300 by memory)." requiresNative
      actions={<Button size="sm" variant="outline" onClick={refresh} disabled={!isTauri()}><RefreshCw /> Refresh</Button>}>
      {!isTauri() && <NativeNotice what="The process manager" />}
      {metrics && (
        <div className="mb-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-border bg-card p-2.5 text-xs space-y-1">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="flex items-center gap-1"><Cpu className="size-3.5 text-sky-400" /> CPU ({metrics.cpu_cores} cores)</span>
              <span className="font-mono font-semibold text-foreground">{metrics.cpu_usage_pct.toFixed(1)}%</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
              <div className="h-full bg-sky-400 transition-all" style={{ width: `${Math.min(100, metrics.cpu_usage_pct)}%` }} />
            </div>
          </div>
          <div className="rounded-lg border border-border bg-card p-2.5 text-xs space-y-1">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="flex items-center gap-1"><Activity className="size-3.5 text-emerald-400" /> Memory</span>
              <span className="font-mono font-semibold text-foreground">{fmtGb(metrics.used_mem_bytes)} / {fmtGb(metrics.total_mem_bytes)}</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
              <div
                className="h-full bg-emerald-400 transition-all"
                style={{ width: `${metrics.total_mem_bytes ? (metrics.used_mem_bytes / metrics.total_mem_bytes) * 100 : 0}%` }}
              />
            </div>
          </div>
          <div className="rounded-lg border border-border bg-card p-2.5 text-xs space-y-1">
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="flex items-center gap-1"><HardDrive className="size-3.5 text-amber-400" /> Primary Disk</span>
              <span className="font-mono font-semibold text-foreground">
                {metrics.disks[0] ? `${fmtGb(metrics.disks[0].available_bytes)} free` : "—"}
              </span>
            </div>
            <div className="truncate text-[10px] text-muted-foreground">{metrics.os_name}</div>
          </div>
          <div className="rounded-lg border border-border bg-card p-2.5 text-xs space-y-1">
            <div className="flex items-center justify-between text-muted-foreground">
              <span>Network I/O</span>
              <Badge variant="outline" className="text-[10px]">uptime {Math.floor(metrics.uptime_secs / 3600)}h</Badge>
            </div>
            <div className="font-mono text-[11px]">
              ↓ {(metrics.net_rx_bytes / (1024 * 1024)).toFixed(0)} MB · ↑ {(metrics.net_tx_bytes / (1024 * 1024)).toFixed(0)} MB
            </div>
          </div>
        </div>
      )}
      <div className="mb-3 flex items-center gap-2">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-2 top-2.5 size-4 text-muted-foreground" />
          <Input className="pl-8" placeholder="Filter by name…" value={filter} onChange={(e) => setFilter(e.target.value)} onKeyDown={(e) => e.key === "Enter" && refresh()} disabled={!isTauri()} />
        </div>
        <Button size="sm" onClick={refresh} disabled={!isTauri()}>Search</Button>
      </div>
      <div className="overflow-auto rounded-md border border-border">
        <table className="w-full text-sm">
          <thead className="border-b border-border text-left text-xs text-muted-foreground">
            <tr><th className="px-3 py-2">PID</th><th className="px-3 py-2">Name</th><th className="px-3 py-2">Mem (MB)</th><th className="px-3 py-2">CPU %</th><th className="px-3 py-2">Path</th><th className="px-3 py-2"></th></tr>
          </thead>
          <tbody className="divide-y divide-border">
            {procs.map((p) => (
              <tr key={p.pid}>
                <td className="px-3 py-1.5 font-mono text-xs">{p.pid}</td>
                <td className="px-3 py-1.5">{p.name}</td>
                <td className="px-3 py-1.5 font-mono text-xs">{p.memory_mb}</td>
                <td className="px-3 py-1.5 font-mono text-xs">{p.cpu.toFixed(1)}</td>
                <td className="px-3 py-1.5 max-w-xs truncate font-mono text-[11px] text-muted-foreground" title={p.exe}>{p.exe ?? "—"}</td>
                <td className="px-3 py-1.5">
                  <Button size="sm" variant={confirmPid === p.pid ? "destructive" : "ghost"} onClick={() => kill(p.pid)}>
                    <Skull className="size-3.5" /> {confirmPid === p.pid ? "Confirm" : ""}
                  </Button>
                </td>
              </tr>
            ))}
            {procs.length === 0 && <tr><td colSpan={6} className="px-3 py-4 text-center text-muted-foreground">{isTauri() ? "No processes." : "—"}</td></tr>}
          </tbody>
        </table>
      </div>
    </ToolShell>
  );
}
