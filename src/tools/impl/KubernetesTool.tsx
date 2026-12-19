import { useState } from "react";
import {
  Cloud,
  Container,
  Play,
  ScrollText,
  Sparkles,
  TerminalSquare,
} from "lucide-react";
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

interface CliExecResult {
  ok: boolean;
  exit_code: number;
  stdout: string;
  stderr: string;
  duration_ms: number;
}

const KUBE_QUICK = [
  { label: "Contexts", args: ["config", "get-contexts"] },
  { label: "Namespaces", args: ["get", "namespaces"] },
  { label: "Pods", args: ["get", "pods", "-o", "wide"] },
  { label: "Deployments", args: ["get", "deployments"] },
  { label: "Services", args: ["get", "services"] },
  { label: "Events", args: ["get", "events", "--sort-by=.lastTimestamp"] },
];

const CLOUD_PRESETS = [
  { label: "Azure: Current Account", tool: "az", args: ["account", "show", "--output", "table"] },
  { label: "Azure: Web Apps", tool: "az", args: ["webapp", "list", "--output", "table"] },
  { label: "Azure: AKS Clusters", tool: "az", args: ["aks", "list", "--output", "table"] },
  { label: "Azure: Key Vaults", tool: "az", args: ["keyvault", "list", "--output", "table"] },
  { label: "AWS: Caller Identity", tool: "aws", args: ["sts", "get-caller-identity"] },
  { label: "AWS: S3 Buckets", tool: "aws", args: ["s3", "ls"] },
  { label: "AWS: EKS Clusters", tool: "aws", args: ["eks", "list-clusters"] },
  { label: "Helm: Releases", tool: "helm", args: ["list", "-A"] },
];

export function KubernetesTool() {
  const openTool = useAppStore((s) => s.openTool);
  const { setContextualAiOpen, setAiDrawerPromptDraft, setToolSnapshot, dispatchHandoff } =
    usePlatformStore();

  const [tab, setTab] = useState<"k8s" | "cloud">("k8s");
  const [namespace, setNamespace] = useState("default");
  const [podName, setPodName] = useState("");
  const [cliTool, setCliTool] = useState<"kubectl" | "helm" | "az" | "aws">("kubectl");
  const [customArgs, setCustomArgs] = useState("get pods -o wide");
  const [busy, setBusy] = useState(false);
  const [lastCmd, setLastCmd] = useState("");
  const [output, setOutput] = useState("");
  const [lastResult, setLastResult] = useState<CliExecResult | null>(null);

  const runCli = async (tool: "kubectl" | "helm" | "az" | "aws", args: string[]) => {
    if (!isTauri()) return toast.error("Kubernetes / Cloud CLI requires DevHelper Desktop (Tauri).");
    setBusy(true);
    setLastCmd(`${tool} ${args.join(" ")}`);
    try {
      const res = await invokeNative<CliExecResult>("exec_cli_tool", { tool, args, cwd: null });
      setLastResult(res);
      const text = `${res.stdout}${res.stderr ? `\n${res.stderr}` : ""}`.trim() || "(no output)";
      setOutput(text);
      setToolSnapshot("kubernetes", {
        summary: `${tool} ${args.slice(0, 3).join(" ")} (${res.ok ? "ok" : `exit ${res.exit_code}`})`,
        payload: text.slice(0, 3500),
      });
      if (!res.ok) toast.error(`${tool} exited with ${res.exit_code}`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setOutput(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  const buildNsArgs = (baseArgs: string[]) => {
    const needsNs = baseArgs[0] === "get" && !["namespaces", "nodes"].includes(baseArgs[1] ?? "");
    return needsNs && namespace.trim() ? [...baseArgs, "-n", namespace.trim()] : baseArgs;
  };

  return (
    <ToolShell
      toolId="kubernetes"
      title="Kubernetes & Cloud CLI Studio"
      description="Inspect kubectl contexts, pods, logs, deployments, Helm releases, and Azure/AWS resources natively."
      requiresNative
      fullBleed
      actions={
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant={tab === "k8s" ? "default" : "outline"} onClick={() => setTab("k8s")}>
            <Container className="size-3.5" /> Kubernetes &amp; Helm
          </Button>
          <Button size="sm" variant={tab === "cloud" ? "default" : "outline"} onClick={() => setTab("cloud")}>
            <Cloud className="size-3.5" /> Azure / AWS CLI
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              dispatchHandoff({ kind: "open-terminal", cwd: "." });
              openTool("terminal");
            }}
            title="Open Terminal"
          >
            <TerminalSquare className="size-3.5" />
          </Button>
        </div>
      }
    >
      <div className="flex h-full min-h-0 flex-col">
        {!isTauri() && (
          <div className="p-3 pb-0">
            <NativeNotice what="Executing kubectl, helm, az, and aws CLIs" />
          </div>
        )}

        {tab === "k8s" ? (
          <div className="space-y-2 border-b border-border bg-card/40 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-muted-foreground">Namespace:</span>
              <Input
                value={namespace}
                onChange={(e) => setNamespace(e.target.value)}
                placeholder="default"
                className="h-8 w-40 font-mono text-xs"
              />
              {KUBE_QUICK.map((q) => (
                <Button
                  key={q.label}
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs"
                  disabled={busy}
                  onClick={() => void runCli("kubectl", buildNsArgs(q.args))}
                >
                  {q.label}
                </Button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Input
                value={podName}
                onChange={(e) => setPodName(e.target.value)}
                placeholder="Pod name for logs / describe (e.g. api-server-7f9b)"
                className="h-8 min-w-[240px] flex-1 font-mono text-xs"
              />
              <Button
                size="sm"
                variant="outline"
                className="h-8"
                disabled={busy || !podName.trim()}
                onClick={() => void runCli("kubectl", ["logs", "--tail=200", podName.trim(), "-n", namespace.trim() || "default"])}
              >
                <ScrollText className="size-3.5" /> Tail Pod Logs
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-8"
                disabled={busy || !podName.trim()}
                onClick={() => void runCli("kubectl", ["describe", "pod", podName.trim(), "-n", namespace.trim() || "default"])}
              >
                Describe Pod
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-1.5 border-b border-border bg-card/40 p-3">
            {CLOUD_PRESETS.map((p) => (
              <Button
                key={p.label}
                size="sm"
                variant="outline"
                className="h-8 text-xs"
                disabled={busy}
                onClick={() => void runCli(p.tool as "az" | "aws" | "helm", p.args)}
              >
                {p.label}
              </Button>
            ))}
          </div>
        )}

        {/* Custom CLI Runner */}
        <div className="flex flex-wrap items-center gap-2 border-b border-border/60 bg-muted/20 px-3 py-2">
          <select
            value={cliTool}
            onChange={(e) => setCliTool(e.target.value as typeof cliTool)}
            className="h-8 rounded-md border border-border bg-background px-2 font-mono text-xs"
          >
            <option value="kubectl">kubectl</option>
            <option value="helm">helm</option>
            <option value="az">az</option>
            <option value="aws">aws</option>
          </select>
          <Input
            value={customArgs}
            onChange={(e) => setCustomArgs(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && customArgs.trim()) {
                void runCli(cliTool, customArgs.trim().split(/\s+/));
              }
            }}
            placeholder="Arguments (e.g. get ingress -A)"
            className="h-8 flex-1 font-mono text-xs"
          />
          <Button size="sm" className="h-8" disabled={busy || !customArgs.trim()} onClick={() => void runCli(cliTool, customArgs.trim().split(/\s+/))}>
            <Play className="size-3.5" /> Run
          </Button>
        </div>

        {/* Output */}
        <div className="flex min-h-0 flex-1 flex-col bg-zinc-950/80">
          <div className="flex items-center justify-between border-b border-border/60 bg-card/50 px-3 py-1.5 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              {lastResult && (
                <Badge variant={lastResult.ok ? "success" : "destructive"} className="text-[10px]">
                  exit {lastResult.exit_code} · {lastResult.duration_ms}ms
                </Badge>
              )}
              <span className="truncate font-mono text-muted-foreground">{lastCmd || "Ready"}</span>
            </div>
            <div className="flex items-center gap-1.5">
              {output && <CopyButton value={output} size="sm" variant="ghost" />}
              {output && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-6 px-2 text-[11px]"
                  onClick={() => {
                    setAiDrawerPromptDraft(`Explain this ${lastCmd} output and troubleshoot any errors or warnings:\n\n${output.slice(0, 7000)}`);
                    setContextualAiOpen(true);
                  }}
                >
                  <Sparkles className="size-3 text-fuchsia-400" /> AI Diagnose
                </Button>
              )}
            </div>
          </div>
          <pre className="min-h-0 flex-1 overflow-auto p-3 font-mono text-[12px] leading-relaxed text-foreground/90 whitespace-pre">
            {busy ? "Executing CLI command…" : output || "Select a quick Kubernetes/Helm/Azure/AWS action or run custom arguments above."}
          </pre>
        </div>
      </div>
    </ToolShell>
  );
}
