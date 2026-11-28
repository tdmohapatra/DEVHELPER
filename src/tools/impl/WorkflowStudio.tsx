import { useState } from "react";
import { ToolShell } from "@/components/ToolShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/components/ui/toast";
import {
  WORKFLOW_TEMPLATES,
  runWorkflowPipeline,
  type WorkflowDefinition,
  type WorkflowNode,
  type WorkflowStepLog,
  type WorkflowRunRecord,
} from "@/tools/lib/workflowEngine";
import {
  GitFork,
  Play,
  CheckCircle2,
  Clock,
  AlertCircle,
  FileCode,
  Download,
  Plus,
  Trash2,
  Settings,
  Terminal,
} from "lucide-react";

export function WorkflowStudio() {
  const [pipeline, setPipeline] = useState<WorkflowDefinition>(WORKFLOW_TEMPLATES[0]);
  const [execution, setExecution] = useState<WorkflowRunRecord | null>(null);
  const [selectedNode, setSelectedNode] = useState<WorkflowNode | null>(null);
  const [isExecuting, setIsExecuting] = useState(false);
  const [activeTab, setActiveTab] = useState<"builder" | "templates" | "logs">("builder");

  const handleRunPipeline = async () => {
    setIsExecuting(true);
    toast.info(`Executing: ${pipeline.name}`);

    try {
      const abortCtrl = new AbortController();
      const result = await runWorkflowPipeline(pipeline, {
        signal: abortCtrl.signal,
        approvedNodeIds: new Set<string>(),
        onStep: (stepLog: WorkflowStepLog) => {
          setExecution((prev: WorkflowRunRecord | null) => {
            if (!prev) {
              return {
                id: `run-${Date.now()}`,
                workflowId: pipeline.id,
                workflowName: pipeline.name,
                startedAt: Date.now(),
                status: "completed",
                steps: [stepLog],
              };
            }
            return {
              ...prev,
              steps: [...prev.steps.filter((s: WorkflowStepLog) => s.nodeId !== stepLog.nodeId), stepLog],
            };
          });
        },
      });

      setExecution(result);
      if (result.status === "completed") {
        toast.success("All workflow steps completed successfully.");
      } else {
        toast.info(`Pipeline ended with status: ${result.status}`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setIsExecuting(false);
    }
  };

  const handleSelectTemplate = (tpl: WorkflowDefinition) => {
    setPipeline(JSON.parse(JSON.stringify(tpl)));
    setExecution(null);
    setSelectedNode(null);
    setActiveTab("builder");
    toast.success(`Loaded template: ${tpl.name}`);
  };

  const handleAddStep = () => {
    const newNode: WorkflowNode = {
      id: `node-${Date.now()}`,
      title: "New Custom Task",
      kind: "tool",
      toolAction: "inspect_workspace",
      configJson: '{"root":"."}',
      retries: 0,
    };
    setPipeline((prev: WorkflowDefinition) => ({
      ...prev,
      nodes: [...prev.nodes, newNode],
    }));
    setSelectedNode(newNode);
  };

  const handleDeleteStep = (id: string) => {
    setPipeline((prev: WorkflowDefinition) => ({
      ...prev,
      nodes: prev.nodes.filter((s: WorkflowNode) => s.id !== id),
    }));
    if (selectedNode?.id === id) {
      setSelectedNode(null);
    }
  };

  const exportPipeline = () => {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(pipeline, null, 2));
    const dl = document.createElement("a");
    dl.setAttribute("href", dataStr);
    dl.setAttribute("download", `${pipeline.id}-workflow.json`);
    dl.click();
    toast.success("Workflow exported as JSON.");
  };

  return (
    <ToolShell
      toolId="workflow-builder"
      title="Automated AI Workflow & Pipeline Studio"
      description="Visual node-based pipeline orchestrator with conditional steps, approval gates, variable interpolation, and automated CI/CD & Interop templates."
    >
      <div className="flex flex-col gap-4">
        {/* Header Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-card p-3 shadow-sm">
          <div className="flex items-center gap-2">
            <GitFork className="h-5 w-5 text-primary" />
            <div>
              <h3 className="text-xs font-semibold leading-none">{pipeline.name}</h3>
              <p className="text-[11px] text-muted-foreground mt-0.5">{pipeline.description}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setActiveTab("templates")}
              className="text-xs"
            >
              Templates ({WORKFLOW_TEMPLATES.length})
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={exportPipeline}
              className="text-xs"
            >
              <Download className="mr-1 h-3.5 w-3.5" /> Export JSON
            </Button>
            <Button
              size="sm"
              onClick={handleRunPipeline}
              disabled={isExecuting || pipeline.nodes.length === 0}
              className="bg-primary text-primary-foreground text-xs"
            >
              <Play className="mr-1.5 h-3.5 w-3.5" /> {isExecuting ? "Executing..." : "Run Pipeline"}
            </Button>
          </div>
        </div>

        {/* Tab Selection */}
        <div className="flex border-b border-border text-xs">
          <button
            type="button"
            onClick={() => setActiveTab("builder")}
            className={`flex items-center gap-1.5 border-b-2 px-4 py-2 font-medium transition-colors ${
              activeTab === "builder"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <Settings className="h-3.5 w-3.5" /> Pipeline Steps ({pipeline.nodes.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("templates")}
            className={`flex items-center gap-1.5 border-b-2 px-4 py-2 font-medium transition-colors ${
              activeTab === "templates"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <FileCode className="h-3.5 w-3.5" /> Prebuilt Templates
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("logs")}
            className={`flex items-center gap-1.5 border-b-2 px-4 py-2 font-medium transition-colors ${
              activeTab === "logs"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <Terminal className="h-3.5 w-3.5" /> Execution Logs & Output
          </button>
        </div>

        {/* Tab 1: Builder */}
        {activeTab === "builder" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Steps Visual Chain */}
            <div className="lg:col-span-7 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Workflow Execution Order
                </span>
                <Button variant="outline" size="sm" onClick={handleAddStep} className="h-7 text-xs">
                  <Plus className="mr-1 h-3.5 w-3.5" /> Add Step
                </Button>
              </div>

              <div className="space-y-2">
                {pipeline.nodes.map((node: WorkflowNode, idx: number) => {
                  const isSelected = selectedNode?.id === node.id;
                  const stepResult = execution?.steps.find((s: WorkflowStepLog) => s.nodeId === node.id);
                  const status = stepResult?.status || "pending";

                  return (
                    <div
                      key={node.id}
                      onClick={() => setSelectedNode(node)}
                      className={`group flex items-center justify-between rounded-xl border p-3 cursor-pointer transition-all ${
                        isSelected
                          ? "border-primary bg-primary/5 shadow-sm"
                          : "border-border/80 bg-card hover:border-primary/40"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="h-6 w-6 rounded-full bg-muted flex items-center justify-center text-xs font-bold shrink-0">
                          {idx + 1}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <h4 className="text-xs font-bold text-foreground truncate">{node.title}</h4>
                            <Badge variant="outline" className="text-[10px] uppercase font-mono">
                              {node.kind}
                            </Badge>
                          </div>
                          <p className="text-[11px] text-muted-foreground font-mono truncate mt-0.5">
                            {node.toolAction || node.kind}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {status === "passed" && <CheckCircle2 className="h-4 w-4 text-emerald-500" />}
                        {status === "failed" && <AlertCircle className="h-4 w-4 text-rose-500" />}
                        {status === "awaiting_approval" && <Clock className="h-4 w-4 text-amber-500" />}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteStep(node.id);
                          }}
                          className="opacity-0 group-hover:opacity-100 p-1 text-muted-foreground hover:text-rose-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Step Config Inspector */}
            <div className="lg:col-span-5 rounded-xl border border-border/80 bg-card p-4 space-y-3">
              {selectedNode ? (
                <>
                  <div className="flex items-center justify-between border-b border-border/70 pb-2">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Step Configuration
                    </h4>
                    <span className="font-mono text-[10px] text-muted-foreground">{selectedNode.id}</span>
                  </div>

                  <div>
                    <label className="text-xs font-semibold block mb-1">Step Title</label>
                    <Input
                      value={selectedNode.title}
                      onChange={(e) => {
                        const val = e.target.value;
                        setPipeline((p: WorkflowDefinition) => ({
                          ...p,
                          nodes: p.nodes.map((s: WorkflowNode) => (s.id === selectedNode.id ? { ...s, title: val } : s)),
                        }));
                        setSelectedNode((s: WorkflowNode | null) => (s ? { ...s, title: val } : null));
                      }}
                      className="text-xs"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-semibold block mb-1">Step Kind</label>
                    <select
                      value={selectedNode.kind}
                      onChange={(e) => {
                        const val = e.target.value as WorkflowNode["kind"];
                        setPipeline((p: WorkflowDefinition) => ({
                          ...p,
                          nodes: p.nodes.map((s: WorkflowNode) => (s.id === selectedNode.id ? { ...s, kind: val } : s)),
                        }));
                        setSelectedNode((s: WorkflowNode | null) => (s ? { ...s, kind: val } : null));
                      }}
                      className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-xs text-foreground outline-none"
                    >
                      <option value="tool">Tool Action</option>
                      <option value="ai_step">AI Step</option>
                      <option value="condition">Condition</option>
                      <option value="approval">Human Approval Gate</option>
                      <option value="parallel">Parallel Branch</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-xs font-semibold block mb-1">Config JSON</label>
                    <textarea
                      rows={4}
                      value={selectedNode.configJson}
                      onChange={(e) => {
                        const val = e.target.value;
                        setPipeline((p: WorkflowDefinition) => ({
                          ...p,
                          nodes: p.nodes.map((s: WorkflowNode) => (s.id === selectedNode.id ? { ...s, configJson: val } : s)),
                        }));
                        setSelectedNode((s: WorkflowNode | null) => (s ? { ...s, configJson: val } : null));
                      }}
                      className="w-full rounded-md border border-border bg-background p-2 font-mono text-xs text-foreground outline-none"
                    />
                  </div>
                </>
              ) : (
                <div className="py-12 text-center text-xs text-muted-foreground">
                  Select a workflow step from the left to edit parameters, action commands, or approval requirements.
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab 2: Prebuilt Templates */}
        {activeTab === "templates" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {WORKFLOW_TEMPLATES.map((tpl: WorkflowDefinition) => (
              <div
                key={tpl.id}
                className="rounded-xl border border-border/80 bg-card p-4 space-y-3 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <h4 className="text-xs font-bold text-foreground">{tpl.name}</h4>
                    <Badge variant="outline" className="text-[10px]">
                      {tpl.nodes.length} Steps
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground mb-3">{tpl.description}</p>
                  <div className="space-y-1">
                    {tpl.nodes.map((s: WorkflowNode, idx: number) => (
                      <div key={s.id} className="text-[11px] font-mono text-muted-foreground flex items-center gap-1.5">
                        <span className="text-primary">{idx + 1}.</span> {s.title}
                      </div>
                    ))}
                  </div>
                </div>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleSelectTemplate(tpl)}
                  className="mt-3 w-full text-xs"
                >
                  Load this Pipeline Template
                </Button>
              </div>
            ))}
          </div>
        )}

        {/* Tab 3: Execution Logs */}
        {activeTab === "logs" && (
          <div className="rounded-xl border border-border/80 bg-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Runtime Execution Log & Step Traces
              </h4>
              {execution && (
                <Badge
                  variant={
                    execution.status === "completed"
                      ? "default"
                      : execution.status === "failed"
                      ? "destructive"
                      : "secondary"
                  }
                  className="text-xs"
                >
                  Status: {execution.status}
                </Badge>
              )}
            </div>

            <div className="rounded-lg bg-black/90 p-4 font-mono text-xs text-emerald-400 max-h-[460px] overflow-y-auto space-y-2">
              {execution ? (
                <>
                  <div className="text-muted-foreground">
                    [Pipeline {execution.workflowName}] Started at {new Date(execution.startedAt).toLocaleTimeString()}
                  </div>
                  {execution.steps.map((res: WorkflowStepLog) => (
                    <div key={res.nodeId} className="border-t border-border/20 pt-1.5">
                      <div className="text-sky-300 font-bold">
                        &gt; Step {res.title} [{res.status.toUpperCase()}] ({res.durationMs}ms)
                      </div>
                      <div className="text-foreground pl-3 whitespace-pre-wrap">{res.output}</div>
                    </div>
                  ))}
                  <div className="text-muted-foreground pt-2">
                    [Pipeline Finished] Final state: {execution.status}
                  </div>
                </>
              ) : (
                <div className="text-muted-foreground">No run has been initiated yet. Click "Run Pipeline" above.</div>
              )}
            </div>
          </div>
        )}
      </div>
    </ToolShell>
  );
}
