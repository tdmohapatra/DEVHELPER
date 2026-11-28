import { useEffect, useState } from "react";
import { Play, Plus, RefreshCw, RotateCw, ServerCog, ShieldAlert, Square, Trash2 } from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { toast } from "@/components/ui/toast";
import { invokeNative, isTauri } from "@/lib/platform";
import { parseHostsText, serializeHostsText, type ParsedHostRow } from "@/tools/lib/winServicesHosts";

interface WinServiceInfo {
  name: string;
  display_name: string;
  status: string;
  start_type: string;
}

export function WinServicesHosts() {
  const [tab, setTab] = useState<"services" | "hosts">("services");
  const [services, setServices] = useState<WinServiceInfo[]>([]);
  const [filter, setFilter] = useState("");
  const [hostRows, setHostRows] = useState<ParsedHostRow[]>([]);
  const [newIp, setNewIp] = useState("127.0.0.1");
  const [newHost, setNewHost] = useState("api.local.dev");
  const [dnsTarget, setDnsTarget] = useState("localhost");
  const [dnsResult, setDnsResult] = useState("");

  const [pendingAction, setPendingAction] = useState<
    | { kind: "service"; name: string; action: "start" | "stop" | "restart" }
    | { kind: "hosts" }
    | null
  >(null);

  const loadServices = async () => {
    if (!isTauri()) return;
    try {
      setServices(await invokeNative<WinServiceInfo[]>("list_windows_services"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const loadHosts = async () => {
    if (!isTauri()) return;
    try {
      const raw = await invokeNative<string>("read_hosts_file");
      setHostRows(parseHostsText(raw));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  useEffect(() => {
    void loadServices();
    void loadHosts();
  }, []);

  const executeConfirmed = async () => {
    const act = pendingAction;
    setPendingAction(null);
    if (!act) return;
    try {
      if (act.kind === "service") {
        const msg = await invokeNative<string>("control_windows_service", {
          name: act.name,
          action: act.action,
          confirmed: true,
        });
        toast.success(msg);
        await loadServices();
      } else {
        const msg = await invokeNative<string>("write_hosts_file", {
          content: serializeHostsText(hostRows),
          confirmed: true,
        });
        toast.success(msg);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const testDns = async () => {
    if (!isTauri()) return;
    try {
      const res = await invokeNative("dns_lookup", { host: dnsTarget });
      setDnsResult(JSON.stringify(res));
    } catch (e) {
      setDnsResult(e instanceof Error ? e.message : String(e));
    }
  };

  const filteredServices = services.filter((s) =>
    `${s.name} ${s.display_name}`.toLowerCase().includes(filter.trim().toLowerCase())
  );

  return (
    <ToolShell
      toolId="win-services-hosts"
      title="Windows Services & Hosts File Inspector"
      description="Inspect & control Windows Services, manage hosts file domain mappings safely, and test local DNS resolution"
      requiresNative
      actions={
        <div className="flex items-center gap-2">
          <Button size="sm" variant={tab === "services" ? "secondary" : "ghost"} onClick={() => setTab("services")}>
            <ServerCog className="mr-1 size-3.5" /> Services ({services.length})
          </Button>
          <Button size="sm" variant={tab === "hosts" ? "secondary" : "ghost"} onClick={() => setTab("hosts")}>
            Hosts File ({hostRows.length})
          </Button>
        </div>
      }
    >
      {tab === "services" ? (
        <div className="space-y-3">
          <div className="flex gap-2">
            <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Search service name or display name (e.g. W3SVC, MSSQL, docker)..." className="flex-1 text-xs" />
            <Button size="sm" variant="outline" onClick={loadServices}>
              <RefreshCw className="mr-1 size-3.5" /> Refresh
            </Button>
          </div>
          <div className="rounded-lg border border-border bg-card max-h-[540px] overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/40 sticky top-0">
                <tr>
                  <th className="p-2.5">Name</th>
                  <th className="p-2.5">Display Name</th>
                  <th className="p-2.5">Status</th>
                  <th className="p-2.5">Startup</th>
                  <th className="p-2.5">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredServices.map((s) => (
                  <tr key={s.name} className="border-b border-border/50 last:border-0">
                    <td className="p-2.5 font-mono font-medium">{s.name}</td>
                    <td className="p-2.5 text-muted-foreground">{s.display_name}</td>
                    <td className="p-2.5">
                      <Badge variant={s.status === "Running" ? "success" : "outline"}>{s.status}</Badge>
                    </td>
                    <td className="p-2.5">{s.start_type}</td>
                    <td className="p-2.5">
                      <div className="flex gap-1">
                        <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => setPendingAction({ kind: "service", name: s.name, action: "start" })} title="Start">
                          <Play className="size-3 text-emerald-400" />
                        </Button>
                        <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => setPendingAction({ kind: "service", name: s.name, action: "stop" })} title="Stop">
                          <Square className="size-3 text-destructive" />
                        </Button>
                        <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => setPendingAction({ kind: "service", name: s.name, action: "restart" })} title="Restart">
                          <RotateCw className="size-3 text-amber-400" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-3 text-xs">
            <Input value={newIp} onChange={(e) => setNewIp(e.target.value)} className="h-8 w-36 font-mono" />
            <Input value={newHost} onChange={(e) => setNewHost(e.target.value)} className="h-8 flex-1 font-mono" />
            <Button
              size="sm"
              onClick={() =>
                setHostRows((prev) => [
                  ...prev,
                  { id: String(Date.now()), enabled: true, ip: newIp, hostname: newHost, comment: "DevHelper NGINX local upstream" },
                ])
              }
            >
              <Plus className="mr-1 size-3.5" /> Add Mapping
            </Button>
            <Button size="sm" variant="destructive" onClick={() => setPendingAction({ kind: "hosts" })}>
              Save hosts File
            </Button>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <Input value={dnsTarget} onChange={(e) => setDnsTarget(e.target.value)} placeholder="Domain for DNS lookup test" className="h-8 max-w-xs font-mono" />
            <Button size="sm" variant="outline" onClick={testDns}>Test DNS</Button>
            {dnsResult && <code className="text-[11px] text-muted-foreground truncate">{dnsResult}</code>}
          </div>

          <div className="rounded-lg border border-border bg-card divide-y divide-border/50 text-xs">
            {hostRows.map((row) => (
              <div key={row.id} className="flex items-center gap-3 px-3 py-2 font-mono">
                <input
                  type="checkbox"
                  checked={row.enabled}
                  onChange={(e) =>
                    setHostRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, enabled: e.target.checked } : r)))
                  }
                />
                <span className="w-36">{row.ip}</span>
                <span className="flex-1 font-semibold">{row.hostname}</span>
                <span className="text-muted-foreground text-[11px] font-sans">{row.comment}</span>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-6 w-6"
                  onClick={() => setHostRows((prev) => prev.filter((r) => r.id !== row.id))}
                >
                  <Trash2 className="size-3 text-destructive" />
                </Button>
              </div>
            ))}
          </div>

          <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
            <ShieldAlert className="size-3.5 text-amber-400" />
            Writing to <code>C:\Windows\System32\drivers\etc\hosts</code> requires explicit confirmation and elevated permissions when UAC protects System32.
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingAction)}
        title={pendingAction?.kind === "service" ? `Confirm Service ${pendingAction.action}` : "Confirm Hosts File Update"}
        description={
          pendingAction?.kind === "service"
            ? `Run '${pendingAction.action}' on Windows service '${pendingAction.name}'?`
            : "Write updated local domain mappings directly to the system hosts file?"
        }
        confirmLabel="Confirm Action"
        destructive
        onCancel={() => setPendingAction(null)}
        onConfirm={executeConfirmed}
      />
    </ToolShell>
  );
}
