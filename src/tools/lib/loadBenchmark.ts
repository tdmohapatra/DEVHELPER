import { executeRequest } from "@/lib/http";
import type { HttpMethod } from "./apiTypes";

export interface LoadBenchmarkConfig {
  name: string;
  method: HttpMethod;
  url: string;
  headers: Record<string, string>;
  body?: string;
  virtualUsers: number;
  durationSeconds: number;
  timeoutMs: number;
  requestsPerSecondCap?: number;
}

export interface BenchmarkReport {
  id: string;
  name: string;
  url: string;
  method: HttpMethod;
  startedAt: number;
  elapsedMs: number;
  totalRequests: number;
  successCount: number;
  errorCount: number;
  timeoutCount: number;
  totalBytes: number;
  rps: number;
  throughputKbPerSec: number;
  errorRatePct: number;
  minMs: number;
  avgMs: number;
  p50Ms: number;
  p90Ms: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
  statusBreakdown: Record<string, number>;
}

export function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

export function computeBenchmarkMetrics(
  cfg: LoadBenchmarkConfig,
  latenciesMs: number[],
  statusBreakdown: Record<string, number>,
  totalBytes: number,
  timeoutCount: number,
  startedAt: number,
  elapsedMs: number
): BenchmarkReport {
  const sorted = [...latenciesMs].sort((a, b) => a - b);
  const totalRequests = latenciesMs.length;
  const successCount = Object.entries(statusBreakdown)
    .filter(([code]) => Number(code) >= 200 && Number(code) < 400)
    .reduce((acc, [, n]) => acc + n, 0);
  const errorCount = Math.max(0, totalRequests - successCount);
  const secs = Math.max(0.05, elapsedMs / 1000);
  const sum = sorted.reduce((a, b) => a + b, 0);

  return {
    id: crypto.randomUUID ? crypto.randomUUID() : String(startedAt),
    name: cfg.name || `${cfg.method} ${cfg.url}`,
    url: cfg.url,
    method: cfg.method,
    startedAt,
    elapsedMs: Math.round(elapsedMs),
    totalRequests,
    successCount,
    errorCount,
    timeoutCount,
    totalBytes,
    rps: Number((totalRequests / secs).toFixed(2)),
    throughputKbPerSec: Number(((totalBytes / 1024) / secs).toFixed(2)),
    errorRatePct: totalRequests ? Number(((errorCount / totalRequests) * 100).toFixed(2)) : 0,
    minMs: sorted[0] ?? 0,
    avgMs: totalRequests ? Math.round(sum / totalRequests) : 0,
    p50Ms: percentile(sorted, 50),
    p90Ms: percentile(sorted, 90),
    p95Ms: percentile(sorted, 95),
    p99Ms: percentile(sorted, 99),
    maxMs: sorted[sorted.length - 1] ?? 0,
    statusBreakdown,
  };
}

export interface LoadBenchmarkProgress {
  completed: number;
  rps: number;
  elapsedSecs: number;
  successCount: number;
  errorCount: number;
  p50: number;
}

export async function runLoadBenchmark(
  cfg: LoadBenchmarkConfig,
  signal: AbortSignal,
  onProgress?: (completed: number, rpsSoFar: number, stats?: LoadBenchmarkProgress) => void
): Promise<BenchmarkReport> {
  const startedAt = Date.now();
  const startPerf = performance.now();
  const endPerf = startPerf + Math.max(1, cfg.durationSeconds) * 1000;
  const vuCount = Math.min(64, Math.max(1, Math.round(cfg.virtualUsers)));
  const minSpacingMs =
    cfg.requestsPerSecondCap && cfg.requestsPerSecondCap > 0
      ? Math.max(1, Math.floor((1000 * vuCount) / cfg.requestsPerSecondCap))
      : 0;

  const latencies: number[] = [];
  const breakdown: Record<string, number> = {};
  let totalBytes = 0;
  let timeoutCount = 0;

  const worker = async () => {
    while (!signal.aborted && performance.now() < endPerf) {
      const reqStart = performance.now();
      try {
        const res = await executeRequest(
          {
            method: cfg.method,
            url: cfg.url,
            headers: cfg.headers,
            body: cfg.body,
          },
          signal,
          { timeoutMs: cfg.timeoutMs || 10000, followRedirects: true }
        );
        latencies.push(res.timeMs);
        totalBytes += res.sizeBytes;
        const key = String(res.status);
        breakdown[key] = (breakdown[key] ?? 0) + 1;
      } catch (err) {
        if (signal.aborted) break;
        const msg = err instanceof Error ? err.message : String(err);
        const isTimeout = /timed out|timeout|abort/i.test(msg);
        if (isTimeout) timeoutCount += 1;
        latencies.push(Math.round(performance.now() - reqStart));
        const key = isTimeout ? "TIMEOUT" : "NET_ERR";
        breakdown[key] = (breakdown[key] ?? 0) + 1;
      }

      if (onProgress) {
        const elapsed = Math.max(0.05, (performance.now() - startPerf) / 1000);
        const rps = Number((latencies.length / elapsed).toFixed(1));
        const successes = Object.entries(breakdown)
          .filter(([k]) => Number(k) >= 200 && Number(k) < 400)
          .reduce((a, [, v]) => a + v, 0);
        const errs = latencies.length - successes;
        const p50 = latencies.length > 0 ? [...latencies].sort((a, b) => a - b)[Math.floor(latencies.length / 2)] : 0;
        onProgress(latencies.length, rps, {
          completed: latencies.length,
          rps,
          elapsedSecs: Number(elapsed.toFixed(1)),
          successCount: successes,
          errorCount: errs,
          p50,
        });
      }

      if (minSpacingMs > 0) {
        const spent = performance.now() - reqStart;
        if (spent < minSpacingMs) {
          await new Promise((r) => setTimeout(r, minSpacingMs - spent));
        }
      }
    }
  };

  await Promise.all(Array.from({ length: vuCount }, () => worker()));
  return computeBenchmarkMetrics(
    cfg,
    latencies,
    breakdown,
    totalBytes,
    timeoutCount,
    startedAt,
    performance.now() - startPerf
  );
}
