import { useState } from "react";
import { ShieldCheck, Play, Sparkles, AlertTriangle, CheckCircle2, XCircle, Globe } from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { NativeNotice } from "@/components/NativeNotice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { invokeNative, isTauri } from "@/lib/platform";
import { usePlatformStore } from "@/stores/usePlatformStore";

interface AuditFinding {
  category: string;
  severity: "pass" | "warn" | "fail" | string;
  message: string;
}

interface WebAuditReport {
  url: string;
  finalUrl: string;
  title: string;
  score: number;
  durationMs: number;
  ttfbMs: number;
  domContentLoadedMs: number;
  loadMs: number;
  consoleErrors: string[];
  failedRequests: string[];
  securityHeaders: Record<string, string>;
  cookieCount: number;
  insecureCookies: string[];
  a11yIssues: string[];
  findings: AuditFinding[];
  screenshotB64: string;
}

export function WebAuditTool() {
  const { setContextualAiOpen, setAiDrawerPromptDraft, setToolSnapshot } = usePlatformStore();

  const [url, setUrl] = useState("http://localhost:5173/");
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<WebAuditReport | null>(null);

  const runAudit = async () => {
    if (!isTauri()) return toast.error("CDP Web Audit requires DevHelper Desktop (Tauri).");
    if (!url.trim()) return toast.error("Enter a URL to audit.");
    setBusy(true);
    try {
      const res = await invokeNative<WebAuditReport>("audit_webpage", { url, browserPath: null });
      setReport(res);
      setToolSnapshot("web-audit", {
        summary: `Web Audit ${res.finalUrl}: Score ${res.score}/100 (${res.findings.length} checks)`,
        payload: JSON.stringify({ score: res.score, findings: res.findings, a11yIssues: res.a11yIssues }, null, 2),
      });
      toast.success(`Audit finished — Score ${res.score}/100`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ToolShell
      toolId="web-audit"
      title="1-Click CDP Web & Security Auditor"
      description="Load any URL in headless Edge/Chrome via CDP and audit TTFB/load timings, JS console errors, 4xx/5xx assets, CSP/HSTS headers, cookies & WCAG accessibility."
      requiresNative
      fullBleed
      actions={
        report && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setAiDrawerPromptDraft(
                `Review this Web Audit report for ${report.finalUrl} (Score ${report.score}/100) and give concrete code fixes:\n\n${JSON.stringify(report.findings, null, 2)}\nFailed requests:\n${report.failedRequests.join("\n")}\nConsole errors:\n${report.consoleErrors.join("\n")}`,
              );
              setContextualAiOpen(true);
            }}
          >
            <Sparkles className="size-3.5 text-fuchsia-400" /> AI Fix Plan
          </Button>
        )
      }
    >
      <div className="flex h-full min-h-0 flex-col p-3 gap-3 overflow-auto">
        {!isTauri() && <NativeNotice what="Headless Chromium CDP site auditor" />}

        <div className="flex flex-wrap gap-2 rounded-lg border border-border bg-card p-3">
          <Globe className="self-center size-4 text-muted-foreground" />
          <Input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void runAudit()}
            placeholder="http://localhost:5173/ or https://staging.myapp.com/"
            className="h-8 flex-1 font-mono text-xs"
          />
          <Button size="sm" disabled={busy || !isTauri()} onClick={() => void runAudit()}>
            <Play className="size-3.5" /> {busy ? "Auditing…" : "Run Site Audit"}
          </Button>
        </div>

        {report ? (
          <div className="grid gap-3 lg:grid-cols-[1.2fr_1fr]">
            <div className="space-y-3">
              <div className="grid gap-2 sm:grid-cols-4">
                <div className="rounded-lg border border-border bg-card p-3">
                  <div className="text-[11px] text-muted-foreground">Health Score</div>
                  <div className={cn("text-2xl font-bold", report.score >= 85 ? "text-emerald-400" : report.score >= 60 ? "text-amber-400" : "text-rose-400")}>
                    {report.score}/100
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-card p-3">
                  <div className="text-[11px] text-muted-foreground">TTFB</div>
                  <div className="text-lg font-mono font-semibold">{report.ttfbMs.toFixed(0)} ms</div>
                </div>
                <div className="rounded-lg border border-border bg-card p-3">
                  <div className="text-[11px] text-muted-foreground">DOM Loaded</div>
                  <div className="text-lg font-mono font-semibold">{report.domContentLoadedMs.toFixed(0)} ms</div>
                </div>
                <div className="rounded-lg border border-border bg-card p-3">
                  <div className="text-[11px] text-muted-foreground">Cookies</div>
                  <div className="text-lg font-mono font-semibold">{report.cookieCount} ({report.insecureCookies.length} weak)</div>
                </div>
              </div>

              <div className="rounded-lg border border-border bg-card p-3 space-y-2 text-xs">
                <div className="flex items-center gap-2 font-semibold">
                  <ShieldCheck className="size-4 text-primary" /> Audit Findings ({report.findings.length})
                </div>
                {report.findings.map((f, i) => (
                  <div key={i} className="flex items-start gap-2 rounded border border-border/60 bg-background/40 px-2.5 py-2">
                    {f.severity === "pass" ? (
                      <CheckCircle2 className="mt-0.5 size-3.5 text-emerald-400 shrink-0" />
                    ) : f.severity === "fail" ? (
                      <XCircle className="mt-0.5 size-3.5 text-rose-400 shrink-0" />
                    ) : (
                      <AlertTriangle className="mt-0.5 size-3.5 text-amber-400 shrink-0" />
                    )}
                    <Badge variant="outline" className="text-[10px] shrink-0">{f.category}</Badge>
                    <span className="flex-1">{f.message}</span>
                  </div>
                ))}
              </div>

              <div className="rounded-lg border border-border bg-card p-3 space-y-1.5 text-xs">
                <div className="font-semibold">Security Headers Present</div>
                {Object.keys(report.securityHeaders).length === 0 ? (
                  <p className="text-muted-foreground">No strict security headers captured on main document response.</p>
                ) : (
                  Object.entries(report.securityHeaders).map(([k, v]) => (
                    <div key={k} className="font-mono text-[11px]">
                      <span className="text-sky-400">{k}:</span> <span className="text-muted-foreground">{v}</span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="space-y-3">
              {report.screenshotB64 && (
                <div className="rounded-lg border border-border bg-card p-2">
                  <div className="mb-1.5 text-xs font-semibold truncate">{report.title || report.finalUrl}</div>
                  <img src={`data:image/png;base64,${report.screenshotB64}`} alt="Audited page screenshot" className="w-full rounded border border-border" />
                </div>
              )}
              {(report.failedRequests.length > 0 || report.consoleErrors.length > 0) && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs space-y-1.5">
                  <div className="font-semibold text-rose-400">Runtime &amp; Asset Errors</div>
                  {[...report.consoleErrors, ...report.failedRequests].map((err, i) => (
                    <div key={i} className="font-mono text-[11px] break-all">{err}</div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-border py-16 text-xs text-muted-foreground">
            Enter a `localhost` dev server or staging URL and click <strong>Run Site Audit</strong> for an instant performance, header, cookie, console, and accessibility report.
          </div>
        )}
      </div>
    </ToolShell>
  );
}
