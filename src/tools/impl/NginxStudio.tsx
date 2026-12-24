import { useEffect, useMemo, useState } from "react";
import {
  Server,
  Play,
  Square,
  RotateCw,
  CheckCircle2,
  XCircle,
  ShieldAlert,
  Globe,
  FileText,
  Download,
  RefreshCw,
  History,
  Sparkles,
  Terminal,
  Share2,
} from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { CopyButton } from "@/components/CopyButton";
import { NativeNotice } from "@/components/NativeNotice";
import MonacoEditor from "@/components/MonacoEditor";
import { invokeNative, isTauri } from "@/lib/platform";
import { useAppStore } from "@/stores/useAppStore";
import { usePlatformStore } from "@/stores/usePlatformStore";
import { toast } from "@/components/ui/toast";
import { generateNginxConfig, type NginxProxyConfig } from "@/tools/lib/nginx";

const NGINX_PRESETS: { label: string; patch: Partial<NginxProxyConfig> }[] = [
  { label: "API Proxy", patch: { publicPort: 80, https: false, websocketSupport: false, securityHeaders: true, rateLimitRps: 30, clientMaxBodyMb: 25 } },
  { label: "HTTPS + Hardened", patch: { publicPort: 443, https: true, redirectHttpToHttps: true, securityHeaders: true, rateLimitRps: 20 } },
  { label: "WebSocket / SSE", patch: { websocketSupport: true, rateLimitRps: 0, clientMaxBodyMb: 50 } },
  { label: "Large Uploads", patch: { clientMaxBodyMb: 500, rateLimitRps: 10 } },
];

interface NginxDetect {
  found: boolean;
  binaryPath: string;
  version: string;
  running: boolean;
  pids: number[];
}

interface NginxCmdOut {
  ok: boolean;
  stdout: string;
  stderr: string;
}

interface SavedHistory {
  id: string;
  at: number;
  label: string;
  config: NginxProxyConfig;
}

const HISTORY_KEY = "devhelper-nginx-history";

export function NginxStudio() {
  const openTool = useAppStore((s) => s.openTool);
  const { setContextualAiOpen, setAiDrawerPromptDraft, dispatchHandoff } = usePlatformStore();
  const [tunnelProvider, setTunnelProvider] = useState<"cloudflared" | "ngrok">("cloudflared");
  const [cfg, setCfg] = useState<NginxProxyConfig>({
    localIp: "127.0.0.1",
    localPort: 5000,
    publicDomain: "app.example.com",
    publicPort: 80,
    https: false,
    redirectHttpToHttps: true,
    sslCertPath: "C:/nginx/certs/fullchain.pem",
    sslKeyPath: "C:/nginx/certs/privkey.pem",
    websocketSupport: true,
    securityHeaders: true,
    rateLimitRps: 20,
    clientMaxBodyMb: 25,
    accessLogPath: "C:/nginx/logs/access.log",
    errorLogPath: "C:/nginx/logs/error.log",
  });

  const [binaryPath, setBinaryPath] = useState("");
  const [confPath, setConfPath] = useState("C:/nginx/conf/nginx.conf");
  const [status, setStatus] = useState<NginxDetect | null>(null);
  const [portReachable, setPortReachable] = useState<boolean | null>(null);
  const [cmdOutput, setCmdOutput] = useState("");
  const [logText, setLogText] = useState("");
  const [history, setHistory] = useState<SavedHistory[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
    } catch {
      return [];
    }
  });

  const patch = (p: Partial<NginxProxyConfig>) => setCfg((c) => ({ ...c, ...p }));
  const generatedConf = useMemo(() => generateNginxConfig(cfg), [cfg]);

  const refreshStatus = async () => {
    if (!isTauri()) return;
    try {
      const res = await invokeNative<NginxDetect>("nginx_detect", { binaryPath: binaryPath || null });
      setStatus(res);
      if (!binaryPath && res.binaryPath) setBinaryPath(res.binaryPath);
      const tcp = await invokeNative<{ open: boolean }>("tcp_check", { host: cfg.localIp || "127.0.0.1", port: cfg.localPort || 5000 }).catch(() => ({ open: false }));
      setPortReachable(tcp.open);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  useEffect(() => {
    void refreshStatus();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const validateConf = async () => {
    if (!isTauri()) return;
    try {
      const out = await invokeNative<NginxCmdOut>("nginx_test_config", {
        binaryPath: binaryPath || null,
        configContent: generatedConf,
        confPath: null,
      });
      setCmdOutput(`${out.stdout}\n${out.stderr}`.trim());
      if (out.ok) toast.success("nginx -t syntax check passed");
      else toast.error("nginx -t failed");
    } catch (e) {
      setCmdOutput((e as Error).message);
      toast.error((e as Error).message);
    }
  };

  const writeAndControl = async (action: "start" | "stop" | "reload" | "quit") => {
    if (!isTauri()) return;
    try {
      if (action === "start" || action === "reload") {
        await invokeNative("nginx_write_config", { confPath, configContent: generatedConf });
        saveToHistory();
      }
      const out = await invokeNative<NginxCmdOut>("nginx_control", {
        binaryPath: binaryPath || null,
        action,
        confPath,
      });
      setCmdOutput(`${out.stdout}\n${out.stderr}`.trim());
      toast.success(`NGINX ${action} executed`);
      setTimeout(() => void refreshStatus(), 500);
    } catch (e) {
      setCmdOutput((e as Error).message);
      toast.error((e as Error).message);
    }
  };

  const saveToHistory = () => {
    const entry: SavedHistory = {
      id: String(Date.now()),
      at: Date.now(),
      label: `${cfg.publicDomain || "_"}:${cfg.publicPort} → ${cfg.localIp}:${cfg.localPort}`,
      config: cfg,
    };
    const next = [entry, ...history].slice(0, 15);
    setHistory(next);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  };

  const readLogs = async (which: "access" | "error") => {
    if (!isTauri()) return;
    const p = which === "access" ? cfg.accessLogPath : cfg.errorLogPath;
    if (!p) return;
    try {
      const text = await invokeNative<string>("read_text_file", { path: p, maxBytes: 65536 });
      setLogText(text || "(log file empty)");
    } catch (e) {
      setLogText(`Cannot read log: ${(e as Error).message}`);
    }
  };

  const downloadConf = () => {
    const blob = new Blob([generatedConf], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "nginx.conf";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <ToolShell
      toolId="nginx-studio"
      title="NGINX — Local to Public Access"
      description="Generate hardened NGINX reverse-proxy configs, validate syntax, manage local NGINX, and follow public exposure checklists."
      actions={
        <div className="flex items-center gap-2">
          {status && (
            <Badge variant={status.running ? "success" : "secondary"}>
              {status.running ? `Running (PID ${status.pids.join(",")})` : status.found ? "Stopped" : "Not installed"}
            </Badge>
          )}
          <Button size="sm" variant="outline" onClick={refreshStatus} disabled={!isTauri()}>
            <RefreshCw className="size-3.5" /> Status
          </Button>
        </div>
      }
    >
      {!isTauri() && <NativeNotice what="Native NGINX process control and log reading (config generation works anywhere)" />}

      <div className="mb-4 rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs space-y-1.5">
        <div className="flex items-center gap-1.5 font-semibold text-warning">
          <ShieldAlert className="size-4" /> Important Networking &amp; Security Reality Check
        </div>
        <p>
          A reverse proxy like NGINX alone does <strong>not</strong> make a private LAN address (e.g. <code>http://localhost:5000</code> or <code>http://192.168.1.105:5000</code>) reachable from the internet.
          You also need <strong>either</strong>:
        </p>
        <ul className="list-disc pl-5 space-y-0.5 text-muted-foreground">
          <li><strong>Router Port Forwarding + Public IP + DNS + Windows Firewall</strong>: Forward WAN port 80/443 → this machine&apos;s LAN IP, point DNS <code>A</code> record to your Public IP, and allow inbound TCP 80/443 in Windows Defender Firewall.</li>
          <li><strong>Zero-Trust Tunnel (Recommended for home/dev)</strong>: Use <code>cloudflared tunnel --url http://localhost:5000</code> (Cloudflare Tunnel) — requires zero open router ports and provides automatic HTTPS + Cloudflare Access auth.</li>
          <li><strong>Never expose internal dev dashboards/DBs without authentication, HTTPS, and IP/rate limits.</strong></li>
        </ul>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[420px_1fr]">
        {/* Left: Configuration Inputs */}
        <div className="space-y-3 rounded-lg border border-border p-4">
          <h2 className="flex items-center gap-1.5 text-sm font-semibold"><Server className="size-4" /> Reverse Proxy Mapping</h2>

          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-xs">
              <span className="text-muted-foreground">Local App IP</span>
              <Input value={cfg.localIp} onChange={(e) => patch({ localIp: e.target.value })} placeholder="127.0.0.1 or 192.168.1.105" />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="text-muted-foreground">Local Port</span>
              <Input type="number" value={cfg.localPort} onChange={(e) => patch({ localPort: Number(e.target.value) || 5000 })} />
            </label>
          </div>
          {portReachable !== null && (
            <div className="flex items-center gap-1.5 text-xs">
              {portReachable
                ? <><CheckCircle2 className="size-3.5 text-success" /> <span className="text-success">Local target {cfg.localIp}:{cfg.localPort} is reachable</span></>
                : <><XCircle className="size-3.5 text-warning" /> <span className="text-warning">Local target {cfg.localIp}:{cfg.localPort} is not listening right now</span></>}
            </div>
          )}

          <div className="grid grid-cols-[1fr_100px] gap-2">
            <label className="flex flex-col gap-1 text-xs">
              <span className="text-muted-foreground">Public Domain</span>
              <Input value={cfg.publicDomain} onChange={(e) => patch({ publicDomain: e.target.value })} placeholder="api.yourdomain.com" />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="text-muted-foreground">Public Port</span>
              <Input type="number" value={cfg.publicPort} onChange={(e) => patch({ publicPort: Number(e.target.value) || 80 })} />
            </label>
          </div>

          <div className="space-y-1.5 pt-1 text-xs">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={cfg.https} onChange={(e) => patch({ https: e.target.checked, publicPort: e.target.checked ? 443 : 80 })} />
              Enable HTTPS (TLS 1.2 / 1.3)
            </label>
            {cfg.https && (
              <div className="space-y-2 pl-4 pt-1">
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={cfg.redirectHttpToHttps} onChange={(e) => patch({ redirectHttpToHttps: e.target.checked })} />
                  Redirect HTTP (80) → HTTPS
                </label>
                <Input className="h-8 text-xs font-mono" value={cfg.sslCertPath ?? ""} onChange={(e) => patch({ sslCertPath: e.target.value })} placeholder="Certificate path (fullchain.pem)" />
                <Input className="h-8 text-xs font-mono" value={cfg.sslKeyPath ?? ""} onChange={(e) => patch({ sslKeyPath: e.target.value })} placeholder="Private key path (privkey.pem)" />
                <p className="text-[11px] text-muted-foreground">
                  SSL Setup: Use Certbot / win-acme for Let&apos;s Encrypt certs, or generate local dev certs in{" "}
                  <button type="button" onClick={() => openTool("ssl-cert-manager")} className="text-primary underline">
                    SSL/TLS Cert Manager
                  </button>.
                </p>
              </div>
            )}
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={cfg.websocketSupport} onChange={(e) => patch({ websocketSupport: e.target.checked })} />
              WebSocket / SignalR upgrade headers
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={cfg.securityHeaders} onChange={(e) => patch({ securityHeaders: e.target.checked })} />
              Add HTTP security headers (HSTS, nosniff, X-Frame-Options)
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-xs">
              <span className="text-muted-foreground">Rate limit (req/s, 0=off)</span>
              <Input type="number" value={cfg.rateLimitRps} onChange={(e) => patch({ rateLimitRps: Math.max(0, Number(e.target.value) || 0) })} />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="text-muted-foreground">Max body (MB)</span>
              <Input type="number" value={cfg.clientMaxBodyMb} onChange={(e) => patch({ clientMaxBodyMb: Math.max(1, Number(e.target.value) || 20) })} />
            </label>
          </div>

          <div className="border-t border-border pt-3 space-y-2">
            <div className="text-xs font-semibold">NGINX Binary &amp; Control</div>
            <Input className="h-8 text-xs font-mono" value={binaryPath} onChange={(e) => setBinaryPath(e.target.value)} placeholder="C:\nginx\nginx.exe (auto-detected if on PATH)" />
            <Input className="h-8 text-xs font-mono" value={confPath} onChange={(e) => setConfPath(e.target.value)} placeholder="Target nginx.conf path" />
            <div className="flex flex-wrap gap-1.5">
              <Button size="sm" variant="outline" disabled={!isTauri()} onClick={validateConf}>Validate (nginx -t)</Button>
              <Button size="sm" disabled={!isTauri()} onClick={() => writeAndControl("start")}><Play className="size-3.5" /> Start</Button>
              <Button size="sm" variant="outline" disabled={!isTauri()} onClick={() => writeAndControl("reload")}><RotateCw className="size-3.5" /> Reload</Button>
              <Button size="sm" variant="destructive" disabled={!isTauri()} onClick={() => writeAndControl("stop")}><Square className="size-3.5" /> Stop</Button>
            </div>
            {cmdOutput && <pre className="mono rounded border border-border bg-secondary/40 p-2 text-[11px] whitespace-pre-wrap">{cmdOutput}</pre>}
          </div>

          {/* Share Publicly: LAN & Internet Tunnel */}
          <div className="border-t border-border pt-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold">
                <Share2 className="size-3.5 text-primary" /> Share Local Port Publicly
              </span>
              <Badge variant="outline" className="text-[10px]">Port {cfg.localPort || 5000}</Badge>
            </div>
            <p className="text-[11px] text-muted-foreground">
              <strong>Same Wi-Fi/LAN:</strong> Start NGINX above and share{" "}
              <code className="font-mono">http://&lt;your-LAN-IP&gt;:{cfg.publicPort || 80}</code>.{" "}
              <strong>Internet:</strong> Run a tunnel below to get a public HTTPS URL.
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              <select
                value={tunnelProvider}
                onChange={(e) => setTunnelProvider(e.target.value as "cloudflared" | "ngrok")}
                className="h-8 rounded-md border border-border bg-background px-2 text-xs"
              >
                <option value="cloudflared">Cloudflare Tunnel (free, no account)</option>
                <option value="ngrok">ngrok (requires auth token)</option>
              </select>
              <CopyButton
                value={
                  tunnelProvider === "cloudflared"
                    ? `cloudflared tunnel --url http://localhost:${cfg.localPort || 5000}`
                    : `ngrok http ${cfg.localPort || 5000}`
                }
                label="Copy Cmd"
                size="sm"
                variant="outline"
              />
              <Button
                size="sm"
                onClick={() => {
                  const cmd =
                    tunnelProvider === "cloudflared"
                      ? `cloudflared tunnel --url http://localhost:${cfg.localPort || 5000}`
                      : `ngrok http ${cfg.localPort || 5000}`;
                  dispatchHandoff({ kind: "open-terminal", cwd: ".", command: cmd });
                  openTool("terminal");
                }}
              >
                <Terminal className="size-3.5" /> Launch in Terminal
              </Button>
            </div>
            <pre className="rounded border border-border/70 bg-secondary/30 px-2.5 py-1.5 font-mono text-[11px] text-foreground/90">
              {tunnelProvider === "cloudflared"
                ? `cloudflared tunnel --url http://localhost:${cfg.localPort || 5000}`
                : `ngrok http ${cfg.localPort || 5000}`}
            </pre>
          </div>

          {history.length > 0 && (
            <div className="border-t border-border pt-3 space-y-1.5">
              <div className="flex items-center gap-1 text-xs font-semibold"><History className="size-3.5" /> Config History</div>
              {history.slice(0, 5).map((h) => (
                <button
                  key={h.id}
                  onClick={() => setCfg(h.config)}
                  className="flex w-full items-center justify-between rounded border border-border/60 px-2 py-1 text-left text-[11px] hover:bg-secondary"
                >
                  <span className="truncate font-mono">{h.label}</span>
                  <span className="text-muted-foreground">{new Date(h.at).toLocaleTimeString()}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right: Generated nginx.conf & Logs */}
        <div className="flex flex-col gap-3">
          <div className="rounded-lg border border-border p-3 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex items-center gap-1.5 text-sm font-semibold"><Globe className="size-4 text-cyan-500" /> Generated nginx.conf</span>
              <div className="ml-auto flex flex-wrap gap-1.5">
                {NGINX_PRESETS.map((p) => (
                  <Button key={p.label} size="sm" variant="ghost" className="h-7 px-2 text-[11px]" onClick={() => patch(p.patch)}>
                    {p.label}
                  </Button>
                ))}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setAiDrawerPromptDraft(`Audit this NGINX configuration for security, performance, and edge cases:\n\n\`\`\`nginx\n${generatedConf}\n\`\`\``);
                    setContextualAiOpen(true);
                  }}
                >
                  <Sparkles className="size-3.5 text-fuchsia-400" /> AI Audit
                </Button>
                <Button size="sm" variant="outline" onClick={() => { saveToHistory(); toast.success("Saved to config history"); }}>Save snapshot</Button>
                <CopyButton value={generatedConf} label="Copy conf" />
                <Button size="sm" variant="outline" onClick={downloadConf}><Download className="size-3.5" /> Download</Button>
              </div>
            </div>
            <MonacoEditor value={generatedConf} onChange={() => {}} language="ini" readOnly className="h-[360px]" />
          </div>

          <div className="rounded-lg border border-border p-3 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex items-center gap-1.5 text-sm font-semibold"><FileText className="size-4" /> NGINX Logs</span>
              <div className="ml-auto flex gap-1.5">
                <Button size="sm" variant="outline" disabled={!isTauri()} onClick={() => readLogs("access")}>Access Log</Button>
                <Button size="sm" variant="outline" disabled={!isTauri()} onClick={() => readLogs("error")}>Error Log</Button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Input className="h-7 text-xs font-mono" value={cfg.accessLogPath ?? ""} onChange={(e) => patch({ accessLogPath: e.target.value })} placeholder="Access log path" />
              <Input className="h-7 text-xs font-mono" value={cfg.errorLogPath ?? ""} onChange={(e) => patch({ errorLogPath: e.target.value })} placeholder="Error log path" />
            </div>
            {logText && <Textarea mono readOnly className="h-44 bg-muted/30 text-xs" value={logText} />}
          </div>
        </div>
      </div>
    </ToolShell>
  );
}
