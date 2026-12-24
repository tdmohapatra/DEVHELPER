import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Play,
  Square,
  Circle,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Save,
  Sparkles,
  Download,
  RefreshCw,
  Eye,
  EyeOff,
  Crosshair,
  Clock,
  Globe,
  Send,
  History,
  Image as ImageIcon,
  FileCode2,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Wifi,
  PanelLeftClose,
  PanelLeftOpen,
  ChevronDown,
  ChevronRight,
  Copy,
  MousePointerClick,
  Database,
  Navigation,
  Variable,
  Search,
  Table2,
  Link2,
  FileSpreadsheet,
  FileText,
  PanelRightOpen,
  PanelRightClose,
} from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { NativeNotice } from "@/components/NativeNotice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { CopyButton } from "@/components/CopyButton";
import { AddToDebug } from "@/components/AddToDebug";
import { ResizableSplitPane } from "@/components/ui/resizable-split";
import { CustomBrowser } from "./CustomBrowser";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { executeRequest } from "@/lib/http";
import { invokeNative, isTauri } from "@/lib/platform";
import { parseHtmlForBrowser } from "@/tools/lib/browserParser";
import { useAppStore } from "@/stores/useAppStore";
import { usePlatformStore } from "@/stores/usePlatformStore";
import {
  AUTOMATION_TEMPLATES,
  STEP_KINDS,
  createEmptyStep,
  exportFlowToPlaywright,
  extractedToCsv,
  extractedToMarkdown,
  extractedToSql,
  extractedToTsv,
  type AutomationFlow,
  type AutomationRunResult,
  type AutomationStep,
  type BackgroundServiceStatus,
  type CapturedNetworkCall,
  type DetectedBrowser,
  type LiveElementMatch,
  type OpenBrowserTab,
  type OpenTabsDiscovery,
  type RecorderStatus,
  type ScannedPageData,
  type StepKind,
} from "@/tools/lib/browserAutomation";

type RightTab = "response" | "inspector" | "extractor" | "logs" | "network" | "screenshot" | "history" | "playwright";
type LeftTab = "flows" | "automation";

function makeBlankFlow(): AutomationFlow {
  return {
    id: `flow-${Date.now()}`,
    name: "New Browser Flow",
    description: "",
    startUrl: "https://example.com/",
    headless: true,
    scheduleMinutes: 15,
    notifyOnChangeOnly: true,
    scheduleEnabled: false,
    steps: [],
    defaultVars: {},
    updatedAt: Date.now(),
  };
}

function stepVisualMeta(kind: StepKind) {
  if (kind.startsWith("extract") || kind === "capture_network") {
    return {
      group: "Extract",
      accent: "border-l-emerald-500",
      badge: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
      Icon: Database,
    };
  }
  if (kind === "goto" || kind === "wait" || kind === "wait_for_selector") {
    return {
      group: "Flow",
      accent: "border-l-sky-500",
      badge: "bg-sky-500/15 text-sky-300 border-sky-500/30",
      Icon: Navigation,
    };
  }
  return {
    group: "Interact",
    accent: "border-l-amber-500",
    badge: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    Icon: MousePointerClick,
  };
}

const ACTION_GROUPS: { title: string; kinds: StepKind[] }[] = [
  { title: "Interact", kinds: ["click", "hover", "scroll_to", "fill", "select", "press"] },
  { title: "Popups & Tabs", kinds: ["handle_dialog", "dismiss_popup", "switch_tab"] },
  {
    title: "Extract & API",
    kinds: ["extract_text", "extract_table", "extract_list", "extract_images", "extract_links", "extract_metadata", "extract_attr", "capture_network"],
  },
  { title: "Navigation & Logic", kinds: ["goto", "wait_for_selector", "wait", "eval_js"] },
];

export function BrowserAutomationTool() {
  const openTool = useAppStore((s) => s.openTool);
  const { dispatchHandoff, consumeHandoff, setContextualAiOpen, setAiDrawerPromptDraft, setToolSnapshot } =
    usePlatformStore();

  const [browsers, setBrowsers] = useState<DetectedBrowser[]>([]);
  const [selectedBrowserPath, setSelectedBrowserPath] = useState("");
  const [openTabs, setOpenTabs] = useState<OpenBrowserTab[]>([]);
  const [runningBrowsers, setRunningBrowsers] = useState<string[]>([]);
  const [selectedTabWs, setSelectedTabWs] = useState("");
  const [runInSelectedTab, setRunInSelectedTab] = useState(false);

  const [savedFlows, setSavedFlows] = useState<AutomationFlow[]>([]);
  const [flow, setFlow] = useState<AutomationFlow>(() => AUTOMATION_TEMPLATES[0]);
  const [expandedSteps, setExpandedSteps] = useState<Record<string, boolean>>({});

  const [leftOpen, setLeftOpen] = useState(true);
  const [leftTab, setLeftTab] = useState<LeftTab>("flows");
  const [rightTab, setRightTab] = useState<RightTab>("response");
  const [activeActionGroup, setActiveActionGroup] = useState<string>(ACTION_GROUPS[0].title);

  const [runs, setRuns] = useState<AutomationRunResult[]>([]);
  const [activeRun, setActiveRun] = useState<AutomationRunResult | null>(null);

  const [recorder, setRecorder] = useState<RecorderStatus>({ active: false, extractMode: false, targetUrl: "" });
  const [liveNetCalls, setLiveNetCalls] = useState<CapturedNetworkCall[]>([]);
  const [running, setRunning] = useState(false);

  const [schedulerStatus, setSchedulerStatus] = useState<BackgroundServiceStatus>({ running: false, detail: "Stopped" });
  const [apiStatus, setApiStatus] = useState<BackgroundServiceStatus>({ running: false, port: 9380, detail: "Stopped" });
  const [apiPort, setApiPort] = useState("9380");

  const [newVarKey, setNewVarKey] = useState("");
  const [newVarVal, setNewVarVal] = useState("");

  const [splitBrowserOpen, setSplitBrowserOpen] = useState(false);
  const [elementQuery, setElementQuery] = useState("");
  const [elementMatches, setElementMatches] = useState<LiveElementMatch[]>([]);
  const [inspectingElements, setInspectingElements] = useState(false);
  const [scannedData, setScannedData] = useState<ScannedPageData | null>(null);
  const [scanningPage, setScanningPage] = useState(false);
  const [selectedExtractKeys, setSelectedExtractKeys] = useState<Record<string, boolean>>({
    tables: true,
    images: true,
    links: false,
    lists: true,
    headings: true,
    textBlocks: false,
    metadata: false,
  });

  const refreshOpenTabs = useCallback(async (overridePath?: string) => {
    if (!isTauri()) return;
    try {
      const discovery = await invokeNative<OpenTabsDiscovery>("list_open_browser_tabs", {
        cdpPort: null,
        browserPath: (overridePath ?? selectedBrowserPath) || null,
      }).catch(() => ({ tabs: [], runningBrowsers: [] }));
      setOpenTabs(discovery.tabs);
      setRunningBrowsers(discovery.runningBrowsers);
      if (selectedTabWs && !discovery.tabs.some((t) => t.wsUrl === selectedTabWs)) {
        setSelectedTabWs("");
      }
    } catch {
      // ignore discovery error
    }
  }, [selectedBrowserPath, selectedTabWs]);

  const loadAll = useCallback(async () => {
    if (!isTauri()) return;
    try {
      const [detBrowsers, discovery, listFlows, listRuns, recSt, schSt, apiSt] = await Promise.all([
        invokeNative<DetectedBrowser[]>("detect_cdp_browsers").catch(() => []),
        invokeNative<OpenTabsDiscovery>("list_open_browser_tabs", {
          cdpPort: null,
          browserPath: selectedBrowserPath || null,
        }).catch(() => ({ tabs: [], runningBrowsers: [] })),
        invokeNative<AutomationFlow[]>("list_automation_flows").catch(() => []),
        invokeNative<AutomationRunResult[]>("list_automation_runs", { flowId: null, limit: 40 }).catch(() => []),
        invokeNative<RecorderStatus>("recorder_status").catch(() => ({ active: false, extractMode: false, targetUrl: "" })),
        invokeNative<BackgroundServiceStatus>("automation_scheduler_status").catch(() => ({ running: false, detail: "Stopped" })),
        invokeNative<BackgroundServiceStatus>("automation_api_status").catch(() => ({ running: false, detail: "Stopped" })),
      ]);
      setBrowsers(detBrowsers);
      if (detBrowsers.length > 0 && !selectedBrowserPath) {
        setSelectedBrowserPath(detBrowsers[0].path);
      }
      setOpenTabs(discovery.tabs);
      setRunningBrowsers(discovery.runningBrowsers);
      setSavedFlows(listFlows);
      setRuns(listRuns);
      setRecorder(recSt);
      setSchedulerStatus(schSt);
      setApiStatus(apiSt);
    } catch {
      // ignore initial probe error
    }
  }, [selectedBrowserPath]);

  useEffect(() => {
    const h = consumeHandoff("open-url");
    if (h && h.kind === "open-url" && h.url) {
      setFlow((f) => ({ ...f, startUrl: h.url }));
      toast.success(`Loaded URL into Automation Studio: ${h.url}`);
      return;
    }
    const api = consumeHandoff("api-request");
    if (api && api.kind === "api-request" && api.url) {
      const cap = createEmptyStep("capture_network");
      cap.value = api.url;
      cap.label = `Capture ${api.method} ${api.url}`;
      setFlow((f) => ({
        ...f,
        name: `API Flow: ${api.method}`,
        startUrl: api.url,
        steps: [...f.steps, cap],
      }));
      toast.success(`Added capture_network step for ${api.url}`);
    }
  }, [consumeHandoff]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!isTauri()) return;
    const t = setInterval(() => void refreshOpenTabs(), 3500);
    return () => clearInterval(t);
  }, [refreshOpenTabs]);

  // Listen to live recorded steps, network calls, and background runs
  useEffect(() => {
    if (!isTauri()) return;
    const unsubs: Array<() => void> = [];
    import("@tauri-apps/api/event")
      .then(async ({ listen }) => {
        unsubs.push(
          await listen<Partial<AutomationStep>>("browser-auto://recorded-step", (ev) => {
            const incoming = ev.payload;
            const id = incoming.id || `rec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
            const nextStep: AutomationStep = {
              id,
              kind: (incoming.kind as StepKind) || "click",
              label: incoming.label || "Recorded Step",
              selector: incoming.selector || "",
              value: incoming.value || "",
              attribute: incoming.attribute || "",
              outputKey: (incoming as unknown as { outputKey?: string }).outputKey || "",
              timeoutMs: incoming.timeoutMs || 8000,
              enabled: true,
              sensitive: Boolean(incoming.sensitive),
            };
            setFlow((prev) => ({ ...prev, steps: [...prev.steps, nextStep] }));
          }),
        );
        unsubs.push(
          await listen<CapturedNetworkCall>("browser-auto://recorded-net", (ev) => {
            setLiveNetCalls((prev) => [ev.payload, ...prev].slice(0, 60));
          }),
        );
        unsubs.push(
          await listen<RecorderStatus>("browser-auto://recorder-state", (ev) => {
            setRecorder(ev.payload);
          }),
        );
        unsubs.push(
          await listen<AutomationRunResult>("browser-auto://run-complete", (ev) => {
            const run = ev.payload;
            setRuns((prev) => [run, ...prev].slice(0, 50));
            setActiveRun((cur) => (cur?.flowId === run.flowId || !cur ? run : cur));
            if (run.changedFromPrev) {
              toast.info(`Collector "${run.flowName}" detected new changes!`);
            }
          }),
        );
      })
      .catch(() => {});
    return () => {
      for (const fn of unsubs) fn();
    };
  }, []);

  const startRecorder = async () => {
    if (!isTauri()) return toast.error("Browser Recorder requires DevHelper Desktop (Tauri).");
    try {
      setLiveNetCalls([]);
      const selectedTab = openTabs.find((t) => t.wsUrl === selectedTabWs);
      const st = await invokeNative<RecorderStatus>("start_browser_recorder", {
        url: selectedTab ? selectedTab.url : flow.startUrl,
        browserPath: selectedBrowserPath || null,
        targetWsUrl: selectedTab ? selectedTab.wsUrl : null,
      });
      setRecorder(st);
      if (selectedTab && !flow.startUrl) {
        setFlow((f) => ({ ...f, startUrl: selectedTab.url }));
      }
      toast.success(
        selectedTab
          ? `Recording on "${selectedTab.title}" — interact in that tab normally.`
          : "Recorder launched! Click or type inside the browser window to build your flow.",
      );
      void refreshOpenTabs();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const openDebugBrowser = async () => {
    if (!isTauri()) return toast.error("Launching Debug Browser requires DevHelper Desktop (Tauri).");
    try {
      const tabs = await invokeNative<OpenBrowserTab[]>("launch_debug_browser", {
        url: flow.startUrl || "https://example.com/",
        browserPath: selectedBrowserPath || null,
        cdpPort: null,
      });
      await refreshOpenTabs();
      if (tabs.length > 0) {
        setSelectedTabWs(tabs[tabs.length - 1].wsUrl);
      }
      toast.success(`Debug browser ready (${tabs.length} open tab${tabs.length === 1 ? "" : "s"})`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const stopRecorder = async () => {
    try {
      const st = await invokeNative<RecorderStatus>("stop_browser_recorder");
      setRecorder(st);
      toast.info("Stopped recording.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const toggleExtractMode = async () => {
    try {
      const st = await invokeNative<RecorderStatus>("set_recorder_extract_mode", { enabled: !recorder.extractMode });
      setRecorder(st);
      toast.info(st.extractMode ? "Extract Picker ON: click any text or table in the browser to extract it" : "Extract Picker OFF: normal click recording");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const saveFlow = async () => {
    if (!isTauri()) return toast.error("Saving flows requires DevHelper Desktop (Tauri).");
    try {
      const saved = await invokeNative<AutomationFlow>("save_automation_flow", { flow });
      setFlow(saved);
      toast.success(`Saved "${saved.name}"`);
      await loadAll();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const runFlowNow = async () => {
    if (!isTauri()) return toast.error("Running browser automation requires DevHelper Desktop (Tauri).");
    setRunning(true);
    try {
      await invokeNative("save_automation_flow", { flow }).catch(() => null);
      const res = await invokeNative<AutomationRunResult>("run_browser_flow", {
        flow,
        vars: flow.defaultVars,
        headless: flow.headless,
        browserPath: selectedBrowserPath || null,
        targetWsUrl: runInSelectedTab && selectedTabWs ? selectedTabWs : null,
      });
      setActiveRun(res);
      setRightTab("response");
      setToolSnapshot("browser-automation", {
        summary: `Flow "${res.flowName}": ${res.status} (${res.durationMs}ms)${res.changedFromPrev ? " [CHANGED]" : ""}`,
        payload: JSON.stringify(res.extractedData, null, 2).slice(0, 3500),
      });
      if (res.status === "completed") {
        toast.success(`Completed in ${res.durationMs} ms`);
      } else if (res.status === "paused_human_check") {
        toast.info(res.error || "Paused on human verification gate.");
      } else {
        toast.error(res.error || "Automation step failed");
      }
      await loadAll();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setRunning(false);
    }
  };

  const deleteSavedFlow = async (id: string) => {
    try {
      await invokeNative("delete_automation_flow", { id });
      toast.success("Deleted flow");
      await loadAll();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const toggleScheduler = async () => {
    try {
      const st = schedulerStatus.running
        ? await invokeNative<BackgroundServiceStatus>("stop_automation_scheduler")
        : await invokeNative<BackgroundServiceStatus>("start_automation_scheduler");
      setSchedulerStatus(st);
      toast.info(st.detail);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const toggleApiServer = async () => {
    try {
      const st = apiStatus.running
        ? await invokeNative<BackgroundServiceStatus>("stop_automation_api_server")
        : await invokeNative<BackgroundServiceStatus>("start_automation_api_server", { port: Number(apiPort) || 9380 });
      setApiStatus(st);
      toast.info(st.running ? `Trigger API listening: ${st.detail}` : "Trigger API stopped");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const addStep = (kind: StepKind) => {
    const step = createEmptyStep(kind);
    setFlow((f) => ({ ...f, steps: [...f.steps, step] }));
    setExpandedSteps((prev) => ({ ...prev, [step.id]: true }));
  };

  const duplicateStep = (idx: number) => {
    setFlow((prev) => {
      const src = prev.steps[idx];
      if (!src) return prev;
      const copy: AutomationStep = { ...src, id: `step-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, label: `${src.label} (copy)` };
      const next = [...prev.steps];
      next.splice(idx + 1, 0, copy);
      return { ...prev, steps: next };
    });
  };

  const patchStep = (idx: number, patch: Partial<AutomationStep>) => {
    setFlow((prev) => ({
      ...prev,
      steps: prev.steps.map((s, i) => (i === idx ? { ...s, ...patch } : s)),
    }));
  };

  const moveStep = (idx: number, delta: -1 | 1) => {
    setFlow((prev) => {
      const next = [...prev.steps];
      const target = idx + delta;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return { ...prev, steps: next };
    });
  };

  const selectedBrowserId = useMemo(
    () => browsers.find((b) => b.path === selectedBrowserPath)?.id ?? "",
    [browsers, selectedBrowserPath],
  );

  const visibleTabs = useMemo(() => {
    if (!selectedBrowserId) return openTabs;
    const matching = openTabs.filter((t) => t.browserId === selectedBrowserId);
    return matching.length > 0 ? matching : openTabs;
  }, [openTabs, selectedBrowserId]);

  const stepStatusMap = useMemo(() => {
    const map = new Map<string, { ok: boolean; durationMs: number; detail: string }>();
    if (!activeRun || activeRun.flowId !== flow.id) return map;
    for (const log of activeRun.stepLogs) {
      map.set(log.stepId, { ok: log.ok, durationMs: log.durationMs, detail: log.detail });
    }
    return map;
  }, [activeRun, flow.id]);

  const addStepWithSelector = useCallback((kind: StepKind, selector: string, label?: string, value = "") => {
    const next = createEmptyStep(kind);
    next.selector = selector;
    if (label) next.label = label;
    if (value) next.value = value;
    setFlow((prev) => ({ ...prev, steps: [...prev.steps, next] }));
    setExpandedSteps((prev) => ({ ...prev, [next.id]: true }));
    toast.success(`Added ${kind} step for ${selector || "page"}`);
  }, []);

  const inspectElementsNow = useCallback(async () => {
    if (!isTauri() || !selectedTabWs) {
      toast.error("Select an open debug browser tab first to inspect live elements.");
      return;
    }
    setInspectingElements(true);
    try {
      const matches = await invokeNative<LiveElementMatch[]>("inspect_live_elements", {
        tabWsUrl: selectedTabWs,
        query: elementQuery,
        highlight: true,
      });
      setElementMatches(matches);
      if (matches.length === 0) toast.info("No matching elements found in active tab.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setInspectingElements(false);
    }
  }, [selectedTabWs, elementQuery]);

  const scanPageNow = useCallback(async () => {
    setScanningPage(true);
    try {
      if (isTauri() && selectedTabWs) {
        const res = await invokeNative<ScannedPageData>("scan_page_data", { tabWsUrl: selectedTabWs });
        setScannedData(res);
        toast.success(`Scanned ${res.tables.length} tables, ${res.images.length} images, ${res.links.length} links`);
      } else {
        const target = flow.startUrl.trim();
        if (!target) {
          toast.error("Enter a Start URL or select an open tab.");
          return;
        }
        const httpRes = await executeRequest({ method: "GET", url: target, headers: {} });
        if (!httpRes.ok) {
          toast.error(`HTTP ${httpRes.status} while fetching ${target}`);
          return;
        }
        const parsed = parseHtmlForBrowser(httpRes.body, target);
        const tables = parsed.blocks
          .filter((b): b is Extract<(typeof parsed.blocks)[number], { kind: "table" }> => b.kind === "table")
          .map((t, index) => ({
            index,
            selector: `table:nth-of-type(${index + 1})`,
            headers: t.headers,
            rows: t.rows.map((r) => Object.fromEntries(t.headers.map((h, i) => [h, r[i] ?? ""]))),
          }));
        const lists = parsed.blocks
          .filter((b): b is Extract<(typeof parsed.blocks)[number], { kind: "list" }> => b.kind === "list")
          .map((l, index) => ({ index, selector: `ul:nth-of-type(${index + 1})`, items: l.items }));
        const headings = parsed.blocks
          .filter((b): b is Extract<(typeof parsed.blocks)[number], { kind: "heading" }> => b.kind === "heading")
          .map((h) => h.text);
        const textBlocks = parsed.blocks
          .filter((b): b is Extract<(typeof parsed.blocks)[number], { kind: "paragraph" }> => b.kind === "paragraph")
          .map((p) => p.text);
        const res: ScannedPageData = {
          url: parsed.url,
          title: parsed.title,
          tables,
          images: parsed.images.map((im) => ({ src: im.src, alt: im.alt, width: 0, height: 0 })),
          links: parsed.links,
          lists,
          headings,
          textBlocks,
          metadata: { description: parsed.description },
        };
        setScannedData(res);
        toast.success(`Scanned ${res.tables.length} tables, ${res.images.length} images, ${res.links.length} links`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setScanningPage(false);
    }
  }, [selectedTabWs, flow.startUrl]);

  const selectedExtractedObject = useMemo(() => {
    if (!scannedData) return {};
    const out: Record<string, unknown> = {};
    if (selectedExtractKeys.tables && scannedData.tables.length > 0) {
      scannedData.tables.forEach((t, i) => {
        out[`table_${i + 1}`] = t.rows;
      });
    }
    if (selectedExtractKeys.images && scannedData.images.length > 0) out.images = scannedData.images;
    if (selectedExtractKeys.links && scannedData.links.length > 0) out.links = scannedData.links;
    if (selectedExtractKeys.lists && scannedData.lists.length > 0) out.lists = scannedData.lists.map((l) => l.items);
    if (selectedExtractKeys.headings && scannedData.headings.length > 0) out.headings = scannedData.headings;
    if (selectedExtractKeys.textBlocks && scannedData.textBlocks.length > 0) out.textBlocks = scannedData.textBlocks;
    if (selectedExtractKeys.metadata) out.metadata = scannedData.metadata;
    return out;
  }, [scannedData, selectedExtractKeys]);

  const downloadDataFile = (content: string, ext: string, mime: string, baseName: string) => {
    const blob = new Blob([content], { type: mime });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${baseName.replace(/[^a-z0-9_-]+/gi, "_")}.${ext}`;
    a.click();
  };

  const playwrightCode = useMemo(() => exportFlowToPlaywright(flow), [flow]);

  const firstTableRows = useMemo(() => {
    if (!activeRun?.extractedData) return null;
    const arr = Object.values(activeRun.extractedData).find(
      (v) => Array.isArray(v) && v.length > 0 && typeof v[0] === "object" && v[0] !== null,
    ) as Record<string, unknown>[] | undefined;
    return arr ?? null;
  }, [activeRun]);

  const extractedJsonStr = useMemo(
    () => (activeRun ? JSON.stringify(activeRun.extractedData, null, 2) : ""),
    [activeRun],
  );

  const studioBody = (
    <div className="flex h-full min-h-0 flex-col">
        {!isTauri() && (
          <div className="p-3 pb-0">
            <NativeNotice what="Browser CDP recording, open-tab attachment & background execution" />
          </div>
        )}

        {/* Step 1: Target Browser & Open Tab Strip */}
        <div className="flex flex-wrap items-center gap-2 border-b border-border bg-card/50 px-3 py-2 text-xs">
          <div className="flex items-center gap-1.5">
            <Badge variant="outline" className="font-mono text-[10px] text-primary">1. Browser</Badge>
            <select
              value={selectedBrowserPath}
              onChange={(e) => {
                const p = e.target.value;
                setSelectedBrowserPath(p);
                void refreshOpenTabs(p);
              }}
              className="h-8 rounded-md border border-border bg-background px-2 text-xs"
            >
              {browsers.length === 0 ? (
                <option value="">No Edge/Chrome found</option>
              ) : (
                browsers.map((b) => (
                  <option key={b.path} value={b.path}>
                    {b.name}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="flex min-w-[260px] flex-1 items-center gap-1.5">
            <Badge variant="outline" className="font-mono text-[10px] text-emerald-400 shrink-0">2. Tab / URL</Badge>
            <select
              value={selectedTabWs}
              onChange={(e) => {
                const ws = e.target.value;
                setSelectedTabWs(ws);
                const tab = openTabs.find((t) => t.wsUrl === ws);
                if (tab && tab.url && !tab.url.startsWith("about:")) {
                  setFlow((f) => ({ ...f, startUrl: tab.url }));
                }
              }}
              className="h-8 min-w-0 flex-1 rounded-md border border-border bg-background px-2 text-xs"
            >
              <option value="">
                {visibleTabs.length > 0
                  ? `Launch Fresh Window — or attach to ${visibleTabs.length} open tab(s)`
                  : "Launch Fresh Window (click Open Debug Browser to see tabs)"}
              </option>
              {visibleTabs.map((t) => (
                <option key={t.wsUrl} value={t.wsUrl}>
                  [{t.browserName}] {t.title.slice(0, 40)} — {t.url.slice(0, 48)}
                </option>
              ))}
            </select>

            <Button size="icon" variant="ghost" className="size-8 shrink-0" onClick={() => void refreshOpenTabs()} title="Refresh open CDP tabs">
              <RefreshCw className="size-3.5" />
            </Button>

            <Button size="sm" variant="outline" className="h-8 shrink-0" disabled={!isTauri()} onClick={() => void openDebugBrowser()}>
              <Globe className="size-3.5 text-sky-400" /> Open Debug Browser
            </Button>
          </div>

          {selectedTabWs && (
            <label className="flex items-center gap-1.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[11px] text-emerald-300">
              <input
                type="checkbox"
                checked={runInSelectedTab}
                onChange={(e) => setRunInSelectedTab(e.target.checked)}
              />
              <span>Run directly in open tab</span>
            </label>
          )}
        </div>

        {/* Live Recording Status Banner */}
        {recorder.active && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="size-2.5 rounded-full bg-rose-500 animate-pulse" />
              <span className="font-semibold text-rose-300">Recording Active</span>
              <span className="text-muted-foreground">
                {recorder.extractMode
                  ? "Click any text or table in the browser to add an Extraction step."
                  : "Click buttons, fill forms, or navigate in the browser — steps appear automatically below."}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <Button size="sm" variant={recorder.extractMode ? "default" : "outline"} className="h-7" onClick={() => void toggleExtractMode()}>
                <Crosshair className="size-3.5" /> {recorder.extractMode ? "Extract Picker ON" : "Switch to Extract Picker"}
              </Button>
              <Button size="sm" variant="destructive" className="h-7" onClick={() => void stopRecorder()}>
                <Square className="size-3" /> Stop Recording
              </Button>
            </div>
          </div>
        )}

        {/* Helpful Hint When Browser Running Normally Without Debug Port */}
        {!recorder.active && isTauri() && openTabs.length === 0 && runningBrowsers.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-200">
            <span>
              <strong>{runningBrowsers.join(", ")}</strong> is running without a remote debugging port. Click{" "}
              <strong>Open Debug Browser</strong> to open an inspectable window whose tabs appear here live for 1-click recording.
            </span>
            <Button size="sm" variant="outline" className="h-6 px-2 text-[11px]" onClick={() => void openDebugBrowser()}>
              Open Debug Browser
            </Button>
          </div>
        )}

        {/* Main Workspace */}
        <div
          className={cn(
            "grid min-h-0 flex-1",
            leftOpen ? "lg:grid-cols-[270px_1.05fr_1fr]" : "lg:grid-cols-[1.05fr_1fr]",
          )}
        >
          {/* Left Panel: Saved Flows & Background Collector/API */}
          {leftOpen && (
            <aside className="flex min-h-0 flex-col border-r border-border bg-card/25">
              <div className="flex border-b border-border text-xs">
                <button
                  type="button"
                  onClick={() => setLeftTab("flows")}
                  className={cn(
                    "flex-1 py-2 font-medium",
                    leftTab === "flows" ? "border-b-2 border-primary text-primary" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  Flows ({savedFlows.length})
                </button>
                <button
                  type="button"
                  onClick={() => setLeftTab("automation")}
                  className={cn(
                    "flex-1 py-2 font-medium",
                    leftTab === "automation" ? "border-b-2 border-primary text-primary" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  Schedule &amp; API
                </button>
              </div>

              {leftTab === "flows" ? (
                <div className="min-h-0 flex-1 overflow-y-auto p-2.5 space-y-4 text-xs">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-muted-foreground">Saved Flows</span>
                      <Button size="sm" variant="outline" className="h-6 px-2 text-[11px]" onClick={() => setFlow(makeBlankFlow())}>
                        <Plus className="size-3" /> New Flow
                      </Button>
                    </div>
                    {savedFlows.map((f) => (
                      <div
                        key={f.id}
                        className={cn(
                          "flex items-center gap-1.5 rounded-md border px-2.5 py-2 transition-colors",
                          flow.id === f.id ? "border-primary/60 bg-primary/15" : "border-border/60 bg-card/60 hover:bg-secondary/50",
                        )}
                      >
                        <button type="button" onClick={() => setFlow(f)} className="min-w-0 flex-1 text-left">
                          <div className="truncate font-medium">{f.name}</div>
                          <div className="truncate font-mono text-[10px] text-muted-foreground">
                            {f.steps.length} step{f.steps.length === 1 ? "" : "s"}
                            {f.scheduleEnabled ? ` · ⏱ ${f.scheduleMinutes}m` : ""}
                          </div>
                        </button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="size-6 text-destructive shrink-0"
                          onClick={() => void deleteSavedFlow(f.id)}
                          title="Delete flow"
                        >
                          <Trash2 className="size-3" />
                        </Button>
                      </div>
                    ))}
                    {savedFlows.length === 0 && (
                      <p className="rounded border border-dashed border-border/70 p-2.5 text-[11px] text-muted-foreground">
                        No saved flows yet. Pick a template below or record a flow and click Save.
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5 border-t border-border/60 pt-3">
                    <div className="font-semibold text-muted-foreground">Ready-to-Use Templates</div>
                    {AUTOMATION_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() =>
                          setFlow({
                            ...JSON.parse(JSON.stringify(tpl)),
                            id: `flow-${Date.now()}`,
                            updatedAt: Date.now(),
                          })
                        }
                        className="w-full rounded-md border border-border/50 bg-card/40 p-2 text-left transition-colors hover:border-primary/40 hover:bg-secondary/50"
                      >
                        <div className="font-medium">{tpl.name}</div>
                        <div className="mt-0.5 text-[10px] text-muted-foreground leading-snug">{tpl.description}</div>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="min-h-0 flex-1 overflow-y-auto p-3 space-y-4 text-xs">
                  {/* Scheduler Card */}
                  <div className="rounded-lg border border-border bg-card p-3 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 font-semibold">
                        <Clock className="size-3.5 text-sky-400" /> Background Collector
                      </span>
                      <Badge variant={schedulerStatus.running ? "success" : "outline"} className="text-[10px]">
                        {schedulerStatus.running ? "Active" : "Stopped"}
                      </Badge>
                    </div>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={flow.scheduleEnabled}
                        onChange={(e) => setFlow((f) => ({ ...f, scheduleEnabled: e.target.checked }))}
                      />
                      <span>Enable schedule for this flow</span>
                    </label>
                    <div className="flex items-center gap-1.5">
                      <span className="text-muted-foreground">Run every</span>
                      <Input
                        type="number"
                        min={1}
                        value={flow.scheduleMinutes || 15}
                        onChange={(e) => setFlow((f) => ({ ...f, scheduleMinutes: Math.max(1, Number(e.target.value) || 15) }))}
                        className="h-7 w-16 font-mono text-xs"
                      />
                      <span className="text-muted-foreground">min</span>
                    </div>
                    <label className="flex items-center gap-2 text-[11px] text-muted-foreground">
                      <input
                        type="checkbox"
                        checked={flow.notifyOnChangeOnly}
                        onChange={(e) => setFlow((f) => ({ ...f, notifyOnChangeOnly: e.target.checked }))}
                      />
                      <span>Notify only when data changes</span>
                    </label>
                    <Button
                      size="sm"
                      variant={schedulerStatus.running ? "destructive" : "default"}
                      className="w-full"
                      disabled={!isTauri()}
                      onClick={() => void toggleScheduler()}
                    >
                      {schedulerStatus.running ? "Stop Background Scheduler" : "Start Background Scheduler"}
                    </Button>
                  </div>

                  {/* Flow-as-an-API Card */}
                  <div className="rounded-lg border border-border bg-card p-3 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 font-semibold">
                        <Wifi className="size-3.5 text-emerald-400" /> Flow-as-an-API
                      </span>
                      <Badge variant={apiStatus.running ? "success" : "outline"} className="text-[10px]">
                        {apiStatus.running ? `:${apiStatus.port}` : "Off"}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Expose saved flows over local HTTP so scripts or API Tester can call them and receive JSON back.
                    </p>
                    <div className="flex items-center gap-1.5">
                      <Input
                        value={apiPort}
                        onChange={(e) => setApiPort(e.target.value)}
                        disabled={apiStatus.running}
                        className="h-7 w-20 font-mono text-xs"
                      />
                      <Button
                        size="sm"
                        variant={apiStatus.running ? "destructive" : "outline"}
                        className="h-7 flex-1"
                        disabled={!isTauri()}
                        onClick={() => void toggleApiServer()}
                      >
                        {apiStatus.running ? "Stop API" : "Start API"}
                      </Button>
                    </div>
                    {apiStatus.running && (
                      <div className="flex items-center gap-1 rounded bg-muted px-2 py-1 font-mono text-[10px] text-emerald-400">
                        <span className="truncate">POST http://127.0.0.1:{apiStatus.port}/run/{flow.id}</span>
                        <CopyButton value={`http://127.0.0.1:${apiStatus.port}/run/${flow.id}`} size="sm" variant="ghost" />
                      </div>
                    )}
                  </div>

                  {/* Variables Card */}
                  <div className="rounded-lg border border-border bg-card p-3 space-y-2">
                    <div className="flex items-center gap-1.5 font-semibold">
                      <Variable className="size-3.5 text-violet-400" /> Flow Variables (`{"{{key}}"}`)
                    </div>
                    <p className="text-[10px] text-muted-foreground">
                      Use <code>{"{{vault:key}}"}</code> anywhere for DPAPI encrypted passwords.
                    </p>
                    {Object.entries(flow.defaultVars).map(([k, v]) => (
                      <div key={k} className="flex items-center gap-1 font-mono text-[11px]">
                        <span className="rounded bg-muted px-1.5 py-0.5 text-primary">{k}</span>
                        <span className="flex-1 truncate text-muted-foreground">= {v}</span>
                        <button
                          type="button"
                          className="text-destructive"
                          onClick={() => {
                            const copy = { ...flow.defaultVars };
                            delete copy[k];
                            setFlow((f) => ({ ...f, defaultVars: copy }));
                          }}
                        >
                          <Trash2 className="size-3" />
                        </button>
                      </div>
                    ))}
                    <div className="flex gap-1">
                      <Input
                        value={newVarKey}
                        onChange={(e) => setNewVarKey(e.target.value)}
                        placeholder="name"
                        className="h-7 w-24 font-mono text-[11px]"
                      />
                      <Input
                        value={newVarVal}
                        onChange={(e) => setNewVarVal(e.target.value)}
                        placeholder="value"
                        className="h-7 flex-1 font-mono text-[11px]"
                      />
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2"
                        onClick={() => {
                          if (!newVarKey.trim()) return;
                          setFlow((f) => ({
                            ...f,
                            defaultVars: { ...f.defaultVars, [newVarKey.trim()]: newVarVal },
                          }));
                          setNewVarKey("");
                          setNewVarVal("");
                        }}
                      >
                        <Plus className="size-3" />
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </aside>
          )}

          {/* Center Panel: Visual Connected Flow Canvas */}
          <section className="flex min-h-0 flex-col border-r border-border">
            {/* Flow Title & Start Node Header */}
            <div className="space-y-2 border-b border-border bg-card/30 p-3 text-xs">
              <div className="flex items-center gap-2">
                <Input
                  value={flow.name}
                  onChange={(e) => setFlow((f) => ({ ...f, name: e.target.value }))}
                  placeholder="Give your automation flow a name…"
                  className="h-8 font-semibold text-xs"
                />
                <Badge variant="outline" className="shrink-0 font-mono text-[10px]">
                  {flow.steps.filter((s) => s.enabled).length}/{flow.steps.length} active
                </Badge>
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded bg-sky-500/15 px-2 py-1 font-mono text-[10px] font-semibold text-sky-300 shrink-0">
                  START URL
                </span>
                <Input
                  value={flow.startUrl}
                  onChange={(e) => setFlow((f) => ({ ...f, startUrl: e.target.value }))}
                  placeholder="https://example.com/"
                  className="h-8 flex-1 font-mono text-xs"
                />
              </div>
            </div>

            {/* Live Captured XHR Strip (when recording) */}
            {liveNetCalls.length > 0 && (
              <div className="border-b border-emerald-500/30 bg-emerald-500/5 px-3 py-2 text-[11px]">
                <div className="flex items-center justify-between font-semibold text-emerald-400">
                  <span>Intercepted API Calls ({liveNetCalls.length}) — click to capture into flow</span>
                  <button type="button" className="text-muted-foreground hover:text-foreground" onClick={() => setLiveNetCalls([])}>
                    Clear
                  </button>
                </div>
                <div className="mt-1.5 flex max-h-20 flex-col gap-1 overflow-y-auto">
                  {liveNetCalls.slice(0, 6).map((c, idx) => (
                    <div key={idx} className="flex items-center gap-1.5 font-mono">
                      <Badge variant="outline" className="text-[9px]">{c.status}</Badge>
                      <span className="min-w-0 flex-1 truncate">{c.url}</span>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-5 px-1.5 text-[10px] text-emerald-300"
                        onClick={() => {
                          const urlPart = c.url.split("?")[0].split("/").slice(-2).join("/");
                          setFlow((prev) => ({
                            ...prev,
                            steps: [
                              ...prev.steps,
                              {
                                ...createEmptyStep("capture_network"),
                                label: `Capture JSON (${urlPart})`,
                                value: urlPart,
                                outputKey: "api_json",
                              },
                            ],
                          }));
                          toast.success(`Added API capture step for "${urlPart}"`);
                        }}
                      >
                        + Capture JSON
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Vertical Connected Flow Timeline */}
            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              {flow.steps.length === 0 ? (
                <div className="mx-auto my-6 max-w-md rounded-xl border border-dashed border-border bg-card/40 p-5 text-center space-y-3">
                  <div className="mx-auto flex size-10 items-center justify-center rounded-full bg-primary/15 text-primary">
                    <Sparkles className="size-5" />
                  </div>
                  <h3 className="text-sm font-semibold">Build Your Browser Flow in 3 Easy Steps</h3>
                  <div className="space-y-1.5 text-left text-xs text-muted-foreground">
                    <p><strong>1.</strong> Pick an open tab above or click <strong>Open Debug Browser</strong>.</p>
                    <p><strong>2.</strong> Click <strong>Record Flow</strong> to capture clicks/inputs automatically, or add steps below.</p>
                    <p><strong>3.</strong> Click <strong>Run Flow</strong> to get structured JSON, tables, screenshots &amp; Playwright code.</p>
                  </div>
                </div>
              ) : (
                <div className="space-y-0">
                  {flow.steps.map((step, idx) => {
                    const meta = STEP_KINDS.find((k) => k.kind === step.kind);
                    const vis = stepVisualMeta(step.kind);
                    const StepIcon = vis.Icon;
                    const expanded = expandedSteps[step.id] ?? false;
                    const logStat = stepStatusMap.get(step.id);
                    const summaryDetail = step.selector || step.value || step.attribute || "No target configured";

                    return (
                      <div key={step.id} className="relative">
                        {idx > 0 && <div className="mx-auto h-3 w-0.5 bg-border" />}
                        <div
                          className={cn(
                            "rounded-lg border border-l-4 bg-card/70 transition-all",
                            vis.accent,
                            !step.enabled && "opacity-50",
                            logStat?.ok === false && "border-rose-500/60 bg-rose-500/5",
                          )}
                        >
                          {/* Step Header Summary Row */}
                          <div className="flex items-center gap-2 px-2.5 py-2 text-xs">
                            <input
                              type="checkbox"
                              checked={step.enabled}
                              onChange={(e) => patchStep(idx, { enabled: e.target.checked })}
                              title="Enable / disable step"
                            />
                            <span
                              className={cn(
                                "flex size-5 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-bold",
                                logStat?.ok === true
                                  ? "bg-emerald-500/20 text-emerald-300"
                                  : logStat?.ok === false
                                    ? "bg-rose-500/20 text-rose-300"
                                    : "bg-secondary text-muted-foreground",
                              )}
                            >
                              {logStat?.ok === true ? "✓" : logStat?.ok === false ? "!" : idx + 1}
                            </span>

                            <span className={cn("inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium", vis.badge)}>
                              <StepIcon className="size-3" /> {meta?.label ?? step.kind}
                            </span>

                            <button
                              type="button"
                              onClick={() => setExpandedSteps((p) => ({ ...p, [step.id]: !expanded }))}
                              className="min-w-0 flex-1 text-left"
                            >
                              <div className="truncate font-medium">{step.label || meta?.label}</div>
                              {!expanded && (
                                <div className="truncate font-mono text-[10px] text-muted-foreground">
                                  {step.sensitive ? "•••••••• (secret)" : summaryDetail}
                                  {step.outputKey ? `  →  res.${step.outputKey}` : ""}
                                </div>
                              )}
                            </button>

                            {logStat && (
                              <span className="hidden shrink-0 font-mono text-[10px] text-muted-foreground sm:inline">
                                {logStat.durationMs}ms
                              </span>
                            )}

                            <div className="flex shrink-0 items-center gap-0.5">
                              <Button
                                size="icon"
                                variant="ghost"
                                className="size-6"
                                onClick={() => setExpandedSteps((p) => ({ ...p, [step.id]: !expanded }))}
                                title={expanded ? "Collapse step details" : "Edit step parameters"}
                              >
                                {expanded ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
                              </Button>
                              <Button size="icon" variant="ghost" className="size-6" onClick={() => moveStep(idx, -1)} title="Move up">
                                <ArrowUp className="size-3" />
                              </Button>
                              <Button size="icon" variant="ghost" className="size-6" onClick={() => moveStep(idx, 1)} title="Move down">
                                <ArrowDown className="size-3" />
                              </Button>
                              <Button size="icon" variant="ghost" className="size-6" onClick={() => duplicateStep(idx)} title="Duplicate step">
                                <Copy className="size-3" />
                              </Button>
                              <Button
                                size="icon"
                                variant="ghost"
                                className="size-6 text-destructive"
                                onClick={() => setFlow((f) => ({ ...f, steps: f.steps.filter((_, i) => i !== idx) }))}
                                title="Delete step"
                              >
                                <Trash2 className="size-3" />
                              </Button>
                            </div>
                          </div>

                          {/* Expandable Step Details Editor */}
                          {expanded && (
                            <div className="grid gap-2 border-t border-border/50 bg-background/40 p-2.5 text-xs sm:grid-cols-2">
                              <div className="space-y-1">
                                <label className="text-[10px] font-medium text-muted-foreground">Action Type</label>
                                <select
                                  value={step.kind}
                                  onChange={(e) => patchStep(idx, { kind: e.target.value as StepKind })}
                                  className="h-7 w-full rounded border border-border bg-background px-2 font-mono text-[11px]"
                                >
                                  {STEP_KINDS.map((k) => (
                                    <option key={k.kind} value={k.kind}>{k.label}</option>
                                  ))}
                                </select>
                              </div>
                              <div className="space-y-1">
                                <label className="text-[10px] font-medium text-muted-foreground">Step Label</label>
                                <Input
                                  value={step.label}
                                  onChange={(e) => patchStep(idx, { label: e.target.value })}
                                  placeholder="Friendly description"
                                  className="h-7 text-xs"
                                />
                              </div>

                              {meta?.needsSelector !== false && (
                                <div className="space-y-1 sm:col-span-2">
                                  <label className="text-[10px] font-medium text-muted-foreground">
                                    Target Element Selector (CSS, <code>text=Sign In</code>, or <code>xpath=...</code>)
                                  </label>
                                  <Input
                                    value={step.selector}
                                    onChange={(e) => patchStep(idx, { selector: e.target.value })}
                                    placeholder="#email, [data-testid='submit'], or text=Continue"
                                    className="h-7 font-mono text-[11px]"
                                  />
                                </div>
                              )}

                              {(meta?.needsValue || step.kind === "extract_attr") && (
                                <div className="space-y-1">
                                  <label className="text-[10px] font-medium text-muted-foreground">
                                    {step.kind === "extract_attr" ? "Attribute Name" : "Value / Script / URL Match"}
                                  </label>
                                  <div className="flex items-center gap-1.5">
                                    <Input
                                      type={step.sensitive ? "password" : "text"}
                                      value={step.kind === "extract_attr" ? step.attribute : step.value}
                                      onChange={(e) =>
                                        patchStep(
                                          idx,
                                          step.kind === "extract_attr" ? { attribute: e.target.value } : { value: e.target.value },
                                        )
                                      }
                                      placeholder={step.kind === "extract_attr" ? "href" : "Value or {{vault:secret}}"}
                                      className="h-7 flex-1 font-mono text-[11px]"
                                    />
                                    {step.kind === "fill" && (
                                      <label className="flex shrink-0 items-center gap-1 text-[10px] text-muted-foreground">
                                        <input
                                          type="checkbox"
                                          checked={step.sensitive}
                                          onChange={(e) => patchStep(idx, { sensitive: e.target.checked })}
                                        />
                                        Secret
                                      </label>
                                    )}
                                  </div>
                                </div>
                              )}

                              {meta?.hasOutput && (
                                <div className="space-y-1">
                                  <label className="text-[10px] font-medium text-muted-foreground">Save Result Under Key</label>
                                  <Input
                                    value={step.outputKey}
                                    onChange={(e) => patchStep(idx, { outputKey: e.target.value })}
                                    placeholder="e.g. table_rows"
                                    className="h-7 font-mono text-[11px]"
                                  />
                                </div>
                              )}

                              {logStat && (
                                <div className="sm:col-span-2 rounded bg-muted/40 px-2 py-1 font-mono text-[10px] text-muted-foreground">
                                  Last run: {logStat.detail}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Compact Tabbed "+ Add Action" Footer Bar */}
            <div className="border-t border-border bg-card/50 p-2 space-y-2">
              <div className="flex flex-wrap items-center gap-1 border-b border-border/60 pb-1.5">
                <span className="mr-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                  + Add Step:
                </span>
                {ACTION_GROUPS.map((grp) => (
                  <button
                    key={grp.title}
                    type="button"
                    onClick={() => setActiveActionGroup(grp.title)}
                    className={cn(
                      "rounded px-2 py-0.5 text-[11px] font-medium transition-colors",
                      activeActionGroup === grp.title
                        ? "bg-primary/15 text-primary"
                        : "text-muted-foreground hover:bg-secondary hover:text-foreground",
                    )}
                  >
                    {grp.title}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(ACTION_GROUPS.find((g) => g.title === activeActionGroup) ?? ACTION_GROUPS[0]).kinds.map((k) => {
                  const meta = STEP_KINDS.find((x) => x.kind === k)!;
                  return (
                    <Button
                      key={k}
                      size="sm"
                      variant="outline"
                      className="h-7 px-2.5 text-[11px]"
                      title={meta.hint}
                      onClick={() => addStep(k)}
                    >
                      <Plus className="mr-1 size-3 text-primary" /> {meta.label}
                    </Button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Right Panel: Structured Response, Logs, XHR, Screenshot, History & Playwright */}
          <section className="flex min-h-0 flex-col bg-zinc-950/60">
            <div className="flex flex-wrap border-b border-border bg-card/40 text-xs">
              {(
                [
                  ["response", "Response"],
                  ["inspector", `Element Search (${elementMatches.length})`],
                  ["extractor", "Smart Extract"],
                  ["logs", "Timeline"],
                  ["network", `API / XHR (${activeRun?.networkCalls.length ?? 0})`],
                  ["screenshot", "Screenshot"],
                  ["history", `History (${runs.length})`],
                  ["playwright", "Playwright"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setRightTab(id)}
                  className={cn(
                    "px-3 py-2 font-medium",
                    rightTab === id ? "border-b-2 border-primary text-primary" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            {rightTab === "response" && (
              <div className="flex min-h-0 flex-1 flex-col p-3 gap-2.5">
                {activeRun ? (
                  <>
                    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card/50 p-2.5 text-xs">
                      {activeRun.status === "completed" ? (
                        <Badge variant="success" className="gap-1">
                          <CheckCircle2 className="size-3" /> Passed ({activeRun.durationMs} ms)
                        </Badge>
                      ) : activeRun.status === "paused_human_check" ? (
                        <Badge variant="warning" className="gap-1">
                          <AlertTriangle className="size-3" /> Human Verification Pause
                        </Badge>
                      ) : (
                        <Badge variant="destructive" className="gap-1">
                          <XCircle className="size-3" /> Failed
                        </Badge>
                      )}
                      {activeRun.changedFromPrev && <Badge variant="warning">New Changes</Badge>}
                      <span className="truncate font-mono text-[11px] text-muted-foreground">{activeRun.diffSummary}</span>

                      <div className="ml-auto flex flex-wrap items-center gap-1">
                        <CopyButton value={extractedJsonStr} size="sm" variant="ghost" />
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-6 px-2 text-[11px]"
                          onClick={() =>
                            downloadDataFile(
                              extractedToCsv(activeRun.extractedData),
                              "csv",
                              "text/csv;charset=utf-8",
                              activeRun.flowName,
                            )
                          }
                        >
                          <Download className="size-3" /> CSV
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-6 px-2 text-[11px]"
                          onClick={() =>
                            downloadDataFile(
                              extractedToTsv(activeRun.extractedData),
                              "tsv",
                              "text/tab-separated-values;charset=utf-8",
                              activeRun.flowName,
                            )
                          }
                        >
                          TSV
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-6 px-2 text-[11px]"
                          onClick={() =>
                            downloadDataFile(
                              extractedToMarkdown(activeRun.extractedData),
                              "md",
                              "text/markdown;charset=utf-8",
                              activeRun.flowName,
                            )
                          }
                        >
                          MD
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-6 px-2 text-[11px]"
                          onClick={() =>
                            downloadDataFile(
                              extractedToSql(activeRun.extractedData),
                              "sql",
                              "text/sql;charset=utf-8",
                              activeRun.flowName,
                            )
                          }
                        >
                          SQL
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-6 px-2 text-[11px]"
                          onClick={() => {
                            dispatchHandoff({ kind: "sql-schema", ddl: extractedToSql(activeRun.extractedData), sourceName: activeRun.flowName });
                            openTool("sql-studio");
                          }}
                        >
                          SQL Studio
                        </Button>
                        <AddToDebug
                          label="Debug"
                          variant="ghost"
                          makeEvent={() => ({
                            source: "custom",
                            status: activeRun.status === "completed" ? "ok" : "error",
                            title: `Browser Flow: ${activeRun.flowName}`,
                            durationMs: activeRun.durationMs,
                            payload: extractedJsonStr.slice(0, 3000),
                          })}
                        />
                      </div>
                    </div>

                    {activeRun.error && (
                      <div className="rounded border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                        {activeRun.error}
                      </div>
                    )}

                    {firstTableRows && (
                      <div className="max-h-56 overflow-auto rounded-lg border border-border">
                        <table className="w-full text-left text-xs">
                          <thead className="sticky top-0 bg-muted/80 text-[10px]">
                            <tr>
                              {Object.keys(firstTableRows[0]).map((col) => (
                                <th key={col} className="px-2.5 py-1.5 font-mono">{col}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/40">
                            {firstTableRows.slice(0, 100).map((row, rIdx) => (
                              <tr key={rIdx} className="hover:bg-secondary/30">
                                {Object.values(row).map((val, cIdx) => (
                                  <td key={cIdx} className="max-w-[200px] truncate px-2.5 py-1 font-mono text-[11px]">
                                    {String(val ?? "")}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    <pre className="min-h-0 flex-1 overflow-auto rounded-lg border border-border/60 bg-card/40 p-3 font-mono text-[12px]">
                      {extractedJsonStr}
                    </pre>
                  </>
                ) : (
                  <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center text-xs text-muted-foreground">
                    <Play className="size-7 opacity-30" />
                    <p>Click <strong>Run Flow</strong> to execute steps and view structured JSON &amp; table output here.</p>
                  </div>
                )}
              </div>
            )}

            {rightTab === "logs" && (
              <div className="min-h-0 flex-1 overflow-y-auto p-3 space-y-2 text-xs">
                {activeRun?.stepLogs.map((log, i) => (
                  <div key={i} className="flex items-start gap-2 rounded-lg border border-border/60 bg-card/50 p-2.5">
                    {log.ok ? <CheckCircle2 className="mt-0.5 size-3.5 text-emerald-400 shrink-0" /> : <XCircle className="mt-0.5 size-3.5 text-rose-400 shrink-0" />}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between">
                        <span className="font-medium">{log.label}</span>
                        <span className="font-mono text-[10px] text-muted-foreground">{log.durationMs}ms</span>
                      </div>
                      <div className="font-mono text-[11px] text-muted-foreground break-all">{log.detail}</div>
                    </div>
                  </div>
                ))}
                {activeRun && activeRun.consoleErrors.length > 0 && (
                  <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 space-y-1">
                    <div className="font-semibold text-rose-400">Page Console Exceptions ({activeRun.consoleErrors.length})</div>
                    {activeRun.consoleErrors.map((err, i) => (
                      <div key={i} className="font-mono text-[11px]">{err}</div>
                    ))}
                  </div>
                )}
                {!activeRun && <p className="py-12 text-center text-muted-foreground">Execution timeline appears after running a flow.</p>}
              </div>
            )}

            {rightTab === "network" && (
              <div className="min-h-0 flex-1 overflow-y-auto p-3 space-y-2 text-xs">
                {activeRun?.networkCalls.map((net, i) => (
                  <div key={i} className="rounded-lg border border-border/70 bg-card/50 p-2.5 space-y-1.5">
                    <div className="flex items-center gap-2">
                      <Badge variant={net.status >= 400 ? "destructive" : "success"} className="text-[10px]">
                        {net.status}
                      </Badge>
                      <span className="min-w-0 flex-1 truncate font-mono text-[11px]">{net.url}</span>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-6 px-2 text-[10px]"
                        onClick={() => {
                          dispatchHandoff({
                            kind: "api-request",
                            method: "GET",
                            url: net.url,
                            name: `Browser: ${net.url.slice(0, 45)}`,
                          });
                          openTool("api-tester");
                        }}
                      >
                        <Send className="size-3" /> API Tester
                      </Button>
                    </div>
                    <pre className="max-h-32 overflow-auto rounded bg-zinc-950 p-2 font-mono text-[11px]">
                      {net.bodyPreview}
                    </pre>
                  </div>
                ))}
                {(!activeRun || activeRun.networkCalls.length === 0) && (
                  <p className="py-12 text-center text-muted-foreground">No JSON XHR/Fetch calls captured in this run.</p>
                )}
              </div>
            )}

            {rightTab === "screenshot" && (
              <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-3">
                {activeRun?.screenshotB64 ? (
                  <img
                    src={`data:image/png;base64,${activeRun.screenshotB64}`}
                    alt="Final automation screenshot"
                    className="max-h-full rounded-lg border border-border shadow-lg"
                  />
                ) : (
                  <div className="text-center text-xs text-muted-foreground space-y-1">
                    <ImageIcon className="mx-auto size-7 opacity-40" />
                    <p>Final step screenshot appears here after execution.</p>
                  </div>
                )}
              </div>
            )}

            {rightTab === "history" && (
              <div className="flex min-h-0 flex-1 flex-col p-3 gap-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold flex items-center gap-1.5">
                    <History className="size-3.5" /> SQLite Run History ({runs.length})
                  </span>
                  <div className="flex gap-1">
                    <Button size="sm" variant="ghost" className="h-6 px-2 text-[11px]" onClick={() => void loadAll()}>
                      <RefreshCw className="size-3" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 px-2 text-[11px] text-destructive"
                      onClick={async () => {
                        await invokeNative("clear_automation_runs", { flowId: null });
                        setRuns([]);
                      }}
                    >
                      Clear
                    </Button>
                  </div>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto space-y-1.5">
                  {runs.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        setActiveRun(r);
                        setRightTab("response");
                      }}
                      className="flex w-full items-center gap-2 rounded-lg border border-border/60 bg-card/50 px-2.5 py-2 text-left text-xs hover:bg-secondary/50"
                    >
                      <Badge variant={r.status === "completed" ? "success" : "destructive"} className="text-[10px]">
                        {r.status}
                      </Badge>
                      {r.changedFromPrev && <Badge variant="warning" className="text-[10px]">Changed</Badge>}
                      <span className="min-w-0 flex-1 truncate font-medium">{r.flowName}</span>
                      <span className="font-mono text-[10px] text-muted-foreground">{r.durationMs}ms</span>
                      <span className="text-[10px] text-muted-foreground">{new Date(r.startedAt).toLocaleTimeString()}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {rightTab === "inspector" && (
              <div className="flex min-h-0 flex-1 flex-col p-3 gap-2.5 text-xs">
                <form
                  className="flex items-center gap-1.5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void inspectElementsNow();
                  }}
                >
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-2.5 top-2 size-3.5 text-muted-foreground" />
                    <Input
                      value={elementQuery}
                      onChange={(e) => setElementQuery(e.target.value)}
                      placeholder="Search live tab by text, CSS (.btn), or XPath (//button)..."
                      className="h-8 pl-8 font-mono text-xs"
                    />
                  </div>
                  <Button size="sm" type="submit" disabled={inspectingElements || !selectedTabWs}>
                    {inspectingElements ? "Searching..." : "Find & Highlight"}
                  </Button>
                </form>
                {!selectedTabWs && (
                  <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px] text-amber-200">
                    Select an open debug browser tab in step <strong>2. Tab / URL</strong> (or click <strong>Open Debug Tab</strong>) to search and highlight live DOM elements.
                  </div>
                )}
                <div className="min-h-0 flex-1 overflow-y-auto space-y-1.5">
                  {elementMatches.map((el, i) => (
                    <div key={`${el.selector}-${i}`} className="rounded-lg border border-border/70 bg-card/60 p-2.5 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <Badge variant="outline" className="font-mono text-[10px]">&lt;{el.tag}&gt;</Badge>
                          <span className="truncate font-mono text-[11px] text-primary">{el.selector}</span>
                        </div>
                        <span className="shrink-0 font-mono text-[10px] text-muted-foreground">{el.rect}</span>
                      </div>
                      {(el.text || el.placeholder || el.href || el.src) && (
                        <div className="truncate text-[11px] text-muted-foreground">
                          {el.text || el.placeholder || el.href || el.src}
                        </div>
                      )}
                      <div className="flex flex-wrap gap-1 pt-1">
                        <Button size="sm" variant="outline" className="h-6 px-2 text-[10px]" onClick={() => addStepWithSelector("click", el.selector, `Click ${el.tag}`)}>
                          + Click
                        </Button>
                        <Button size="sm" variant="outline" className="h-6 px-2 text-[10px]" onClick={() => addStepWithSelector("hover", el.selector, `Hover ${el.tag}`)}>
                          + Hover
                        </Button>
                        {(el.tag === "input" || el.tag === "textarea") && (
                          <Button size="sm" variant="outline" className="h-6 px-2 text-[10px]" onClick={() => addStepWithSelector("fill", el.selector, `Fill ${el.placeholder || el.tag}`)}>
                            + Fill
                          </Button>
                        )}
                        <Button size="sm" variant="outline" className="h-6 px-2 text-[10px]" onClick={() => addStepWithSelector("extract_text", el.selector, `Extract ${el.tag}`)}>
                          + Text
                        </Button>
                        {el.tag === "img" && (
                          <Button size="sm" variant="outline" className="h-6 px-2 text-[10px]" onClick={() => addStepWithSelector("extract_images", el.selector, "Extract Images")}>
                            + Image
                          </Button>
                        )}
                        {el.tag === "table" && (
                          <Button size="sm" variant="outline" className="h-6 px-2 text-[10px]" onClick={() => addStepWithSelector("extract_table", el.selector, "Extract Table")}>
                            + Table
                          </Button>
                        )}
                        {el.tag === "a" && (
                          <Button size="sm" variant="outline" className="h-6 px-2 text-[10px]" onClick={() => addStepWithSelector("extract_links", el.selector, "Extract Links")}>
                            + Links
                          </Button>
                        )}
                        <CopyButton value={el.selector} size="sm" variant="ghost" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {rightTab === "extractor" && (
              <div className="flex min-h-0 flex-1 flex-col p-3 gap-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card/50 p-2.5">
                  <div>
                    <div className="font-semibold">1-Click Smart Page Extractor</div>
                    <div className="text-[11px] text-muted-foreground">
                      {selectedTabWs ? "Scanning active open CDP tab" : `Scanning URL: ${flow.startUrl || "none"}`}
                    </div>
                  </div>
                  <Button size="sm" onClick={() => void scanPageNow()} disabled={scanningPage}>
                    <RefreshCw className={cn("size-3.5", scanningPage && "animate-spin")} />
                    {scanningPage ? "Scanning..." : "Scan Page Now"}
                  </Button>
                </div>

                {scannedData ? (
                  <>
                    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border/70 bg-card/30 p-2">
                      {(
                        [
                          ["tables", `Tables (${scannedData.tables.length})`, Table2],
                          ["images", `Images (${scannedData.images.length})`, ImageIcon],
                          ["links", `Links (${scannedData.links.length})`, Link2],
                          ["lists", `Lists (${scannedData.lists.length})`, FileText],
                          ["headings", `Headings (${scannedData.headings.length})`, FileText],
                          ["textBlocks", `Text (${scannedData.textBlocks.length})`, FileText],
                          ["metadata", "Metadata", Database],
                        ] as const
                      ).map(([key, label, Icon]) => (
                        <label key={key} className="flex cursor-pointer items-center gap-1.5 rounded border border-border/60 bg-background/60 px-2 py-1 text-[11px]">
                          <input
                            type="checkbox"
                            checked={Boolean(selectedExtractKeys[key])}
                            onChange={(e) => setSelectedExtractKeys((prev) => ({ ...prev, [key]: e.target.checked }))}
                          />
                          <Icon className="size-3 text-primary" />
                          <span>{label}</span>
                        </label>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px]"
                        onClick={() =>
                          downloadDataFile(
                            JSON.stringify(selectedExtractedObject, null, 2),
                            "json",
                            "application/json",
                            scannedData.title || "page_data",
                          )
                        }
                      >
                        <Download className="size-3" /> JSON
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px]"
                        onClick={() =>
                          downloadDataFile(
                            extractedToCsv(selectedExtractedObject),
                            "csv",
                            "text/csv;charset=utf-8",
                            scannedData.title || "page_data",
                          )
                        }
                      >
                        <FileSpreadsheet className="size-3" /> CSV
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px]"
                        onClick={() =>
                          downloadDataFile(
                            extractedToTsv(selectedExtractedObject),
                            "tsv",
                            "text/tab-separated-values;charset=utf-8",
                            scannedData.title || "page_data",
                          )
                        }
                      >
                        TSV / Excel
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px]"
                        onClick={() =>
                          downloadDataFile(
                            extractedToMarkdown(selectedExtractedObject),
                            "md",
                            "text/markdown;charset=utf-8",
                            scannedData.title || "page_data",
                          )
                        }
                      >
                        Markdown
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px]"
                        onClick={() =>
                          downloadDataFile(
                            extractedToSql(selectedExtractedObject),
                            "sql",
                            "text/sql;charset=utf-8",
                            scannedData.title || "page_data",
                          )
                        }
                      >
                        SQL
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="ml-auto h-7 text-[11px]"
                        onClick={() => {
                          dispatchHandoff({
                            kind: "sql-schema",
                            ddl: extractedToSql(selectedExtractedObject),
                            sourceName: scannedData.title,
                          });
                          openTool("sql-studio");
                        }}
                      >
                        Send SQL to SQL Studio
                      </Button>
                    </div>

                    {selectedExtractKeys.images && scannedData.images.length > 0 && (
                      <div className="grid max-h-40 grid-cols-4 gap-2 overflow-y-auto rounded-lg border border-border/60 p-2 sm:grid-cols-6">
                        {scannedData.images.slice(0, 24).map((im, idx) => (
                          <a
                            key={idx}
                            href={im.src}
                            target="_blank"
                            rel="noreferrer"
                            className="group relative overflow-hidden rounded border border-border/50 bg-muted/30"
                            title={im.alt || im.src}
                          >
                            <img src={im.src} alt={im.alt} className="h-14 w-full object-cover" loading="lazy" />
                          </a>
                        ))}
                      </div>
                    )}

                    <pre className="min-h-0 flex-1 overflow-auto rounded-lg border border-border/60 bg-card/40 p-3 font-mono text-[11px]">
                      {JSON.stringify(selectedExtractedObject, null, 2)}
                    </pre>
                  </>
                ) : (
                  <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center text-muted-foreground">
                    <Database className="size-7 opacity-30" />
                    <p>Click <strong>Scan Page Now</strong> to detect all tables, images, links, lists, and text blocks on any page and export them in JSON, CSV, TSV, Markdown, or SQL.</p>
                  </div>
                )}
              </div>
            )}

            {rightTab === "playwright" && (
              <div className="flex min-h-0 flex-1 flex-col p-3 gap-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 font-semibold">
                    <FileCode2 className="size-3.5 text-primary" /> Portable Playwright TypeScript (`.spec.ts`)
                  </span>
                  <div className="flex gap-1">
                    <CopyButton value={playwrightCode} size="sm" variant="ghost" />
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-6 px-2 text-[11px]"
                      onClick={() => {
                        const blob = new Blob([playwrightCode], { type: "text/plain;charset=utf-8" });
                        const a = document.createElement("a");
                        a.href = URL.createObjectURL(blob);
                        a.download = `${flow.name.toLowerCase().replace(/\s+/g, "-")}.spec.ts`;
                        a.click();
                      }}
                    >
                      <Download className="size-3" /> .spec.ts
                    </Button>
                  </div>
                </div>
                <pre className="min-h-0 flex-1 overflow-auto rounded-lg border border-border/60 bg-card/40 p-3 font-mono text-[12px]">
                  {playwrightCode}
                </pre>
              </div>
            )}
          </section>
        </div>
      </div>
  );

  return (
    <ToolShell
      toolId="browser-automation"
      title="Browser Automation Studio"
      description="Visual 1-2-3 workflow studio: pick a browser tab, record or build steps, run & inspect JSON/table responses, and schedule background collectors."
      requiresNative
      fullBleed
      actions={
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setLeftOpen((v) => !v)}
            title={leftOpen ? "Hide Flow Library sidebar" : "Show Flow Library sidebar"}
          >
            {leftOpen ? <PanelLeftClose className="size-4" /> : <PanelLeftOpen className="size-4" />}
          </Button>

          {recorder.active ? (
            <>
              <Button size="sm" variant={recorder.extractMode ? "default" : "outline"} onClick={() => void toggleExtractMode()}>
                <Crosshair className="size-3.5" /> {recorder.extractMode ? "Pick Data ON" : "Pick Data"}
              </Button>
              <Button size="sm" variant="destructive" onClick={() => void stopRecorder()}>
                <Square className="size-3.5" /> Stop
              </Button>
            </>
          ) : (
            <Button size="sm" variant="outline" onClick={() => void startRecorder()} disabled={!isTauri() || running}>
              <Circle className="size-3 fill-rose-500 text-rose-500" />
              {selectedTabWs ? "Record Selected Tab" : "Record Flow"}
            </Button>
          )}

          <Button
            size="sm"
            variant="outline"
            onClick={() => setFlow((f) => ({ ...f, headless: !f.headless }))}
            title="Switch between silent background Headless mode and Visible browser window"
          >
            {flow.headless ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5 text-emerald-400" />}
            {flow.headless ? "Headless" : "Visible"}
          </Button>

          <Button size="sm" variant="outline" onClick={() => void saveFlow()} disabled={!isTauri()}>
            <Save className="size-3.5" /> Save
          </Button>

          <Button size="sm" onClick={() => void runFlowNow()} disabled={!isTauri() || running}>
            <Play className="size-3.5" /> {running ? "Running…" : "Run Flow"}
          </Button>

          <Button
            size="sm"
            variant={splitBrowserOpen ? "default" : "outline"}
            onClick={() => setSplitBrowserOpen((v) => !v)}
            title="Toggle split-screen in-app WebBrowser"
          >
            {splitBrowserOpen ? <PanelRightClose className="size-3.5" /> : <PanelRightOpen className="size-3.5" />}
            WebBrowser
          </Button>

          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setAiDrawerPromptDraft(
                activeRun
                  ? `Review this browser automation output for "${flow.name}" (${activeRun.status}):\n\n${extractedJsonStr.slice(0, 4500)}`
                  : `Suggest resilient selectors or improvements for "${flow.name}" (${flow.startUrl}):\n\n${JSON.stringify(flow.steps, null, 2)}`,
              );
              setContextualAiOpen(true);
            }}
          >
            <Sparkles className="size-3.5 text-fuchsia-400" /> AI Assist
          </Button>
        </div>
      }
    >
      {splitBrowserOpen ? (
        <ResizableSplitPane
          initialLeftPct={58}
          minPct={30}
          maxPct={78}
          left={studioBody}
          right={
            <CustomBrowser
              initialUrl={flow.startUrl || "https://example.com/"}
              embedded
              onClose={() => setSplitBrowserOpen(false)}
            />
          }
        />
      ) : (
        studioBody
      )}
    </ToolShell>
  );
}
