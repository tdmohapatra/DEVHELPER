import { useCallback, useEffect, useState } from "react";
import { Play, Plus, RefreshCw, Send, Square, Trash2 } from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { CopyButton } from "@/components/CopyButton";
import { toast } from "@/components/ui/toast";
import { invokeNative, isTauri } from "@/lib/platform";
import { useAppStore } from "@/stores/useAppStore";
import { usePlatformStore } from "@/stores/usePlatformStore";

interface MockRoute {
  id: string;
  method: string;
  path: string;
  status: number;
  delay_ms: number;
  content_type: string;
  body: string;
  enabled: boolean;
}

interface CapturedWebhook {
  id: string;
  received_at: number;
  method: string;
  path: string;
  query: string;
  headers: Record<string, string>;
  body: string;
  matched_route?: string | null;
  response_status: number;
}

interface MockServerStatus {
  running: boolean;
  port?: number | null;
  routes_count: number;
  captured_count: number;
}

const HTTP_CODES = [200, 201, 204, 400, 401, 404, 500];

export function MockServerStudio() {
  const openTool = useAppStore((s) => s.openTool);
  const { setMockServerRunningPort, dispatchHandoff, setToolSnapshot } = usePlatformStore();

  const [port, setPort] = useState(5099);
  const [status, setStatus] = useState<MockServerStatus>({ running: false, port: null, routes_count: 1, captured_count: 0 });
  const [routes, setRoutes] = useState<MockRoute[]>([
    {
      id: "default-health",
      method: "GET",
      path: "/health",
      status: 200,
      delay_ms: 0,
      content_type: "application/json",
      body: '{\n  "status": "ok",\n  "service": "DevHelper Mock Server"\n}',
      enabled: true,
    },
  ]);
  const [captured, setCaptured] = useState<CapturedWebhook[]>([]);
  const [selectedCaptureId, setSelectedCaptureId] = useState<string | null>(null);
  const [tab, setTab] = useState<"routes" | "captured">("routes");

  // New/edit route draft
  const [method, setMethod] = useState("POST");
  const [path, setPath] = useState("/webhooks/stripe");
  const [respCode, setRespCode] = useState(201);
  const [delayMs, setDelayMs] = useState(50);
  const [respBody, setRespBody] = useState('{\n  "received": true,\n  "id": "evt_1001"\n}');

  const refresh = useCallback(async () => {
    if (!isTauri()) return;
    try {
      const [st, rt, cap] = await Promise.all([
        invokeNative<MockServerStatus>("mock_server_status"),
        invokeNative<MockRoute[]>("list_mock_routes"),
        invokeNative<CapturedWebhook[]>("list_captured_webhooks"),
      ]);
      setStatus(st);
      setMockServerRunningPort(st.running ? (st.port ?? null) : null);
      setRoutes(rt);
      setCaptured(cap);
    } catch {
      // Ignore polling error if shutting down
    }
  }, [setMockServerRunningPort]);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), 2000);
    return () => clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    setToolSnapshot("mock-server", {
      summary: status.running ? `Mock HTTP server running on 127.0.0.1:${status.port}` : "Mock HTTP server stopped",
      payload: `Routes: ${routes.length}, Captured webhooks: ${captured.length}`,
    });
  }, [status, routes.length, captured.length, setToolSnapshot]);

  const startServer = async () => {
    if (!isTauri()) return toast.error("Local TCP HTTP mock server requires DevHelper Desktop (Tauri).");
    try {
      const st = await invokeNative<MockServerStatus>("start_mock_server", { port });
      setStatus(st);
      setMockServerRunningPort(st.port ?? null);
      toast.success(`Mock server listening on http://127.0.0.1:${st.port}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const stopServer = async () => {
    if (!isTauri()) return;
    const st = await invokeNative<MockServerStatus>("stop_mock_server");
    setStatus(st);
    setMockServerRunningPort(null);
    toast.success("Mock server stopped");
  };

  const saveRoute = async () => {
    const newRoute: MockRoute = {
      id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
      method,
      path: path.startsWith("/") ? path : `/${path}`,
      status: respCode,
      delay_ms: Math.max(0, delayMs),
      content_type: "application/json",
      body: respBody,
      enabled: true,
    };
    if (isTauri()) {
      const updated = await invokeNative<MockRoute[]>("upsert_mock_route", { route: newRoute });
      setRoutes(updated);
    } else {
      setRoutes((prev) => [newRoute, ...prev]);
    }
    toast.success(`Saved mock route ${newRoute.method} ${newRoute.path}`);
  };

  const removeRoute = async (id: string) => {
    if (isTauri()) {
      const updated = await invokeNative<MockRoute[]>("delete_mock_route", { id });
      setRoutes(updated);
    } else {
      setRoutes((prev) => prev.filter((r) => r.id !== id));
    }
  };

  const clearCaptured = async () => {
    if (isTauri()) await invokeNative("clear_captured_webhooks");
    setCaptured([]);
    setSelectedCaptureId(null);
  };

  const replayInApiTester = (cap: CapturedWebhook) => {
    const base = status.port ? `http://127.0.0.1:${status.port}` : `http://127.0.0.1:${port}`;
    dispatchHandoff({
      kind: "api-request",
      name: `Replay ${cap.method} ${cap.path}`,
      method: cap.method,
      url: `${base}${cap.path}${cap.query ? `?${cap.query}` : ""}`,
      headers: cap.headers,
      body: cap.body,
    });
    openTool("api-tester");
  };

  const selectedCapture = captured.find((c) => c.id === selectedCaptureId) ?? captured[0] ?? null;

  return (
    <ToolShell
      toolId="mock-server"
      title="Webhook Receiver & Mock API Server"
      description="Run a local HTTP server to capture webhooks, configure mock routes, status codes, delays, and replay payloads"
      requiresNative
      actions={
        <div className="flex items-center gap-2">
          <Badge variant={status.running ? "success" : "outline"}>
            {status.running ? `Listening 127.0.0.1:${status.port}` : "Stopped"}
          </Badge>
          {status.running ? (
            <Button size="sm" variant="destructive" onClick={stopServer}>
              <Square className="mr-1 size-3.5" /> Stop
            </Button>
          ) : (
            <Button size="sm" onClick={startServer}>
              <Play className="mr-1 size-3.5" /> Start Server
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card p-3">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-medium">Bind Port:</span>
            <Input
              type="number"
              value={port}
              onChange={(e) => setPort(Number(e.target.value) || 5099)}
              className="h-8 w-28 font-mono text-xs"
            />
          </div>
          <code className="rounded bg-muted px-2 py-1 text-xs">
            http://127.0.0.1:{status.port ?? port}/webhooks/stripe
          </code>
          <CopyButton value={`http://127.0.0.1:${status.port ?? port}`} />
          <div className="ml-auto flex gap-1.5">
            <Button size="sm" variant={tab === "routes" ? "secondary" : "ghost"} onClick={() => setTab("routes")}>
              Mock Routes ({routes.length})
            </Button>
            <Button size="sm" variant={tab === "captured" ? "secondary" : "ghost"} onClick={() => setTab("captured")}>
              Captured Requests ({captured.length})
            </Button>
            <Button size="icon" variant="ghost" onClick={() => void refresh()} title="Refresh">
              <RefreshCw className="size-3.5" />
            </Button>
          </div>
        </div>

        {tab === "routes" ? (
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-3 rounded-lg border border-border bg-card p-4">
              <h2 className="text-sm font-semibold">Add Mock Endpoint</h2>
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value)}
                  className="h-9 rounded-md border border-border bg-background px-2 text-xs"
                >
                  {["*", "GET", "POST", "PUT", "PATCH", "DELETE"].map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
                <Input value={path} onChange={(e) => setPath(e.target.value)} placeholder="/api/orders" className="col-span-2 text-xs font-mono" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] text-muted-foreground">HTTP Status</label>
                  <select
                    value={respCode}
                    onChange={(e) => setRespCode(Number(e.target.value))}
                    className="mt-1 h-9 w-full rounded-md border border-border bg-background px-2 text-xs"
                  >
                    {HTTP_CODES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] text-muted-foreground">Artificial Delay (ms)</label>
                  <Input
                    type="number"
                    value={delayMs}
                    onChange={(e) => setDelayMs(Number(e.target.value) || 0)}
                    className="mt-1 h-9 text-xs font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="text-[11px] text-muted-foreground">Response JSON / XML / Raw Body</label>
                <Textarea mono value={respBody} onChange={(e) => setRespBody(e.target.value)} className="mt-1 h-44 text-xs" />
              </div>
              <Button size="sm" onClick={saveRoute}>
                <Plus className="mr-1 size-3.5" /> Save Mock Route
              </Button>
            </div>

            <div className="space-y-2 rounded-lg border border-border bg-card p-4">
              <h2 className="text-sm font-semibold">Configured Endpoints</h2>
              {routes.map((r) => (
                <div key={r.id} className="flex items-start justify-between gap-2 rounded-md border border-border/80 bg-background/60 p-2.5 text-xs">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Badge variant="outline">{r.method}</Badge>
                      <span className="font-mono font-medium">{r.path}</span>
                      <Badge variant={r.status < 400 ? "success" : "destructive"}>{r.status}</Badge>
                      {r.delay_ms > 0 && <Badge variant="secondary">{r.delay_ms}ms</Badge>}
                    </div>
                    <pre className="mt-1.5 max-h-16 overflow-hidden truncate font-mono text-[11px] text-muted-foreground">{r.body}</pre>
                  </div>
                  <Button size="icon" variant="ghost" onClick={() => void removeRoute(r.id)}>
                    <Trash2 className="size-3.5 text-destructive" />
                  </Button>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="space-y-2 rounded-lg border border-border bg-card p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Incoming Requests</span>
                <Button size="sm" variant="ghost" onClick={clearCaptured}>
                  Clear
                </Button>
              </div>
              {captured.length === 0 ? (
                <p className="py-8 text-center text-xs text-muted-foreground">
                  No requests captured yet. Send HTTP traffic to http://127.0.0.1:{status.port ?? port}/...
                </p>
              ) : (
                <div className="space-y-1.5 max-h-[460px] overflow-auto">
                  {captured.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelectedCaptureId(c.id)}
                      className={`w-full rounded-md border p-2 text-left text-xs ${selectedCapture?.id === c.id ? "border-primary bg-primary/10" : "border-border hover:bg-muted/50"}`}
                    >
                      <div className="flex items-center justify-between">
                        <Badge variant="outline">{c.method}</Badge>
                        <Badge variant={c.response_status < 400 ? "success" : "destructive"}>{c.response_status}</Badge>
                      </div>
                      <div className="mt-1 truncate font-mono font-medium">{c.path}</div>
                      <div className="text-[10px] text-muted-foreground">{new Date(c.received_at).toLocaleTimeString()}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="lg:col-span-2 rounded-lg border border-border bg-card p-4">
              {selectedCapture ? (
                <div className="space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-mono font-semibold text-sm">
                      {selectedCapture.method} {selectedCapture.path}
                      {selectedCapture.query ? `?${selectedCapture.query}` : ""}
                    </div>
                    <Button size="sm" onClick={() => replayInApiTester(selectedCapture)}>
                      <Send className="mr-1 size-3.5" /> Replay in API Tester
                    </Button>
                  </div>
                  <div>
                    <div className="mb-1 font-semibold text-muted-foreground">Headers</div>
                    <pre className="max-h-36 overflow-auto rounded bg-muted/50 p-2 font-mono text-[11px]">
                      {JSON.stringify(selectedCapture.headers, null, 2)}
                    </pre>
                  </div>
                  <div>
                    <div className="mb-1 font-semibold text-muted-foreground">Body</div>
                    <pre className="max-h-64 overflow-auto rounded bg-muted/50 p-2 font-mono text-[11px]">
                      {selectedCapture.body || "(empty body)"}
                    </pre>
                  </div>
                </div>
              ) : (
                <p className="py-12 text-center text-xs text-muted-foreground">Select a captured webhook request to inspect headers and payload.</p>
              )}
            </div>
          </div>
        )}
      </div>
    </ToolShell>
  );
}
