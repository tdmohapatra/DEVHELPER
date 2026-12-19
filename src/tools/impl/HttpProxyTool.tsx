import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Play,
  Square,
  Trash2,
  RefreshCw,
  Send,
  Sparkles,
  Globe,
  Shield,
} from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { NativeNotice } from "@/components/NativeNotice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { CopyButton } from "@/components/CopyButton";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { invokeNative, isTauri } from "@/lib/platform";
import { useAppStore } from "@/stores/useAppStore";
import { usePlatformStore } from "@/stores/usePlatformStore";

interface CapturedProxyExchange {
  id: string;
  at: number;
  method: string;
  url: string;
  host: string;
  path: string;
  status: number;
  duration_ms: number;
  is_tunnel: boolean;
  req_headers: Record<string, string>;
  req_body: string;
  res_headers: Record<string, string>;
  res_body: string;
}

interface ProxyStatus {
  running: boolean;
  port: number | null;
  captured_count: number;
}

export function HttpProxyTool() {
  const openTool = useAppStore((s) => s.openTool);
  const { dispatchHandoff, setContextualAiOpen, setAiDrawerPromptDraft, setToolSnapshot } =
    usePlatformStore();

  const [port, setPort] = useState("8888");
  const [status, setStatus] = useState<ProxyStatus>({ running: false, port: null, captured_count: 0 });
  const [exchanges, setExchanges] = useState<CapturedProxyExchange[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState("");

  const refresh = useCallback(async () => {
    if (!isTauri()) return;
    try {
      const [st, list] = await Promise.all([
        invokeNative<ProxyStatus>("http_proxy_status"),
        invokeNative<CapturedProxyExchange[]>("list_proxy_traffic"),
      ]);
      setStatus(st);
      setExchanges(list);
    } catch {
      // ignore polling error
    }
  }, []);

  useEffect(() => {
    void refresh();
    const t = setInterval(() => void refresh(), 2500);
    return () => clearInterval(t);
  }, [refresh]);

  const toggleProxy = async () => {
    if (!isTauri()) return;
    try {
      if (status.running) {
        const st = await invokeNative<ProxyStatus>("stop_http_proxy");
        setStatus(st);
        toast.info("HTTP Proxy stopped");
      } else {
        const p = Number(port) || 8888;
        const st = await invokeNative<ProxyStatus>("start_http_proxy", { port: p });
        setStatus(st);
        toast.success(`HTTP Proxy listening on 127.0.0.1:${st.port}`);
      }
      await refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const clearTraffic = async () => {
    if (!isTauri()) return;
    await invokeNative("clear_proxy_traffic");
    setSelectedId(null);
    await refresh();
  };

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return exchanges;
    return exchanges.filter((e) => `${e.method} ${e.url} ${e.status}`.toLowerCase().includes(q));
  }, [exchanges, filter]);

  const selected = useMemo(
    () => exchanges.find((e) => e.id === selectedId) ?? filtered[0] ?? null,
    [exchanges, filtered, selectedId],
  );

  useEffect(() => {
    if (selected) {
      setToolSnapshot("http-proxy", {
        summary: `Proxy ${status.running ? `ON :${status.port}` : "OFF"} — ${selected.method} ${selected.url} (${selected.status})`,
        payload: `${selected.method} ${selected.url}\nStatus: ${selected.status} (${selected.duration_ms}ms)\nReq Body:\n${selected.req_body}\nRes Body:\n${selected.res_body.slice(0, 2000)}`,
      });
    }
  }, [selected, status, setToolSnapshot]);

  const replayInApiTester = (ex: CapturedProxyExchange) => {
    dispatchHandoff({
      kind: "api-request",
      method: ex.is_tunnel ? "GET" : ex.method,
      url: ex.url.startsWith("http") ? ex.url : `http://${ex.host}${ex.path}`,
      headers: ex.req_headers,
      body: ex.is_tunnel ? "" : ex.req_body,
      name: `Proxy: ${ex.method} ${ex.path}`,
    });
    openTool("api-tester");
  };

  return (
    <ToolShell
      toolId="http-proxy"
      title="Local HTTP Traffic Proxy Interceptor"
      description="Point curl, apps, or services to HTTP_PROXY=http://127.0.0.1:8888 to capture HTTP exchanges, inspect payloads, and replay in API Tester."
      requiresNative
      fullBleed
      actions={
        <div className="flex items-center gap-1.5">
          <Badge variant={status.running ? "success" : "outline"}>
            {status.running ? `Proxy :${status.port}` : "Stopped"}
          </Badge>
          <Button size="sm" variant={status.running ? "destructive" : "default"} onClick={() => void toggleProxy()}>
            {status.running ? <Square className="size-3.5" /> : <Play className="size-3.5" />}
            {status.running ? "Stop Proxy" : "Start Proxy"}
          </Button>
          <Button size="sm" variant="outline" onClick={() => void clearTraffic()}>
            <Trash2 className="size-3.5" /> Clear
          </Button>
          <Button size="sm" variant="ghost" onClick={() => void refresh()}>
            <RefreshCw className="size-3.5" />
          </Button>
        </div>
      }
    >
      <div className="flex h-full min-h-0 flex-col">
        {!isTauri() && (
          <div className="p-3 pb-0">
            <NativeNotice what="Local HTTP/CONNECT proxy listener" />
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 border-b border-border bg-card/40 p-2.5 text-xs">
          <span className="text-muted-foreground">Bind Port:</span>
          <Input
            value={port}
            onChange={(e) => setPort(e.target.value)}
            disabled={status.running}
            className="h-7 w-24 font-mono text-xs"
          />
          <code className="rounded bg-muted px-2 py-1 font-mono text-[11px] text-emerald-400">
            set HTTP_PROXY=http://127.0.0.1:{status.port ?? (port || "8888")}
          </code>
          <CopyButton value={`http://127.0.0.1:${status.port ?? (port || "8888")}`} size="sm" variant="ghost" />
          <Input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter URL, method, status…"
            className="ml-auto h-7 w-64 text-xs"
          />
        </div>

        <div className="grid min-h-0 flex-1 lg:grid-cols-[440px_1fr]">
          <div className="min-h-0 overflow-y-auto border-r border-border divide-y divide-border/50">
            {filtered.map((ex) => {
              const active = selected?.id === ex.id;
              return (
                <button
                  key={ex.id}
                  type="button"
                  onClick={() => setSelectedId(ex.id)}
                  className={cn(
                    "flex w-full items-center gap-2 px-3 py-2 text-left text-xs transition-colors",
                    active ? "bg-primary/15" : "hover:bg-secondary/50",
                  )}
                >
                  <Badge variant={ex.is_tunnel ? "secondary" : "outline"} className="w-16 justify-center font-mono text-[10px]">
                    {ex.method}
                  </Badge>
                  <Badge
                    variant={ex.status >= 400 ? "destructive" : ex.status >= 300 ? "warning" : "success"}
                    className="font-mono text-[10px]"
                  >
                    {ex.status}
                  </Badge>
                  <span className="min-w-0 flex-1 truncate font-mono">{ex.url}</span>
                  <span className="shrink-0 text-[10px] text-muted-foreground">{ex.duration_ms}ms</span>
                </button>
              );
            })}
            {filtered.length === 0 && (
              <div className="p-8 text-center text-xs text-muted-foreground space-y-2">
                <Globe className="mx-auto size-7 opacity-40" />
                <p>Start the proxy and send HTTP traffic via `http://127.0.0.1:{port}` to inspect requests here.</p>
              </div>
            )}
          </div>

          <div className="flex min-h-0 flex-col bg-zinc-950/70">
            {selected ? (
              <>
                <div className="flex flex-wrap items-center gap-2 border-b border-border/60 bg-card/50 px-3 py-2 text-xs">
                  <Badge variant="outline" className="font-mono">{selected.method}</Badge>
                  <span className="min-w-0 flex-1 truncate font-mono font-semibold">{selected.url}</span>
                  {selected.is_tunnel && (
                    <Badge variant="secondary" className="gap-1 text-[10px]">
                      <Shield className="size-3" /> HTTPS Tunnel
                    </Badge>
                  )}
                  <Button size="sm" variant="outline" className="h-7" onClick={() => replayInApiTester(selected)}>
                    <Send className="size-3" /> Replay in API Tester
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7"
                    onClick={() => {
                      setAiDrawerPromptDraft(
                        `Inspect this captured HTTP exchange and check headers, payloads, caching, security, or errors:\n${selected.method} ${selected.url} -> HTTP ${selected.status}\nRequest Headers: ${JSON.stringify(selected.req_headers)}\nResponse Headers: ${JSON.stringify(selected.res_headers)}\nResponse Body:\n${selected.res_body.slice(0, 4000)}`,
                      );
                      setContextualAiOpen(true);
                    }}
                  >
                    <Sparkles className="size-3 text-fuchsia-400" /> AI Inspect
                  </Button>
                </div>

                <div className="grid min-h-0 flex-1 grid-rows-2 divide-y divide-border">
                  <div className="overflow-auto p-3 space-y-2 text-xs">
                    <div className="font-semibold text-sky-400">Request Headers &amp; Body</div>
                    <pre className="rounded bg-card/60 p-2 font-mono text-[11px] whitespace-pre-wrap">
                      {JSON.stringify(selected.req_headers, null, 2)}
                    </pre>
                    {selected.req_body && (
                      <pre className="rounded bg-card/60 p-2 font-mono text-[11px] whitespace-pre-wrap">
                        {selected.req_body}
                      </pre>
                    )}
                  </div>
                  <div className="overflow-auto p-3 space-y-2 text-xs">
                    <div className="font-semibold text-emerald-400">Response Headers &amp; Body</div>
                    <pre className="rounded bg-card/60 p-2 font-mono text-[11px] whitespace-pre-wrap">
                      {JSON.stringify(selected.res_headers, null, 2)}
                    </pre>
                    <pre className="rounded bg-card/60 p-2 font-mono text-[11px] whitespace-pre-wrap">
                      {selected.res_body || "(Empty body)"}
                    </pre>
                  </div>
                </div>
              </>
            ) : (
              <div className="flex flex-1 items-center justify-center text-xs text-muted-foreground">
                Select a captured exchange to inspect request &amp; response details.
              </div>
            )}
          </div>
        </div>
      </div>
    </ToolShell>
  );
}
