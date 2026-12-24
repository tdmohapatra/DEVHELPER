import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  ChevronDown,
  Clock,
  History,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  Mic,
  MicOff,
  PhoneCall,
  Play,
  Plus,
  ShieldAlert,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  Workflow,
  X,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CopyButton } from "@/components/CopyButton";
import {
  EXECUTABLE_TOOLS,
  dryRunTaskPlan,
  executeTaskPlan,
  getCapabilityInventory,
  getRecentActions,
  loadStarWorkflows,
  planTask,
  saveStarWorkflows,
  suggestNextActions,
  type AgentTaskStatus,
  type StarMode,
  type StarWorkflow,
  type StepExecutionResult,
  type TaskPlan,
} from "@/lib/agentEngine";
import { invokeNative, isTauri } from "@/lib/platform";
import { syncToolChunksToRag } from "@/lib/toolKnowledgeChunks";
import { useAiStore } from "@/stores/useAiStore";
import { usePlatformStore, type AgentMode } from "@/stores/usePlatformStore";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

interface StarLog {
  id: string;
  at: string;
  input: string;
  mode: string;
  ok: boolean;
  replyText?: string;
  result: string;
  structuredOutput?: unknown;
  steps?: StepExecutionResult[];
  suggestions?: { label: string; cmd: string; action?: "set_controlled" | "set_auto" }[];
}

type DisplaySize = "small" | "medium" | "full";
type ReplyFormat = "auto" | "json" | "table" | "md" | "text";

interface AuditRow {
  id: string;
  taskId: string;
  stepId: string;
  toolId: string;
  permission: string;
  approvalDecision: string;
  startedAt: number;
  ok: boolean;
  sanitizedResult: string;
}

const STAR_LOGS_KEY = "devhelper:star:logs";

function loadStarLogs(): StarLog[] {
  try {
    const raw = localStorage.getItem(STAR_LOGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

const QUICK_STAR_ACTIONS = [
  { label: "Generate 5 GUIDs", cmd: "Hey Star, generate 5 GUIDs" },
  { label: "Check Port 5000", cmd: "Hey Star, check port 5000" },
  { label: "Fetch GitHub Zen", cmd: "Hey Star, fetch https://api.github.com/zen" },
  { label: "WebSocket Tester", cmd: "Hey Star, open websocket wss://echo.websocket.events" },
  { label: "SQL / DB Toolkit", cmd: "Hey Star, open database toolkit" },
  { label: "Read Result", cmd: "Hey Star, read result" },
];

function formatTextReply(results: StepExecutionResult[]): string {
  const last = results[results.length - 1];
  if (!last) return "No steps executed.";
  if (!last.ok) return last.detail;
  const out = last.output as Record<string, unknown> | unknown[] | string | null;
  switch (last.toolId) {
    case "guid.generate":
      return Array.isArray(out) ? `Generated ${out.length} GUID${out.length > 1 ? "s" : ""} ready to copy.` : last.detail;
    case "net.port_check":
      if (out && typeof out === "object" && !Array.isArray(out)) {
        return `Port ${out.port ?? ""} on ${out.host ?? "127.0.0.1"} is ${out.open ? "OPEN (listening)" : "CLOSED"}.`;
      }
      return last.detail;
    case "net.weather":
      if (out && typeof out === "object" && !Array.isArray(out) && "current_weather" in out) {
        const cw = out.current_weather as { temperature?: number; windspeed?: number; weathercode?: number };
        const units = out.current_weather_units as { temperature?: string; windspeed?: string } | undefined;
        const tUnit = units?.temperature ?? "°C";
        const wUnit = units?.windspeed ?? "km/h";
        const code = cw.weathercode ?? 0;
        const cond =
          code === 0 ? "clear sky"
            : code <= 3 ? "partly cloudy"
              : code <= 48 ? "foggy"
                : code <= 67 ? "rainy"
                  : code <= 77 ? "snowy"
                    : code <= 82 ? "rain showers"
                      : "stormy";
        const place = [out.city, out.country].filter(Boolean).join(", ");
        return `${place ? `${place}: ` : ""}${cw.temperature ?? "?"}${tUnit}, ${cond}, wind ${cw.windspeed ?? "?"} ${wUnit}.`;
      }
      return last.detail;
    case "net.http_get":
      if (out && typeof out === "object" && !Array.isArray(out)) {
        const status = Number(out.status ?? 200);
        const ms = Number(out.timeMs ?? 0);
        const data = out.data as Record<string, unknown> | string | unknown[] | null | undefined;
        if (data && typeof data === "object" && !Array.isArray(data) && "current_weather" in data) {
          const cw = data.current_weather as { temperature?: number; windspeed?: number; weathercode?: number };
          const units = data.current_weather_units as { temperature?: string; windspeed?: string } | undefined;
          const tUnit = units?.temperature ?? "°C";
          const wUnit = units?.windspeed ?? "km/h";
          const code = cw.weathercode ?? 0;
          const cond =
            code === 0 ? "clear sky"
              : code <= 3 ? "partly cloudy"
                : code <= 48 ? "foggy"
                  : code <= 67 ? "rainy"
                    : code <= 77 ? "snowy"
                      : code <= 82 ? "rain showers"
                        : "stormy";
          return `Current weather: ${cw.temperature ?? "?"}${tUnit}, ${cond}, wind ${cw.windspeed ?? "?"} ${wUnit}.`;
        }
        if (typeof data === "string" && data.trim().length > 0 && data.trim().length <= 180) {
          return data.trim();
        }
        if (data && typeof data === "object" && !Array.isArray(data)) {
          for (const key of ["message", "summary", "title", "answer", "value", "quote", "fact", "joke"]) {
            if (typeof data[key] === "string" && (data[key] as string).trim()) {
              return (data[key] as string).trim().slice(0, 180);
            }
          }
          const keys = Object.keys(data);
          return `Received HTTP ${status} response with ${keys.length} field${keys.length === 1 ? "" : "s"} in ${ms}ms.`;
        }
        if (Array.isArray(data)) {
          return `Received HTTP ${status} with ${data.length} item${data.length === 1 ? "" : "s"} in ${ms}ms.`;
        }
        return `Received HTTP ${status} response in ${ms}ms.`;
      }
      return last.detail;
    case "ws.open":
      if (out && typeof out === "object" && !Array.isArray(out) && typeof out.message === "string") {
        return out.message;
      }
      return "Opened WebSocket Tester.";
    case "tools.recommend":
      if (Array.isArray(out) && out.length > 0) {
        const names = (out as { name?: string }[]).slice(0, 4).map((t) => t.name).filter(Boolean).join(", ");
        return `Found ${out.length} matching tool${out.length > 1 ? "s" : ""}: ${names}. Click an option below to open one.`;
      }
      return "No matching tools found.";
    case "ui.inspect_screen":
      if (out && typeof out === "object" && !Array.isArray(out) && Array.isArray(out.items)) {
        const items = (out.items as string[]).slice(0, 8).join(", ");
        return `${out.toolName ?? "Active screen"}: ${items || "No visible controls detected."}`;
      }
      return last.detail;
    case "page.extract_images":
      return Array.isArray(out)
        ? `Found ${out.length} image${out.length === 1 ? "" : "s"} on the current page. Open Response Details to preview or download.`
        : "No images found on the current page.";
    case "page.extract_tables":
      return Array.isArray(out)
        ? `Extracted ${out.length} table row${out.length === 1 ? "" : "s"} from the current page. Open Response Details to view the table.`
        : "No tables found on the current page.";
    case "page.extract_apis":
      return Array.isArray(out)
        ? `Captured ${out.length} API request${out.length === 1 ? "" : "s"} on the current page. Click Open API Tester to re-run or edit.`
        : "No API requests observed on the current page.";
    default:
      return typeof out === "string" ? out : last.detail;
  }
}

function TypewriterText({ text, active }: { text: string; active: boolean }) {
  const [shown, setShown] = useState(active ? "" : text);
  useEffect(() => {
    if (!active) {
      setShown(text);
      return;
    }
    setShown("");
    let i = 0;
    const step = Math.max(1, Math.ceil(text.length / 40));
    const id = setInterval(() => {
      i += step;
      if (i >= text.length) {
        setShown(text);
        clearInterval(id);
      } else {
        setShown(text.slice(0, i));
      }
    }, 18);
    return () => clearInterval(id);
  }, [text, active]);
  return (
    <>
      {shown}
      {active && shown.length < text.length && (
        <span className="ml-0.5 inline-block h-3 w-1.5 animate-pulse bg-primary align-middle" />
      )}
    </>
  );
}

const IMAGE_URL_RE = /^(https?:\/\/\S+\.(?:png|jpe?g|gif|webp|svg)(?:\?\S*)?|data:image\/[a-z+]+;base64,\S+)$/i;

function extractImageUrls(data: unknown): string[] {
  if (typeof data === "string" && IMAGE_URL_RE.test(data.trim())) return [data.trim()];
  if (Array.isArray(data)) {
    return data.flatMap((item) => extractImageUrls(item)).slice(0, 6);
  }
  if (typeof data === "object" && data !== null) {
    const rec = data as Record<string, unknown>;
    const urls: string[] = [];
    for (const key of ["image", "imageUrl", "screenshot", "avatar_url", "url", "src", "thumbnail"]) {
      const val = rec[key];
      if (typeof val === "string" && (IMAGE_URL_RE.test(val.trim()) || key === "screenshot")) {
        urls.push(val.trim());
      }
    }
    return urls.slice(0, 6);
  }
  return [];
}

function SimpleMarkdownView({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);
  return (
    <div className="space-y-1 text-xs leading-relaxed text-foreground">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1" />;
        if (trimmed.startsWith("### ")) return <h4 key={i} className="font-semibold text-primary text-xs">{trimmed.slice(4)}</h4>;
        if (trimmed.startsWith("## ")) return <h3 key={i} className="font-semibold text-primary text-sm">{trimmed.slice(3)}</h3>;
        if (trimmed.startsWith("# ")) return <h2 key={i} className="font-bold text-primary text-sm">{trimmed.slice(2)}</h2>;
        if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
          return (
            <div key={i} className="flex gap-1.5 pl-2">
              <span className="text-primary">•</span>
              <span>{trimmed.slice(2)}</span>
            </div>
          );
        }
        return <p key={i} className="font-sans break-words">{line}</p>;
      })}
    </div>
  );
}

function StructuredOutputView({ data, fallback }: { data: unknown; fallback: string }) {
  const [format, setFormat] = useState<ReplyFormat>("auto");
  const images = extractImageUrls(data);

  const isObjArray = Array.isArray(data) && data.length > 0 && typeof data[0] === "object" && data[0] !== null;
  const isObj = typeof data === "object" && data !== null && !Array.isArray(data);
  const strVal = typeof data === "string" ? data : fallback;
  const looksLikeMd = typeof data === "string" && /(^|\n)(#{1,3}\s|[-*]\s|\*\*|`)/m.test(data);

  const effectiveFormat: Exclude<ReplyFormat, "auto"> =
    format !== "auto"
      ? format
      : isObjArray
        ? "table"
        : isObj || Array.isArray(data)
          ? "json"
          : looksLikeMd
            ? "md"
            : "text";

  const renderTable = () => {
    const rows: Record<string, unknown>[] = isObjArray
      ? (data as Record<string, unknown>[])
      : isObj
        ? Object.entries(data as Record<string, unknown>).map(([key, value]) => ({
            key,
            value: typeof value === "object" ? JSON.stringify(value) : String(value ?? ""),
          }))
        : [];
    if (rows.length === 0) {
      return <div className="font-mono text-[11px] text-muted-foreground">No tabular rows available.</div>;
    }
    const cols = Object.keys(rows[0]);
    return (
      <div className="overflow-x-auto rounded border border-border/60 bg-background/80">
        <table className="w-full text-left font-mono text-[11px]">
          <thead className="bg-muted/60 text-[10px]">
            <tr>
              {cols.map((c) => (
                <th key={c} className="px-2 py-1 font-semibold">{c}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border/40">
            {rows.slice(0, 25).map((row, idx) => (
              <tr key={idx} className="hover:bg-muted/30 transition-colors">
                {cols.map((c) => (
                  <td key={c} className="px-2 py-1 max-w-[260px] truncate">{String(row[c] ?? "")}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <div className="flex items-center gap-1">
          {(["auto", "json", "table", "md", "text"] as ReplyFormat[]).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFormat(f)}
              className={cn(
                "rounded px-1.5 py-0.5 text-[10px] font-mono uppercase transition-colors",
                format === f
                  ? "bg-primary/20 text-primary border border-primary/40"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted/40",
              )}
            >
              {f}
            </button>
          ))}
        </div>
        {images.length > 0 && (
          <Badge variant="outline" className="text-[10px] gap-1">
            <ImageIcon className="size-2.5" /> {images.length} image{images.length > 1 ? "s" : ""}
          </Badge>
        )}
      </div>

      {images.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {images.map((src, i) => (
            <a key={i} href={src} target="_blank" rel="noreferrer" className="group relative overflow-hidden rounded-md border border-border/70 bg-muted/20">
              <img src={src} alt={`STAR output ${i + 1}`} className="max-h-36 max-w-[240px] object-contain transition-transform group-hover:scale-105" />
            </a>
          ))}
        </div>
      )}

      {effectiveFormat === "table" && renderTable()}
      {effectiveFormat === "json" && (
        Array.isArray(data) && !isObjArray && format === "auto" ? (
          <div className="flex flex-wrap gap-1.5">
            {data.map((item, idx) => (
              <span key={idx} className="rounded border border-primary/30 bg-primary/10 px-2 py-0.5 font-mono text-[11px] text-foreground">
                {idx + 1}. {String(item)}
              </span>
            ))}
          </div>
        ) : (
          <pre className="max-h-60 overflow-auto rounded border border-border/60 bg-muted/40 p-2 font-mono text-[11px] text-foreground">
            {typeof data === "string" ? data : JSON.stringify(data, null, 2)}
          </pre>
        )
      )}
      {effectiveFormat === "md" && (
        <div className="rounded border border-border/60 bg-muted/20 p-2.5">
          <SimpleMarkdownView text={typeof data === "string" ? data : JSON.stringify(data, null, 2)} />
        </div>
      )}
      {effectiveFormat === "text" && (
        <div className="font-mono text-[11px] break-all text-emerald-400">
          {typeof data === "string" ? strVal : JSON.stringify(data)}
        </div>
      )}
    </div>
  );
}

export function StarWorkspace({ standalone = false, onClose }: { standalone?: boolean; onClose?: () => void }) {
  const agentMode = usePlatformStore((s) => s.agentMode);
  const setAgentMode = usePlatformStore((s) => s.setAgentMode);
  const sttProvider = useAiStore((s) => s.sttProvider);
  const sttBaseUrl = useAiStore((s) => s.sttBaseUrl);
  const sttModel = useAiStore((s) => s.sttModel);
  const sttKey = useAiStore((s) => s.sttKey);
  const hydrateVaultKeys = useAiStore((s) => s.hydrateVaultKeys);
  const [tab, setTab] = useState<"console" | "workflows" | "capabilities" | "audit">("console");
  const [starMode, setStarMode] = useState<StarMode>("auto");
  const [displaySize, setDisplaySize] = useState<DisplaySize>("full");
  const [listening, setListening] = useState(false);
  const [smartCall, setSmartCall] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [speakReply, setSpeakReply] = useState(true);
  const [thresholdSec, setThresholdSec] = useState(1.5);
  const [input, setInput] = useState("");
  const [logs, setLogs] = useState<StarLog[]>(() => loadStarLogs());
  const [liveSteps, setLiveSteps] = useState<StepExecutionResult[]>([]);
  const [taskStatus, setTaskStatus] = useState<AgentTaskStatus>("created");
  const [pendingPlan, setPendingPlan] = useState<{ raw: string; plan: TaskPlan; reason: string } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [workflows, setWorkflows] = useState<StarWorkflow[]>(() => loadStarWorkflows());
  const [wfName, setWfName] = useState("");
  const [wfTool, setWfTool] = useState(EXECUTABLE_TOOLS[0].id);
  const [wfArgsJson, setWfArgsJson] = useState("{}");

  const [auditRows, setAuditRows] = useState<AuditRow[]>([]);

  const thresholdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recRef = useRef<any>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STAR_LOGS_KEY, JSON.stringify(logs.slice(0, 50)));
    } catch {
      // ignore
    }
  }, [logs]);

  const loadAudit = async () => {
    if (!isTauri()) return;
    try {
      const rows = await invokeNative<AuditRow[]>("list_agent_audit", { limit: 40 });
      setAuditRows(rows);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void hydrateVaultKeys();
    if (isTauri()) {
      void syncToolChunksToRag().catch(() => {});
    }
  }, [hydrateVaultKeys]);

  useEffect(() => {
    if (tab === "audit") void loadAudit();
  }, [tab]);

  const speakText = (msg: string) => {
    if (!speakReply) return;
    if (isTauri()) {
      void invokeNative("speak_response", { text: msg.slice(0, 220) }).catch(() => {});
    } else if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(new SpeechSynthesisUtterance(msg.slice(0, 220)));
    }
  };

  const executePlanWithUi = async (raw: string, plan: TaskPlan, approved = false) => {
    setProcessing(true);
    setPendingPlan(null);
    setLiveSteps([]);
    setTaskStatus("running");
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const results = await executeTaskPlan(plan, {
        approved,
        signal: controller.signal,
        onStatus: (status) => setTaskStatus(status),
        onStep: (res) => {
          setLiveSteps((prev) => [...prev, res]);
        },
      });
      const last = results[results.length - 1];
      const ok = Boolean(last?.ok);
      if (!ok && last?.detail && /approval required|explicit.*approval/i.test(last.detail)) {
        setPendingPlan({ raw, plan, reason: last.detail });
      }
      const summary = results.map((r) => `${r.toolId}: ${r.detail}`).join(" | ");
      const replyText = formatTextReply(results);
      const baseSuggestions = suggestNextActions(plan, results);
      const suggestions: StarLog["suggestions"] =
        !ok && /read_only/i.test(last?.detail || "")
          ? [{ label: "Switch to Controlled & Retry", cmd: raw, action: "set_controlled" }]
          : baseSuggestions;
      setLogs((prev) => [
        {
          id: crypto.randomUUID(),
          at: new Date().toLocaleTimeString(),
          input: raw,
          mode: plan.mode.toUpperCase(),
          ok,
          replyText,
          result: summary || "Done",
          structuredOutput: last?.output,
          steps: results,
          suggestions,
        },
        ...prev.slice(0, 49),
      ]);
      if (ok) speakText(replyText || last?.detail || "Done");
      else if (!/approval/i.test(last?.detail || "")) toast.error(last?.detail || "Command failed");
    } finally {
      abortRef.current = null;
      setProcessing(false);
      setLiveSteps([]);
    }
  };

  const handleSuggestionClick = (s: NonNullable<StarLog["suggestions"]>[number]) => {
    if (s.action === "set_controlled") {
      setAgentMode("controlled");
      toast.success("Permission switched to Controlled");
    } else if (s.action === "set_auto") {
      setStarMode("auto");
      toast.success("STAR Mode switched to Auto");
    }
    void runCommand(s.cmd);
  };

  const runCommand = async (raw: string) => {
    const text = raw.trim();
    if (!text) return;
    setProcessing(true);
    try {
      const plan = await planTask(text, starMode);
      await executePlanWithUi(text, plan, false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const fallbackSuggestions: StarLog["suggestions"] = /Offline mode/i.test(msg)
        ? [
            { label: "Switch to Auto AI", cmd: text, action: "set_auto" },
            { label: "Open Database Toolkit", cmd: "open database toolkit" },
            { label: "Generate 5 GUIDs", cmd: "generate 5 guids" },
          ]
        : [{ label: "Check Port 5000", cmd: "check port 5000" }];
      setLogs((prev) => [
        {
          id: crypto.randomUUID(),
          at: new Date().toLocaleTimeString(),
          input: text,
          mode: starMode.toUpperCase(),
          ok: false,
          replyText: msg,
          result: msg,
          suggestions: fallbackSuggestions,
        },
        ...prev.slice(0, 49),
      ]);
      toast.error(msg);
      setProcessing(false);
    }
  };

  const stopStream = () => {
    setListening(false);
    if (thresholdTimerRef.current) clearTimeout(thresholdTimerRef.current);
    if (isTauri()) void invokeNative("stop_voice_command").catch(() => {});
    if (recRef.current) {
      try {
        recRef.current.stop();
      } catch {
        // ignore
      }
      recRef.current = null;
    }
  };

  const toggleStream = async () => {
    if (listening) {
      stopStream();
      return;
    }
    if (sttProvider !== "native" && starMode !== "offline") {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
        toast.error("Microphone recording is unavailable in this environment.");
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const recorder = new MediaRecorder(stream);
        const chunks: BlobPart[] = [];
        recRef.current = recorder;
        setListening(true);
        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunks.push(ev.data);
        };
        recorder.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop());
          setListening(false);
          const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
          if (blob.size === 0) return;
          const form = new FormData();
          form.append("file", blob, "speech.webm");
          form.append("model", sttModel || "whisper-1");
          try {
            const headers: Record<string, string> = {};
            if (sttKey) headers.Authorization = `Bearer ${sttKey}`;
            const resp = await fetch(sttBaseUrl, { method: "POST", headers, body: form });
            const json = (await resp.json()) as { text?: string; error?: { message?: string } };
            if (!resp.ok) throw new Error(json.error?.message || `STT API error ${resp.status}`);
            const transcript = json.text?.trim() || "";
            if (transcript) {
              setInput(transcript);
              void runCommand(transcript);
            }
          } catch (err) {
            toast.error(err instanceof Error ? err.message : "STT API request failed");
          }
        };
        recorder.start();
        thresholdTimerRef.current = setTimeout(() => {
          if (recorder.state === "recording") recorder.stop();
        }, Math.max(1500, Math.round(thresholdSec * 1000)));
      } catch (err) {
        setListening(false);
        toast.error(err instanceof Error ? err.message : "Microphone permission denied");
      }
      return;
    }
    if (isTauri()) {
      setListening(true);
      setInput("");
      let unlistenPartial: (() => void) | null = null;
      let unlistenFinal: (() => void) | null = null;
      try {
        const { listen } = await import("@tauri-apps/api/event");
        unlistenPartial = await listen<string>("star:voice-partial", (ev) => {
          if (ev.payload) setInput(ev.payload);
        });
        unlistenFinal = await listen<string>("star:voice-final", (ev) => {
          const text = ev.payload?.trim();
          if (text) {
            setInput(text);
            void runCommand(text);
          }
        });
        await invokeNative<string>("listen_voice_command", { timeoutSecs: thresholdSec });
      } catch (err) {
        toast.error(err instanceof Error ? err.message : String(err));
      } finally {
        setListening(false);
        if (unlistenPartial) unlistenPartial();
        if (unlistenFinal) unlistenFinal();
      }
      return;
    }

    const SR = (window as unknown as { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any }).SpeechRecognition
      ?? (window as unknown as { webkitSpeechRecognition?: new () => any }).webkitSpeechRecognition;
    if (!SR) {
      toast.error("Voice recognition is not supported in this browser — use text input.");
      return;
    }
    const rec = new SR();
    rec.lang = "en-US";
    rec.continuous = true;
    rec.interimResults = true;
    recRef.current = rec;
    setListening(true);

    rec.onresult = (ev: any) => {
      let transcript = "";
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        transcript += ev.results[i][0]?.transcript ?? "";
      }
      setInput(transcript);
      if (thresholdTimerRef.current) clearTimeout(thresholdTimerRef.current);
      if (transcript.trim()) {
        thresholdTimerRef.current = setTimeout(() => {
          void runCommand(transcript);
          setInput("");
        }, Math.round(thresholdSec * 1000));
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    rec.start();
  };

  useEffect(() => () => stopStream(), []);

  const toggleWindowSize = async (size: DisplaySize) => {
    setDisplaySize(size);
    if (standalone && isTauri()) {
      try {
        const { getCurrentWindow, LogicalSize } = await import("@tauri-apps/api/window");
        const dims =
          size === "small"
            ? new LogicalSize(460, 108)
            : size === "medium"
              ? new LogicalSize(560, 420)
              : new LogicalSize(800, 600);
        await getCurrentWindow().setSize(dims);
      } catch {
        // ignore
      }
    }
  };

  if (displaySize === "small") {
    const latest = logs[0];
    return (
      <div
        data-tauri-drag-region
        className="flex h-full w-full flex-col justify-center gap-1.5 rounded-xl border border-primary/50 bg-background/95 px-3 py-2 text-xs shadow-2xl animate-in fade-in"
      >
        <div className="flex items-center gap-2">
          <div className="relative flex items-center justify-center">
            <Bot className={cn("size-4 shrink-0 text-primary", (listening || processing) && "animate-pulse")} />
            {(listening || smartCall) && (
              <span className="absolute -right-0.5 -top-0.5 size-2 rounded-full bg-emerald-400 animate-ping" />
            )}
          </div>
          <form
            className="flex flex-1 items-center gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              void runCommand(input);
              setInput("");
            }}
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={listening ? "Listening live…" : "Hey Star… (Small bar)"}
              className="h-7 flex-1 rounded border border-border bg-secondary/40 px-2 text-xs outline-none focus:border-primary"
            />
            <Button
              type="button"
              size="icon"
              variant={listening ? "destructive" : "outline"}
              className={cn("h-7 w-7", listening && "animate-pulse")}
              onClick={toggleStream}
              title="Live Mic"
            >
              {listening ? <MicOff className="size-3.5" /> : <Mic className="size-3.5" />}
            </Button>
            <Button type="submit" size="icon" className="h-7 w-7" disabled={processing}>
              {processing ? <Loader2 className="size-3 animate-spin" /> : <Play className="size-3" />}
            </Button>
          </form>
          <Button size="sm" variant="ghost" className="h-7 px-1.5 text-[10px]" onClick={() => void toggleWindowSize("medium")} title="Medium View">
            Med
          </Button>
          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => void toggleWindowSize("full")} title="Full Display">
            <Maximize2 className="size-3.5" />
          </Button>
        </div>
        {latest && (
          <div className="flex items-center justify-between gap-2 border-t border-border/40 pt-1 text-[11px]">
            <span className={cn("truncate", latest.ok ? "text-emerald-400" : "text-rose-400")}>
              {latest.replyText || latest.result}
            </span>
            {latest.suggestions && latest.suggestions.length > 0 && (
              <div className="flex shrink-0 items-center gap-1">
                {latest.suggestions.slice(0, 2).map((s) => (
                  <Button
                    key={s.label}
                    size="sm"
                    variant="outline"
                    className="h-5 px-1.5 text-[10px]"
                    onClick={() => handleSuggestionClick(s)}
                  >
                    {s.label}
                  </Button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "relative flex h-full w-full flex-col bg-background text-foreground transition-all duration-300",
        displaySize === "medium" ? "mx-auto max-w-2xl p-3 gap-2 rounded-xl border border-primary/30 shadow-xl" : "p-4 gap-3",
      )}
    >
      <div
        className={cn(
          "pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-cyan-400 via-emerald-400 to-primary transition-opacity",
          listening || processing || smartCall ? "opacity-100 animate-pulse" : "opacity-50",
        )}
      />
      <div data-tauri-drag-region className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
        <div className="flex items-center gap-2">
          <Sparkles className={cn("size-4 text-primary", (listening || processing) && "animate-spin")} />
          <span className="font-semibold text-sm">STAR — Hybrid Agent</span>
          <Badge variant={listening ? "success" : processing ? "warning" : "outline"} className="text-[10px]">
            {listening ? "LIVE STREAM ON" : processing ? "EXECUTING" : starMode.toUpperCase()}
          </Badge>
          {listening && (
            <div className="flex items-end gap-0.5 h-4 px-1" aria-hidden="true">
              {[0, 1, 2, 3, 4].map((b) => (
                <span key={b} style={{ animationDelay: `${b * 120}ms` }} className="w-1 rounded-full bg-emerald-400 animate-pulse h-3" />
              ))}
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <div className="flex items-center rounded border border-border bg-secondary/30 p-0.5">
            {(["small", "medium", "full"] as DisplaySize[]).map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => void toggleWindowSize(sz)}
                className={cn(
                  "rounded px-1.5 py-0.5 text-[10px] capitalize transition-colors",
                  displaySize === sz ? "bg-primary text-primary-foreground font-medium" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {sz === "medium" ? "Med" : sz}
              </button>
            ))}
          </div>
          <Button
            size="sm"
            variant={smartCall ? "default" : "outline"}
            className={cn("h-7 px-2 text-[11px] gap-1", smartCall && "bg-emerald-600 hover:bg-emerald-700 animate-pulse")}
            onClick={() => {
              const next = !smartCall;
              setSmartCall(next);
              if (next !== listening) void toggleStream();
            }}
            title="Smart Call — hands-free continuous voice + spoken reply"
          >
            <PhoneCall className="size-3" /> {smartCall ? "In Call" : "Smart Call"}
          </Button>
          <select
            value={starMode}
            onChange={(e) => setStarMode(e.target.value as StarMode)}
            className="h-7 rounded border border-border bg-secondary/40 px-2 text-[11px]"
            aria-label="STAR Mode"
          >
            <option value="auto">Auto (Offline → AI)</option>
            <option value="offline">Offline (No AI)</option>
            <option value="local_ai">Local AI</option>
            <option value="cloud_ai">Cloud AI</option>
          </select>
          <select
            value={agentMode}
            onChange={(e) => setAgentMode(e.target.value as AgentMode)}
            className="h-7 rounded border border-border bg-secondary/40 px-2 text-[11px]"
            aria-label="Agent Permission Mode"
            title="Permission tier"
          >
            <option value="read_only">Read Only</option>
            <option value="assisted">Assisted</option>
            <option value="controlled">Controlled</option>
            <option value="advanced">Advanced</option>
          </select>
          <Button size="sm" variant={tab === "console" ? "secondary" : "ghost"} className="h-7 px-2 text-[11px]" onClick={() => setTab("console")}>
            Console
          </Button>
          <Button size="sm" variant={tab === "workflows" ? "secondary" : "ghost"} className="h-7 px-2 text-[11px]" onClick={() => setTab("workflows")}>
            <Workflow className="mr-1 size-3" /> Workflows
          </Button>
          <Button size="sm" variant={tab === "capabilities" ? "secondary" : "ghost"} className="h-7 px-2 text-[11px]" onClick={() => setTab("capabilities")}>
            Capabilities
          </Button>
          <Button size="sm" variant={tab === "audit" ? "secondary" : "ghost"} className="h-7 px-2 text-[11px]" onClick={() => setTab("audit")}>
            <History className="mr-1 size-3" /> Audit DB
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-[11px] text-muted-foreground hover:text-destructive"
            onClick={() => {
              setLogs([]);
              setInput("");
            }}
            disabled={logs.length === 0 && !input}
          >
            <Trash2 className="mr-1 size-3" /> Clear
          </Button>
          <Button size="sm" variant={speakReply ? "secondary" : "ghost"} className="h-7 px-2 text-[11px]" onClick={() => setSpeakReply((v) => !v)}>
            {speakReply ? <Volume2 className="size-3.5" /> : <VolumeX className="size-3.5" />}
          </Button>
          {(onClose || standalone) && (
            <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => (onClose ? onClose() : window.close())} title="Close">
              <X className="size-3.5" />
            </Button>
          )}
        </div>
      </div>

      {tab === "console" && (
        <>
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void runCommand(input);
              setInput("");
            }}
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={listening ? "Live stream active — speak anytime…" : "Say 'Hey Star, open database toolkit and click test' or type..."}
              className="h-9 flex-1 rounded-md border border-border bg-secondary/30 px-3 text-xs outline-none focus:border-primary"
            />
            <Button
              type="button"
              variant={listening ? "destructive" : "outline"}
              className={cn("h-9 px-3 text-xs", listening && "animate-pulse")}
              onClick={toggleStream}
            >
              {listening ? <MicOff className="mr-1.5 size-3.5" /> : <Mic className="mr-1.5 size-3.5" />}
              {listening ? "Stop Stream" : "Live Mic"}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-9 px-2.5 text-xs"
              disabled={processing || !input.trim()}
              onClick={async () => {
                try {
                  const plan = await planTask(input.trim(), starMode);
                  const preview = dryRunTaskPlan(plan);
                  setLogs((prev) => [
                    {
                      id: crypto.randomUUID(),
                      at: new Date().toLocaleTimeString(),
                      input: input.trim(),
                      mode: "DRY RUN",
                      ok: true,
                      replyText: `Dry run preview: ${preview.length} step(s) planned (nothing executed).`,
                      result: JSON.stringify(preview),
                      structuredOutput: preview,
                    },
                    ...prev.slice(0, 49),
                  ]);
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : String(err));
                }
              }}
            >
              Dry Run
            </Button>
            <Button type="submit" className="h-9 px-3 text-xs" disabled={processing}>
              <Play className="mr-1 size-3.5" /> Run
            </Button>
          </form>

          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border/70 bg-card/40 px-3 py-2 text-[11px]">
            <span className="text-muted-foreground">Threshold ({thresholdSec.toFixed(1)}s)</span>
            <input
              type="range"
              min={0.3}
              max={10}
              step={0.1}
              value={thresholdSec}
              onChange={(e) => setThresholdSec(Number(e.target.value))}
              className="h-1.5 w-28 accent-primary"
            />
            <div className="ml-auto flex flex-wrap gap-1">
              {QUICK_STAR_ACTIONS.map((a) => (
                <Button key={a.label} size="sm" variant="outline" className="h-6 px-2 text-[10px]" onClick={() => void runCommand(a.cmd)}>
                  {a.label}
                </Button>
              ))}
            </div>
          </div>

          {pendingPlan && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/60 bg-amber-500/10 p-2.5 text-xs animate-pulse">
              <div className="flex items-center gap-2 text-amber-300">
                <ShieldAlert className="size-4 shrink-0" />
                <div>
                  <div className="font-semibold">Confirmation Required</div>
                  <div className="text-[11px] opacity-90">
                    {pendingPlan.reason} — {pendingPlan.plan.steps.map((s) => s.tool).join(" → ")}
                  </div>
                </div>
              </div>
              <div className="flex shrink-0 gap-1.5">
                <Button size="sm" className="h-7 bg-emerald-600 hover:bg-emerald-700 text-xs" onClick={() => void executePlanWithUi(pendingPlan.raw, pendingPlan.plan, true)}>
                  <CheckCircle2 className="mr-1 size-3" /> Approve &amp; Run
                </Button>
                <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setPendingPlan(null)}>
                  Reject
                </Button>
              </div>
            </div>
          )}

          {processing && (
            <div className="rounded-lg border border-primary/40 bg-primary/5 p-2.5 text-xs space-y-1.5 animate-in fade-in slide-in-from-top-2 duration-200">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-medium text-primary">
                  <Loader2 className="size-3.5 animate-spin" />
                  <span className="capitalize">{taskStatus.replace(/_/g, " ")}</span>
                  <span className="inline-flex items-center gap-0.5" aria-hidden="true">
                    <span className="size-1 rounded-full bg-primary animate-bounce" style={{ animationDelay: "0ms" }} />
                    <span className="size-1 rounded-full bg-primary animate-bounce" style={{ animationDelay: "120ms" }} />
                    <span className="size-1 rounded-full bg-primary animate-bounce" style={{ animationDelay: "240ms" }} />
                  </span>
                </div>
                <Button
                  size="sm"
                  variant="destructive"
                  className="h-6 px-2 text-[10px]"
                  onClick={() => abortRef.current?.abort()}
                >
                  Cancel
                </Button>
              </div>
              {liveSteps.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {liveSteps.map((st) => (
                    <Badge key={st.stepId} variant={st.ok ? "success" : "destructive"} className="font-mono text-[10px] gap-1">
                      {st.ok ? <CheckCircle2 className="size-2.5" /> : <XCircle className="size-2.5" />}
                      {st.toolId} ({st.durationMs}ms)
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className={cn("min-h-0 flex-1 grid gap-3", displaySize === "full" ? "grid-cols-1 lg:grid-cols-[1fr_230px]" : "grid-cols-1")}>
            <div className="min-h-0 flex-1 overflow-y-auto space-y-2.5 rounded-lg border border-border/70 bg-card/30 p-3">
            {logs.length === 0 ? (
              <div className="py-10 text-center text-xs text-muted-foreground">
                Start Live Mic, Smart Call, or click a quick action. Works 100% offline in Auto/Offline mode, or with AI when enabled.
              </div>
            ) : (
              (displaySize === "medium" ? logs.slice(0, 4) : logs).map((log, logIdx) => (
                <div
                  key={log.id}
                  className={cn(
                    "rounded-lg border p-3 text-xs space-y-2 transition-all duration-300 animate-in fade-in slide-in-from-bottom-2",
                    log.ok ? "border-border/70 bg-background/80 hover:border-primary/40" : "border-rose-500/40 bg-rose-500/5",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Badge variant={log.ok ? "secondary" : "destructive"} className="font-mono text-[10px] shrink-0">
                        {log.mode}
                      </Badge>
                      <span className="font-medium text-foreground truncate">&gt; {log.input}</span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <CopyButton
                        value={log.structuredOutput !== undefined ? JSON.stringify(log.structuredOutput, null, 2) : log.result}
                        size="sm"
                        variant="ghost"
                      />
                      <span className="text-[10px] text-muted-foreground">{log.at}</span>
                    </div>
                  </div>

                  {log.replyText && (
                    <div
                      className={cn(
                        "flex items-start gap-2 rounded-md border px-3 py-2 text-xs leading-relaxed",
                        log.ok
                          ? "border-emerald-500/25 bg-gradient-to-r from-emerald-500/10 to-cyan-500/5 text-emerald-200"
                          : "border-rose-500/25 bg-rose-500/10 text-rose-200",
                      )}
                    >
                      {log.ok ? (
                        <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-400" />
                      ) : (
                        <XCircle className="mt-0.5 size-3.5 shrink-0 text-rose-400" />
                      )}
                      <div className="space-y-0.5">
                        <div className="font-semibold text-[10px] uppercase tracking-wide opacity-80">STAR Summary</div>
                        <p className="text-foreground/95">
                          <TypewriterText text={log.replyText} active={logIdx === 0} />
                        </p>
                      </div>
                    </div>
                  )}

                  <details className="group rounded-md border border-border/50 bg-muted/20 px-2.5 py-1.5">
                    <summary className="flex cursor-pointer list-none items-center justify-between text-[11px] font-medium text-muted-foreground hover:text-foreground select-none">
                      <span className="inline-flex items-center gap-1.5">
                        <ChevronDown className="size-3.5 transition-transform duration-200 group-open:rotate-180" />
                        <span>View Response Details</span>
                      </span>
                      {log.steps && log.steps.length > 0 && (
                        <span className="font-mono text-[10px] opacity-80">
                          {log.steps.length} step{log.steps.length > 1 ? "s" : ""}
                        </span>
                      )}
                    </summary>
                    <div className="mt-2 space-y-2 border-t border-border/40 pt-2">
                      {log.steps && log.steps.length > 0 && (
                        <div className="space-y-1.5">
                          {log.steps.map((st, idx) => (
                            <div key={`${st.stepId}-${idx}`} className="rounded border border-border/50 bg-background/60 p-2 font-mono text-[10px] space-y-1">
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <span className="inline-flex items-center gap-1 font-semibold text-foreground">
                                  {st.ok ? <CheckCircle2 className="size-3 text-emerald-400" /> : <XCircle className="size-3 text-rose-400" />}
                                  <span>{st.toolId}</span>
                                </span>
                                <div className="flex items-center gap-1.5">
                                  {st.verification && (
                                    <span className={cn("px-1 rounded text-[9px] uppercase", st.verification.status === "verified" ? "bg-emerald-500/20 text-emerald-300" : st.verification.status === "failed" ? "bg-rose-500/20 text-rose-300" : "bg-muted text-muted-foreground")}>
                                      {st.verification.status}
                                    </span>
                                  )}
                                  <span className="inline-flex items-center gap-0.5 text-muted-foreground"><Clock className="size-2.5" />{st.durationMs}ms</span>
                                </div>
                              </div>
                              {st.args && Object.keys(st.args).length > 0 && (
                                <div className="text-muted-foreground break-all">
                                  <span className="text-primary/80">params:</span> {JSON.stringify(st.args)}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                      {log.ok && log.structuredOutput !== undefined ? (
                        <StructuredOutputView data={log.structuredOutput} fallback={log.result} />
                      ) : !log.replyText ? (
                        <div className={cn("font-mono text-[11px] break-all", log.ok ? "text-emerald-400" : "text-rose-400")}>
                          {log.result}
                        </div>
                      ) : (
                        <div className="font-mono text-[11px] break-all text-muted-foreground">{log.result}</div>
                      )}
                    </div>
                  </details>

                  {log.suggestions && log.suggestions.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-border/40">
                      <span className="text-[10px] text-muted-foreground">Options / Next:</span>
                      {log.suggestions.map((s) => (
                        <Button
                          key={s.label}
                          size="sm"
                          variant="outline"
                          className="h-5 px-2 text-[10px] gap-1 hover:border-primary/60 hover:bg-primary/10 transition-colors"
                          onClick={() => handleSuggestionClick(s)}
                        >
                          <ArrowRight className="size-2.5 text-primary" />
                          {s.label}
                        </Button>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
            </div>
            {displaySize === "full" && (
              <aside className="hidden lg:flex min-h-0 flex-col gap-2.5 rounded-lg border border-border/70 bg-card/30 p-2.5 text-[11px] overflow-y-auto">
                <div className="space-y-1.5 border-b border-border/50 pb-2">
                  <div className="font-semibold uppercase tracking-wide text-[10px] text-muted-foreground">Live Status</div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Mode</span>
                    <Badge variant="outline" className="text-[10px] font-mono">{starMode.toUpperCase()}</Badge>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Permission</span>
                    <Badge variant="secondary" className="text-[10px] font-mono">{agentMode}</Badge>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">State</span>
                    <span className="font-mono text-[10px] text-primary capitalize">{taskStatus.replace(/_/g, " ")}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Messages</span>
                    <span className="font-mono text-[10px]">{logs.length}</span>
                  </div>
                </div>

                <div className="space-y-1.5 border-b border-border/50 pb-2">
                  <div className="font-semibold uppercase tracking-wide text-[10px] text-muted-foreground">Recent Memory (2)</div>
                  {getRecentActions().length === 0 ? (
                    <div className="text-[10px] text-muted-foreground/80">No actions remembered yet.</div>
                  ) : (
                    getRecentActions().map((ra, i) => (
                      <button
                        key={`${ra.tool}-${ra.at}-${i}`}
                        type="button"
                        onClick={() => void runCommand("again")}
                        className="w-full rounded border border-border/50 bg-background/60 p-1.5 text-left hover:border-primary/50 transition-colors"
                      >
                        <div className="font-mono text-[10px] font-medium text-primary truncate">{ra.tool}</div>
                        <div className="font-mono text-[9px] text-muted-foreground truncate">{JSON.stringify(ra.args)}</div>
                      </button>
                    ))
                  )}
                </div>

                <div className="space-y-1">
                  <div className="font-semibold uppercase tracking-wide text-[10px] text-muted-foreground">Smart Actions</div>
                  {[
                    { label: "What's on screen?", cmd: "what are there" },
                    { label: "Read Active Result", cmd: "read result" },
                    { label: "Check Port 5000", cmd: "check port 5000" },
                    { label: "Generate 5 GUIDs", cmd: "generate 5 guids" },
                    { label: "Live Weather", cmd: "check bangalore weather" },
                  ].map((qa) => (
                    <Button
                      key={qa.label}
                      size="sm"
                      variant="outline"
                      className="h-6 w-full justify-start px-2 text-[10px] gap-1.5 hover:border-primary/50"
                      onClick={() => void runCommand(qa.cmd)}
                    >
                      <ArrowRight className="size-2.5 text-primary shrink-0" />
                      <span className="truncate">{qa.label}</span>
                    </Button>
                  ))}
                </div>
              </aside>
            )}
          </div>
        </>
      )}

      {tab === "workflows" && (
        <div className="flex min-h-0 flex-1 flex-col gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-3">
            <input
              value={wfName}
              onChange={(e) => setWfName(e.target.value)}
              placeholder="Workflow name (e.g. Morning Check)"
              className="h-8 flex-1 min-w-[160px] rounded border border-border bg-background px-2 text-xs"
            />
            <select value={wfTool} onChange={(e) => setWfTool(e.target.value)} className="h-8 rounded border border-border bg-background px-2 text-xs">
              {EXECUTABLE_TOOLS.map((t) => (
                <option key={t.id} value={t.id}>{t.id}</option>
              ))}
            </select>
            <input
              value={wfArgsJson}
              onChange={(e) => setWfArgsJson(e.target.value)}
              placeholder='Args JSON e.g. {"count":3}'
              className="h-8 w-44 rounded border border-border bg-background px-2 font-mono text-xs"
            />
            <Button
              size="sm"
              className="h-8 text-xs"
              disabled={!wfName.trim()}
              onClick={() => {
                try {
                  const args = JSON.parse(wfArgsJson || "{}");
                  const next = [
                    ...workflows,
                    { id: `wf-${Date.now()}`, name: wfName.trim(), steps: [{ id: "step_1", tool: wfTool, args }] },
                  ];
                  setWorkflows(next);
                  saveStarWorkflows(next);
                  setWfName("");
                  toast.success("Saved offline workflow");
                } catch {
                  toast.error("Invalid Args JSON");
                }
              }}
            >
              <Plus className="mr-1 size-3.5" /> Add Workflow
            </Button>
          </div>
          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto">
            {workflows.map((wf) => (
              <div key={wf.id} className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card/60 p-3">
                <div>
                  <div className="font-semibold">{wf.name}</div>
                  <div className="font-mono text-[10px] text-muted-foreground">
                    {wf.steps.map((s) => `${s.tool}(${JSON.stringify(s.args)})`).join(" → ")}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    size="sm"
                    onClick={() => {
                      setTab("console");
                      void runCommand(`run workflow ${wf.name}`);
                    }}
                  >
                    <Play className="mr-1 size-3" /> Run
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7 text-muted-foreground hover:text-destructive"
                    onClick={() => {
                      const next = workflows.filter((w) => w.id !== wf.id);
                      setWorkflows(next);
                      saveStarWorkflows(next);
                    }}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "capabilities" && (
        <div className="flex min-h-0 flex-1 flex-col gap-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-muted-foreground">STAR Capability Inspector ({getCapabilityInventory().length} tools)</span>
          </div>
          <div className="min-h-0 flex-1 overflow-auto rounded-lg border border-border/70 bg-card/30">
            <table className="w-full text-left font-mono text-[11px]">
              <thead className="sticky top-0 bg-muted/90 text-[10px]">
                <tr>
                  <th className="px-2 py-1.5">Tool</th>
                  <th className="px-2 py-1.5">Category</th>
                  <th className="px-2 py-1.5">Openable</th>
                  <th className="px-2 py-1.5">Permission</th>
                  <th className="px-2 py-1.5">Verifiable</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40">
                {getCapabilityInventory().map((c) => (
                  <tr key={c.id} className="hover:bg-muted/30">
                    <td className="px-2 py-1 font-medium text-foreground">{c.name}</td>
                    <td className="px-2 py-1 text-muted-foreground">{c.category}</td>
                    <td className="px-2 py-1 text-emerald-400">Yes</td>
                    <td className="px-2 py-1">{c.permission}</td>
                    <td className="px-2 py-1 text-emerald-400">Yes</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "audit" && (
        <div className="flex min-h-0 flex-1 flex-col gap-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-muted-foreground">Persistent SQLite Audit Log (`agent_audit.db`)</span>
            <div className="flex gap-1.5">
              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => void loadAudit()}>
                Refresh
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-7 text-xs text-destructive"
                onClick={async () => {
                  if (!isTauri()) return;
                  await invokeNative("clear_agent_audit").catch(() => {});
                  setAuditRows([]);
                }}
              >
                Clear DB
              </Button>
            </div>
          </div>
          <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto rounded-lg border border-border/70 bg-card/30 p-2.5">
            {auditRows.length === 0 ? (
              <div className="py-10 text-center text-muted-foreground">No persisted SQLite audit entries yet (desktop mode).</div>
            ) : (
              auditRows.map((r) => (
                <div key={r.id} className="rounded border border-border/60 bg-background/70 p-2 space-y-0.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-semibold text-primary">{r.toolId} ({r.permission})</span>
                    <Badge variant={r.ok ? "success" : "destructive"} className="text-[10px]">{r.approvalDecision}</Badge>
                  </div>
                  <div className="font-mono text-[10px] text-muted-foreground truncate">{r.sanitizedResult}</div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
