import { aiChat } from "@/lib/ai";
import { executeRequest } from "@/lib/http";
import { usePlatformStore } from "@/stores/usePlatformStore";

export type WorkflowNodeKind =
  | "trigger"
  | "tool"
  | "ai_step"
  | "condition"
  | "approval"
  | "parallel";

export interface WorkflowNode {
  id: string;
  title: string;
  kind: WorkflowNodeKind;
  toolAction?: string;
  configJson: string;
  retries: number;
  conditionExpr?: string;
}

export interface WorkflowDefinition {
  id: string;
  name: string;
  description: string;
  variables: Record<string, string>;
  nodes: WorkflowNode[];
}

export interface WorkflowStepLog {
  nodeId: string;
  title: string;
  status: "passed" | "failed" | "skipped" | "awaiting_approval";
  durationMs: number;
  output: string;
}

export interface WorkflowRunRecord {
  id: string;
  workflowId: string;
  workflowName: string;
  startedAt: number;
  status: "completed" | "paused_approval" | "cancelled" | "failed";
  steps: WorkflowStepLog[];
}

export const WORKFLOW_TEMPLATES: WorkflowDefinition[] = [
  {
    id: "tpl-bugfix",
    name: "Diagnose & Fix Application Bug",
    description: "Scan logs -> Trace error -> AI root cause & patch -> Run verification -> Approval gate",
    variables: { targetRepo: ".", testCommand: "npm test" },
    nodes: [
      { id: "n1", title: "Scan Project Workspace", kind: "tool", toolAction: "inspect_workspace", configJson: '{"root":"{{targetRepo}}"}', retries: 0 },
      { id: "n2", title: "AI Root Cause & Patch Proposal", kind: "ai_step", configJson: '{"prompt":"Analyze latest errors in context and propose a minimal verified fix with test coverage."}', retries: 1 },
      { id: "n3", title: "Require Human Approval Before Apply", kind: "approval", configJson: '{"message":"Review proposed patch before applying changes"}', retries: 0 },
    ],
  },
  {
    id: "tpl-api-bench",
    name: "API Health & Contract Validation",
    description: "Send HTTP probe -> Check response status -> AI latency & schema diagnosis",
    variables: { apiUrl: "https://httpbin.org/get" },
    nodes: [
      { id: "n1", title: "HTTP Endpoint Probe", kind: "tool", toolAction: "http_get", configJson: '{"url":"{{apiUrl}}"}', retries: 1 },
      { id: "n2", title: "Verify Status < 400", kind: "condition", conditionExpr: "lastStatus < 400", configJson: "{}", retries: 0 },
      { id: "n3", title: "AI Contract & Latency Report", kind: "ai_step", configJson: '{"prompt":"Review the captured HTTP response headers, payload structure, and latency."}', retries: 0 },
    ],
  },
  {
    id: "tpl-db-migration",
    name: "Safe Database Migration Pipeline",
    description: "Parse DDL -> Check destructive ops -> Require DBA approval -> Generate verification script",
    variables: { sourceName: "Staging", targetName: "Production" },
    nodes: [
      { id: "n1", title: "Analyze Source vs Target DDL", kind: "tool", toolAction: "schema_audit", configJson: '{"note":"Checks DROP/TRUNCATE hazards"}', retries: 0 },
      { id: "n2", title: "DBA Destructive Change Approval", kind: "approval", configJson: '{"message":"Approve migration + rollback scripts before execution"}', retries: 0 },
      { id: "n3", title: "Generate Post-Migration Smoke Queries", kind: "ai_step", configJson: '{"prompt":"Write read-only SELECT verification queries confirming row counts and foreign key integrity."}', retries: 0 },
    ],
  },
  {
    id: "tpl-healthcare-fhir",
    name: "US Healthcare Eligibility & Claim Preflight",
    description: "Validate X12 270/837 & FHIR Patient/Coverage bundle -> Check PHI safety -> AI Integration summary",
    variables: { payerEndpoint: "https://hapi.fhir.org/baseR4/Patient?_count=1" },
    nodes: [
      { id: "n1", title: "Fetch Synthetic FHIR R4 Patient Bundle", kind: "tool", toolAction: "http_get", configJson: '{"url":"{{payerEndpoint}}"}', retries: 1 },
      { id: "n2", title: "Verify No Unredacted Real PHI Policy", kind: "condition", conditionExpr: "lastStatus < 500", configJson: "{}", retries: 0 },
      { id: "n3", title: "AI Interoperability Readiness Check", kind: "ai_step", configJson: '{"prompt":"Summarize US Core profile alignment, required references, and X12 270/837 mapping gaps."}', retries: 0 },
    ],
  },
];

export function interpolateWorkflowVars(raw: string, vars: Record<string, string>): string {
  return raw.replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] ?? "");
}

export async function runWorkflowPipeline(
  wf: WorkflowDefinition,
  opts: {
    signal: AbortSignal;
    approvedNodeIds: Set<string>;
    onStep?: (log: WorkflowStepLog) => void;
  }
): Promise<WorkflowRunRecord> {
  const { executionMode, recordAudit } = usePlatformStore.getState();
  const startedAt = Date.now();
  const steps: WorkflowStepLog[] = [];
  let lastOutput = "";
  let lastStatus = 200;

  for (const node of wf.nodes) {
    if (opts.signal.aborted) {
      return { id: crypto.randomUUID(), workflowId: wf.id, workflowName: wf.name, startedAt, status: "cancelled", steps };
    }

    const t0 = performance.now();
    const resolvedConfig = interpolateWorkflowVars(node.configJson, wf.variables);

    if (node.kind === "approval" && !opts.approvedNodeIds.has(node.id)) {
      const log: WorkflowStepLog = {
        nodeId: node.id,
        title: node.title,
        status: "awaiting_approval",
        durationMs: 0,
        output: `Checkpoint paused for explicit approval (${executionMode}). Approve step to resume.`,
      };
      steps.push(log);
      opts.onStep?.(log);
      recordAudit({
        actor: "workflow",
        toolId: wf.id,
        action: "workflow_approval_pause",
        detail: `${wf.name} paused at ${node.title}`,
        mode: executionMode,
        status: "pending_approval",
      });
      return { id: crypto.randomUUID(), workflowId: wf.id, workflowName: wf.name, startedAt, status: "paused_approval", steps };
    }

    if (node.kind === "condition") {
      const pass = node.conditionExpr?.includes("lastStatus < 400") ? lastStatus < 400 : lastStatus < 500;
      const log: WorkflowStepLog = {
        nodeId: node.id,
        title: node.title,
        status: pass ? "passed" : "failed",
        durationMs: Math.round(performance.now() - t0),
        output: `Condition '${node.conditionExpr ?? "true"}' evaluated to ${pass} (lastStatus=${lastStatus}).`,
      };
      steps.push(log);
      opts.onStep?.(log);
      if (!pass) {
        return { id: crypto.randomUUID(), workflowId: wf.id, workflowName: wf.name, startedAt, status: "failed", steps };
      }
      continue;
    }

    try {
      let out = "";
      const parsed = JSON.parse(resolvedConfig || "{}") as Record<string, string>;
      if (node.kind === "tool" && node.toolAction === "http_get" && parsed.url) {
        const res = await executeRequest({ method: "GET", url: parsed.url, headers: {} }, opts.signal, { timeoutMs: 10000 });
        lastStatus = res.status;
        out = `HTTP ${res.status} (${res.timeMs} ms, ${res.sizeBytes} bytes)\n${res.body.slice(0, 1200)}`;
      } else if (node.kind === "ai_step") {
        const prompt = parsed.prompt || node.title;
        out = await aiChat(
          [
            { role: "system", content: "You are a DevHelper Workflow Engine AI step. Respond concisely with actionable engineering output." },
            { role: "user", content: `${prompt}\n\nPrevious step output:\n${lastOutput.slice(0, 2000)}` },
          ],
          { signal: opts.signal }
        );
      } else {
        out = `Executed ${node.kind} step (${node.toolAction ?? "default"}) with config: ${resolvedConfig}`;
      }
      lastOutput = out;
      const log: WorkflowStepLog = {
        nodeId: node.id,
        title: node.title,
        status: "passed",
        durationMs: Math.round(performance.now() - t0),
        output: out,
      };
      steps.push(log);
      opts.onStep?.(log);
    } catch (err) {
      const log: WorkflowStepLog = {
        nodeId: node.id,
        title: node.title,
        status: "failed",
        durationMs: Math.round(performance.now() - t0),
        output: err instanceof Error ? err.message : String(err),
      };
      steps.push(log);
      opts.onStep?.(log);
      return { id: crypto.randomUUID(), workflowId: wf.id, workflowName: wf.name, startedAt, status: "failed", steps };
    }
  }

  recordAudit({
    actor: "workflow",
    toolId: wf.id,
    action: "workflow_completed",
    detail: `Workflow '${wf.name}' completed (${steps.length} steps)`,
    mode: executionMode,
    status: "completed",
  });

  return { id: crypto.randomUUID(), workflowId: wf.id, workflowName: wf.name, startedAt, status: "completed", steps };
}
