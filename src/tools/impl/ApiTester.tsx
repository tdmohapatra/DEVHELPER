import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Send,
  Save,
  X,
  Plus,
  FolderPlus,
  Ban,
  AlertTriangle,
  ChevronRight,
  ChevronDown,
  Terminal,
  Upload,
  Download,
  Check,
  PlayCircle,
  PanelLeftClose,
  PanelLeftOpen,
  Trash2,
  Pencil,
  Files,
  FolderKanban,
  History,
  PlugZap,
  GitCompareArrows,
  Pin,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { CopyButton } from "@/components/CopyButton";
import { AddToDebug } from "@/components/AddToDebug";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { KeyValueEditor } from "@/components/KeyValueEditor";
import { ToolShell } from "@/components/ToolShell";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { useApiStore, type HistoryEntry } from "@/stores/useApiStore";
import { useAppStore } from "@/stores/useAppStore";
import { usePlatformStore } from "@/stores/usePlatformStore";
import { parseImportedApiSpec } from "@/tools/lib/apiImports";
import { diffJson } from "@/tools/lib/json";
import {
  HTTP_METHODS,
  emptyRequest,
  type ApiRequest,
  type ApiResponse,
  type AuthType,
  type BodyType,
  type HttpMethod,
} from "@/tools/lib/apiTypes";
import { resolveRequest, type ResolvedRequest } from "@/tools/lib/apiRequest";
import { ApiResponseBody } from "@/tools/impl/ApiResponseBody";
import { detectBodyKind, formatBody, headerValue } from "@/tools/lib/responseBody";
import { parseCurl, looksLikeCurl } from "@/tools/lib/curlImport";
import { importPostmanCollection, exportPostmanCollection } from "@/tools/lib/postmanCollection";
import { runAssertions, summarize, defaultAssertion, describeAssertion, type AssertionResult } from "@/tools/lib/apiAssert";
import { runCollection, runReportText, type RunResult } from "@/tools/lib/collectionRunner";
import {
  buildTokenRequest,
  parseTokenResponse,
  isTokenUsable,
  tokenCacheKey,
  authorizationHeader,
  describeToken,
  type TokenResponse,
} from "@/tools/lib/oauth2";
import { interpolate } from "@/tools/lib/interpolate";
import { DYNAMIC_VARS } from "@/tools/lib/dynamicVars";
import {
  API_SAMPLES,
  SAMPLE_CATEGORIES,
  requestFromSample,
  sampleById as apiSampleById,
  type ApiSample,
} from "@/tools/lib/apiSamples";
import { log } from "@/lib/logBus";
import type { Assertion, AssertionKind, AssertionOp } from "@/tools/lib/apiTypes";
import { executeRequest, corsLimited } from "@/lib/http";
import { generateCode, CODE_TARGETS, type CodeTarget } from "@/tools/lib/apiCodegen";

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(performance.now()));

const METHOD_COLOR: Record<string, string> = {
  GET: "text-success",
  POST: "text-warning",
  PUT: "text-primary",
  PATCH: "text-primary",
  DELETE: "text-destructive",
  HEAD: "text-muted-foreground",
  OPTIONS: "text-muted-foreground",
};

type Tab = "params" | "headers" | "auth" | "body" | "tests" | "settings" | "code";

/** Variables still unresolved after interpolation, e.g. `{{token}}` with no env value. */
function unresolvedVars(resolved: ResolvedRequest | null): string[] {
  if (!resolved) return [];
  const text = [resolved.url, JSON.stringify(resolved.headers), resolved.body ?? ""].join(" ");
  return [...new Set([...text.matchAll(/\{\{\s*([\w.-]+)\s*\}\}/g)].map((m) => m[1]))];
}

export function ApiTester() {
  const store = useApiStore();
  const [req, setReq] = useState<ApiRequest>(() => emptyRequest(uid()));
  const [tab, setTab] = useState<Tab>("params");
  const [response, setResponse] = useState<ApiResponse | null>(null);
  const [pinnedResponse, setPinnedResponse] = useState<{ label: string; response: ApiResponse } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [respTab, setRespTab] = useState<"body" | "headers" | "compare">("body");
  const [codeTarget, setCodeTarget] = useState<CodeTarget>("curl");
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState("");
  const [tokenNote, setTokenNote] = useState<string | undefined>();
  const [fetchingToken, setFetchingToken] = useState(false);
  const [runResult, setRunResult] = useState<RunResult | null>(null);
  const [running, setRunning] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const openTool = useAppStore((s) => s.openTool);
  const abortRef = useRef<AbortController | null>(null);
  const collectionFileRef = useRef<HTMLInputElement>(null);
  /** Session-only OAuth tokens, keyed by client + scope. */
  const tokenCache = useRef<Record<string, TokenResponse>>({});
  const cancelRun = useRef(false);

  const activeEnv = store.activeEnv();
  const vars = store.activeVars();
  const patch = (p: Partial<ApiRequest>) => setReq((r) => ({ ...r, ...p }));

  useEffect(() => {
    void store.hydrateEnvSecrets();
    const handoff = usePlatformStore.getState().consumeHandoff("api-request");
    if (handoff && handoff.kind === "api-request") {
      const m = HTTP_METHODS.includes(handoff.method as HttpMethod) ? (handoff.method as HttpMethod) : "GET";
      setReq({
        ...emptyRequest(uid()),
        name: handoff.name || `${m} ${handoff.url}`,
        method: m,
        url: handoff.url,
        headers: Object.entries(handoff.headers ?? {}).map(([key, value]) => ({
          id: uid(),
          key,
          value,
          enabled: true,
        })),
        bodyType: handoff.body ? "json" : "none",
        body: handoff.body ?? "",
      });
      toast.info(`Loaded replayed request: ${m} ${handoff.url}`);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const resolved = useMemo(() => {
    try {
      return resolveRequest(req, vars);
    } catch {
      return null;
    }
  }, [req, vars]);

  /**
   * Obtain a bearer token for an OAuth 2.0 request, reusing a cached one while it lasts.
   * Tokens live in a ref: session-only, and never written to the persisted store.
   */
  const ensureToken = useCallback(
    async (request: ApiRequest): Promise<string | null> => {
      if (request.auth.type !== "oauth2") return null;
      const key = tokenCacheKey(request.auth);
      const cached = tokenCache.current[key];
      if (isTokenUsable(cached)) return authorizationHeader(cached!);

      const tokenReq = buildTokenRequest({
        ...request.auth,
        tokenUrl: interpolate(request.auth.tokenUrl ?? "", vars),
        clientId: interpolate(request.auth.clientId ?? "", vars),
        clientSecret: interpolate(request.auth.clientSecret ?? "", vars),
      });
      const res = await executeRequest(tokenReq);
      const token = parseTokenResponse(res.status, res.body);
      tokenCache.current[key] = token;
      setTokenNote(describeToken(token));
      log.success("api:oauth", describeToken(token));
      return authorizationHeader(token);
    },
    [vars],
  );

  const fetchToken = async () => {
    setFetchingToken(true);
    try {
      await ensureToken({ ...req, auth: { ...req.auth } });
      toast.success("Token acquired");
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setTokenNote(msg);
      toast.error(msg);
    } finally {
      setFetchingToken(false);
    }
  };

  const send = async () => {
    if (!req.url.trim()) return toast.error("Enter a URL");
    if (!resolved) return toast.error("Could not resolve request");
    setLoading(true);
    setError("");
    setResponse(null);
    abortRef.current = new AbortController();
    try {
      const bearer = await ensureToken(req);
      const outgoing = bearer ? { ...resolved, headers: { ...resolved.headers, Authorization: bearer } } : resolved;
      const res = await executeRequest(outgoing, abortRef.current.signal, req.settings);
      setResponse(res);
      setRespTab("body");
      store.pushHistory({
        method: req.method,
        url: resolved.url,
        status: res.status,
        timeMs: res.timeMs,
        request: structuredClone(req),
        response: { ...res, body: res.body.slice(0, 65536) },
      });
    } catch (e) {
      const msg = (e as Error).name === "AbortError" ? "Request cancelled" : (e as Error).message;
      setError(msg);
    } finally {
      setLoading(false);
      abortRef.current = null;
    }
  };

  const cancel = () => abortRef.current?.abort();

  /** Assertions are re-evaluated live, so editing a check does not need another send. */
  const assertionResults: AssertionResult[] = useMemo(
    () => (response ? runAssertions(req.assertions, response) : []),
    [response, req.assertions],
  );
  const assertionSummary = summarize(assertionResults);
  const missingVars = useMemo(() => unresolvedVars(resolved), [resolved]);

  /** Load a sample and send it immediately — one click to a real response. */
  const runSample = async (sample: ApiSample) => {
    const loaded = requestFromSample(sample, req.id);
    setReq(loaded);
    setResponse(null);
    setError("");
    setTab(loaded.assertions?.length ? "tests" : "params");
    toast.success(sample.description);

    setLoading(true);
    abortRef.current = new AbortController();
    try {
      const resolvedSample = resolveRequest(loaded, vars);
      const res = await executeRequest(resolvedSample, abortRef.current.signal, loaded.settings);
      setResponse(res);
      setRespTab("body");
      store.pushHistory({
        method: loaded.method,
        url: resolvedSample.url,
        status: res.status,
        timeMs: res.timeMs,
        request: structuredClone(loaded),
        response: { ...res, body: res.body.slice(0, 65536) },
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
      abortRef.current = null;
    }
  };

  const importCurl = () => {
    try {
      const imported = parseCurl(importText);
      // Keep the current id so an open request is replaced rather than orphaned.
      setReq({ ...imported, id: req.id });
      setResponse(null);
      setError("");
      setImportOpen(false);
      setImportText("");
      toast.success(`Imported ${imported.method} ${imported.url}`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const importCollection = (text: string) => {
    try {
      const trimmed = text.trim();
      const parsedJson = trimmed.startsWith("{") ? (JSON.parse(trimmed) as Record<string, unknown>) : null;
      if (parsedJson && !parsedJson.log && Array.isArray(parsedJson.item)) {
        const collection = importPostmanCollection(text);
        const collectionId = store.addCollection(collection.name || "Imported Collection");
        let count = 0;
        for (const folder of collection.folders) {
          const folderId = folder.name ? store.addFolder(folder.name, collectionId) : null;
          for (const r of folder.requests) {
            store.saveRequest(r);
            if (folderId) {
              store.assignRequestToFolder(r.id, folderId);
            } else {
              store.assignRequestToCollection(r.id, collectionId);
            }
            count++;
          }
        }
        if (collection.variables.length > 0) {
          const envId = store.addEnvironment(`${collection.name} vars`, false);
          store.updateEnvironment({ id: envId, name: `${collection.name} vars`, isProduction: false, variables: collection.variables });
        }
        toast.success(`Imported ${count} request${count === 1 ? "" : "s"} into "${collection.name}"`);
        if (collection.skipped.length > 0) {
          toast.error(`Not imported: ${collection.skipped.slice(0, 3).join(", ")}`);
        }
        return;
      }

      const imported = parseImportedApiSpec(text);
      if (imported.requests.length === 0) {
        return toast.error("No Postman, HAR, or .http requests detected in this file.");
      }
      const collectionId = store.addCollection(`Imported (${imported.format})`);
      for (const item of imported.requests) {
        const method = HTTP_METHODS.includes(item.method as HttpMethod) ? (item.method as HttpMethod) : "GET";
        const newReq: ApiRequest = {
          ...emptyRequest(uid()),
          name: item.name,
          method,
          url: item.url,
          headers: Object.entries(item.headers).map(([key, value]) => ({ id: uid(), key, value, enabled: true })),
          bodyType: item.body ? "json" : "none",
          body: item.body,
        };
        store.saveRequest(newReq);
        store.assignRequestToCollection(newReq.id, collectionId);
      }
      toast.success(`Imported ${imported.requests.length} ${imported.format} request(s)`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  /**
   * Run every saved request in order, evaluating each one's checks — a smoke test for the
   * whole collection rather than one request at a time.
   */
  const runAll = async () => {
    const requests = Object.values(store.requests);
    if (requests.length === 0) return toast.error("Save some requests first");
    setRunning(true);
    setRunResult(null);
    cancelRun.current = false;
    try {
      const result = await runCollection(
        requests,
        async (r) => {
          const bearer = await ensureToken(r);
          const resolvedItem = resolveRequest(r, vars);
          const outgoing = bearer
            ? { ...resolvedItem, headers: { ...resolvedItem.headers, Authorization: bearer } }
            : resolvedItem;
          return executeRequest(outgoing, undefined, r.settings);
        },
        { delayMs: 0, stopOnFailure: false },
        {
          isCancelled: () => cancelRun.current,
          onResult: (item) =>
            setRunResult((cur) => ({
              items: [...(cur?.items ?? []), item],
              summary: cur?.summary ?? { total: 0, passed: 0, failed: 0, assertionsPassed: 0, assertionsFailed: 0, totalTimeMs: 0, stoppedEarly: false },
            })),
        },
      );
      setRunResult(result);
      log.info("api:runner", `Ran ${result.summary.total} requests — ${result.summary.passed} passed`);
      toast.success(`${result.summary.passed}/${result.summary.total} requests passed`);
    } finally {
      setRunning(false);
    }
  };

  const exportCollection = () => {
    const all = Object.values(store.requests);
    if (all.length === 0) return toast.error("No saved requests to export");
    const groups: { name: string; requests: ApiRequest[] }[] = [];
    const seenIds = new Set<string>();

    for (const c of store.collections) {
      const colReqs = c.requestIds.map((id) => store.requests[id]).filter(Boolean);
      if (colReqs.length > 0) {
        groups.push({ name: c.name, requests: colReqs });
        colReqs.forEach((r) => seenIds.add(r.id));
      }
      const colFolders = store.folders.filter((f) => f.collectionId === c.id || c.folderIds.includes(f.id));
      for (const f of colFolders) {
        const fReqs = f.requestIds.map((id) => store.requests[id]).filter(Boolean);
        if (fReqs.length > 0) {
          groups.push({ name: `${c.name} / ${f.name}`, requests: fReqs });
          fReqs.forEach((r) => seenIds.add(r.id));
        }
      }
    }

    for (const f of store.folders) {
      const fReqs = f.requestIds.filter((id) => !seenIds.has(id)).map((id) => store.requests[id]).filter(Boolean);
      if (fReqs.length > 0) {
        groups.push({ name: f.name, requests: fReqs });
        fReqs.forEach((r) => seenIds.add(r.id));
      }
    }

    const loose = all.filter((r) => !seenIds.has(r.id));
    if (loose.length > 0) groups.unshift({ name: "", requests: loose });

    const colName = store.collections.length === 1 ? store.collections[0].name : "DevHelper";
    const blob = new Blob([exportPostmanCollection(colName, groups)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "devhelper-collection.postman_collection.json";
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${all.length} request${all.length === 1 ? "" : "s"}`);
  };

  const targetUrl = resolved?.url ?? req.url;
  const capturedIds = () => extractIds(resolved?.headers ?? {}, response?.headers ?? {});

  const responseEvent = () => {
    const ids = capturedIds();
    return {
      source: "api" as const,
      status: response!.ok ? ("ok" as const) : ("error" as const),
      title: `${req.method} ${targetUrl} → ${response!.status} ${response!.statusText}`.trim(),
      durationMs: response!.timeMs,
      correlationId: ids.correlationId,
      traceId: ids.traceId,
      payload: JSON.stringify({ method: req.method, url: targetUrl, status: response!.status, body: response!.body.slice(0, 2000) }),
      error: response!.ok ? undefined : response!.body.slice(0, 800),
    };
  };

  const errorEvent = () => ({
    source: "api" as const,
    status: "error" as const,
    title: `${req.method} ${targetUrl} → failed`,
    payload: JSON.stringify({ method: req.method, url: targetUrl }),
    error,
    ...extractIds(resolved?.headers ?? {}, {}),
  });

  const save = () => {
    const name = req.name?.trim() || req.url || "Untitled";
    const toSave = { ...req, name };
    setReq(toSave);
    store.saveRequest(toSave);
    toast.success(`Saved "${name}"`);
  };

  const loadRequest = (r: ApiRequest) => {
    setReq({ ...r });
    setResponse(null);
    setError("");
  };

  const newRequest = () => loadRequest(emptyRequest(uid()));

  /** Formatted body, for the Copy button in the response header. */
  const prettyBody = useMemo(() => {
    if (!response) return "";
    const ct = headerValue(response.headers, "content-type");
    return formatBody(detectBodyKind(ct, response.body), response.body).text || response.body;
  }, [response]);

  return (
    <ToolShell
      toolId="api-tester"
      title="API Tester"
      description="Send HTTP requests, manage collections & environments, run assertions, and generate code."
      fullBleed
    >
      <div className="flex h-full">
      {sidebarOpen && (
        <CollectionsPanel
          currentId={req.id}
          onCollapse={() => setSidebarOpen(false)}
          onNew={newRequest}
          onLoad={loadRequest}
          onLoadHistory={(h) => {
            if (h.request) {
              setReq({ ...structuredClone(h.request) });
              setResponse(h.response ? { ...h.response } : null);
              setRespTab("body");
            } else {
              setReq({ ...emptyRequest(uid()), method: h.method as HttpMethod, url: h.url, name: h.url });
              setResponse(null);
            }
            setError("");
          }}
        />
      )}

      <div
        className="flex min-w-0 flex-1 flex-col"
        onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !loading) { e.preventDefault(); send(); } }}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2.5">
          {!sidebarOpen && (
            <Button size="icon" variant="ghost" className="size-8" title="Show collections" onClick={() => setSidebarOpen(true)}>
              <PanelLeftOpen className="size-4" />
            </Button>
          )}
          <Input
            className="h-8 w-44 font-medium"
            value={req.name}
            onChange={(e) => patch({ name: e.target.value })}
            placeholder="Request name"
          />
          <Button size="sm" variant="outline" onClick={() => setImportOpen((v) => !v)} title="Paste a cURL command">
            <Terminal /> Import cURL
          </Button>
          <input
            ref={collectionFileRef}
            type="file"
            accept=".json,.har,.http,.rest,.txt,application/json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const reader = new FileReader();
              reader.onload = () => importCollection(String(reader.result));
              reader.readAsText(file);
              e.target.value = "";
            }}
          />
          <Button size="sm" variant="outline" onClick={() => collectionFileRef.current?.click()} title="Import Postman v2.1, HAR, or .http/.rest file">
            <Upload /> Import
          </Button>
          <Button size="sm" variant="ghost" onClick={exportCollection} title="Export saved requests as a Postman collection">
            <Download /> Export
          </Button>
          <Button size="sm" variant="ghost" onClick={() => openTool("websocket-tester")} title="Switch to WebSocket Tester">
            <PlugZap className="size-3.5" /> WS
          </Button>
          {running ? (
            <Button size="sm" variant="destructive" onClick={() => { cancelRun.current = true; }}>
              <Ban /> Stop run
            </Button>
          ) : (
            <Button size="sm" variant="outline" onClick={runAll} title="Run every saved request and evaluate its checks">
              <PlayCircle /> Run all
            </Button>
          )}
          {/* Verified public endpoints, so the tester works before you own an API. */}
          <select
            className="h-8 max-w-56 rounded-md border border-input bg-transparent px-2 text-xs"
            value=""
            onChange={(e) => {
              const sample = apiSampleById(e.target.value);
              if (sample) runSample(sample);
            }}
            title="Load and send a public sample request"
          >
            <option value="">Sample request…</option>
            {SAMPLE_CATEGORIES.map((category) => (
              <optgroup key={category} label={category}>
                {API_SAMPLES.filter((s) => s.category === category).map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </optgroup>
            ))}
          </select>
          <div className="ml-auto flex items-center gap-2">
            <EnvSelector />
            {activeEnv?.isProduction && (
              <Badge variant="destructive" className="gap-1"><AlertTriangle className="size-3" /> PRODUCTION</Badge>
            )}
          </div>
        </div>

        {importOpen && (
          <div className="mx-4 mt-3 flex flex-col gap-2 rounded-md border border-border bg-muted/20 p-3">
            <Textarea
              mono
              autoFocus
              className="min-h-24 text-[12px]"
              placeholder={`curl 'https://api.example.com/users' \\\n  -H 'Authorization: Bearer token' \\\n  -d '{"name":"Ada"}'`}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
            />
            {importText.trim() && !looksLikeCurl(importText) && (
              <p className="text-[11px] text-warning">
                This does not start with “curl”. Import still tries, but a copied command usually does.
              </p>
            )}
            <div className="flex items-center gap-2">
              <Button size="sm" disabled={!importText.trim()} onClick={importCurl}>Import</Button>
              <Button size="sm" variant="ghost" onClick={() => { setImportOpen(false); setImportText(""); }}>Cancel</Button>
              <span className="text-[11px] text-muted-foreground">
                Accepts anything curl accepts, including browser “Copy as cURL”.
              </span>
            </div>
          </div>
        )}

        {/* URL bar */}
        <div className="flex items-center gap-2 px-4 py-3">
          <select
            className={cn("h-9 rounded-md border border-input bg-transparent px-2 text-sm font-semibold", METHOD_COLOR[req.method])}
            value={req.method}
            onChange={(e) => patch({ method: e.target.value as HttpMethod })}
          >
            {HTTP_METHODS.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
          <Input
            className="flex-1 font-mono text-sm"
            placeholder="https://api.example.com/path  (use {{BASE_URL}} for env vars)"
            value={req.url}
            onChange={(e) => patch({ url: e.target.value })}
            onKeyDown={(e) => e.key === "Enter" && send()}
          />
          {loading ? (
            <Button variant="destructive" onClick={cancel}><Ban /> Cancel</Button>
          ) : (
            <Button onClick={send}><Send /> Send</Button>
          )}
          <Button variant="outline" onClick={save}><Save /> Save</Button>
        </div>

        {corsLimited() && (
          <div className="mx-4 mb-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-1.5 text-xs">
            Browser dev mode: requests are subject to CORS. The desktop app sends them natively (no CORS).
          </div>
        )}

        {/* Request tabs */}
        <div className="flex gap-1 border-b border-border px-4">
          {(["params", "headers", "auth", "body", "tests", "settings", "code"] as Tab[]).map((t) => (
            <TabButton key={t} active={tab === t} onClick={() => setTab(t)} label={tabLabel(t, req)} />
          ))}
          {missingVars.length > 0 && (
            <span
              className="ml-auto self-center text-[11px] text-warning"
              title={`No value in the active environment for: ${missingVars.join(", ")}`}
            >
              {missingVars.length} unresolved variable{missingVars.length === 1 ? "" : "s"}: {missingVars.slice(0, 3).join(", ")}
            </span>
          )}
        </div>

        <div className="max-h-64 overflow-auto p-4">
          {tab === "params" && <KeyValueEditor rows={req.query} onChange={(query) => patch({ query })} keyPlaceholder="param" />}
          {tab === "headers" && <KeyValueEditor rows={req.headers} onChange={(headers) => patch({ headers })} keyPlaceholder="Header" />}
          {tab === "auth" && (
            <AuthEditor req={req} patch={patch} token={tokenNote} onFetchToken={fetchToken} fetchingToken={fetchingToken} />
          )}
          {tab === "settings" && <SettingsEditor req={req} patch={patch} />}
          {tab === "body" && <BodyEditor req={req} patch={patch} />}
          {tab === "tests" && (
            <AssertionEditor
              assertions={req.assertions ?? []}
              results={assertionResults}
              onChange={(assertions) => patch({ assertions })}
            />
          )}
          {tab === "code" && (
            <div>
              <div className="mb-2 flex items-center gap-2">
                <select className="h-8 rounded-md border border-input bg-transparent px-2 text-sm" value={codeTarget} onChange={(e) => setCodeTarget(e.target.value as CodeTarget)}>
                  {CODE_TARGETS.map((t) => (<option key={t.value} value={t.value}>{t.label}</option>))}
                </select>
                <CopyButton value={resolved ? generateCode(codeTarget, resolved) : ""} />
              </div>
              <Textarea mono readOnly className="h-40 bg-muted/30" value={resolved ? generateCode(codeTarget, resolved) : ""} />
            </div>
          )}
        </div>

        {runResult && (
          <div className="mx-4 mb-2 rounded-md border border-border">
            <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-1.5 text-xs">
              <span className="font-medium">Collection run</span>
              <Badge variant={runResult.summary.failed === 0 && !running ? "success" : running ? "outline" : "destructive"}>
                {runResult.summary.passed ?? runResult.items.filter((i) => i.passed).length}/{runResult.items.length} passed
              </Badge>
              {running && <span className="text-muted-foreground">running…</span>}
              {runResult.summary.stoppedEarly && <Badge variant="warning">stopped early</Badge>}
              <div className="ml-auto flex items-center gap-1">
                <CopyButton value={runReportText(runResult)} label="Copy report" className="h-6 px-2 text-[10px]" />
                <Button size="sm" variant="ghost" className="h-6 px-2 text-[10px]" onClick={() => setRunResult(null)}>Close</Button>
              </div>
            </div>
            <div className="max-h-40 overflow-auto">
              {runResult.items.map((item, i) => (
                <button
                  key={`${item.request.id}-${item.iteration}-${i}`}
                  onClick={() => loadRequest(item.request)}
                  className="flex w-full items-center gap-2 border-b border-border/40 px-3 py-1 text-left text-[11px] last:border-0 hover:bg-muted/50"
                >
                  <span className={cn("w-10 shrink-0 font-medium", item.passed ? "text-success" : "text-destructive")}>
                    {item.passed ? "PASS" : "FAIL"}
                  </span>
                  <span className={cn("w-14 shrink-0 font-mono", METHOD_COLOR[item.request.method])}>{item.request.method}</span>
                  <span className="min-w-0 flex-1 truncate">{item.request.name}</span>
                  <span className="shrink-0 text-muted-foreground">
                    {item.error ? item.error : `${item.response?.status} · ${item.timeMs} ms`}
                  </span>
                  {item.assertions.length > 0 && (
                    <span className="shrink-0 text-muted-foreground">
                      {item.assertions.filter((a) => a.passed).length}/{item.assertions.length} checks
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Response */}
        <div className="min-h-0 flex-1 border-t border-border">
          {loading && <div className="p-6 text-sm text-muted-foreground">Sending request…</div>}
          {error && !loading && (
            <div className="m-4 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <div className="font-medium text-destructive">Request failed</div>
                <AddToDebug makeEvent={errorEvent} label="Add to Debug" variant="ghost" />
              </div>
              <div className="mt-1 text-muted-foreground">{error}</div>
            </div>
          )}
          {response && !loading && (
            <div className="flex h-full flex-col">
              <div className="flex items-center gap-3 px-4 py-2 text-sm">
                <Badge variant={response.ok ? "success" : "destructive"}>{response.status} {response.statusText}</Badge>
                <span className="text-muted-foreground">{response.timeMs} ms</span>
                <span className="text-muted-foreground">{formatBytes(response.sizeBytes)}</span>
                {assertionSummary.total > 0 && (
                  <button
                    onClick={() => setTab("tests")}
                    title="Open the Tests tab"
                    className={cn(
                      "rounded border px-1.5 py-0.5 text-[11px]",
                      assertionSummary.allPassed
                        ? "border-success/50 bg-success/10 text-success"
                        : "border-destructive/50 bg-destructive/10 text-destructive",
                    )}
                  >
                    Tests {assertionSummary.passed}/{assertionSummary.total} passed
                  </button>
                )}
                <div className="ml-auto flex items-center gap-1">
                  <TabButton active={respTab === "body"} onClick={() => setRespTab("body")} label="Body" />
                  <TabButton active={respTab === "headers"} onClick={() => setRespTab("headers")} label={`Headers (${Object.keys(response.headers).length})`} />
                  {pinnedResponse && (
                    <TabButton active={respTab === "compare"} onClick={() => setRespTab("compare")} label="Compare" />
                  )}
                  <Button
                    size="sm"
                    variant={pinnedResponse ? "secondary" : "ghost"}
                    className="h-7 px-2 text-xs"
                    title="Pin this response as baseline to compare with the next response"
                    onClick={() => {
                      setPinnedResponse({ label: `${req.method} ${targetUrl} (${response.status})`, response: { ...response } });
                      toast.success("Pinned baseline response for comparison");
                    }}
                  >
                    <Pin className="size-3" /> {pinnedResponse ? "Re-pin" : "Pin"}
                  </Button>
                  <CopyButton value={respTab === "body" ? prettyBody : JSON.stringify(response.headers, null, 2)} size="sm" variant="ghost" />
                  <AddToDebug makeEvent={responseEvent} label="Debug" variant="ghost" />
                </div>
              </div>
              <div className="min-h-0 flex-1 overflow-auto px-4 pb-4">
                {respTab === "body" ? (
                  <ApiResponseBody body={response.body} headers={response.headers} />
                ) : respTab === "headers" ? (
                  <table className="w-full text-sm">
                    <tbody className="divide-y divide-border font-mono text-[13px]">
                      {Object.entries(response.headers).map(([k, v]) => (
                        <tr key={k}><td className="py-1 pr-4 text-muted-foreground">{k}</td><td className="py-1 break-all">{v}</td></tr>
                      ))}
                    </tbody>
                  </table>
                ) : pinnedResponse ? (
                  <ResponseCompareView baseline={pinnedResponse} current={response} onClear={() => { setPinnedResponse(null); setRespTab("body"); }} />
                ) : null}
              </div>
            </div>
          )}
          {!response && !loading && !error && (
            <div className="p-6 text-sm text-muted-foreground">Send a request to see the response here.</div>
          )}
        </div>
      </div>
    </div>
    </ToolShell>
  );
}

function tabLabel(t: Tab, req: ApiRequest): string {
  const n = (arr: { key: string; enabled: boolean }[]) => arr.filter((r) => r.enabled && r.key).length;
  switch (t) {
    case "params": return `Params${n(req.query) ? ` (${n(req.query)})` : ""}`;
    case "headers": return `Headers${n(req.headers) ? ` (${n(req.headers)})` : ""}`;
    case "auth": return req.auth.type === "none" ? "Auth" : "Auth •";
    case "body": return req.bodyType === "none" ? "Body" : "Body •";
    case "tests": {
      const active = (req.assertions ?? []).filter((a) => a.enabled).length;
      return `Tests${active ? ` (${active})` : ""}`;
    }
    case "settings": return req.settings?.timeoutMs || req.settings?.followRedirects === false ? "Settings •" : "Settings";
    case "code": return "Code";
  }
}

function TabButton({ active, onClick, label }: { active: boolean; onClick: () => void; label: string }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "rounded-t-md px-3 py-1.5 text-sm transition-colors",
        active ? "border-b-2 border-primary text-foreground" : "text-muted-foreground hover:text-foreground",
      )}
    >
      {label}
    </button>
  );
}

function AuthEditor({
  req,
  patch,
  token,
  onFetchToken,
  fetchingToken,
}: {
  req: ApiRequest;
  patch: (p: Partial<ApiRequest>) => void;
  token?: string;
  onFetchToken?: () => void;
  fetchingToken?: boolean;
}) {
  const setAuth = (p: Partial<ApiRequest["auth"]>) => patch({ auth: { ...req.auth, ...p } });
  return (
    <div className="flex flex-col gap-3">
      <select className="h-8 w-48 rounded-md border border-input bg-transparent px-2 text-sm" value={req.auth.type} onChange={(e) => setAuth({ type: e.target.value as AuthType })}>
        <option value="none">No Auth</option>
        <option value="bearer">Bearer Token</option>
        <option value="basic">Basic Auth</option>
        <option value="apikey">API Key</option>
        <option value="oauth2">OAuth 2.0 (client credentials)</option>
      </select>
      {req.auth.type === "bearer" && (
        <Input className="max-w-xl font-mono text-xs" placeholder="Token (supports {{TOKEN}})" value={req.auth.token ?? ""} onChange={(e) => setAuth({ token: e.target.value })} />
      )}
      {req.auth.type === "basic" && (
        <div className="flex max-w-xl gap-2">
          <Input placeholder="Username" value={req.auth.username ?? ""} onChange={(e) => setAuth({ username: e.target.value })} />
          <Input placeholder="Password" value={req.auth.password ?? ""} onChange={(e) => setAuth({ password: e.target.value })} />
        </div>
      )}
      {req.auth.type === "apikey" && (
        <div className="flex max-w-2xl flex-col gap-2">
          <div className="flex gap-2">
            <Input placeholder="Key name, e.g. X-API-Key" value={req.auth.apiKeyName ?? ""} onChange={(e) => setAuth({ apiKeyName: e.target.value })} />
            <Input className="font-mono text-xs" placeholder="Value (supports {{API_KEY}})" value={req.auth.apiKeyValue ?? ""} onChange={(e) => setAuth({ apiKeyValue: e.target.value })} />
            <select
              className="h-9 w-32 rounded-md border border-input bg-transparent px-2 text-sm"
              value={req.auth.apiKeyIn ?? "header"}
              onChange={(e) => setAuth({ apiKeyIn: e.target.value as "header" | "query" })}
            >
              <option value="header">Header</option>
              <option value="query">Query</option>
            </select>
          </div>
        </div>
      )}
      {req.auth.type === "oauth2" && (
        <div className="flex max-w-2xl flex-col gap-2">
          <Input placeholder="Token URL — https://id.example.com/oauth2/token" value={req.auth.tokenUrl ?? ""} onChange={(e) => setAuth({ tokenUrl: e.target.value })} />
          <div className="flex gap-2">
            <Input placeholder="Client ID" value={req.auth.clientId ?? ""} onChange={(e) => setAuth({ clientId: e.target.value })} />
            <Input type="password" placeholder="Client secret" value={req.auth.clientSecret ?? ""} onChange={(e) => setAuth({ clientSecret: e.target.value })} />
          </div>
          <div className="flex gap-2">
            <Input placeholder="Scope (optional)" value={req.auth.scope ?? ""} onChange={(e) => setAuth({ scope: e.target.value })} />
            <select
              className="h-9 w-56 rounded-md border border-input bg-transparent px-2 text-sm"
              value={req.auth.clientAuth ?? "header"}
              onChange={(e) => setAuth({ clientAuth: e.target.value as "header" | "body" })}
            >
              <option value="header">Credentials in header</option>
              <option value="body">Credentials in body</option>
            </select>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={onFetchToken} disabled={fetchingToken}>
              {fetchingToken ? "Requesting…" : "Get token"}
            </Button>
            <span className={cn("text-[11px]", token ? "text-success" : "text-muted-foreground")}>
              {token ?? "No token yet — one is fetched automatically on send."}
            </span>
          </div>
          <p className="text-[11px] text-muted-foreground">
            The client credentials grant, for machine-to-machine APIs. The token is cached per client and scope,
            refreshed before it expires, and never written to disk.
          </p>
        </div>
      )}
    </div>
  );
}

/** Per-request transport settings, plus the dynamic-variable reference. */
function SettingsEditor({ req, patch }: { req: ApiRequest; patch: (p: Partial<ApiRequest>) => void }) {
  const set = (p: Partial<NonNullable<ApiRequest["settings"]>>) => patch({ settings: { ...req.settings, ...p } });
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2 text-sm">
          Timeout
          <Input
            type="number"
            className="h-8 w-28"
            placeholder="none"
            value={req.settings?.timeoutMs ?? ""}
            onChange={(e) => set({ timeoutMs: e.target.value === "" ? undefined : Number(e.target.value) })}
          />
          <span className="text-xs text-muted-foreground">ms</span>
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={req.settings?.followRedirects !== false}
            onChange={(e) => set({ followRedirects: e.target.checked })}
          />
          Follow redirects
        </label>
        <span className="text-[11px] text-muted-foreground">
          Turn redirects off to inspect the 3xx and its Location header instead of the destination.
        </span>
      </div>

      <div>
        <p className="mb-1 text-xs font-medium">Dynamic variables</p>
        <p className="mb-2 text-[11px] text-muted-foreground">
          Generated fresh on every send, anywhere in the URL, headers or body. Two occurrences produce two values.
        </p>
        <div className="grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2">
          {DYNAMIC_VARS.map((v) => (
            <div key={v.name} className="flex items-baseline gap-2 text-[11px]">
              <code className="mono shrink-0 rounded bg-muted px-1">{`{{${v.name}}}`}</code>
              <span className="text-muted-foreground">{v.description}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Declarative response checks — Postman's Tests tab without running user scripts. */
function AssertionEditor({
  assertions,
  results,
  onChange,
}: {
  assertions: Assertion[];
  results: AssertionResult[];
  onChange: (a: Assertion[]) => void;
}) {
  const patchAt = (id: string, p: Partial<Assertion>) =>
    onChange(assertions.map((a) => (a.id === id ? { ...a, ...p } : a)));
  const resultFor = (id: string) => results.find((r) => r.assertion.id === id);

  const KINDS: { value: AssertionKind; label: string; needsTarget: boolean }[] = [
    { value: "status", label: "Status code", needsTarget: false },
    { value: "jsonPath", label: "JSONPath", needsTarget: true },
    { value: "header", label: "Header", needsTarget: true },
    { value: "bodyContains", label: "Body", needsTarget: false },
    { value: "responseTime", label: "Response time", needsTarget: false },
  ];
  const OPS: AssertionOp[] = ["equals", "notEquals", "contains", "lessThan", "greaterThan", "exists"];

  return (
    <div className="flex flex-col gap-2">
      {assertions.length === 0 && (
        <p className="text-xs text-muted-foreground">
          No checks yet. A check runs against every response — status codes, JSONPath values, headers or timing.
        </p>
      )}

      {assertions.map((a) => {
        const kind = KINDS.find((k) => k.value === a.kind)!;
        const result = resultFor(a.id);
        return (
          <div key={a.id} className="flex flex-wrap items-center gap-2">
            <input type="checkbox" checked={a.enabled} onChange={(e) => patchAt(a.id, { enabled: e.target.checked })} title="Enabled" />
            <select
              className="h-8 w-36 rounded-md border border-input bg-transparent px-2 text-xs"
              value={a.kind}
              onChange={(e) => patchAt(a.id, { kind: e.target.value as AssertionKind })}
            >
              {KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
            </select>
            {kind.needsTarget && (
              <Input
                className="h-8 w-56 font-mono text-xs"
                placeholder={a.kind === "jsonPath" ? "$.data.items[0].id" : "Header name"}
                value={a.target ?? ""}
                onChange={(e) => patchAt(a.id, { target: e.target.value })}
              />
            )}
            <select
              className="h-8 w-28 rounded-md border border-input bg-transparent px-2 text-xs"
              value={a.op}
              onChange={(e) => patchAt(a.id, { op: e.target.value as AssertionOp })}
            >
              {OPS.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
            {a.op !== "exists" && (
              <Input
                className="h-8 w-40 font-mono text-xs"
                placeholder="expected"
                value={a.expected ?? ""}
                onChange={(e) => patchAt(a.id, { expected: e.target.value })}
              />
            )}

            {result && (
              <span className={cn("flex items-center gap-1 text-[11px]", result.passed ? "text-success" : "text-destructive")}>
                {result.passed ? <Check className="size-3" /> : <X className="size-3" />}
                got {result.actual}
                {result.detail && <span className="text-muted-foreground">({result.detail})</span>}
              </span>
            )}

            <button
              className="ml-auto text-muted-foreground hover:text-destructive"
              title="Remove this check"
              aria-label="Remove this check"
              onClick={() => onChange(assertions.filter((x) => x.id !== a.id))}
            >
              <X className="size-3.5" />
            </button>
          </div>
        );
      })}

      <div className="flex items-center gap-2">
        <Button size="sm" variant="outline" onClick={() => onChange([...assertions, defaultAssertion(uid())])}>
          <Plus /> Add check
        </Button>
        {results.length > 0 && (
          <span className="text-[11px] text-muted-foreground">
            {results.filter((r) => r.passed).length}/{results.length} passing — {results.map((r) => describeAssertion(r.assertion)).slice(0, 2).join("; ")}
          </span>
        )}
      </div>
    </div>
  );
}

function BodyEditor({ req, patch }: { req: ApiRequest; patch: (p: Partial<ApiRequest>) => void }) {
  const types: BodyType[] = ["none", "json", "graphql", "xml", "x-www-form-urlencoded", "raw"];

  if (req.bodyType === "graphql") {
    return (
      <div className="flex flex-col gap-2">
        <select className="h-8 w-56 rounded-md border border-input bg-transparent px-2 text-sm" value={req.bodyType} onChange={(e) => patch({ bodyType: e.target.value as BodyType })}>
          {types.map((t) => (<option key={t} value={t}>{t}</option>))}
        </select>
        <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
          <div className="flex flex-col gap-1">
            <span className="text-xs font-medium text-muted-foreground">Query</span>
            <Textarea mono className="h-36" value={req.body} onChange={(e) => patch({ body: e.target.value })} placeholder={"query Orders($id: ID!) {\n  order(id: $id) { id total }\n}"} />
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-xs font-medium text-muted-foreground">Variables (JSON)</span>
            <Textarea mono className="h-36" value={req.graphqlVariables ?? ""} onChange={(e) => patch({ graphqlVariables: e.target.value })} placeholder={'{ "id": "42" }'} />
          </div>
        </div>
        <p className="text-[11px] text-muted-foreground">
          Sent as JSON — <span className="mono">{'{ "query": …, "variables": … }'}</span> — with a POST to the GraphQL endpoint.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <select className="h-8 w-56 rounded-md border border-input bg-transparent px-2 text-sm" value={req.bodyType} onChange={(e) => patch({ bodyType: e.target.value as BodyType })}>
        {types.map((t) => (<option key={t} value={t}>{t}</option>))}
      </select>
      {req.bodyType !== "none" && (
        <Textarea mono className="h-40" value={req.body} onChange={(e) => patch({ body: e.target.value })} placeholder="Request body (supports {{VAR}})" />
      )}
    </div>
  );
}

function EnvSelector() {
  const { environments, activeEnvId, setActiveEnv } = useApiStore();
  return (
    <select
      className="h-8 rounded-md border border-input bg-transparent px-2 text-sm"
      value={activeEnvId ?? ""}
      onChange={(e) => setActiveEnv(e.target.value || null)}
    >
      <option value="">No environment</option>
      {environments.map((e) => (<option key={e.id} value={e.id}>{e.name}</option>))}
    </select>
  );
}

function CollectionsPanel({
  currentId,
  onCollapse,
  onNew,
  onLoad,
  onLoadHistory,
}: {
  currentId: string;
  onCollapse: () => void;
  onNew: () => void;
  onLoad: (r: ApiRequest) => void;
  onLoadHistory: (h: HistoryEntry) => void;
}) {
  const {
    collections,
    requests,
    folders,
    history,
    addCollection,
    renameCollection,
    deleteCollection,
    addFolder,
    renameFolder,
    deleteFolder,
    duplicateRequest,
    deleteRequest,
    assignRequestToFolder,
    assignRequestToCollection,
    clearHistory,
  } = useApiStore();

  const [sideTab, setSideTab] = useState<"collections" | "history">("collections");
  const [openCol, setOpenCol] = useState<Record<string, boolean>>({});
  const [openFolders, setOpenFolders] = useState<Record<string, boolean>>({});
  const [renaming, setRenaming] = useState<{ kind: "col" | "folder"; id: string; text: string } | null>(null);
  const [confirmDel, setConfirmDel] = useState<{ kind: "col" | "folder"; id: string; name: string; count: number } | null>(null);

  const all = Object.values(requests);
  const folderedIds = new Set(folders.flatMap((f) => f.requestIds));
  const collectedIds = new Set(collections.flatMap((c) => c.requestIds));
  const rootFolders = folders.filter((f) => !f.collectionId || !collections.some((c) => c.id === f.collectionId));
  const unfiled = all.filter((r) => !folderedIds.has(r.id) && !collectedIds.has(r.id));

  const moveOptions = [
    { value: "none", label: "Unfiled" },
    ...collections.map((c) => ({ value: `col:${c.id}`, label: `Collection: ${c.name}` })),
    ...folders.map((f) => ({ value: `folder:${f.id}`, label: `Folder: ${f.name}` })),
  ];

  const currentLocationOf = (reqId: string): string => {
    const f = folders.find((x) => x.requestIds.includes(reqId));
    if (f) return `folder:${f.id}`;
    const c = collections.find((x) => x.requestIds.includes(reqId));
    if (c) return `col:${c.id}`;
    return "none";
  };

  const moveRequest = (reqId: string, target: string) => {
    if (target.startsWith("folder:")) {
      assignRequestToFolder(reqId, target.slice("folder:".length));
    } else if (target.startsWith("col:")) {
      assignRequestToCollection(reqId, target.slice("col:".length));
    } else {
      assignRequestToFolder(reqId, null);
      assignRequestToCollection(reqId, null);
    }
    toast.success("Moved request");
  };

  const countCollectionRequests = (colId: string): number => {
    const col = collections.find((c) => c.id === colId);
    if (!col) return 0;
    const fSet = new Set(col.folderIds);
    const ids = new Set(col.requestIds);
    for (const f of folders) {
      if (fSet.has(f.id) || f.collectionId === colId) {
        for (const r of f.requestIds) ids.add(r);
      }
    }
    return ids.size;
  };

  return (
    <aside className="flex w-72 shrink-0 flex-col border-r border-border bg-card/30">
      <div className="flex items-center gap-1 border-b border-border p-2">
        <div className="flex rounded-md border border-border p-0.5 text-[11px]">
          <button
            onClick={() => setSideTab("collections")}
            className={cn("flex items-center gap-1 rounded px-2 py-0.5", sideTab === "collections" ? "bg-primary/15 text-primary font-medium" : "text-muted-foreground")}
          >
            <FolderKanban className="size-3" /> Collections
          </button>
          <button
            onClick={() => setSideTab("history")}
            className={cn("flex items-center gap-1 rounded px-2 py-0.5", sideTab === "history" ? "bg-primary/15 text-primary font-medium" : "text-muted-foreground")}
          >
            <History className="size-3" /> History ({history.length})
          </button>
        </div>
        <Button variant="ghost" size="icon" className="ml-auto h-7 w-7" title="Collapse sidebar" onClick={onCollapse}>
          <PanelLeftClose className="size-3.5" />
        </Button>
      </div>

      {sideTab === "collections" ? (
        <>
          <div className="flex items-center gap-1 border-b border-border px-2 py-1.5">
            <Button variant="outline" size="sm" className="h-7 px-2 text-[11px]" onClick={() => { const id = addCollection("New Collection"); setOpenCol((o) => ({ ...o, [id]: true })); }}>
              <Plus className="size-3" /> Collection
            </Button>
            <Button variant="ghost" size="sm" className="h-7 px-2 text-[11px]" onClick={() => addFolder("New Folder")} title="New folder">
              <FolderPlus className="size-3.5" /> Folder
            </Button>
            <Button variant="ghost" size="icon" className="ml-auto h-7 w-7" title="New request" onClick={onNew}>
              <Plus className="size-4" />
            </Button>
          </div>

          <div className="flex-1 overflow-auto p-1.5 space-y-1">
            {collections.map((c) => {
              const isOpen = openCol[c.id] !== false;
              const colFolders = folders.filter((f) => f.collectionId === c.id || c.folderIds.includes(f.id));
              return (
                <div key={c.id} className="rounded-md border border-border/60 bg-background/40 p-1">
                  <div className="group flex items-center gap-1 px-1 py-1 text-xs font-semibold">
                    <button onClick={() => setOpenCol((o) => ({ ...o, [c.id]: !isOpen }))} className="text-muted-foreground">
                      {isOpen ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
                    </button>
                    {renaming?.kind === "col" && renaming.id === c.id ? (
                      <form
                        className="flex flex-1 items-center gap-1"
                        onSubmit={(e) => {
                          e.preventDefault();
                          renameCollection(c.id, renaming.text);
                          setRenaming(null);
                        }}
                      >
                        <input
                          autoFocus
                          value={renaming.text}
                          onChange={(e) => setRenaming({ ...renaming, text: e.target.value })}
                          className="h-5 min-w-0 flex-1 rounded border border-input bg-background px-1 text-xs font-normal"
                        />
                        <button type="submit" className="text-success"><Check className="size-3" /></button>
                        <button type="button" onClick={() => setRenaming(null)}><X className="size-3" /></button>
                      </form>
                    ) : (
                      <>
                        <span className="min-w-0 flex-1 truncate">{c.name}</span>
                        <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100">
                          <button title="Add folder to collection" onClick={() => addFolder("New Folder", c.id)} className="rounded p-0.5 hover:bg-secondary">
                            <FolderPlus className="size-3" />
                          </button>
                          <button title="Rename collection" onClick={() => setRenaming({ kind: "col", id: c.id, text: c.name })} className="rounded p-0.5 hover:bg-secondary">
                            <Pencil className="size-3" />
                          </button>
                          <button title="Delete collection" onClick={() => setConfirmDel({ kind: "col", id: c.id, name: c.name, count: countCollectionRequests(c.id) })} className="rounded p-0.5 hover:bg-secondary hover:text-destructive">
                            <Trash2 className="size-3" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                  {isOpen && (
                    <div className="pl-2 space-y-0.5">
                      {colFolders.map((f) => (
                        <FolderNode
                          key={f.id}
                          folder={f}
                          requests={requests}
                          currentId={currentId}
                          open={openFolders[f.id] !== false}
                          onToggle={() => setOpenFolders((o) => ({ ...o, [f.id]: openFolders[f.id] === false }))}
                          renaming={renaming}
                          setRenaming={setRenaming}
                          onRename={(name) => renameFolder(f.id, name)}
                          onDelete={() => setConfirmDel({ kind: "folder", id: f.id, name: f.name, count: f.requestIds.length })}
                          onLoad={onLoad}
                          onDuplicate={(id) => { duplicateRequest(id); toast.success("Duplicated request"); }}
                          onDeleteRequest={deleteRequest}
                          moveOptions={moveOptions}
                          currentLocationOf={currentLocationOf}
                          onMove={moveRequest}
                        />
                      ))}
                      {c.requestIds.map((rid) => requests[rid] && (
                        <RequestRow
                          key={rid}
                          r={requests[rid]}
                          active={rid === currentId}
                          onLoad={onLoad}
                          onDuplicate={(id) => { duplicateRequest(id); toast.success("Duplicated request"); }}
                          onDelete={deleteRequest}
                          moveOptions={moveOptions}
                          locationValue={currentLocationOf(rid)}
                          onMove={(target) => moveRequest(rid, target)}
                        />
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            {rootFolders.map((f) => (
              <FolderNode
                key={f.id}
                folder={f}
                requests={requests}
                currentId={currentId}
                open={openFolders[f.id] !== false}
                onToggle={() => setOpenFolders((o) => ({ ...o, [f.id]: openFolders[f.id] === false }))}
                renaming={renaming}
                setRenaming={setRenaming}
                onRename={(name) => renameFolder(f.id, name)}
                onDelete={() => setConfirmDel({ kind: "folder", id: f.id, name: f.name, count: f.requestIds.length })}
                onLoad={onLoad}
                onDuplicate={(id) => { duplicateRequest(id); toast.success("Duplicated request"); }}
                onDeleteRequest={deleteRequest}
                moveOptions={moveOptions}
                currentLocationOf={currentLocationOf}
                onMove={moveRequest}
              />
            ))}

            {unfiled.map((r) => (
              <RequestRow
                key={r.id}
                r={r}
                active={r.id === currentId}
                onLoad={onLoad}
                onDuplicate={(id) => { duplicateRequest(id); toast.success("Duplicated request"); }}
                onDelete={deleteRequest}
                moveOptions={moveOptions}
                locationValue={currentLocationOf(r.id)}
                onMove={(target) => moveRequest(r.id, target)}
              />
            ))}

            {all.length === 0 && collections.length === 0 && folders.length === 0 && (
              <p className="p-2 text-xs text-muted-foreground">No saved requests yet. Build one and press Save, or create a Collection.</p>
            )}
          </div>
        </>
      ) : (
        <div className="flex flex-1 flex-col min-h-0">
          {history.length > 0 && (
            <div className="flex justify-end border-b border-border px-2 py-1">
              <Button size="sm" variant="ghost" className="h-6 px-2 text-[11px] text-muted-foreground" onClick={clearHistory}>
                Clear history
              </Button>
            </div>
          )}
          <div className="flex-1 overflow-auto p-1.5 space-y-1">
            {history.map((h) => (
              <button
                key={h.id}
                onClick={() => onLoadHistory(h)}
                className="flex w-full flex-col gap-0.5 rounded-md border border-border/50 px-2 py-1.5 text-left text-xs hover:bg-secondary/60"
              >
                <div className="flex items-center gap-1.5">
                  <span className={cn("font-bold text-[10px]", METHOD_COLOR[h.method])}>{h.method}</span>
                  <Badge variant={h.status >= 200 && h.status < 400 ? "success" : "destructive"} className="text-[9px] px-1 py-0">{h.status}</Badge>
                  <span className="ml-auto text-[10px] text-muted-foreground">{h.timeMs} ms</span>
                </div>
                <span className="truncate font-mono text-[11px] text-muted-foreground">{h.url}</span>
              </button>
            ))}
            {history.length === 0 && <p className="p-2 text-xs text-muted-foreground">Sent requests will appear here.</p>}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!confirmDel}
        title={confirmDel?.kind === "col" ? "Delete collection?" : "Delete folder?"}
        description={
          confirmDel
            ? `Delete ${confirmDel.kind === "col" ? "collection" : "folder"} "${confirmDel.name}"? This will permanently remove ${confirmDel.count} associated request(s) and their configuration.`
            : ""
        }
        confirmLabel={confirmDel?.kind === "col" ? "Delete collection" : "Delete folder"}
        onConfirm={() => {
          if (confirmDel) {
            if (confirmDel.kind === "col") deleteCollection(confirmDel.id);
            else deleteFolder(confirmDel.id);
            toast.success(`Deleted "${confirmDel.name}"`);
          }
          setConfirmDel(null);
        }}
        onCancel={() => setConfirmDel(null)}
      />
    </aside>
  );
}

function FolderNode({
  folder,
  requests,
  currentId,
  open,
  onToggle,
  renaming,
  setRenaming,
  onRename,
  onDelete,
  onLoad,
  onDuplicate,
  onDeleteRequest,
  moveOptions,
  currentLocationOf,
  onMove,
}: {
  folder: { id: string; name: string; requestIds: string[] };
  requests: Record<string, ApiRequest>;
  currentId: string;
  open: boolean;
  onToggle: () => void;
  renaming: { kind: "col" | "folder"; id: string; text: string } | null;
  setRenaming: (v: { kind: "col" | "folder"; id: string; text: string } | null) => void;
  onRename: (name: string) => void;
  onDelete: () => void;
  onLoad: (r: ApiRequest) => void;
  onDuplicate: (id: string) => void;
  onDeleteRequest: (id: string) => void;
  moveOptions: { value: string; label: string }[];
  currentLocationOf: (id: string) => string;
  onMove: (id: string, target: string) => void;
}) {
  return (
    <div className="mb-0.5">
      <div className="group flex items-center gap-1 rounded px-1 py-1 text-xs font-medium text-muted-foreground hover:bg-secondary/40">
        <button onClick={onToggle}>
          {open ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}
        </button>
        {renaming?.kind === "folder" && renaming.id === folder.id ? (
          <form
            className="flex flex-1 items-center gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              onRename(renaming.text);
              setRenaming(null);
            }}
          >
            <input
              autoFocus
              value={renaming.text}
              onChange={(e) => setRenaming({ ...renaming, text: e.target.value })}
              className="h-5 min-w-0 flex-1 rounded border border-input bg-background px-1 text-xs font-normal text-foreground"
            />
            <button type="submit" className="text-success"><Check className="size-3" /></button>
            <button type="button" onClick={() => setRenaming(null)}><X className="size-3" /></button>
          </form>
        ) : (
          <>
            <span className="min-w-0 flex-1 truncate">{folder.name}</span>
            <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100">
              <button title="Rename folder" onClick={() => setRenaming({ kind: "folder", id: folder.id, text: folder.name })} className="rounded p-0.5 hover:bg-secondary">
                <Pencil className="size-3" />
              </button>
              <button title="Delete folder" onClick={onDelete} className="rounded p-0.5 hover:bg-secondary hover:text-destructive">
                <Trash2 className="size-3" />
              </button>
            </div>
          </>
        )}
      </div>
      {open && (
        <div className="pl-3 space-y-0.5">
          {folder.requestIds.map((rid) => requests[rid] && (
            <RequestRow
              key={rid}
              r={requests[rid]}
              active={rid === currentId}
              onLoad={onLoad}
              onDuplicate={onDuplicate}
              onDelete={onDeleteRequest}
              moveOptions={moveOptions}
              locationValue={currentLocationOf(rid)}
              onMove={(target) => onMove(rid, target)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function RequestRow({
  r,
  active,
  onLoad,
  onDuplicate,
  onDelete,
  moveOptions,
  locationValue,
  onMove,
}: {
  r: ApiRequest;
  active: boolean;
  onLoad: (r: ApiRequest) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  moveOptions: { value: string; label: string }[];
  locationValue: string;
  onMove: (target: string) => void;
}) {
  return (
    <div className={cn("group flex items-center gap-1.5 rounded-md px-2 py-1 text-xs", active ? "bg-primary/15" : "hover:bg-secondary")}>
      <button className="flex min-w-0 flex-1 items-center gap-1.5 text-left" onClick={() => onLoad(r)}>
        <span className={cn("shrink-0 text-[10px] font-bold", METHOD_COLOR[r.method])}>{r.method}</span>
        <span className="truncate">{r.name}</span>
      </button>
      <div className="flex shrink-0 items-center gap-0.5 opacity-0 group-hover:opacity-100">
        {moveOptions.length > 1 && (
          <select
            aria-label="Move request"
            title="Move to folder or collection"
            value={locationValue}
            onChange={(e) => onMove(e.target.value)}
            className="h-5 max-w-[74px] rounded border border-border bg-background px-1 text-[10px] text-muted-foreground"
          >
            {moveOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        )}
        <button onClick={() => onDuplicate(r.id)} title="Duplicate request" className="rounded p-0.5 text-muted-foreground hover:text-foreground">
          <Files className="size-3" />
        </button>
        <button onClick={() => onDelete(r.id)} title="Delete request" className="rounded p-0.5 text-muted-foreground hover:text-destructive">
          <X className="size-3.5" />
        </button>
      </div>
    </div>
  );
}

/** Pull correlation/trace ids from request + response headers (common conventions). */
function extractIds(reqHeaders: Record<string, string>, resHeaders: Record<string, string>): { correlationId?: string; traceId?: string } {
  const all: Record<string, string> = {};
  for (const [k, v] of Object.entries(reqHeaders || {})) all[k.toLowerCase()] = v;
  for (const [k, v] of Object.entries(resHeaders || {})) all[k.toLowerCase()] = v;
  const correlationId = all["x-correlation-id"] || all["correlation-id"] || all["x-request-id"] || all["request-id"] || undefined;
  let traceId = all["x-trace-id"] || all["trace-id"] || undefined;
  const tp = all["traceparent"];
  if (!traceId && tp) {
    const parts = tp.split("-");
    if (parts.length >= 2 && parts[1]) traceId = parts[1];
  }
  return { correlationId, traceId };
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

function ResponseCompareView({
  baseline,
  current,
  onClear,
}: {
  baseline: { label: string; response: ApiResponse };
  current: ApiResponse;
  onClear: () => void;
}) {
  const diffResult = useMemo(() => {
    try {
      return {
        isJson: true as const,
        entries: diffJson(baseline.response.body, current.body).filter((e) => e.kind !== "unchanged"),
      };
    } catch {
      return { isJson: false as const, entries: [] };
    }
  }, [baseline.response.body, current.body]);

  const timeDelta = current.timeMs - baseline.response.timeMs;
  const sizeDelta = current.sizeBytes - baseline.response.sizeBytes;

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-secondary/30 px-3 py-2">
        <GitCompareArrows className="size-3.5 text-primary" />
        <span className="font-medium">Baseline:</span>
        <span className="font-mono text-muted-foreground truncate max-w-sm">{baseline.label}</span>
        <Badge variant="outline">
          Status: {baseline.response.status} → {current.status}
        </Badge>
        <Badge variant={timeDelta <= 0 ? "success" : "warning"}>
          Time: {timeDelta >= 0 ? `+${timeDelta}` : timeDelta} ms
        </Badge>
        <Badge variant="outline">
          Size: {sizeDelta >= 0 ? `+${sizeDelta}` : sizeDelta} B
        </Badge>
        <Button size="sm" variant="ghost" className="ml-auto h-6 px-2 text-[11px]" onClick={onClear}>
          Clear baseline
        </Button>
      </div>

      {diffResult.isJson ? (
        <div className="rounded-md border border-border">
          {diffResult.entries.length === 0 ? (
            <p className="p-3 text-muted-foreground">JSON bodies are structurally identical.</p>
          ) : (
            <ul className="divide-y divide-border font-mono text-[12px]">
              {diffResult.entries.map((e, i) => (
                <li
                  key={i}
                  className={cn(
                    "flex items-start gap-3 px-3 py-1.5",
                    e.kind === "added" ? "text-success" : e.kind === "removed" ? "text-destructive" : "text-warning",
                  )}
                >
                  <span className="w-3 shrink-0 font-bold">
                    {e.kind === "added" ? "+" : e.kind === "removed" ? "−" : "~"}
                  </span>
                  <span className="w-48 shrink-0 truncate text-foreground">{e.path || "(root)"}</span>
                  <span className="break-all">
                    {e.kind === "changed"
                      ? `${JSON.stringify(e.left)} → ${JSON.stringify(e.right)}`
                      : JSON.stringify(e.kind === "added" ? e.right : e.left)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <div>
            <div className="mb-1 font-medium text-muted-foreground">Baseline Body</div>
            <pre className="mono max-h-64 overflow-auto rounded-md border border-border bg-secondary/20 p-2 text-[11px]">
              {baseline.response.body}
            </pre>
          </div>
          <div>
            <div className="mb-1 font-medium text-muted-foreground">Current Body</div>
            <pre className="mono max-h-64 overflow-auto rounded-md border border-border bg-secondary/20 p-2 text-[11px]">
              {current.body}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
