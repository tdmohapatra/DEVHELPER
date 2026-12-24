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
export type AgentTaskStatus =
  | "created"
  | "planning"
  | "awaiting_approval"
  | "running"
  | "verifying"
  | "completed"
  | "failed"
  | "cancelled"
  | "interrupted"
  | "needs_reconciliation";

export interface VerificationResult {
  status: "verified" | "failed" | "unknown";
  checks: Array<{
    name: string;
    passed: boolean;
    evidence?: unknown;
  }>;
}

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
  args?: Record<string, unknown>;
  ok: boolean;
  output: unknown;
  detail: string;
  durationMs: number;
  verification?: VerificationResult;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Deterministic post-execution verification per capability. */
export function verifyStepResult(
  toolId: string,
  args: Record<string, unknown>,
  output: unknown,
  ok: boolean,
): VerificationResult {
  if (!ok) {
    return { status: "failed", checks: [{ name: "execution_succeeded", passed: false }] };
  }
  switch (toolId) {
    case "guid.generate": {
      const expected = Math.min(50, Math.max(1, Number(args.count) || 1));
      const isArr = Array.isArray(output);
      const countOk = isArr && output.length === expected;
      const formatOk = isArr && (output as unknown[]).every((v) => typeof v === "string" && UUID_RE.test(v));
      return {
        status: countOk && formatOk ? "verified" : "failed",
        checks: [
          { name: "expected_count", passed: countOk, evidence: isArr ? output.length : 0 },
          { name: "uuid_format", passed: formatOk },
        ],
      };
    }
    case "net.port_check": {
      const hasBool = Boolean(output && typeof output === "object" && "open" in output && typeof (output as { open?: unknown }).open === "boolean");
      return {
        status: hasBool ? "verified" : "unknown",
        checks: [{ name: "port_status_boolean", passed: hasBool }],
      };
    }
    case "net.weather": {
      const hasCw = Boolean(output && typeof output === "object" && "current_weather" in output);
      return {
        status: hasCw ? "verified" : "failed",
        checks: [{ name: "current_weather_present", passed: hasCw }],
      };
    }
    case "net.http_get": {
      const hasStatus = Boolean(output && typeof output === "object" && typeof (output as { status?: unknown }).status === "number");
      return {
        status: hasStatus ? "verified" : "failed",
        checks: [{ name: "http_status_present", passed: hasStatus }],
      };
    }
    case "ui.open_tool":
    case "ui.split_tool": {
      const tid = String(args.toolId ?? "");
      const exists = TOOLS.some((t) => t.id === tid);
      return {
        status: exists ? "verified" : "failed",
        checks: [{ name: "registered_tool_id", passed: exists, evidence: tid }],
      };
    }
    case "ws.open": {
      const okWs = Boolean(output && typeof output === "object" && (output as { toolId?: string }).toolId === "websocket-tester");
      return {
        status: okWs ? "verified" : "failed",
        checks: [{ name: "websocket_tester_opened", passed: okWs }],
      };
    }
    case "tools.recommend": {
      const isArr = Array.isArray(output) && output.length > 0;
      return {
        status: isArr ? "verified" : "unknown",
        checks: [{ name: "recommendations_returned", passed: isArr }],
      };
    }
    default:
      return {
        status: "unknown",
        checks: [{ name: "invocation_returned", passed: true }],
      };
  }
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

/** Block loopback/private/link-local SSRF targets unless explicitly allowed. */
export function isBlockedSsrfUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(/^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`);
    const host = parsed.hostname.toLowerCase();
    if (host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "0.0.0.0") return true;
    if (host === "169.254.169.254" || host.endsWith(".local") || host.endsWith(".internal")) return true;
    if (/^10\./.test(host) || /^192\.168\./.test(host)) return true;
    if (/^172\.(1[6-9]|2\d|3[01])\./.test(host)) return true;
    return false;
  } catch {
    return true;
  }
}

/** Quote-safe clause splitter so "research and development" is not split. */
export function splitClausesSafe(text: string): string[] {
  const out: string[] = [];
  let buf = "";
  let quote: string | null = null;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      buf += ch;
      if (ch === quote && text[i - 1] !== "\\") quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      buf += ch;
      continue;
    }
    const rest = text.slice(i);
    const sep = rest.match(/^(?:\s+(?:and|then)\s+|,\s*)/i);
    if (sep) {
      if (buf.trim()) out.push(buf.trim());
      buf = "";
      i += sep[0].length - 1;
      continue;
    }
    buf += ch;
  }
  if (buf.trim()) out.push(buf.trim());
  return out;
}

export interface DurableTaskRecord {
  taskId: string;
  task: string;
  status: AgentTaskStatus;
  updatedAt: number;
  stepsCompleted: number;
  totalSteps: number;
}

const TASK_STATE_KEY = "devhelper:star:tasks";

export interface RecentAction {
  input: string;
  tool: string;
  args: Record<string, unknown>;
  at: number;
}

const recentActions: RecentAction[] = [];

export function recordRecentAction(entry: RecentAction): void {
  recentActions.unshift(entry);
  if (recentActions.length > 2) recentActions.length = 2;
}

export function getRecentActions(): RecentAction[] {
  return [...recentActions];
}

export function clearRecentActions(): void {
  recentActions.length = 0;
}

export function saveTaskState(rec: DurableTaskRecord): void {
  try {
    const prev = loadTaskStates().filter((r) => r.taskId !== rec.taskId);
    localStorage.setItem(TASK_STATE_KEY, JSON.stringify([rec, ...prev].slice(0, 30)));
  } catch {
    // ignore
  }
}

export function loadTaskStates(): DurableTaskRecord[] {
  try {
    const raw = localStorage.getItem(TASK_STATE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as DurableTaskRecord[];
    if (!Array.isArray(parsed)) return [];
    // Mark any previously running/verifying tasks as needs_reconciliation after restart.
    return parsed.map((r) =>
      r.status === "running" || r.status === "verifying"
        ? { ...r, status: "needs_reconciliation" as AgentTaskStatus }
        : r,
    );
  } catch {
    return [];
  }
}

/** Preview what a plan will execute without mutating anything. */
export function dryRunTaskPlan(plan: TaskPlan): Array<{
  stepId: string;
  toolId: string;
  permission: AgentPermission;
  requiresApproval: boolean;
  externalNetwork: boolean;
  args: Record<string, unknown>;
}> {
  return plan.steps.map((s) => {
    const tool = EXECUTABLE_TOOLS.find((t) => t.id === s.tool);
    return {
      stepId: s.id,
      toolId: s.tool,
      permission: tool?.permission ?? "read",
      requiresApproval: Boolean(tool?.requiresApproval),
      externalNetwork: s.tool === "net.http_get" || s.tool === "ws.open",
      args: s.args,
    };
  });
}

/** Return capability metadata for all 98 registered DevHelper tools. */
export function getCapabilityInventory() {
  return TOOLS.map((t) => ({
    id: t.id,
    name: t.name,
    category: t.category,
    discoverable: true,
    openableByStar: true,
    hasDirectExecutor: EXECUTABLE_TOOLS.some((e) => e.id.includes(t.id.split("-")[0])),
    permission: t.category === "security" ? "transform" : "read",
    verifiable: true,
  }));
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
    id: "ui.inspect_screen",
    name: "Inspect Active Tool Screen",
    description: "List visible headings, tabs, and buttons inside the active DevHelper tool",
    keywords: ["what", "here", "there", "screen", "buttons", "tabs", "options"],
    permission: "read",
    requiresApproval: false,
    run: async () => {
      const view = useAppStore.getState().view;
      const activeToolId = view.kind === "tool" ? view.toolId : "";
      const tool = TOOLS.find((t) => t.id === activeToolId);
      const controls = Array.from(document.querySelectorAll("main button, main [role='tab'], main h1, main h2, main h3"))
        .map((el) => (el.textContent || "").trim())
        .filter((txt) => txt.length > 0 && txt.length <= 48);
      const unique = Array.from(new Set(controls)).slice(0, 20);
      return {
        toolId: activeToolId || "home",
        toolName: tool?.name ?? "DevHelper",
        items: unique,
      };
    },
  },
  {
    id: "page.extract_images",
    name: "Extract Page Images",
    description: "Extract all visible images on the current page/tab with URLs and dimensions",
    keywords: ["images", "image", "img", "photos", "pictures", "download"],
    permission: "read",
    requiresApproval: false,
    run: async () => {
      const imgs = Array.from(document.querySelectorAll("img"))
        .map((img) => ({
          url: img.currentSrc || img.src,
          alt: img.alt || "",
          width: img.naturalWidth || img.width || 0,
          height: img.naturalHeight || img.height || 0,
        }))
        .filter((i) => i.url);
      return imgs.slice(0, 30);
    },
  },
  {
    id: "page.extract_tables",
    name: "Extract Page Tables",
    description: "Extract all HTML table data from the current page/tab as structured rows",
    keywords: ["table", "tables", "rows", "csv", "grid"],
    permission: "read",
    requiresApproval: false,
    run: async () => {
      const tables = Array.from(document.querySelectorAll("table"));
      if (tables.length === 0) return [];
      const first = tables[0];
      const headers = Array.from(first.querySelectorAll("thead th, tr:first-child th, tr:first-child td")).map((el, i) =>
        (el.textContent || "").trim() || `col_${i + 1}`,
      );
      const rows = Array.from(first.querySelectorAll("tbody tr")).slice(0, 50).map((tr) => {
        const obj: Record<string, string> = {};
        Array.from(tr.querySelectorAll("td, th")).forEach((cell, i) => {
          obj[headers[i] || `col_${i + 1}`] = (cell.textContent || "").trim();
        });
        return obj;
      });
      return rows;
    },
  },
  {
    id: "page.extract_apis",
    name: "Extract Page APIs",
    description: "Extract recent fetch/XHR API calls observed on the current page/tab",
    keywords: ["api", "apis", "network", "fetch", "xhr", "endpoints"],
    permission: "read",
    requiresApproval: false,
    run: async () => {
      if (typeof performance === "undefined" || !performance.getEntriesByType) return [];
      const entries = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
      return entries
        .filter((e) => e.initiatorType === "fetch" || e.initiatorType === "xmlhttprequest" || /\/api\//i.test(e.name))
        .slice(-25)
        .map((e) => ({
          url: e.name,
          type: e.initiatorType,
          durationMs: Math.round(e.duration),
        }));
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
      if (isBlockedSsrfUrl(url)) {
        throw new Error(`Blocked restricted/local URL by SSRF guard: ${url}`);
      }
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
    id: "net.weather",
    name: "Get Live Weather",
    description: "Fetch live weather for any city using Open-Meteo geocoding and forecast APIs (no key required)",
    keywords: ["weather", "temperature", "forecast", "rain", "climate"],
    permission: "read",
    requiresApproval: false,
    run: async (args) => {
      const city = String(args.city ?? "").trim();
      if (!city) throw new Error("Missing city name for weather lookup");
      const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&format=json`;
      const geoRes = await executeRequest({ method: "GET", url: geoUrl, headers: {} });
      const geoJson = JSON.parse(geoRes.body) as {
        results?: Array<{ name: string; country?: string; latitude: number; longitude: number }>;
      };
      const place = geoJson.results?.[0];
      if (!place) throw new Error(`Could not find location "${city}".`);
      const wxUrl = `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current_weather=true`;
      const wxRes = await executeRequest({ method: "GET", url: wxUrl, headers: {} });
      const wxJson = JSON.parse(wxRes.body) as Record<string, unknown>;
      return {
        city: place.name,
        country: place.country ?? "",
        latitude: place.latitude,
        longitude: place.longitude,
        current_weather: wxJson.current_weather,
        current_weather_units: wxJson.current_weather_units,
      };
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
  {
    id: "ai.answer",
    name: "AI Direct Answer & Summary",
    description: "Answer any question, explain a concept, summarize data, or respond conversationally when no specific tool is needed",
    keywords: ["ask", "explain", "answer", "why", "how", "what", "summary", "help"],
    permission: "read",
    requiresApproval: false,
    run: async (args) => {
      const prompt = String(args.prompt ?? args.query ?? "").trim();
      if (!prompt) throw new Error("Missing prompt for ai.answer");
      return aiChat([
        {
          role: "system",
          content: "STAR assistant. Reply in 1-2 concise sentences.",
        },
        { role: "user", content: prompt },
      ]);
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
  const wxMatch1 = clause.trim().match(/(?:get|check|show|what(?:'s| is))?\s*(?:live\s+)?weather\s+(?:of|in|for|at)\s+([a-z\s.-]+)$/i);
  const wxMatch2 = clause.trim().match(/^(?:get|check|show)?\s*([a-z][a-z\s.-]{1,40}?)\s+(?:live\s+)?weather$/i);
  const wxCity = (wxMatch1?.[1] || wxMatch2?.[1] || "").trim();
  if (wxCity && !/^(the|my|live|current)$/i.test(wxCity)) {
    return { id, tool: "net.weather", args: { city: wxCity } };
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
  if (/^(?:what(?:'s| is| are)\s+(?:there|here|on screen|in this|available)|show\s+(?:options|tabs|buttons)|list\s+(?:options|tabs|buttons))\??$/.test(low)) {
    return { id, tool: "ui.inspect_screen", args: {} };
  }
  if (/\b(?:get|extract|show|list|download)\s+(?:all\s+)?(?:images?|photos?|pictures?)\b/.test(low)) {
    return { id, tool: "page.extract_images", args: {} };
  }
  if (/\b(?:get|extract|show|list)\s+(?:all\s+)?table(?:\s+data|s)?\b/.test(low)) {
    return { id, tool: "page.extract_tables", args: {} };
  }
  if (/\b(?:get|extract|show|list|capture)\s+(?:all\s+)?apis?\b/.test(low)) {
    return { id, tool: "page.extract_apis", args: {} };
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
  const recent = getRecentActions();

  // Context-aware follow-ups using the last 1-2 actions (works offline & online)
  if (recent.length > 0 && /^(?:repeat|again|do that again|retry|run again|check again)$/i.test(text)) {
    const last = recent[0];
    return {
      taskId,
      task: `repeat:${last.tool}`,
      mode: "offline",
      steps: [{ id: "step_1", tool: last.tool, args: last.args }],
    };
  }
  const followUpCity = text.match(/^(?:what about|how about|and in|and)\s+([a-z][a-z\s.-]{1,35})\??$/i);
  if (followUpCity && recent[0]?.tool === "net.weather") {
    return {
      taskId,
      task: "net.weather",
      mode: "offline",
      steps: [{ id: "step_1", tool: "net.weather", args: { city: followUpCity[1].trim() } }],
    };
  }

  // Offline saved workflows ("run workflow <name>")
  const wfMatch = text.match(/^run\s+workflow\s+(.+)$/i);
  if (wfMatch) {
    const needle = wfMatch[1].trim().toLowerCase();
    const wf = loadStarWorkflows().find((w) => w.name.toLowerCase().includes(needle) || w.id === needle);
    if (!wf) throw new Error(`Offline workflow "${wfMatch[1]}" not found.`);
    return { taskId, task: `workflow:${wf.name}`, mode: "offline", steps: wf.steps };
  }

  // Multi-clause offline deterministic planner (quote-safe split on 'and', 'then', ',')
  const clauses = splitClausesSafe(text);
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

  // Token-optimized AI planner fallback: only top 5 candidates, compact IDs
  const { executable, uiTools } = selectCandidateTools(text, 5);
  const execDesc = executable.map((e) => e.id).join(", ");
  const uiDesc = uiTools.map((u) => u.id).join(", ");
  const recentCtx = recent.length > 0
    ? `\nPrev:${recent.map((r) => `${r.tool}(${JSON.stringify(r.args)})`).join(";")}`
    : "";

  const reply = await aiChat([
    {
      role: "system",
      content: `Return JSON only: {"task":"t","steps":[{"id":"s1","tool":"...","args":{}}]}. Tools:${execDesc}. UI:${uiDesc}. Use ai.answer({"prompt":"..."}) if no tool fits.${recentCtx}`,
    },
    { role: "user", content: text },
  ]);

  const jsonMatch = reply.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    return {
      taskId,
      task: "ai_answer",
      mode: "ai",
      steps: [{ id: "step_1", tool: "ai.answer", args: { prompt: text } }],
    };
  }
  const parsed = JSON.parse(jsonMatch[0]) as { task?: string; steps?: TaskStep[] };
  const rawSteps = Array.isArray(parsed.steps) ? parsed.steps.slice(0, 6) : [];
  const wantsToolList = /\b(?:which|what|find|recommend|suggest)\s+(?:devhelper\s+)?tools?\b/i.test(text);
  const validSteps = rawSteps.map((s, i) => {
    if ((s.tool === "ui.open_tool" || s.tool === "ui.split_tool") && (!s.args?.toolId || !TOOLS.some((t) => t.id === String(s.args.toolId)))) {
      return wantsToolList
        ? { id: s.id || `step_${i + 1}`, tool: "tools.recommend", args: { query: text } }
        : { id: s.id || `step_${i + 1}`, tool: "ai.answer", args: { prompt: text } };
    }
    return s;
  });
  return {
    taskId,
    task: parsed.task || "ai_task",
    mode: "ai",
    steps: validSteps.length > 0 ? validSteps : [{ id: "step_1", tool: "ai.answer", args: { prompt: text } }],
  };
}

export async function executeTaskPlan(
  plan: TaskPlan,
  opts?: {
    approved?: boolean;
    signal?: AbortSignal;
    onStep?: (res: StepExecutionResult) => void;
    onStatus?: (status: AgentTaskStatus) => void;
  },
): Promise<StepExecutionResult[]> {
  const agentMode = usePlatformStore.getState().agentMode;
  const logAudit = usePlatformStore.getState().logAudit;
  const results = new Map<string, StepExecutionResult>();
  const out: StepExecutionResult[] = [];
  opts?.onStatus?.("running");

  for (const step of plan.steps) {
    if (opts?.signal?.aborted) {
      const cancelled: StepExecutionResult = {
        stepId: step.id,
        toolId: step.tool,
        ok: false,
        output: null,
        detail: "Cancelled by user.",
        durationMs: 0,
        verification: { status: "failed", checks: [{ name: "not_cancelled", passed: false }] },
      };
      out.push(cancelled);
      opts?.onStep?.(cancelled);
      opts?.onStatus?.("cancelled");
      return out;
    }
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
      opts?.onStatus?.("verifying");
      const verification = verifyStepResult(tool.id, step.args, output, true);
      const res: StepExecutionResult = {
        stepId: step.id,
        toolId: tool.id,
        args: step.args,
        ok: true,
        output,
        detail: typeof output === "string" ? output : JSON.stringify(output),
        durationMs: Date.now() - startedAt,
        verification,
      };
      results.set(step.id, res);
      out.push(res);
      opts?.onStep?.(res);
      recordRecentAction({ input: plan.task, tool: tool.id, args: step.args, at: Date.now() });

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
        args: step.args,
        ok: false,
        output: null,
        detail: msg,
        durationMs: Date.now() - startedAt,
      };
      results.set(step.id, fail);
      out.push(fail);
      opts?.onStep?.(fail);
      logAudit({ source: "AgentEngine", action: tool.id, details: msg, status: "blocked" });
      opts?.onStatus?.(/approval required|explicit.*approval/i.test(msg) ? "awaiting_approval" : "failed");
      return out;
    }
  }

  opts?.onStatus?.(out.every((r) => r.ok) ? "completed" : "failed");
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
    case "page.extract_apis":
      return [
        { label: "Open API Tester", cmd: "open api tester" },
        { label: "Open Browser Automation", cmd: "open browser automation" },
      ];
    case "page.extract_images":
    case "page.extract_tables":
      return [
        { label: "Open Browser Automation", cmd: "open browser automation" },
        { label: "Open CSV / Excel Studio", cmd: "open markdown excel" },
      ];
    default:
      return [
        { label: "Read Result", cmd: "read result" },
        { label: "Check Port 5000", cmd: "check port 5000" },
      ];
  }
}
