import { useMemo, useRef, useState } from "react";
import { BarChart3, Play, Square, Download, Activity, Zap, CheckCircle2, AlertTriangle, Clock } from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/components/ui/toast";
import { HTTP_METHODS, type HttpMethod } from "@/tools/lib/apiTypes";
import { runLoadBenchmark, type BenchmarkReport, type LoadBenchmarkProgress } from "@/tools/lib/loadBenchmark";
import { useApiStore } from "@/stores/useApiStore";
import { usePlatformStore } from "@/stores/usePlatformStore";

interface BenchmarkPreset {
  name: string;
  method: HttpMethod;
  url: string;
  headers: Record<string, string>;
  body?: string;
  vus: number;
  duration: number;
}

const PRESETS: BenchmarkPreset[] = [
  {
    name: "HTTPBin GET (Standard Echo)",
    method: "GET",
    url: "https://httpbin.org/get",
    headers: { Accept: "application/json" },
    vus: 8,
    duration: 5,
  },
  {
    name: "Local Mock Server (:4040)",
    method: "GET",
    url: "http://127.0.0.1:4040/api/mock",
    headers: { Accept: "application/json" },
    vus: 12,
    duration: 5,
  },
  {
    name: "JSONPlaceholder Post (:443)",
    method: "GET",
    url: "https://jsonplaceholder.typicode.com/posts/1",
    headers: { Accept: "application/json" },
    vus: 8,
    duration: 5,
  },
  {
    name: "FHIR R4 Capability Statement",
    method: "GET",
    url: "https://hapi.fhir.org/baseR4/metadata",
    headers: { Accept: "application/fhir+json" },
    vus: 4,
    duration: 5,
  },
  {
    name: "HTTPBin POST Echo",
    method: "POST",
    url: "https://httpbin.org/post",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: '{\n  "benchmark": "load-test",\n  "timestamp": 123456\n}',
    vus: 6,
    duration: 5,
  },
];

export function LoadBenchmarker() {
  const requestsMap = useApiStore((s) => s.requests);
  const savedRequests = useMemo(() => Object.values(requestsMap), [requestsMap]);
  const { setToolSnapshot, recordAudit, executionMode } = usePlatformStore();

  const [name, setName] = useState("API Baseline Load Test");
  const [method, setMethod] = useState<HttpMethod>("GET");
  const [url, setUrl] = useState("https://httpbin.org/get");
  const [headersJson, setHeadersJson] = useState('{\n  "Accept": "application/json"\n}');
  const [body, setBody] = useState("");
  const [vus, setVus] = useState(8);
  const [durationSecs, setDurationSecs] = useState(5);
  const [rpsCap, setRpsCap] = useState(0);
  const [timeoutMs, setTimeoutMs] = useState(10000);

  const [running, setRunning] = useState(false);
  const [liveStats, setLiveStats] = useState<LoadBenchmarkProgress | null>(null);
  const [reports, setReports] = useState<BenchmarkReport[]>([]);
  const abortRef = useRef<AbortController | null>(null);

  const applyPreset = (p: BenchmarkPreset) => {
    setName(`Load: ${p.name}`);
    setMethod(p.method);
    setUrl(p.url);
    setHeadersJson(JSON.stringify(p.headers, null, 2));
    setBody(p.body || "");
    setVus(p.vus);
    setDurationSecs(p.duration);
    toast.info(`Loaded preset: ${p.name}`);
  };

  const loadSavedRequest = (id: string) => {
    const req = savedRequests.find((r) => r.id === id);
    if (!req) return;
    setName(`Load: ${req.name}`);
    setMethod(req.method);
    setUrl(req.url);
    const hdrObj: Record<string, string> = {};
    for (const h of req.headers) if (h.enabled && h.key) hdrObj[h.key] = h.value;
    setHeadersJson(JSON.stringify(hdrObj, null, 2));
    setBody(req.body);
  };

  const start = async () => {
    if (!url.trim()) return toast.error("Target URL required");
    let headers: Record<string, string> = {};
    try {
      headers = JSON.parse(headersJson || "{}");
    } catch {
      return toast.error("Headers must be valid JSON");
    }

    const ac = new AbortController();
    abortRef.current = ac;
    setRunning(true);
    setLiveStats({ completed: 0, rps: 0, elapsedSecs: 0, successCount: 0, errorCount: 0, p50: 0 });

    try {
      const report = await runLoadBenchmark(
        {
          name,
          method,
          url,
          headers,
          body: ["GET", "HEAD"].includes(method) ? undefined : body,
          virtualUsers: vus,
          durationSeconds: durationSecs,
          timeoutMs,
          requestsPerSecondCap: rpsCap > 0 ? rpsCap : undefined,
        },
        ac.signal,
        (_count, _rps, stats) => {
          if (stats) setLiveStats(stats);
        }
      );

      if (report.totalRequests > 0) {
        setReports((prev) => [report, ...prev]);
        setToolSnapshot("load-benchmarker", {
          summary: `Last run: ${report.totalRequests} reqs @ ${report.rps} RPS, p95=${report.p95Ms}ms`,
          payload: JSON.stringify(report, null, 2),
        });
        recordAudit({
          actor: "tool",
          toolId: "load-benchmarker",
          action: "load_benchmark_completed",
          detail: `${method} ${url} -> ${report.totalRequests} reqs, ${report.rps} RPS`,
          mode: executionMode,
          status: "completed",
        });
        if (ac.signal.aborted) {
          toast.info(`Benchmark stopped early: recorded ${report.totalRequests} completed requests`);
        } else {
          toast.success(`Benchmark complete: ${report.totalRequests} reqs @ ${report.rps} RPS (p95: ${report.p95Ms}ms)`);
        }
      } else {
        toast.info("Benchmark stopped before any requests completed");
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setRunning(false);
      setLiveStats(null);
    }
  };

  const exportLatest = () => {
    if (!reports[0]) return;
    const blob = new Blob([JSON.stringify(reports[0], null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `benchmark-${reports[0].id.slice(0, 8)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const latest = reports[0];

  return (
    <ToolShell
      toolId="load-benchmarker"
      title="API Load & Latency Benchmarker"
      description="Concurrent HTTP load runner measuring RPS, throughput, error rates, p50/p90/p95/p99 latency & run comparisons"
      actions={
        <div className="flex items-center gap-2">
          {latest && (
            <Button size="sm" variant="outline" onClick={exportLatest}>
              <Download className="mr-1 size-3.5" /> Export Report
            </Button>
          )}
          {running ? (
            <Button size="sm" variant="destructive" onClick={() => abortRef.current?.abort()}>
              <Square className="mr-1 size-3.5" /> Stop Run ({liveStats?.completed ?? 0} reqs)
            </Button>
          ) : (
            <Button size="sm" onClick={start}>
              <Play className="mr-1 size-3.5" /> Run Benchmark
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-4">
        {/* Quick Presets Bar */}
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card/60 p-2.5 text-xs">
          <span className="flex items-center gap-1 font-semibold text-muted-foreground">
            <Zap className="size-3.5 text-amber-400" /> Presets:
          </span>
          {PRESETS.map((p) => (
            <button
              key={p.name}
              type="button"
              disabled={running}
              onClick={() => applyPreset(p)}
              className="rounded-md border border-border/80 bg-background px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-secondary disabled:opacity-50"
            >
              {p.name}
            </button>
          ))}
        </div>

        {/* Live Running Status Panel */}
        {running && liveStats && (
          <div className="rounded-lg border border-primary/40 bg-primary/5 p-4 animate-in fade-in">
            <div className="flex items-center justify-between pb-2">
              <span className="flex items-center gap-2 text-xs font-semibold text-primary">
                <Activity className="size-4 animate-pulse text-primary" /> Executing Benchmark: {vus} Virtual Users
              </span>
              <span className="flex items-center gap-1 font-mono text-xs text-muted-foreground">
                <Clock className="size-3.5" /> {liveStats.elapsedSecs}s / {durationSecs}s
              </span>
            </div>
            {/* Progress Bar */}
            <div className="mb-3 h-2 w-full overflow-hidden rounded-full bg-secondary">
              <div
                className="h-full bg-primary transition-all duration-300"
                style={{ width: `${Math.min(100, Math.round((liveStats.elapsedSecs / Math.max(1, durationSecs)) * 100))}%` }}
              />
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 text-center">
              <div className="rounded border border-border bg-card p-2">
                <div className="text-[10px] text-muted-foreground uppercase">Requests Sent</div>
                <div className="text-base font-bold font-mono text-foreground">{liveStats.completed}</div>
              </div>
              <div className="rounded border border-border bg-card p-2">
                <div className="text-[10px] text-muted-foreground uppercase">Current RPS</div>
                <div className="text-base font-bold font-mono text-emerald-400">{liveStats.rps}</div>
              </div>
              <div className="rounded border border-border bg-card p-2">
                <div className="text-[10px] text-muted-foreground uppercase">p50 Latency</div>
                <div className="text-base font-bold font-mono text-cyan-400">{liveStats.p50} ms</div>
              </div>
              <div className="rounded border border-border bg-card p-2">
                <div className="text-[10px] text-muted-foreground uppercase flex items-center justify-center gap-1">
                  <CheckCircle2 className="size-3 text-emerald-500" /> Success (2xx/3xx)
                </div>
                <div className="text-base font-bold font-mono text-emerald-400">{liveStats.successCount}</div>
              </div>
              <div className="rounded border border-border bg-card p-2">
                <div className="text-[10px] text-muted-foreground uppercase flex items-center justify-center gap-1">
                  <AlertTriangle className="size-3 text-rose-500" /> Errors / Drops
                </div>
                <div className="text-base font-bold font-mono text-rose-400">{liveStats.errorCount}</div>
              </div>
            </div>
          </div>
        )}

        <div className="grid gap-4 rounded-lg border border-border bg-card p-4 lg:grid-cols-3">
          <div className="space-y-2 lg:col-span-2">
            <div className="flex flex-wrap gap-2">
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as HttpMethod)}
                className="h-9 rounded-md border border-border bg-background px-2 text-xs font-semibold"
              >
                {HTTP_METHODS.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
              <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://..." className="flex-1 font-mono text-xs" />
              {savedRequests.length > 0 && (
                <select
                  defaultValue=""
                  onChange={(e) => e.target.value && loadSavedRequest(e.target.value)}
                  className="h-9 rounded-md border border-border bg-background px-2 text-xs"
                >
                  <option value="">Import from API Collection...</option>
                  {savedRequests.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.method} · {r.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <Textarea value={headersJson} onChange={(e) => setHeadersJson(e.target.value)} placeholder="Headers JSON" className="h-24 text-xs font-mono" />
              <Textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder="Optional request body (POST/PUT/PATCH)" className="h-24 text-xs font-mono" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs content-start">
            <div className="col-span-2">
              <label className="text-muted-foreground">Run Name</label>
              <Input value={name} onChange={(e) => setName(e.target.value)} className="mt-1 h-8 text-xs" />
            </div>
            <div>
              <label className="text-muted-foreground">Virtual Users (1-64)</label>
              <Input type="number" value={vus} onChange={(e) => setVus(Number(e.target.value) || 1)} className="mt-1 h-8 text-xs font-mono" />
            </div>
            <div>
              <label className="text-muted-foreground">Duration (sec)</label>
              <Input type="number" value={durationSecs} onChange={(e) => setDurationSecs(Number(e.target.value) || 1)} className="mt-1 h-8 text-xs font-mono" />
            </div>
            <div>
              <label className="text-muted-foreground">RPS Cap (0 = max)</label>
              <Input type="number" value={rpsCap} onChange={(e) => setRpsCap(Number(e.target.value) || 0)} className="mt-1 h-8 text-xs font-mono" />
            </div>
            <div>
              <label className="text-muted-foreground">Timeout (ms)</label>
              <Input type="number" value={timeoutMs} onChange={(e) => setTimeoutMs(Number(e.target.value) || 10000)} className="mt-1 h-8 text-xs font-mono" />
            </div>
          </div>
        </div>

        {latest && (
          <div className="grid gap-3 sm:grid-cols-4 lg:grid-cols-7">
            {[
              ["Total Reqs", String(latest.totalRequests)],
              ["RPS", String(latest.rps)],
              ["Throughput", `${latest.throughputKbPerSec} KB/s`],
              ["Error Rate", `${latest.errorRatePct}%`],
              ["p50", `${latest.p50Ms} ms`],
              ["p95", `${latest.p95Ms} ms`],
              ["p99", `${latest.p99Ms} ms`],
            ].map(([label, val]) => (
              <div key={label} className="rounded-lg border border-border bg-card p-3">
                <div className="text-[11px] text-muted-foreground">{label}</div>
                <div className="mt-1 text-lg font-semibold font-mono">{val}</div>
              </div>
            ))}
          </div>
        )}

        <div className="rounded-lg border border-border bg-card p-4">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
            <BarChart3 className="size-4 text-primary" />
            Benchmark Run History & Comparison ({reports.length})
          </div>
          {reports.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">Execute a benchmark run to compare latency percentiles and throughput across iterations.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-3">Name</th>
                    <th className="py-2 pr-3">Requests</th>
                    <th className="py-2 pr-3">RPS</th>
                    <th className="py-2 pr-3">Error %</th>
                    <th className="py-2 pr-3">p50</th>
                    <th className="py-2 pr-3">p90</th>
                    <th className="py-2 pr-3">p95</th>
                    <th className="py-2 pr-3">p99</th>
                    <th className="py-2">Status Codes</th>
                  </tr>
                </thead>
                <tbody>
                  {reports.map((r) => (
                    <tr key={r.id} className="border-b border-border/50 last:border-0 font-mono">
                      <td className="py-2 pr-3 font-sans font-medium">{r.name}</td>
                      <td className="py-2 pr-3">{r.totalRequests}</td>
                      <td className="py-2 pr-3 text-emerald-400">{r.rps}</td>
                      <td className="py-2 pr-3">{r.errorRatePct}%</td>
                      <td className="py-2 pr-3">{r.p50Ms}ms</td>
                      <td className="py-2 pr-3">{r.p90Ms}ms</td>
                      <td className="py-2 pr-3">{r.p95Ms}ms</td>
                      <td className="py-2 pr-3">{r.p99Ms}ms</td>
                      <td className="py-2">
                        <div className="flex flex-wrap gap-1">
                          {Object.entries(r.statusBreakdown).map(([k, n]) => (
                            <Badge key={k} variant="outline" className="text-[10px]">
                              {k}: {n}
                            </Badge>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </ToolShell>
  );
}
