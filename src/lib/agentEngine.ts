import { aiChat } from "@/lib/ai";
import { executeRequest } from "@/lib/http";
import { invokeNative, isTauri } from "@/lib/platform";
import { useAppStore, type ThemePreset } from "@/stores/useAppStore";
import { usePlatformStore } from "@/stores/usePlatformStore";
import { TOOLS } from "@/tools/registry";
import { searchToolChunks, tokenizeQuery } from "@/lib/toolKnowledgeChunks";
import { AUTOMATION_TEMPLATES, type AutomationFlow, type AutomationRunResult } from "@/tools/lib/browserAutomation";

export type StarMode = "auto" | "offline" | "local_ai" | "cloud_ai";
export type AgentPermission = "read" | "transform" | "modify" | "destructive";

export interface StarWorkflow {
  id: string;
  name: string;
  steps: TaskStep[];
}

const WORKFLOWS_KEY = "devhelper:star:workflows";

export function loadStarWorkflows(): StarWorkflow[] {
  try {
    const raw = localStorage.getItem(WORKFLOWS_KEY);
    if (!raw) {
      return [
        {
          id: "wf-dev-check",
          name: "Check Dev Ports",
          steps: [
            { id: "step_1", tool: "net.port_check", args: { port: 1433 } },
            { id: "step_2", tool: "net.port_check", args: { port: 5000 } },
          ],
        },
      ];
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveStarWorkflows(list: StarWorkflow[]): void {
  try {
    localStorage.setItem(WORKFLOWS_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

export interface AgentAction {
  id: string;
  toolId: string;
  arguments: Record<string, unknown>;
  permission: AgentPermission;
  requiresApproval: boolean;
  timeoutMs: number;
}

export interface TaskStep {
  id: string;
  tool: string;
  args: Record<string, unknown>;
  dependsOn?: string[];
  condition?: { step: string; status: "ok" | "failed" };
}

export interface TaskPlan {
  taskId: string;
  task: string;
  mode: "offline" | "ai";
  steps: TaskStep[];
}

export interface StepExecutionResult {
  stepId: string;
  toolId: string;
  ok: boolean;
  output: unknown;
  detail: string;
  durationMs: number;
}

export interface ExecutableTool {
  id: string;
  name: string;
  description: string;
  keywords: string[];
  permission: AgentPermission;
  requiresApproval: boolean;
  run: (args: Record<string, unknown>) => Promise<unknown>;
}

function compactNorm(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function similarity(a: string, b: string): number {
  const s1 = compactNorm(a);
  const s2 = compactNorm(b);
  if (!s1 || !s2) return 0;
  if (s1 === s2) return 1;
  if (s2.includes(s1) || s1.includes(s2)) return 0.85;
  let matches = 0;
  const chars = new Set(s1);
  for (const ch of chars) if (s2.includes(ch)) matches++;
  return matches / Math.max(s1.length, s2.length);
}

export function clickElementByText(target: string): string {
  const candidates = Array.from(document.querySelectorAll("button, [role='button'], [role='tab'], a")) as HTMLElement[];
  let best: { el: HTMLElement; score: number; label: string } | null = null;
  for (const el of candidates) {
    const label = (el.innerText || el.textContent || el.getAttribute("aria-label") || "").trim();
    if (!label) continue;
    const score = similarity(target, label);
    if (score >= 0.55 && (!best || score > best.score)) {
      best = { el, score, label };
    }
  }
  if (!best) throw new Error(`No clickable button/tab matching "${target}" found.`);
  best.el.click();
  return `Clicked "${best.label}"`;
}

export function fillElementByText(target: string, value: string): string {
  const inputs = Array.from(document.querySelectorAll("input, textarea")) as (HTMLInputElement | HTMLTextAreaElement)[];
  let best: { el: HTMLInputElement | HTMLTextAreaElement; score: number; label: string } | null = null;
  for (const el of inputs) {
    if (el.type === "hidden" || el.type === "checkbox" || el.type === "radio") continue;
    const label = (el.placeholder || el.getAttribute("aria-label") || el.name || el.id || "input").trim();
    const score = target ? similarity(target, label) : 0.7;
    if (score >= 0.45 && (!best || score > best.score)) {
      best = { el, score, label };
    }
  }
  if (!best) throw new Error(`No input field matching "${target}" found.`);
  const proto = best.el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  if (setter) setter.call(best.el, value);
  else best.el.value = value;
  best.el.dispatchEvent(new Event("input", { bubbles: true }));
  best.el.dispatchEvent(new Event("change", { bubbles: true }));
  return `Filled "${best.label}"`;
}

export const EXECUTABLE_TOOLS: ExecutableTool[] = [
  {
    id: "guid.generate",
    name: "Generate GUIDs / UUIDs",
    description: "Generate one or more RFC-4122 v4 UUIDs",
    keywords: ["guid", "uuid", "id", "generate"],
    permission: "transform",
    requiresApproval: false,
    run: async (args) => {
      const count = Math.min(50, Math.max(1, Number(args.count) || 1));
      return Array.from({ length: count }, () => crypto.randomUUID());
    },
  },
  {
    id: "json.format",
    name: "Format JSON",
    description: "Pretty-print a JSON string",
    keywords: ["json", "format", "pretty"],
    permission: "transform",
    requiresApproval: false,
    run: async (args) => JSON.stringify(JSON.parse(String(args.text ?? "{}")), null, 2),
  },
  {
    id: "base64.encode",
    name: "Base64 Encode",
    description: "Encode text to Base64",
    keywords: ["base64", "encode"],
    permission: "transform",
    requiresApproval: false,
    run: async (args) => btoa(unescape(encodeURIComponent(String(args.text ?? "")))),
  },
  {
    id: "base64.decode",
    name: "Base64 Decode",
    description: "Decode Base64 to text",
    keywords: ["base64", "decode"],
    permission: "transform",
    requiresApproval: false,
    run: async (args) => decodeURIComponent(escape(atob(String(args.text ?? "")))),
  },
  {
    id: "ui.open_tool",
    name: "Open DevHelper Tool",
    description: "Navigate to any of the 98 built-in DevHelper tools",
    keywords: ["open", "launch", "show", "tool"],
    permission: "read",
    requiresApproval: false,
    run: async (args) => {
      const toolId = String(args.toolId ?? "");
      const found = TOOLS.find((t) => t.id === toolId);
      if (!found) throw new Error(`Unknown toolId: ${toolId}`);
      if (isTauri() && typeof window !== "undefined" && window.location.hash === "#/star-workspace") {
        const { emit } = await import("@tauri-apps/api/event");
        await emit("star:remote-action", { kind: "open_tool", toolId: found.id });
        return `Opened ${found.name} in Main Window`;
      }
      useAppStore.getState().openTool(found.id);
      return `Opened ${found.name}`;
    },
  },
  {
    id: "ui.split_tool",
    name: "Open Tool in Split Screen",
    description: "Open a second DevHelper tool side-by-side",
    keywords: ["split", "side by side"],
    permission: "read",
    requiresApproval: false,
    run: async (args) => {
      const toolId = String(args.toolId ?? "");
      const found = TOOLS.find((t) => t.id === toolId);
      if (!found) throw new Error(`Unknown toolId: ${toolId}`);
      if (isTauri() && typeof window !== "undefined" && window.location.hash === "#/star-workspace") {
        const { emit } = await import("@tauri-apps/api/event");
        await emit("star:remote-action", { kind: "split_tool", toolId: found.id });
        return `Opened ${found.name} in Main Window Split Screen`;
      }
      useAppStore.getState().setSplitTool(found.id);
      return `Opened ${found.name} in Split Screen`;
    },
  },
  {
    id: "ui.set_theme",
    name: "Switch Theme",
    description: "Switch light/dark mode or theme preset",
    keywords: ["theme", "dark", "light", "apple glass", "cyber neon"],
    permission: "modify",
    requiresApproval: false,
    run: async (args) => {
      if (isTauri() && typeof window !== "undefined" && window.location.hash === "#/star-workspace") {
        const { emit } = await import("@tauri-apps/api/event");
        await emit("star:remote-action", { kind: "set_theme", preset: args.preset, theme: args.theme });
        return `Updated theme in Main Window`;
      }
      const store = useAppStore.getState();
      if (args.preset) store.setThemePreset(args.preset as ThemePreset);
      if (args.theme === "dark" || args.theme === "light") store.setTheme(args.theme);
      return `Updated theme`;
    },
  },
  {
    id: "ui.click_element",
    name: "Click UI Button / Tab",
    description: "Find and click a button, tab, or link on the active screen by label",
    keywords: ["click", "press", "tap", "button", "tab"],
    permission: "transform",
    requiresApproval: false,
    run: async (args) => {
      const target = String(args.target ?? "").trim();
      if (!target) throw new Error("Missing target button/tab label");
      if (isTauri() && typeof window !== "undefined" && window.location.hash === "#/star-workspace") {
        const { emit } = await import("@tauri-apps/api/event");
        await emit("star:remote-action", { kind: "click_element", target });
        return `Sent click "${target}" to Main Window`;
      }
      return clickElementByText(target);
    },
  },
  {
    id: "ui.fill_element",
    name: "Fill UI Input Field",
    description: "Type or fill text into an input or textarea on the active screen",
    keywords: ["fill", "type", "enter", "input"],
    permission: "transform",
    requiresApproval: false,
    run: async (args) => {
      const target = String(args.target ?? "").trim();
      const value = String(args.value ?? "");
      if (isTauri() && typeof window !== "undefined" && window.location.hash === "#/star-workspace") {
        const { emit } = await import("@tauri-apps/api/event");
        await emit("star:remote-action", { kind: "fill_element", target, value });
        return `Sent fill "${target}" to Main Window`;
      }
      return fillElementByText(target, value);
    },
  },
  {
    id: "ui.read_result",
    name: "Read Active Tool Output",
    description: "Read the active tool's snapshot, table, or code output",
    keywords: ["read", "result", "output", "table"],
    permission: "read",
    requiresApproval: false,
    run: async () => {
      const view = useAppStore.getState().view;
      const activeToolId = view.kind === "tool" ? view.toolId : "";
      const snap = activeToolId ? usePlatformStore.getState().toolSnapshots[activeToolId] : null;
      if (snap) return { toolId: activeToolId, summary: snap.summary, payload: snap.payload };
      const pre = document.querySelector("pre")?.textContent?.trim();
      if (pre) return pre.slice(0, 1500);
      return "No active tool result found.";
    },
  },
  {
    id: "browser.run_flow",
    name: "Run Saved Browser Flow",
    description: "Execute a saved Browser Automation Studio flow by name",
    keywords: ["browser", "flow", "scrape", "automation"],
    permission: "modify",
    requiresApproval: true,
    run: async (args) => {
      const needle = String(args.name ?? "").trim().toLowerCase();
      let flows: AutomationFlow[] = [...AUTOMATION_TEMPLATES];
      if (isTauri()) {
        const saved = await invokeNative<AutomationFlow[]>("list_automation_flows").catch(() => []);
        flows = [...saved, ...AUTOMATION_TEMPLATES];
      }
      const found = flows.find((f) => f.name.toLowerCase().includes(needle) || f.id.toLowerCase() === needle);
      if (!found) throw new Error(`No browser flow matching "${needle}" found.`);
      if (!isTauri()) return { flow: found.name, note: "Desktop Tauri required to launch Chromium CDP." };
      const res = await invokeNative<AutomationRunResult>("run_browser_flow", { flow: found, attachWsUrl: null });
      return { flow: res.flowName, status: res.status, durationMs: res.durationMs, extractedData: res.extractedData };
    },
  },
  {
    id: "net.port_check",
    name: "Check Local TCP Port",
    description: "Check if a local port is open/listening",
    keywords: ["port", "tcp", "check", "listening"],
    permission: "read",
    requiresApproval: false,
    run: async (args) => {
      const port = Number(args.port) || 5000;
      const host = String(args.host || "127.0.0.1");
      if (!isTauri()) return { host, port, open: false, note: "Desktop Tauri required for raw TCP check" };
      return invokeNative<{ open: boolean }>("tcp_check", { host, port });
    },
  },
  {
    id: "net.http_get",
    name: "Fetch Public HTTP API",
    description: "Fetch JSON or text from a free or public HTTP/HTTPS API endpoint",
    keywords: ["fetch", "http", "get", "api", "url", "curl", "json"],
    permission: "read",
    requiresApproval: false,
    run: async (args) => {
      let url = String(args.url ?? "").trim();
      if (!url) throw new Error("Missing URL to fetch");
      if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
      const res = await executeRequest({ method: "GET", url, headers: {} });
      let data: unknown = res.body;
      try {
        data = JSON.parse(res.body);
      } catch {
        data = res.body.slice(0, 1500);
      }
      return { ok: res.ok, status: res.status, timeMs: res.timeMs, url, data };
    },
  },
  {
    id: "ws.open",
    name: "Open WebSocket Tester",
    description: "Open WebSocket Tester for a ws:// or wss:// endpoint",
    keywords: ["websocket", "ws", "wss", "socket", "stream"],
    permission: "read",
    requiresApproval: false,
    run: async (args) => {
      const url = String(args.url ?? "").trim();
      if (isTauri() && typeof window !== "undefined" && window.location.hash === "#/star-workspace") {
        const { emit } = await import("@tauri-apps/api/event");
        await emit("star:remote-action", { kind: "open_tool", toolId: "websocket-tester" });
      } else {
        useAppStore.getState().openTool("websocket-tester");
      }
      if (url) {
        usePlatformStore.getState().dispatchHandoff({ kind: "open-url", url });
      }
      return { toolId: "websocket-tester", url: url || null, message: url ? `Opened WebSocket Tester for ${url}` : "Opened WebSocket Tester" };
    },
  },
  {
    id: "tools.recommend",
    name: "Recommend / Find Tools",
    description: "Search all 98 DevHelper tools and recommend the best matches for a user question",
    keywords: ["which", "recommend", "find", "search", "parse", "tool", "suggest"],
    permission: "read",
    requiresApproval: false,
    run: async (args) => {
      const query = String(args.query ?? "").trim();
      const matches = searchToolChunks(query, 6);
      if (matches.length === 0) {
        return { query, matches: [], message: `No matching DevHelper tool found for "${query}".` };
      }
      return matches.map((m) => ({
        id: m.id,
        name: m.name,
        category: m.category,
        description: m.description,
      }));
    },
  },
];

/** Two-pass candidate ranking across all 98 UI tools + executable tools. */
export function selectCandidateTools(query: string, limit = 8, allowFallback = true): {
  executable: ExecutableTool[];
  uiTools: typeof TOOLS;
} {
  const tokens = tokenizeQuery(query);
  const compactQ = compactNorm(tokens.join(""));
  const scoreText = (hay: string) => {
    let s = tokens.reduce((acc, tk) => (hay.includes(tk) ? acc + 2 : acc), 0);
    if (compactQ && compactNorm(hay).includes(compactQ)) s += 5;
    return s;
  };

  const rankedExec = EXECUTABLE_TOOLS
    .map((t) => ({ t, score: scoreText(`${t.id} ${t.name} ${t.description} ${t.keywords.join(" ")}`.toLowerCase()) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.t);

  const chunkMatches = searchToolChunks(query, limit);
  const rankedUi = chunkMatches
    .map((c) => TOOLS.find((t) => t.id === c.id))
    .filter((t): t is (typeof TOOLS)[number] => Boolean(t));

  return {
    executable: rankedExec,
    uiTools: rankedUi.length > 0 ? rankedUi : allowFallback ? TOOLS.slice(0, limit) : [],
  };
}

function planSingleClause(clause: string, idx: number): TaskStep | null {
  const low = clause.trim().toLowerCase();
  const id = `step_${idx + 1}`;
  if (!low) return null;

  const guidMatch = low.match(/generate\s+(\d+)\s+guids?|uuids?/i);
  if (guidMatch || low === "generate guid" || low === "generate uuid") {
    return { id, tool: "guid.generate", args: { count: guidMatch?.[1] ? Number(guidMatch[1]) : 1 } };
  }
  const portMatch = low.match(/(?:check|inspect)\s+port\s+(\d+)/);
  if (portMatch) {
    return { id, tool: "net.port_check", args: { port: Number(portMatch[1]) } };
  }
  const httpMatch = clause.trim().match(/^(?:fetch|get|call|request|curl)\s+(https?:\/\/\S+|[a-z0-9.-]+\.[a-z]{2,}(?:\/\S*)?)$/i);
  if (httpMatch) {
    return { id, tool: "net.http_get", args: { url: httpMatch[1].trim() } };
  }
  const wsMatch = clause.trim().match(/^(?:(?:connect|test|open)\s+(?:websocket|ws)\s*(wss?:\/\/\S+)?|(wss?:\/\/\S+))$/i);
  if (wsMatch) {
    return { id, tool: "ws.open", args: { url: (wsMatch[1] || wsMatch[2] || "").trim() } };
  }
  if (low.includes("apple glass")) return { id, tool: "ui.set_theme", args: { preset: "apple-glass" } };
  if (low.includes("cyber neon")) return { id, tool: "ui.set_theme", args: { preset: "cyber-neon" } };

  const fillMatch = low.match(/^(?:fill|type|enter)\s+(.+?)\s+(?:in|into)\s+(.+)$/);
  if (fillMatch) {
    return { id, tool: "ui.fill_element", args: { value: fillMatch[1].replace(/^["']|["']$/g, ""), target: fillMatch[2].trim() }, ...(idx > 0 ? { dependsOn: [`step_${idx}`] } : {}) };
  }
  if (/^read\s+(?:result|output|table|data)/.test(low)) {
    return { id, tool: "ui.read_result", args: {}, ...(idx > 0 ? { dependsOn: [`step_${idx}`] } : {}) };
  }
  const flowMatch = low.match(/^run\s+(?:browser\s+)?flow\s+(.+)$/);
  if (flowMatch) {
    return { id, tool: "browser.run_flow", args: { name: flowMatch[1].trim() } };
  }

  const clickMatch = low.match(/^(?:click|clik|press|tap)\s+(?:on\s+)?(.+)$/);
  if (clickMatch) {
    return { id, tool: "ui.click_element", args: { target: clickMatch[1].trim() }, ...(idx > 0 ? { dependsOn: [`step_${idx}`] } : {}) };
  }

  if (/\b(?:which|what|find|recommend|suggest)\s+(?:devhelper\s+)?tools?\b/i.test(low)) {
    return { id, tool: "tools.recommend", args: { query: clause.trim() } };
  }

  const splitMatch = low.match(/^(?:split|side by side)\s+(.+)$/);
  if (splitMatch) {
    const { uiTools } = selectCandidateTools(splitMatch[1], 1, false);
    if (uiTools[0]) return { id, tool: "ui.split_tool", args: { toolId: uiTools[0].id } };
  }

  const openMatch = low.match(/^(?:open|launch|show|go to|start)\s+(.+)$/);
  if (openMatch) {
    const { uiTools } = selectCandidateTools(openMatch[1], 1, false);
    if (uiTools[0]) return { id, tool: "ui.open_tool", args: { toolId: uiTools[0].id } };
  }
  return null;
}

export async function planTask(rawInput: string, starMode: StarMode = "auto"): Promise<TaskPlan> {
  const text = rawInput.trim().replace(/^(?:hey\s+star|ok\s+star|star)[,:\s]+/i, "").trim();
  const taskId = `task-${Date.now()}`;

  // Offline saved workflows ("run workflow <name>")
  const wfMatch = text.match(/^run\s+workflow\s+(.+)$/i);
  if (wfMatch) {
    const needle = wfMatch[1].trim().toLowerCase();
    const wf = loadStarWorkflows().find((w) => w.name.toLowerCase().includes(needle) || w.id === needle);
    if (!wf) throw new Error(`Offline workflow "${wfMatch[1]}" not found.`);
    return { taskId, task: `workflow:${wf.name}`, mode: "offline", steps: wf.steps };
  }

  // Multi-clause offline deterministic planner (splits on 'and', 'then', ',')
  const clauses = text.split(/\s+(?:and|then)\s+|,\s*/i).map((c) => c.trim()).filter(Boolean);
  if (clauses.length > 0) {
    const planned = clauses.map((c, i) => planSingleClause(c, i));
    if (planned.every((s) => s !== null)) {
      return {
        taskId,
        task: clauses.length > 1 ? "multi_step_offline" : (planned[0] as TaskStep).tool,
        mode: "offline",
        steps: planned as TaskStep[],
      };
    }
  }

  if (starMode === "offline") {
    throw new Error(
      `Offline mode: could not match "${text}". Supported offline commands: open/split <tool>, click <button>, fill <val> in <field>, read result, generate N GUIDs, check port <port>, run workflow <name>.`,
    );
  }

  // AI Planner fallback with 2-stage candidate selection
  const { executable, uiTools } = selectCandidateTools(text, 8);
  const execDesc = executable.map((e) => `${e.id}: ${e.description}`).join("\n");
  const uiDesc = uiTools.map((u) => `${u.id} (${u.name})`).join(", ");

  const reply = await aiChat([
    {
      role: "system",
      content: `You are DevHelper's structured Task Planner. Return ONLY JSON: {"task":"...","steps":[{"id":"step_1","tool":"...","args":{}}]}.\nExecutable tools:\n${execDesc}\nUI tools for ui.open_tool / ui.split_tool: ${uiDesc}`,
    },
    { role: "user", content: text },
  ]);

  const jsonMatch = reply.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error("AI planner did not return a valid JSON plan.");
  const parsed = JSON.parse(jsonMatch[0]) as { task?: string; steps?: TaskStep[] };
  const rawSteps = Array.isArray(parsed.steps) ? parsed.steps.slice(0, 6) : [];
  const validSteps = rawSteps.map((s, i) => {
    if ((s.tool === "ui.open_tool" || s.tool === "ui.split_tool") && (!s.args?.toolId || !TOOLS.some((t) => t.id === String(s.args.toolId)))) {
      return { id: s.id || `step_${i + 1}`, tool: "tools.recommend", args: { query: text } };
    }
    return s;
  });
  return {
    taskId,
    task: parsed.task || "ai_task",
    mode: "ai",
    steps: validSteps.length > 0 ? validSteps : [{ id: "step_1", tool: "tools.recommend", args: { query: text } }],
  };
}

export async function executeTaskPlan(
  plan: TaskPlan,
  opts?: { approved?: boolean; onStep?: (res: StepExecutionResult) => void },
): Promise<StepExecutionResult[]> {
  const agentMode = usePlatformStore.getState().agentMode;
  const logAudit = usePlatformStore.getState().logAudit;
  const results = new Map<string, StepExecutionResult>();
  const out: StepExecutionResult[] = [];

  for (const step of plan.steps) {
    if (step.dependsOn?.some((dep) => !results.get(dep)?.ok)) {
      const skipped: StepExecutionResult = {
        stepId: step.id,
        toolId: step.tool,
        ok: false,
        output: null,
        detail: "Skipped due to failed dependency.",
        durationMs: 0,
      };
      results.set(step.id, skipped);
      out.push(skipped);
      opts?.onStep?.(skipped);
      break;
    }

    const tool = EXECUTABLE_TOOLS.find((t) => t.id === step.tool);
    if (!tool) {
      const missing: StepExecutionResult = {
        stepId: step.id,
        toolId: step.tool,
        ok: false,
        output: null,
        detail: `Unregistered executable tool: ${step.tool}`,
        durationMs: 0,
      };
      results.set(step.id, missing);
      out.push(missing);
      opts?.onStep?.(missing);
      break;
    }

    const action: AgentAction = {
      id: `${plan.taskId}:${step.id}`,
      toolId: tool.id,
      arguments: step.args,
      permission: tool.permission,
      requiresApproval: tool.requiresApproval,
      timeoutMs: 10000,
    };

    const startedAt = Date.now();
    try {
      if (isTauri()) {
        await invokeNative<boolean>("validate_agent_action", {
          action,
          agentMode,
          approved: Boolean(opts?.approved),
        });
      } else if (agentMode === "read_only" && (tool.permission === "modify" || tool.permission === "destructive")) {
        throw new Error("Blocked by read_only mode.");
      }

      const output = await tool.run(step.args);
      const res: StepExecutionResult = {
        stepId: step.id,
        toolId: tool.id,
        ok: true,
        output,
        detail: typeof output === "string" ? output : JSON.stringify(output),
        durationMs: Date.now() - startedAt,
      };
      results.set(step.id, res);
      out.push(res);
      opts?.onStep?.(res);

      logAudit({
        source: "AgentEngine",
        action: tool.id,
        details: res.detail.slice(0, 200),
        status: "allowed",
      });
      if (isTauri()) {
        void invokeNative("record_agent_audit", {
          entry: {
            id: action.id,
            taskId: plan.taskId,
            stepId: step.id,
            toolId: tool.id,
            permission: tool.permission,
            approvalDecision: opts?.approved ? "approved" : "auto",
            startedAt,
            completedAt: Date.now(),
            ok: true,
            sanitizedResult: res.detail,
          },
        }).catch(() => {});
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const fail: StepExecutionResult = {
        stepId: step.id,
        toolId: tool.id,
        ok: false,
        output: null,
        detail: msg,
        durationMs: Date.now() - startedAt,
      };
      results.set(step.id, fail);
      out.push(fail);
      opts?.onStep?.(fail);
      logAudit({ source: "AgentEngine", action: tool.id, details: msg, status: "blocked" });
      break;
    }
  }

  return out;
}

/** Suggest contextual follow-up commands after a task finishes. */
export function suggestNextActions(_plan: TaskPlan, results: StepExecutionResult[]): { label: string; cmd: string }[] {
  const last = results[results.length - 1];
  if (!last) return [];
  if (!last.ok && /approval required|explicit.*approval/i.test(last.detail)) return [];

  switch (last.toolId) {
    case "net.port_check":
      return [
        { label: "Open NGINX Studio", cmd: "open nginx studio" },
        { label: "Open API Tester", cmd: "open api tester" },
      ];
    case "net.http_get":
      return [
        { label: "Open API Tester", cmd: "open api tester" },
        { label: "Open JSON Formatter", cmd: "open json formatter" },
      ];
    case "ws.open":
      return [
        { label: "Read Result", cmd: "read result" },
        { label: "Open API Tester", cmd: "open api tester" },
      ];
    case "ui.open_tool":
    case "ui.split_tool":
      return [
        { label: "Click Detect", cmd: "click detect" },
        { label: "Read Result", cmd: "read result" },
      ];
    case "guid.generate":
      return [
        { label: "Generate 10 GUIDs", cmd: "generate 10 guids" },
        { label: "Open JSON Formatter", cmd: "open json formatter" },
      ];
    case "tools.recommend": {
      const list = Array.isArray(last.output) ? (last.output as { id?: string; name?: string }[]) : [];
      return list.slice(0, 3).map((t) => ({
        label: `Open ${t.name || t.id}`,
        cmd: `open ${t.name || t.id}`,
      }));
    }
    default:
      return [
        { label: "Read Result", cmd: "read result" },
        { label: "Check Port 5000", cmd: "check port 5000" },
      ];
  }
}
