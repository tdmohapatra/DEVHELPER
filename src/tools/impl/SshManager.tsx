import { useEffect, useState } from "react";
import { Globe2, Play, Plus, ShieldCheck, Square, Terminal, Trash2 } from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/components/ui/toast";
import { invokeNative, isTauri } from "@/lib/platform";
import { useAppStore } from "@/stores/useAppStore";

interface SshProfile {
  id: string;
  name: string;
  host: string;
  port: number;
  username: string;
  authType: "key" | "password";
  keyPath: string;
}

interface ActiveTunnel {
  spec: {
    id: string;
    kind: string;
    bind_port: number;
    target_host: string;
    target_port: number;
    ssh_host: string;
  };
  pid: number;
}

export function SshManager() {
  const openTool = useAppStore((s) => s.openTool);

  const [profiles, setProfiles] = useState<SshProfile[]>([
    { id: "p-dev", name: "Staging API VM", host: "10.0.10.25", port: 22, username: "ubuntu", authType: "key", keyPath: "~/.ssh/id_ed25519" },
  ]);
  const [selectedId, setSelectedId] = useState("p-dev");
  const [remoteCmd, setRemoteCmd] = useState("ls -la /var/log/nginx && df -h");
  const [output, setOutput] = useState("");
  const [tunnelKind, setTunnelKind] = useState<"local" | "remote" | "dynamic">("local");
  const [bindPort, setBindPort] = useState(5500);
  const [targetHost, setTargetHost] = useState("127.0.0.1");
  const [targetPort, setTargetPort] = useState(5000);
  const [tunnels, setTunnels] = useState<ActiveTunnel[]>([]);

  const profile = profiles.find((p) => p.id === selectedId) ?? profiles[0];

  const refreshTunnels = async () => {
    if (!isTauri()) return;
    try {
      setTunnels(await invokeNative<ActiveTunnel[]>("ssh_list_tunnels"));
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void refreshTunnels();
  }, []);

  const testConn = async () => {
    if (!isTauri()) return toast.error("Requires DevHelper Desktop (Tauri).");
    try {
      const res = await invokeNative<string>("ssh_test_connection", {
        host: profile.host,
        port: profile.port,
        username: profile.username,
        keyPath: profile.authType === "key" ? profile.keyPath : null,
      });
      setOutput(res);
      toast.success("SSH handshake verified");
    } catch (e) {
      setOutput(e instanceof Error ? e.message : String(e));
      toast.error("SSH diagnostics reported an error");
    }
  };

  const runRemote = async () => {
    if (!isTauri()) return toast.error("Requires DevHelper Desktop (Tauri).");
    try {
      const res = await invokeNative<string>("ssh_run_command", {
        host: profile.host,
        port: profile.port,
        username: profile.username,
        keyPath: profile.authType === "key" ? profile.keyPath : null,
        remoteCmd,
      });
      setOutput(res);
    } catch (e) {
      setOutput(e instanceof Error ? e.message : String(e));
    }
  };

  const startTunnel = async () => {
    if (!isTauri()) return toast.error("Requires DevHelper Desktop (Tauri).");
    try {
      await invokeNative("ssh_start_tunnel", {
        spec: {
          id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
          kind: tunnelKind,
          bind_port: bindPort,
          target_host: targetHost,
          target_port: targetPort,
          ssh_host: profile.host,
          ssh_port: profile.port,
          username: profile.username,
          key_path: profile.authType === "key" ? profile.keyPath : null,
        },
      });
      await refreshTunnels();
      toast.success(`SSH ${tunnelKind} tunnel started on :${bindPort}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const stopTunnel = async (id: string) => {
    await invokeNative("ssh_stop_tunnel", { id });
    await refreshTunnels();
  };

  const addProfile = () => {
    const id = String(Date.now());
    setProfiles((prev) => [
      ...prev,
      { id, name: `Host ${prev.length + 1}`, host: "192.168.1.50", port: 22, username: "root", authType: "key", keyPath: "~/.ssh/id_ed25519" },
    ]);
    setSelectedId(id);
  };

  const updateProfile = (patch: Partial<SshProfile>) => {
    setProfiles((prev) => prev.map((p) => (p.id === profile.id ? { ...p, ...patch } : p)));
  };

  return (
    <ToolShell
      toolId="ssh-manager"
      title="SSH / SFTP & Port-Forward Tunnel Manager"
      description="Configure SSH host profiles, test OpenSSH key connectivity, inspect remote logs, and manage local/remote/dynamic tunnels"
      requiresNative
      actions={
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => openTool("nginx-studio")}>
            <Globe2 className="mr-1 size-3.5" /> Open NGINX Studio
          </Button>
          <Button size="sm" onClick={testConn}>
            <ShieldCheck className="mr-1 size-3.5" /> Test Diagnostics
          </Button>
        </div>
      }
    >
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="lg:col-span-4 space-y-3 rounded-lg border border-border bg-card p-3 text-xs">
          <div className="flex items-center justify-between font-semibold">
            <span>SSH Host Profiles</span>
            <Button size="sm" variant="outline" onClick={addProfile}><Plus className="mr-1 size-3" /> Add</Button>
          </div>
          <div className="space-y-1">
            {profiles.map((p) => (
              <div key={p.id} className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setSelectedId(p.id)}
                  className={`flex-1 rounded px-2 py-1.5 text-left ${p.id === profile.id ? "bg-primary/15 font-medium" : "hover:bg-muted"}`}
                >
                  {p.name} ({p.username}@{p.host})
                </button>
                {profiles.length > 1 && (
                  <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => setProfiles((prev) => prev.filter((x) => x.id !== p.id))}>
                    <Trash2 className="size-3" />
                  </Button>
                )}
              </div>
            ))}
          </div>

          <div className="space-y-2 border-t border-border pt-3">
            <Input value={profile.name} onChange={(e) => updateProfile({ name: e.target.value })} placeholder="Profile Name" className="h-8 text-xs" />
            <div className="grid grid-cols-3 gap-1.5">
              <Input value={profile.host} onChange={(e) => updateProfile({ host: e.target.value })} placeholder="Host" className="col-span-2 h-8 text-xs font-mono" />
              <Input type="number" value={profile.port} onChange={(e) => updateProfile({ port: Number(e.target.value) || 22 })} className="h-8 text-xs font-mono" />
            </div>
            <Input value={profile.username} onChange={(e) => updateProfile({ username: e.target.value })} placeholder="Username" className="h-8 text-xs font-mono" />
            <Input value={profile.keyPath} onChange={(e) => updateProfile({ keyPath: e.target.value })} placeholder="Private key path (~/.ssh/id_ed25519)" className="h-8 text-xs font-mono" />
          </div>
        </div>

        <div className="lg:col-span-8 space-y-4">
          <div className="rounded-lg border border-border bg-card p-3 space-y-2 text-xs">
            <div className="font-semibold">Port Forwarding Tunnels (Local -L / Remote -R / Dynamic -D)</div>
            <div className="flex flex-wrap items-center gap-2">
              <select value={tunnelKind} onChange={(e) => setTunnelKind(e.target.value as "local" | "remote" | "dynamic")} className="h-8 rounded border border-border bg-background px-2">
                <option value="local">Local (-L)</option>
                <option value="remote">Remote (-R)</option>
                <option value="dynamic">SOCKS5 (-D)</option>
              </select>
              <Input type="number" value={bindPort} onChange={(e) => setBindPort(Number(e.target.value) || 5500)} className="h-8 w-24 font-mono" title="Bind Port" />
              {tunnelKind !== "dynamic" && (
                <>
                  <span>→</span>
                  <Input value={targetHost} onChange={(e) => setTargetHost(e.target.value)} className="h-8 w-36 font-mono" />
                  <Input type="number" value={targetPort} onChange={(e) => setTargetPort(Number(e.target.value) || 5000)} className="h-8 w-24 font-mono" />
                </>
              )}
              <Button size="sm" onClick={startTunnel}><Play className="mr-1 size-3" /> Start Tunnel</Button>
            </div>
            {tunnels.length > 0 && (
              <div className="space-y-1 pt-2">
                {tunnels.map((t) => (
                  <div key={t.spec.id} className="flex items-center justify-between rounded border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 font-mono">
                    <span>
                      <Badge variant="success" className="mr-2">{t.spec.kind}</Badge>
                      :{t.spec.bind_port} → {t.spec.target_host}:{t.spec.target_port} via {t.spec.ssh_host} (PID {t.pid})
                    </span>
                    <Button size="sm" variant="ghost" onClick={() => stopTunnel(t.spec.id)}>
                      <Square className="size-3 text-destructive" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-lg border border-border bg-card p-3 space-y-2 text-xs">
            <div className="flex items-center gap-2 font-semibold">
              <Terminal className="size-4 text-primary" /> Remote Command & Log Inspector
            </div>
            <div className="flex gap-2">
              <Input value={remoteCmd} onChange={(e) => setRemoteCmd(e.target.value)} className="flex-1 font-mono text-xs" />
              <Button size="sm" onClick={runRemote}>Execute</Button>
            </div>
            <pre className="min-h-[200px] max-h-72 overflow-auto rounded bg-muted/50 p-3 font-mono text-[11px]">
              {output || "Click 'Test Diagnostics' or run a remote command to inspect output & logs."}
            </pre>
          </div>
        </div>
      </div>
    </ToolShell>
  );
}
