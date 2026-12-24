import { useEffect, useState } from "react";
import { ToolShell } from "@/components/ToolShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { CopyButton } from "@/components/CopyButton";
import { toast } from "@/components/ui/toast";
import { aiChat } from "@/lib/ai";
import { invokeNative, isTauri } from "@/lib/platform";
import { useAppStore } from "@/stores/useAppStore";
import { usePlatformStore, type AgentMode } from "@/stores/usePlatformStore";
import {
  AUTOMATION_TEMPLATES,
  extractedToSql,
  type AutomationFlow,
  type AutomationRunResult,
} from "@/tools/lib/browserAutomation";
import {
  SPECIALIZED_PERSONAS,
  AGENT_TOOLS,
  type AgentPersona,
  type ToolDefinition,
  type AgentStep,
} from "@/lib/aiAgent";
import {
  Bot,
  Play,
  ShieldAlert,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Sparkles,
  Wrench,
  Search,
  Download,
  Globe,
  Database,
} from "lucide-react";

export function AiAgentHub() {
  const openTool = useAppStore((s) => s.openTool);
  const agentMode = usePlatformStore((s) => s.agentMode);
  const setAgentMode = usePlatformStore((s) => s.setAgentMode);
  const auditLogs = usePlatformStore((s) => s.auditLogs);
  const logAudit = usePlatformStore((s) => s.logAudit);
  const dispatchHandoff = usePlatformStore((s) => s.dispatchHandoff);

  const [selectedPersona, setSelectedPersona] = useState<AgentPersona>(SPECIALIZED_PERSONAS[0]);
  const [taskPrompt, setTaskPrompt] = useState("");
  const [isRunning, setIsRunning] = useState(false);
  const [steps, setSteps] = useState<AgentStep[]>([]);
  const [pendingApproval, setPendingApproval] = useState<AgentStep | null>(null);
  const [pendingFlow, setPendingFlow] = useState<AutomationFlow | null>(null);
  const [activeTab, setActiveTab] = useState<"execution" | "tools" | "personas" | "audit">("execution");
  const [toolFilter, setToolFilter] = useState("");
  const [flows, setFlows] = useState<AutomationFlow[]>(AUTOMATION_TEMPLATES);
  const [selectedFlowId, setSelectedFlowId] = useState<string>(AUTOMATION_TEMPLATES[0]?.id ?? "");
  const [lastAutomationRun, setLastAutomationRun] = useState<AutomationRunResult | null>(null);

  useEffect(() => {
    if (!isTauri()) return;
    invokeNative<AutomationFlow[]>("list_automation_flows")
      .then((saved) => {
        if (saved.length > 0) {
          const merged = [...saved, ...AUTOMATION_TEMPLATES.filter((t) => !saved.some((s) => s.id === t.id))];
          setFlows(merged);
          setSelectedFlowId(merged[0].id);
        }
      })
      .catch(() => {});
  }, []);

  const executeBrowserFlow = async (targetFlow: AutomationFlow) => {
    if (!isTauri()) {
      toast.error("Real browser automation requires the desktop Tauri app.");
      setIsRunning(false);
      return;
    }
    const stepId = crypto.randomUUID();
    setSteps((prev) => [
      ...prev,
      {
        id: stepId,
        title: `Run Browser Flow: ${targetFlow.name}`,
        description: `Executing ${targetFlow.steps.length} step(s) on ${targetFlow.startUrl}`,
        status: "running",
        toolCall: { toolName: "run_browser_flow", parameters: { flow: targetFlow.name, startUrl: targetFlow.startUrl } },
        timestamp: Date.now(),
      },
    ]);
    try {
      const res = await invokeNative<AutomationRunResult>("run_browser_flow", {
        flow: targetFlow,
        attachWsUrl: null,
      });
      setLastAutomationRun(res);
      setSteps((prev) =>
        prev.map((s) =>
          s.id === stepId
            ? {
                ...s,
                status: res.status === "completed" ? "completed" : "failed",
                output:
                  res.status === "completed"
                    ? `Completed in ${res.durationMs}ms (${res.finalUrl}). Extracted keys: ${Object.keys(res.extractedData || {}).join(", ") || "none"}`
                    : res.error || `Status: ${res.status}`,
              }
            : s
        )
      );
      logAudit({
        source: `AgentPersona:${selectedPersona.id}`,
        action: "run_browser_flow",
        details: `Ran "${targetFlow.name}" (${res.status})`,
        status: res.status === "completed" ? "allowed" : "blocked",
      });
      toast.success(`Flow "${targetFlow.name}" ${res.status}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setSteps((prev) =>
        prev.map((s) => (s.id === stepId ? { ...s, status: "failed", output: msg } : s))
      );
      toast.error(msg);
    } finally {
      setIsRunning(false);
    }
  };

  const handleRunSelectedFlow = async () => {
    const target = flows.find((f) => f.id === selectedFlowId);
    if (!target) {
      toast.error("Select an automation flow first.");
      return;
    }
    setLastAutomationRun(null);
    setPendingApproval(null);
    setPendingFlow(null);
    if (agentMode === "read_only" || agentMode === "assisted") {
      const checkpoint: AgentStep = {
        id: crypto.randomUUID(),
        title: `Approve Browser Flow: ${target.name}`,
        description: `Ready to launch browser automation on ${target.startUrl} (${target.steps.length} steps).`,
        status: "pending_approval",
        toolCall: { toolName: "run_browser_flow", parameters: { flow: target.name, startUrl: target.startUrl } },
        timestamp: Date.now(),
      };
      setSteps((prev) => [...prev, checkpoint]);
      setPendingApproval(checkpoint);
      setPendingFlow(target);
      return;
    }
    setIsRunning(true);
    await executeBrowserFlow(target);
  };

  const handleStartTask = async () => {
    if (!taskPrompt.trim()) {
      toast.error("Enter a task description or prompt to begin.");
      return;
    }

    setIsRunning(true);
    setSteps([]);
    setPendingApproval(null);
    setPendingFlow(null);

    const planId = crypto.randomUUID();
    setSteps([
      {
        id: planId,
        title: "Analyze Task & Run AI Reasoning",
        description: `Persona [${selectedPersona.name}] processing: "${taskPrompt.slice(0, 120)}"`,
        status: "running",
        timestamp: Date.now(),
      },
    ]);

    try {
      const reply = await aiChat([
        { role: "system", content: `You are ${selectedPersona.name} (${selectedPersona.role}).` },
        { role: "user", content: taskPrompt },
      ]);
      setSteps((prev) =>
        prev.map((s) =>
          s.id === planId ? { ...s, status: "completed", output: reply } : s
        )
      );
      logAudit({
        source: `AgentPersona:${selectedPersona.id}`,
        action: "ai_task",
        details: `Executed AI task: ${taskPrompt.slice(0, 100)}`,
        status: "allowed",
      });
      toast.success("AI Agent completed task.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setSteps((prev) =>
        prev.map((s) => (s.id === planId ? { ...s, status: "failed", output: msg } : s))
      );
      toast.error(msg);
    } finally {
      setIsRunning(false);
    }
  };

  const handleApproveStep = async () => {
    if (!pendingApproval) return;
    const approved = pendingApproval;
    const flowToRun = pendingFlow;
    setPendingApproval(null);
    setPendingFlow(null);
    setIsRunning(true);

    setSteps((prev: AgentStep[]) =>
      prev.map((s): AgentStep =>
        s.id === approved.id
          ? {
              ...s,
              status: "completed" as const,
              output: "Approved by user.",
            }
          : s
      )
    );

    if (flowToRun) {
      await executeBrowserFlow(flowToRun);
      return;
    }

    logAudit({
      source: `AgentPersona:${selectedPersona.id}`,
      action: approved.toolCall?.toolName || "step_approval",
      details: approved.description,
      status: "allowed",
    });

    setIsRunning(false);
    toast.success("Action executed with user permission.");
  };

  const handleRejectStep = () => {
    if (!pendingApproval) return;
    const rejected = pendingApproval;
    setPendingApproval(null);

    setSteps((prev: AgentStep[]) =>
      prev.map((s): AgentStep =>
        s.id === rejected.id
          ? {
              ...s,
              status: "failed" as const,
              output: "Step was rejected by user. Agent stopped safely.",
            }
          : s
      )
    );

    logAudit({
      source: `AgentPersona:${selectedPersona.id}`,
      action: rejected.toolCall?.toolName || "step_approval",
      details: "User rejected proposed action.",
      status: "blocked",
    });

    setIsRunning(false);
    toast.info("Proposed tool step was declined.");
  };

  const exportAuditLog = () => {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(auditLogs, null, 2));
    const dlAnchor = document.createElement("a");
    dlAnchor.setAttribute("href", dataStr);
    dlAnchor.setAttribute("download", `ai-agent-audit-${Date.now()}.json`);
    dlAnchor.click();
    toast.success("Downloaded security and execution log.");
  };

  const filteredTools = AGENT_TOOLS.filter((t: ToolDefinition) =>
    t.name.toLowerCase().includes(toolFilter.toLowerCase()) ||
    t.description.toLowerCase().includes(toolFilter.toLowerCase())
  );

  return (
    <ToolShell
      toolId="ai-agent-hub"
      title="Unified AI Agent Orchestrator"
      description="Autonomous multi-step developer agent with 4 execution permission tiers, specialized personas, sandboxed tools, and audited approvals."
    >
      <div className="flex flex-col gap-4">
        {/* Permission Mode Selector & Header Banner */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-card p-3 shadow-sm">
          <div className="flex items-center gap-2">
            <Bot className="h-5 w-5 text-primary" />
            <div>
              <h3 className="text-xs font-semibold leading-none">Security & Execution Mode</h3>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Controls autonomy level and authorization checkpoints
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 bg-muted/60 p-1 rounded-lg">
            {(["read_only", "assisted", "controlled", "advanced"] as AgentMode[]).map((mode) => {
              const active = agentMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setAgentMode(mode)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    active
                      ? mode === "read_only"
                        ? "bg-sky-500 text-white shadow-sm"
                        : mode === "assisted"
                        ? "bg-amber-500 text-white shadow-sm"
                        : mode === "controlled"
                        ? "bg-purple-600 text-white shadow-sm"
                        : "bg-emerald-600 text-white shadow-sm"
                      : "text-muted-foreground hover:bg-background/80"
                  }`}
                >
                  {mode.replace("_", " ").toUpperCase()}
                </button>
              );
            })}
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex border-b border-border text-xs">
          <button
            type="button"
            onClick={() => setActiveTab("execution")}
            className={`flex items-center gap-1.5 border-b-2 px-4 py-2 font-medium transition-colors ${
              activeTab === "execution"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" /> Agent Workspace
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("personas")}
            className={`flex items-center gap-1.5 border-b-2 px-4 py-2 font-medium transition-colors ${
              activeTab === "personas"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <Bot className="h-3.5 w-3.5" /> Personas ({SPECIALIZED_PERSONAS.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("tools")}
            className={`flex items-center gap-1.5 border-b-2 px-4 py-2 font-medium transition-colors ${
              activeTab === "tools"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <Wrench className="h-3.5 w-3.5" /> Tool Catalog ({AGENT_TOOLS.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("audit")}
            className={`flex items-center gap-1.5 border-b-2 px-4 py-2 font-medium transition-colors ${
              activeTab === "audit"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" /> Security Audit ({auditLogs.length})
          </button>
        </div>

        {/* Tab 1: Execution Workspace */}
        {activeTab === "execution" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Left: Input & Selected Persona */}
            <div className="lg:col-span-5 flex flex-col gap-3">
              <div className="rounded-xl border border-border/80 bg-card p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Active Specialist
                  </span>
                  <Badge variant="outline" className="text-xs font-medium">
                    {selectedPersona.name}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground">{selectedPersona.role}</p>

                <div>
                  <label className="text-xs font-semibold block mb-1.5">Task Objective</label>
                  <textarea
                    rows={4}
                    value={taskPrompt}
                    onChange={(e) => setTaskPrompt(e.target.value)}
                    placeholder="e.g. Audit all API endpoints in src/lib/api for missing error boundaries and draft fixes..."
                    className="w-full rounded-md border border-border bg-background p-2.5 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>

                <div className="flex gap-2">
                  <Button
                    onClick={handleStartTask}
                    disabled={isRunning || !taskPrompt.trim()}
                    className="flex-1"
                  >
                    <Play className="mr-1.5 h-3.5 w-3.5" /> {isRunning ? "Orchestrating..." : "Launch Agent Task"}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => {
                      setSteps([]);
                      setPendingApproval(null);
                      setTaskPrompt("");
                    }}
                  >
                    Reset
                  </Button>
                </div>
              </div>

              {/* Browser Automation Runner & Reusable Bridge */}
              <div className="rounded-xl border border-border/80 bg-card p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-semibold">
                    <Globe className="h-3.5 w-3.5 text-primary" /> Browser Automation Runner
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-6 px-2 text-[11px]"
                    onClick={() => openTool("browser-automation")}
                  >
                    Open Studio
                  </Button>
                </div>
                <div className="flex items-center gap-1.5">
                  <select
                    value={selectedFlowId}
                    onChange={(e) => setSelectedFlowId(e.target.value)}
                    className="h-8 min-w-0 flex-1 rounded-md border border-border bg-background px-2 text-xs"
                  >
                    {flows.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name} ({f.steps.length} steps)
                      </option>
                    ))}
                  </select>
                  <Button size="sm" onClick={() => void handleRunSelectedFlow()} disabled={isRunning}>
                    <Play className="mr-1 h-3.5 w-3.5" /> Run
                  </Button>
                </div>
                {lastAutomationRun && (
                  <div className="space-y-1.5 rounded-lg border border-border/60 bg-muted/30 p-2 text-[11px]">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <Badge variant={lastAutomationRun.status === "completed" ? "success" : "destructive"} className="text-[10px]">
                        {lastAutomationRun.status} · {lastAutomationRun.durationMs}ms
                      </Badge>
                      <div className="flex items-center gap-1">
                        <CopyButton value={JSON.stringify(lastAutomationRun.extractedData, null, 2)} size="sm" variant="ghost" />
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-6 px-2 text-[10px]"
                          onClick={() => {
                            dispatchHandoff({
                              kind: "sql-schema",
                              ddl: extractedToSql(lastAutomationRun.extractedData),
                              sourceName: lastAutomationRun.flowName,
                            });
                            openTool("sql-studio");
                          }}
                        >
                          <Database className="mr-1 h-3 w-3" /> SQL Studio
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Pending User Approval Prompt */}
              {pendingApproval && (
                <div className="rounded-xl border-2 border-amber-500/80 bg-amber-500/10 p-4 space-y-3">
                  <div className="flex items-center gap-2 text-amber-500">
                    <ShieldAlert className="h-5 w-5" />
                    <h4 className="text-xs font-bold uppercase tracking-wider">
                      Authorization Checkpoint Required
                    </h4>
                  </div>
                  <p className="text-xs font-medium">{pendingApproval.title}</p>
                  <p className="text-[11px] text-muted-foreground">{pendingApproval.description}</p>
                  {pendingApproval.toolCall && (
                    <div className="rounded bg-background/80 p-2 font-mono text-[11px] border border-border">
                      <span className="text-primary font-semibold">{pendingApproval.toolCall.toolName}</span>(
                      {JSON.stringify(pendingApproval.toolCall.parameters)})
                    </div>
                  )}
                  <div className="flex gap-2 pt-1">
                    <Button size="sm" onClick={handleApproveStep} className="bg-emerald-600 hover:bg-emerald-700">
                      <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Approve Action
                    </Button>
                    <Button size="sm" variant="outline" onClick={handleRejectStep} className="text-rose-500 hover:text-rose-600">
                      <XCircle className="mr-1 h-3.5 w-3.5" /> Reject
                    </Button>
                  </div>
                </div>
              )}
            </div>

            {/* Right: Step Timeline & Execution Log */}
            <div className="lg:col-span-7 rounded-xl border border-border/80 bg-card p-4 flex flex-col">
              <div className="flex items-center justify-between border-b border-border/70 pb-3 mb-3">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Agent Trajectory & Reasoning Steps
                </h4>
                <span className="text-xs text-muted-foreground font-mono">{steps.length} Steps</span>
              </div>

              <div className="flex-1 overflow-y-auto space-y-3 max-h-[480px]">
                {steps.length === 0 ? (
                  <div className="py-16 text-center text-xs text-muted-foreground">
                    No active agent trajectory. Launch a task or select a specialist to begin.
                  </div>
                ) : (
                  steps.map((s, index) => (
                    <div
                      key={s.id}
                      className="rounded-lg border border-border bg-background p-3 text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-foreground flex items-center gap-1.5">
                          <span className="h-4 w-4 rounded-full bg-primary/20 text-primary text-[10px] flex items-center justify-center font-bold">
                            {index + 1}
                          </span>
                          {s.title}
                        </span>
                        <Badge
                          variant={
                            s.status === "completed"
                              ? "default"
                              : s.status === "running"
                              ? "secondary"
                              : s.status === "pending_approval"
                              ? "destructive"
                              : "outline"
                          }
                          className="text-[10px]"
                        >
                          {s.status}
                        </Badge>
                      </div>
                      <p className="text-muted-foreground text-[11px]">{s.description}</p>
                      {s.output && (
                        <div className="mt-2 rounded bg-muted/40 p-2 font-mono text-[11px] text-foreground border border-border/40 whitespace-pre-wrap">
                          {s.output}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: Personas */}
        {activeTab === "personas" && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {SPECIALIZED_PERSONAS.map((p: AgentPersona) => {
              const isSelected = selectedPersona.id === p.id;
              return (
                <div
                  key={p.id}
                  onClick={() => {
                    setSelectedPersona(p);
                    setActiveTab("execution");
                    toast.info(`Activated ${p.name}`);
                  }}
                  className={`rounded-xl border p-4 cursor-pointer transition-all ${
                    isSelected
                      ? "border-primary bg-primary/5 shadow-sm"
                      : "border-border/80 bg-card hover:border-primary/50"
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="text-xs font-bold text-foreground">{p.name}</h4>
                    {isSelected && (
                      <Badge variant="default" className="text-[10px]">
                        Active
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground mb-3">{p.role}</p>
                  <div className="flex flex-wrap gap-1">
                    {p.tools.slice(0, 4).map((t: string) => (
                      <Badge key={t} variant="secondary" className="text-[10px] font-mono">
                        {t}
                      </Badge>
                    ))}
                    {p.tools.length > 4 && (
                      <span className="text-[10px] text-muted-foreground">+{p.tools.length - 4} more</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Tab 3: Tools Catalog */}
        {activeTab === "tools" && (
          <div className="space-y-3">
            <div className="flex items-center gap-2 max-w-sm">
              <Search className="h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search tools catalog..."
                value={toolFilter}
                onChange={(e) => setToolFilter(e.target.value)}
                className="h-8 text-xs"
              />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredTools.map((t: ToolDefinition) => (
                <div
                  key={t.name}
                  className="rounded-xl border border-border/80 bg-card p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono font-bold text-primary">{t.name}</span>
                    <Badge variant={t.readOnly ? "outline" : "secondary"} className="text-[10px]">
                      {t.readOnly ? "Read-Only" : "Mutating"}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">{t.description}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Tab 4: Security Audit Log */}
        {activeTab === "audit" && (
          <div className="rounded-xl border border-border/80 bg-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Security & Permission Audit Trail
                </h4>
                <p className="text-[11px] text-muted-foreground">
                  Tamper-evident record of all AI tool executions, redacting sensitive secrets.
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={exportAuditLog} className="text-xs">
                <Download className="mr-1 h-3.5 w-3.5" /> Export Audit JSON
              </Button>
            </div>

            <div className="overflow-x-auto max-h-[460px]">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border text-muted-foreground">
                    <th className="pb-2">Timestamp</th>
                    <th className="pb-2">Actor / Tool</th>
                    <th className="pb-2">Action</th>
                    <th className="pb-2">Details</th>
                    <th className="pb-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {auditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-muted-foreground">
                        No audited actions recorded yet.
                      </td>
                    </tr>
                  ) : (
                    auditLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-muted/20">
                        <td className="py-2 text-[11px] font-mono text-muted-foreground">
                          {new Date(log.at).toLocaleTimeString()}
                        </td>
                        <td className="py-2 font-mono text-[11px]">{log.toolId}</td>
                        <td className="py-2 font-semibold">{log.action}</td>
                        <td className="py-2 text-muted-foreground max-w-xs truncate">{log.detail}</td>
                        <td className="py-2">
                          <Badge
                            variant={
                              log.status === "allowed" || log.status === "completed"
                                ? "default"
                                : log.status === "blocked" || log.status === "failed"
                                ? "destructive"
                                : "outline"
                            }
                            className="text-[10px]"
                          >
                            {log.status}
                          </Badge>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </ToolShell>
  );
}
