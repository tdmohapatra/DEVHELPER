import { useState } from "react";
import { Rocket, ShieldCheck, FolderOpen, CheckCircle2, XCircle, AlertTriangle, Sparkles, Play } from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { NativeNotice } from "@/components/NativeNotice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { CopyButton } from "@/components/CopyButton";
import { toast } from "@/components/ui/toast";
import { invokeNative, isTauri } from "@/lib/platform";
import { useAppStore } from "@/stores/useAppStore";
import { usePlatformStore } from "@/stores/usePlatformStore";

interface GateCheck {
  name: string;
  status: "pass" | "warn" | "fail";
  detail: string;
}

interface DetectedTask {
  id: string;
  label: string;
  runner: string;
  args: string[];
  cwd: string;
  kind: string;
}

export function ReleaseStackTool() {
  const openTool = useAppStore((s) => s.openTool);
  const { activeProfile, setContextualAiOpen, setAiDrawerPromptDraft, setToolSnapshot } =
    usePlatformStore();

  const [tab, setTab] = useState<"gate" | "stack">("gate");
  const [rootPath, setRootPath] = useState(
    () => activeProfile?.path || "D:\\WORK ZONE\\MY PROJ\\DEV HELPER TOOL\\DEVHELPER",
  );
  const [healthUrl, setHealthUrl] = useState("http://localhost:5173/");
  const [running, setRunning] = useState(false);
  const [checks, setChecks] = useState<GateCheck[]>([]);
  const [tasks, setTasks] = useState<DetectedTask[]>([]);

  const runReadinessGate = async () => {
    if (!isTauri()) return toast.error("Pre-Release Readiness Gate requires DevHelper Desktop (Tauri).");
    setRunning(true);
    const out: GateCheck[] = [];
    try {
      // 1. Git cleanliness
      const gitSt = await invokeNative<string>("git_exec", {
        repoPath: rootPath,
        args: ["status", "--porcelain=v1"],
        confirmed: false,
      }).catch(() => null);
      if (gitSt === null) {
        out.push({ name: "Git Repository", status: "warn", detail: "Not a Git repo or git CLI unavailable" });
      } else if (gitSt.trim()) {
        const count = gitSt.trim().split(/\r?\n/).length;
        out.push({ name: "Git Working Tree", status: "warn", detail: `${count} uncommitted change(s) pending` });
      } else {
        out.push({ name: "Git Working Tree", status: "pass", detail: "Clean working tree (all changes committed)" });
      }

      // 2. Project metadata & sensitive files
      const meta = await invokeNative<{
        detected_stacks: string[];
        sensitive_files: string[];
        artifact_dirs: unknown[];
      }>("detect_project_meta", { root: rootPath });
      out.push({
        name: "Detected Stack",
        status: "pass",
        detail: meta.detected_stacks.length ? meta.detected_stacks.join(", ") : "Generic project",
      });
      out.push(
        meta.sensitive_files.length > 0
          ? {
              name: "Secret / .env Exposure Scan",
              status: "warn",
              detail: `${meta.sensitive_files.length} sensitive file(s) found (verify .gitignore)`,
            }
          : { name: "Secret / .env Exposure Scan", status: "pass", detail: "No unexpected sensitive dotfiles surfaced" },
      );

      // 3. Scan runnable tasks & execute primary build/test check if found
      const foundTasks = await invokeNative<DetectedTask[]>("scan_project_tasks", { root: rootPath });
      setTasks(foundTasks);
      const verifyTask =
        foundTasks.find((t) => t.kind === "test") ??
        foundTasks.find((t) => t.label.includes("typecheck") || t.label.includes("check") || t.kind === "build");

      if (verifyTask) {
        const res = await invokeNative<{ ok: boolean; exit_code: number; duration_ms: number; stderr: string }>(
          "run_project_task",
          { runner: verifyTask.runner, args: verifyTask.args, cwd: verifyTask.cwd },
        );
        out.push({
          name: `Automated Check (${verifyTask.label})`,
          status: res.ok ? "pass" : "fail",
          detail: res.ok ? `Passed in ${res.duration_ms} ms` : `Failed with exit ${res.exit_code}: ${res.stderr.slice(0, 140)}`,
        });
      } else {
        out.push({ name: "Automated Test/Build", status: "warn", detail: "No test/build script auto-detected" });
      }

      // 4. Dependency count check
      const deps = await invokeNative<unknown[]>("audit_project_dependencies", { root: rootPath });
      out.push({
        name: "Dependency Manifests",
        status: "pass",
        detail: `${deps.length} declared package(s) scanned across manifests`,
      });

      setChecks(out);
      setToolSnapshot("release-gate", {
        summary: `Release Gate: ${out.filter((c) => c.status === "fail").length} fail, ${out.filter((c) => c.status === "warn").length} warn`,
        payload: out.map((c) => `[${c.status.toUpperCase()}] ${c.name}: ${c.detail}`).join("\n"),
      });
      toast.success("Completed Pre-Release Readiness Gate");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setRunning(false);
    }
  };

  const failCount = checks.filter((c) => c.status === "fail").length;
  const warnCount = checks.filter((c) => c.status === "warn").length;
  const markdownReport = checks
    .map((c) => `- **${c.status.toUpperCase()}** \`${c.name}\`: ${c.detail}`)
    .join("\n");

  return (
    <ToolShell
      toolId="release-gate"
      title="Pre-Release Gate & 1-Click Stack Orchestrator"
      description="Run a Go/No-Go readiness gate (Git state, build/tests, secrets scan, dependencies) and orchestrate local project tasks/services in one place."
      requiresNative
      fullBleed
      actions={
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant={tab === "gate" ? "default" : "outline"} onClick={() => setTab("gate")}>
            <ShieldCheck className="size-3.5" /> Release Gate
          </Button>
          <Button size="sm" variant={tab === "stack" ? "default" : "outline"} onClick={() => setTab("stack")}>
            <Rocket className="size-3.5" /> Stack Orchestrator
          </Button>
        </div>
      }
    >
      <div className="flex h-full min-h-0 flex-col p-3 gap-3 overflow-auto">
        {!isTauri() && <NativeNotice what="Executing workspace release checks and stack scripts" />}

        <div className="flex flex-wrap gap-2 rounded-lg border border-border bg-card p-3">
          <Input value={rootPath} onChange={(e) => setRootPath(e.target.value)} className="h-8 min-w-[240px] flex-1 font-mono text-xs" />
          {isTauri() && (
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                const p = await invokeNative<string | null>("pick_folder", { title: "Select Project Root" });
                if (p) setRootPath(p);
              }}
            >
              <FolderOpen className="size-3.5" /> Browse
            </Button>
          )}
          <Button size="sm" disabled={running || !isTauri()} onClick={() => void runReadinessGate()}>
            <Play className="size-3.5" /> {running ? "Running Gate…" : "Run Release Gate"}
          </Button>
        </div>

        {tab === "gate" ? (
          checks.length > 0 ? (
            <div className="space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card p-3">
                <div className="flex items-center gap-2">
                  <Badge variant={failCount > 0 ? "destructive" : warnCount > 0 ? "warning" : "success"}>
                    {failCount > 0 ? "NO-GO" : warnCount > 0 ? "GO WITH WARNINGS" : "GO FOR RELEASE"}
                  </Badge>
                  <span className="text-muted-foreground">
                    {checks.length} checks · {failCount} failed · {warnCount} warnings
                  </span>
                </div>
                <div className="flex gap-1.5">
                  <CopyButton value={markdownReport} label="Copy Markdown" size="sm" variant="outline" />
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setAiDrawerPromptDraft(`Review this Pre-Release Readiness Gate output and advise if safe to ship:\n\n${markdownReport}`);
                      setContextualAiOpen(true);
                    }}
                  >
                    <Sparkles className="size-3.5 text-fuchsia-400" /> AI Sign-Off
                  </Button>
                </div>
              </div>

              <div className="space-y-2">
                {checks.map((c, i) => (
                  <div key={i} className="flex items-center gap-3 rounded-lg border border-border bg-card/60 px-3 py-2.5">
                    {c.status === "pass" ? (
                      <CheckCircle2 className="size-4 text-emerald-400 shrink-0" />
                    ) : c.status === "fail" ? (
                      <XCircle className="size-4 text-rose-400 shrink-0" />
                    ) : (
                      <AlertTriangle className="size-4 text-amber-400 shrink-0" />
                    )}
                    <span className="w-56 font-semibold">{c.name}</span>
                    <span className="flex-1 text-muted-foreground">{c.detail}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="py-14 text-center text-xs text-muted-foreground">
              Click <strong>Run Release Gate</strong> to run Git cleanliness, secret exposure, dependency, and test/build checks together.
            </div>
          )
        ) : (
          <div className="grid gap-3 lg:grid-cols-2 text-xs">
            <div className="rounded-lg border border-border bg-card p-3 space-y-2">
              <div className="font-semibold">Detected Workspace Tasks ({tasks.length})</div>
              {tasks.map((t) => (
                <div key={t.id} className="flex items-center justify-between rounded border border-border/60 px-2.5 py-1.5">
                  <span className="font-mono">{t.label}</span>
                  <Button size="sm" variant="outline" className="h-6 text-[11px]" onClick={() => openTool("task-runner")}>
                    Open in Runner
                  </Button>
                </div>
              ))}
              {tasks.length === 0 && (
                <p className="text-muted-foreground">Click Run Release Gate (or Rescan) to populate stack tasks.</p>
              )}
            </div>

            <div className="rounded-lg border border-border bg-card p-3 space-y-2">
              <div className="font-semibold">Quick Stack Links</div>
              <div className="flex gap-2">
                <Input value={healthUrl} onChange={(e) => setHealthUrl(e.target.value)} className="h-8 flex-1 font-mono text-xs" />
                <Button size="sm" variant="outline" onClick={() => openTool("web-audit")}>
                  Audit URL
                </Button>
              </div>
              <div className="flex flex-wrap gap-1.5 pt-2">
                <Button size="sm" variant="outline" onClick={() => openTool("docker")}>Docker</Button>
                <Button size="sm" variant="outline" onClick={() => openTool("win-services-hosts")}>Windows Services</Button>
                <Button size="sm" variant="outline" onClick={() => openTool("terminal")}>Terminal</Button>
                <Button size="sm" variant="outline" onClick={() => openTool("smtp-catcher")}>SMTP Catcher</Button>
                <Button size="sm" variant="outline" onClick={() => openTool("env-vault")}>.env &amp; Vault</Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </ToolShell>
  );
}
