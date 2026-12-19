import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Play,
  FolderOpen,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Package,
  ShieldAlert,
  Sparkles,
  Wrench,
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

interface DetectedTask {
  id: string;
  label: string;
  runner: string;
  args: string[];
  cwd: string;
  kind: string;
  source: string;
}

interface TaskExecResult {
  ok: boolean;
  exit_code: number;
  stdout: string;
  stderr: string;
  duration_ms: number;
}

interface DependencyItem {
  manifest: string;
  ecosystem: string;
  name: string;
  version: string;
  dev: boolean;
}

export function TaskRunnerTool() {
  const openTool = useAppStore((s) => s.openTool);
  const { activeProfile, setContextualAiOpen, setAiDrawerPromptDraft, setToolSnapshot, dispatchHandoff } =
    usePlatformStore();

  const [rootPath, setRootPath] = useState(
    () => activeProfile?.path || "D:\\WORK ZONE\\MY PROJ\\DEV HELPER TOOL\\DEVHELPER",
  );
  const [tab, setTab] = useState<"tasks" | "deps">("tasks");
  const [tasks, setTasks] = useState<DetectedTask[]>([]);
  const [deps, setDeps] = useState<DependencyItem[]>([]);
  const [depFilter, setDepFilter] = useState("");
  const [runningId, setRunningId] = useState<string | null>(null);
  const [lastTask, setLastTask] = useState<DetectedTask | null>(null);
  const [lastResult, setLastResult] = useState<TaskExecResult | null>(null);
  const [auditOutput, setAuditOutput] = useState("");

  const scanAll = useCallback(async () => {
    if (!isTauri()) return;
    try {
      const [foundTasks, foundDeps] = await Promise.all([
        invokeNative<DetectedTask[]>("scan_project_tasks", { root: rootPath }),
        invokeNative<DependencyItem[]>("audit_project_dependencies", { root: rootPath }),
      ]);
      setTasks(foundTasks);
      setDeps(foundDeps);
      setToolSnapshot("task-runner", {
        summary: `${foundTasks.length} build/test tasks & ${foundDeps.length} dependencies in ${rootPath}`,
        payload: foundTasks.map((t) => `${t.label} (${t.kind})`).join("\n"),
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  }, [rootPath, setToolSnapshot]);

  useEffect(() => {
    void scanAll();
  }, [scanAll]);

  const executeTask = async (task: DetectedTask) => {
    if (!isTauri()) return;
    setRunningId(task.id);
    setLastTask(task);
    try {
      const res = await invokeNative<TaskExecResult>("run_project_task", {
        runner: task.runner,
        args: task.args,
        cwd: task.cwd,
      });
      setLastResult(res);
      if (res.ok) toast.success(`${task.label} passed (${res.duration_ms} ms)`);
      else toast.error(`${task.label} failed (exit ${res.exit_code})`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setRunningId(null);
    }
  };

  const runLiveAudit = async (kind: "npm-audit" | "npm-outdated" | "dotnet-outdated") => {
    if (!isTauri()) return;
    const spec =
      kind === "npm-audit"
        ? { runner: "npm", args: ["audit"] }
        : kind === "npm-outdated"
          ? { runner: "npm", args: ["outdated"] }
          : { runner: "dotnet", args: ["list", "package", "--outdated"] };
    setRunningId(kind);
    try {
      const res = await invokeNative<TaskExecResult>("run_project_task", {
        runner: spec.runner,
        args: spec.args,
        cwd: rootPath,
      });
      setAuditOutput(`${res.stdout}\n${res.stderr}`.trim() || "(No output)");
      toast.info(`Finished ${spec.runner} ${spec.args.join(" ")}`);
    } catch (e) {
      setAuditOutput(e instanceof Error ? e.message : String(e));
    } finally {
      setRunningId(null);
    }
  };

  const filteredDeps = useMemo(() => {
    const q = depFilter.trim().toLowerCase();
    if (!q) return deps;
    return deps.filter((d) => `${d.name} ${d.ecosystem} ${d.manifest}`.toLowerCase().includes(q));
  }, [deps, depFilter]);

  const combinedLog = lastResult ? `${lastResult.stdout}\n${lastResult.stderr}`.trim() : "";

  return (
    <ToolShell
      toolId="task-runner"
      title="Build, Test & Dependency Runner"
      description="Auto-detect npm scripts, dotnet test/build, cargo test/check, and pytest tasks — plus inspect dependencies & security audits."
      requiresNative
      fullBleed
      actions={
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant={tab === "tasks" ? "default" : "outline"} onClick={() => setTab("tasks")}>
            <Wrench className="size-3.5" /> Tasks ({tasks.length})
          </Button>
          <Button size="sm" variant={tab === "deps" ? "default" : "outline"} onClick={() => setTab("deps")}>
            <Package className="size-3.5" /> Dependencies ({deps.length})
          </Button>
          <Button size="sm" variant="outline" onClick={() => void scanAll()}>
            <RefreshCw className="size-3.5" /> Rescan
          </Button>
        </div>
      }
    >
      <div className="flex h-full min-h-0 flex-col">
        {!isTauri() && (
          <div className="p-3 pb-0">
            <NativeNotice what="Executing build/test tasks and dependency audits" />
          </div>
        )}

        <div className="flex flex-wrap gap-2 border-b border-border bg-card/40 p-3">
          <Input
            value={rootPath}
            onChange={(e) => setRootPath(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void scanAll()}
            placeholder="Project folder"
            className="h-8 min-w-[260px] flex-1 font-mono text-xs"
          />
          {isTauri() && (
            <Button
              size="sm"
              variant="outline"
              className="h-8"
              onClick={async () => {
                const picked = await invokeNative<string | null>("pick_folder", { title: "Select Project Root" });
                if (picked) setRootPath(picked);
              }}
            >
              <FolderOpen className="size-3.5" /> Browse
            </Button>
          )}
        </div>

        {tab === "tasks" ? (
          <div className="grid min-h-0 flex-1 lg:grid-cols-[380px_1fr]">
            <div className="min-h-0 overflow-y-auto border-r border-border p-3 space-y-2">
              {tasks.map((t) => (
                <div key={t.id} className="flex items-center gap-2 rounded-lg border border-border/70 bg-card/60 px-3 py-2 text-xs">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-semibold truncate">{t.label}</span>
                      <Badge variant={t.kind === "test" ? "success" : t.kind === "build" ? "secondary" : "outline"} className="text-[10px]">
                        {t.kind}
                      </Badge>
                    </div>
                    <p className="truncate font-mono text-[10px] text-muted-foreground">{t.source || t.cwd}</p>
                  </div>
                  <Button
                    size="sm"
                    disabled={runningId !== null}
                    onClick={() => void executeTask(t)}
                  >
                    <Play className="size-3" /> {runningId === t.id ? "Running…" : "Run"}
                  </Button>
                </div>
              ))}
              {tasks.length === 0 && (
                <p className="py-10 text-center text-xs text-muted-foreground">
                  No package.json, Cargo.toml, .csproj, or pyproject.toml tasks detected.
                </p>
              )}
            </div>

            <div className="flex min-h-0 flex-col bg-zinc-950/80">
              <div className="flex flex-wrap items-center gap-2 border-b border-border/60 bg-card/50 px-3 py-2 text-xs">
                {lastResult ? (
                  <>
                    {lastResult.ok ? (
                      <Badge variant="success" className="gap-1">
                        <CheckCircle2 className="size-3" /> Passed ({lastResult.duration_ms} ms)
                      </Badge>
                    ) : (
                      <Badge variant="destructive" className="gap-1">
                        <XCircle className="size-3" /> Failed (exit {lastResult.exit_code})
                      </Badge>
                    )}
                    <span className="font-mono font-semibold truncate">{lastTask?.label}</span>
                  </>
                ) : (
                  <span className="text-muted-foreground">Run a build or test task to inspect output</span>
                )}
                <div className="ml-auto flex items-center gap-1.5">
                  {combinedLog && <CopyButton value={combinedLog} size="sm" variant="ghost" />}
                  {lastResult && !lastResult.ok && (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px]"
                        onClick={() => {
                          dispatchHandoff({ kind: "ai-prompt", prompt: combinedLog.slice(0, 6000) });
                          openTool("error-explainer");
                        }}
                      >
                        Send to Error Explainer
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px]"
                        onClick={() => {
                          setAiDrawerPromptDraft(
                            `Task "${lastTask?.label}" failed with exit ${lastResult.exit_code}. Diagnose the root cause and provide the exact fix:\n\n${combinedLog.slice(0, 7000)}`,
                          );
                          setContextualAiOpen(true);
                        }}
                      >
                        <Sparkles className="size-3 text-fuchsia-400" /> AI Fix
                      </Button>
                    </>
                  )}
                </div>
              </div>
              <pre className="min-h-0 flex-1 overflow-auto p-3 font-mono text-[12px] leading-relaxed text-foreground/90 whitespace-pre-wrap">
                {combinedLog || "Task stdout/stderr will stream here when executed."}
              </pre>
            </div>
          </div>
        ) : (
          <div className="grid min-h-0 flex-1 lg:grid-cols-[1fr_420px]">
            <div className="flex min-h-0 flex-col border-r border-border p-3 gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  value={depFilter}
                  onChange={(e) => setDepFilter(e.target.value)}
                  placeholder="Filter packages (e.g. react, tokio, nuget)…"
                  className="h-8 flex-1 text-xs"
                />
                <Button size="sm" variant="outline" disabled={runningId !== null} onClick={() => void runLiveAudit("npm-audit")}>
                  <ShieldAlert className="size-3.5 text-amber-400" /> npm audit
                </Button>
                <Button size="sm" variant="outline" disabled={runningId !== null} onClick={() => void runLiveAudit("npm-outdated")}>
                  npm outdated
                </Button>
                <Button size="sm" variant="outline" disabled={runningId !== null} onClick={() => void runLiveAudit("dotnet-outdated")}>
                  dotnet outdated
                </Button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto rounded-md border border-border">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-muted/60 text-[11px] uppercase text-muted-foreground">
                    <tr>
                      <th className="px-2.5 py-1.5">Package</th>
                      <th className="px-2.5 py-1.5">Version</th>
                      <th className="px-2.5 py-1.5">Ecosystem</th>
                      <th className="px-2.5 py-1.5">Manifest</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {filteredDeps.map((d, i) => (
                      <tr key={`${d.manifest}-${d.name}-${i}`} className="hover:bg-secondary/40">
                        <td className="px-2.5 py-1.5 font-mono font-medium">
                          {d.name} {d.dev && <Badge variant="secondary" className="ml-1 text-[9px]">dev</Badge>}
                        </td>
                        <td className="px-2.5 py-1.5 font-mono text-emerald-400">{d.version}</td>
                        <td className="px-2.5 py-1.5 uppercase text-[10px] text-muted-foreground">{d.ecosystem}</td>
                        <td className="px-2.5 py-1.5 font-mono text-[11px] text-muted-foreground">{d.manifest}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex min-h-0 flex-col bg-zinc-950/80 p-3 gap-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold">Live CLI Audit Output</span>
                {auditOutput && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-[11px]"
                    onClick={() => {
                      setAiDrawerPromptDraft(`Review these dependency audit/outdated results and prioritize upgrade actions:\n\n${auditOutput.slice(0, 7000)}`);
                      setContextualAiOpen(true);
                    }}
                  >
                    <Sparkles className="size-3 text-fuchsia-400" /> AI Triage
                  </Button>
                )}
              </div>
              <pre className={cn("min-h-0 flex-1 overflow-auto rounded border border-border/60 p-2.5 font-mono text-[11px] whitespace-pre-wrap text-foreground/90")}>
                {auditOutput || "Click npm audit, npm outdated, or dotnet outdated to inspect vulnerabilities & outdated versions."}
              </pre>
            </div>
          </div>
        )}
      </div>
    </ToolShell>
  );
}
