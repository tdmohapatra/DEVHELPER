import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Database as DbIcon,
  Plus,
  Play,
  Table2,
  Eye,
  FunctionSquare,
  Trash2,
  Files,
  Plug,
  ShieldAlert,
  TriangleAlert,
  Code2,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Circle,
  Download,
  Upload,
  KeyRound,
  Wand2,
  X,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
  EyeOff,
  Lock,
  Maximize2,
  Minimize2,
  Activity,
} from "lucide-react";
import { buildXlsxBytes } from "@/tools/lib/xlsx";
import { ToolShell } from "@/components/ToolShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { CopyButton } from "@/components/CopyButton";
import { AddToDebug } from "@/components/AddToDebug";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { NativeNotice } from "@/components/NativeNotice";
import { Tips } from "@/components/Tips";
import { toast } from "@/components/ui/toast";
import { invokeNative, isTauri } from "@/lib/platform";
import { log } from "@/lib/logBus";
import { cn } from "@/lib/utils";
import { useDbStore } from "@/stores/useDbStore";
import { useApiStore } from "@/stores/useApiStore";
import { useAppStore } from "@/stores/useAppStore";
import { usePlatformStore } from "@/stores/usePlatformStore";
import {
  DB_ENGINES,
  DEFAULT_PORTS,
  buildConnString,
  connectionProblems,
  connTarget,
  looksLikeSecret,
  dbConnectionFromEnvRef,
  serializeConnections,
  parseConnectionsFile,
  type DbConnection,
  type DbEngine,
  type DbObject,
  type QueryResult,
} from "@/tools/lib/dbTypes";
import {
  pageableStatement,
  pagedSql,
  countSql,
  pageLabel,
  lastPageIndex,
  type PageableQuery,
} from "@/tools/lib/dbPaging";
import {
  parseMssqlConnString,
  convertRawConnection,
  formatServerAddress,
  explainMssqlError,
  type MssqlInstance,
} from "@/tools/lib/mssqlConn";
import { serviceNameFor } from "@/lib/tips";
import { credentialKey, credentialLabel, findCredential } from "@/tools/lib/credentials";
import { analyzeSql, isWriteSql, highestRisk } from "@/tools/lib/sqlSafety";
import {
  editorLanguage,
  formatterDialect,
  selectPreviewSql,
  sqlCompletions,
  statementSpans,
  sqlMarkers,
} from "@/tools/lib/sqlEditor";
import { formatSql } from "@/tools/lib/sql";
import { CodeEditor, type EditorMarker } from "@/components/CodeEditor";
import { DbObjectDetails } from "@/tools/impl/DbObjectDetails";
import { DbMonitor } from "@/tools/impl/DbMonitor";
import { DbSchemaDiff } from "@/tools/impl/DbSchemaDiff";
import { DbSnippetPicker } from "@/tools/impl/DbSnippetPicker";
import {
  inferColumns,
  toCsharpClass,
  toCsharpRecord,
  toEfEntity,
  toTsInterface,
  toJsonExample,
  toInsert,
} from "@/tools/lib/dbCodegen";

type Tab = "explorer" | "query" | "health" | "diff" | "backup";
type CodeGen = "csharp-class" | "csharp-record" | "ef-entity" | "ts-interface" | "json";

const OBJECT_ICON = { table: Table2, view: Eye, procedure: FunctionSquare, function: FunctionSquare } as const;

/** Expected raw connection-string format per engine (shown as the paste placeholder/hint). */
const RAW_HINT: Record<DbEngine, string> = {
  mssql: "Server=tcp:HOST,1433;Database=DB;Integrated Security=True;TrustServerCertificate=True",
  postgres: "postgresql://user:pass@host:5432/dbname",
  mysql: "mysql://user:pass@host:3306/dbname",
  oracle: "user/password@//host:1521/service",
  sqlite: "C:\\path\\to\\app.db",
};

/** Conventional local defaults, so a detected server produces a connection that can actually open. */
const ENGINE_DEFAULTS: Record<DbEngine, { user?: string; database?: string }> = {
  postgres: { user: "postgres", database: "postgres" },
  mysql: { user: "root", database: "mysql" },
  mssql: { database: "master" },
  oracle: { user: "system", database: "XEPDB1" },
  sqlite: {},
};

interface DetectProbe { engine: DbEngine; port: number; proc: string }
type DetectRow = DetectProbe & {
  open: boolean;
  running: boolean;
  /** SQL Server only: the named instance this row stands for. */
  instance?: string;
  /** Overrides the engine label in the list. */
  label?: string;
  /** SQL Server only: false when the TCP/IP protocol is switched off. */
  tcpEnabled?: boolean;
  /** SQL Server only: registry name, needed by the fix command. */
  internalName?: string;
};

interface ConnStatus { state: "unknown" | "ok" | "fail"; version?: string; error?: string }

/** Engine-specific SQL to list databases on a server (SQLite is file-based → none). */
const DB_LIST_SQL: Record<DbEngine, string> = {
  postgres: "SELECT datname FROM pg_database WHERE datistemplate = false ORDER BY datname",
  // Offline, restoring and inaccessible databases are dropped: picking one only
  // produces "Cannot open database", which reads as a broken tool.
  mssql: "SELECT name FROM sys.databases WHERE state = 0 AND HAS_DBACCESS(name) = 1 ORDER BY name",
  mysql: "SHOW DATABASES",
  oracle: "SELECT name FROM v$database",
  sqlite: "",
};

/** Local engines to probe: default TCP port + a process-name marker. */
const LOCAL_PROBES: DetectProbe[] = [
  { engine: "mssql", port: 1433, proc: "sqlservr" },
  { engine: "postgres", port: 5432, proc: "postgres" },
  { engine: "mysql", port: 3306, proc: "mysqld" },
  { engine: "oracle", port: 1521, proc: "tnslsnr" },
];

export function DatabaseToolkit() {
  const connections = useDbStore((s) => s.connections);
  const activeId = useDbStore((s) => s.activeId);
  const setActive = useDbStore((s) => s.setActive);
  const upsert = useDbStore((s) => s.upsert);
  const remove = useDbStore((s) => s.remove);
  const duplicate = useDbStore((s) => s.duplicate);
  const setPassword = useDbStore((s) => s.setPassword);
  const passwords = useDbStore((s) => s.passwords);
  const vaultedIds = useDbStore((s) => s.vaultedIds);
  const persistVaultPassword = useDbStore((s) => s.persistVaultPassword);
  const deleteVaultPassword = useDbStore((s) => s.deleteVaultPassword);
  const hydrateVaultPasswords = useDbStore((s) => s.hydrateVaultPasswords);
  const credentials = useDbStore((s) => s.credentials);
  const rememberCredential = useDbStore((s) => s.rememberCredential);
  const applyCredential = useDbStore((s) => s.applyCredential);
  const forgetCredential = useDbStore((s) => s.forgetCredential);
  const pushHistory = useDbStore((s) => s.pushHistory);
  const history = useDbStore((s) => s.history);
  const clearHistory = useDbStore((s) => s.clearHistory);
  const importConnections = useDbStore((s) => s.importConnections);
  const importFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void hydrateVaultPasswords();
  }, [hydrateVaultPasswords]);

  function exportConnections() {
    if (connections.length === 0) { toast.error("No connections to export"); return; }
    const blob = new Blob([serializeConnections(connections)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "devhelper-connections.json";
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${connections.length} connection${connections.length === 1 ? "" : "s"}`);
  }

  function onImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const n = importConnections(parseConnectionsFile(String(reader.result)));
        toast.success(`Imported ${n} connection${n === 1 ? "" : "s"}`);
      } catch (err) {
        toast.error(`Import failed: ${(err as Error).message}`);
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  }

  const active = connections.find((c) => c.id === activeId) ?? null;

  const activeEnv = useApiStore((s) => s.environments.find((e) => e.id === s.activeEnvId));
  const envDbRefs = (activeEnv?.connections ?? []).filter((c) => c.kind === "database");
  const connHistory = active ? history.filter((h) => h.connId === active.id) : [];

  const [editing, setEditing] = useState<DbConnection | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [explorerOpen, setExplorerOpen] = useState(true);
  const [openKinds, setOpenKinds] = useState<Record<string, boolean>>({ table: true, view: true, procedure: true, function: false });
  const [editorHeight, setEditorHeight] = useState(260);
  const [confirmDeleteConn, setConfirmDeleteConn] = useState<DbConnection | null>(null);
  const [tab, setTab] = useState<Tab>("query");
  const [objects, setObjects] = useState<DbObject[]>([]);
  const [objFilter, setObjFilter] = useState("");
  const [objKindFilter, setObjKindFilter] = useState<"all" | DbObject["kind"]>("all");
  const [pinnedObjects, setPinnedObjects] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem("devhelper:db:pinnedObjects");
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [sql, setSql] = useState("SELECT 1;");
  const [sqlTabs, setSqlTabs] = useState<{ id: string; title: string; sql: string; result: QueryResult | null }[]>([
    { id: "q1", title: "Query 1", sql: "SELECT 1;", result: null },
  ]);
  const [activeQueryTabId, setActiveQueryTabId] = useState("q1");
  const [fullscreen, setFullscreen] = useState(false);
  const [maxRows, setMaxRows] = useState(1000);
  const [queryTimeoutSecs, setQueryTimeoutSecs] = useState(30);
  const [sqlParamsText, setSqlParamsText] = useState("");
  const [envFilter, setEnvFilter] = useState("ALL");
  const [activeSchema, setActiveSchema] = useState("");
  const [result, setResult] = useState<QueryResult | null>(null);
  const [batchResults, setBatchResults] = useState<{ sql: string; result: QueryResult }[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<null | "test" | "objects" | "query">(null);
  const [confirmRisk, setConfirmRisk] = useState(false);
  const [codeGen, setCodeGen] = useState<CodeGen | null>(null);
  const [detected, setDetected] = useState<DetectRow[] | null>(null);
  const [detecting, setDetecting] = useState(false);
  const [status, setStatus] = useState<Record<string, ConnStatus>>({});
  const [databases, setDatabases] = useState<string[]>([]);
  const [loadingDbs, setLoadingDbs] = useState(false);
  const [details, setDetails] = useState<DbObject | null>(null);
  // Server-side paging for the editor result. `paged` is the statement captured at
  // run time, so the pager keeps walking the query that produced the grid even after
  // the editor text is edited. Null means the statement was not pageable.
  const [paged, setPaged] = useState<PageableQuery | null>(null);
  const [page, setPage] = useState(0);
  const [total, setTotal] = useState<number | null>(null);
  /** Page size frozen at run time — editing Max rows must not shift the offsets mid-walk. */
  const [pageSize, setPageSize] = useState(1000);
  /** Bumped per run so a slow COUNT(*) cannot land on a later query's result. */
  const runToken = useRef(0);
  /**
   * Bumped once per query run, and used as the result grid's key.
   *
   * The grid keeps its own filter, sort and page. Without a new key those carry
   * into the next query's result, and a filter left over from an earlier query
   * hides every row of the new one while the header still reports a success.
   * Paging does not bump it — a filter should survive stepping through pages of
   * the same query.
   */
  const [resultKey, setResultKey] = useState(0);
  /** Id of a raw-string connection that just connected and could be saved as fields. */
  const [offerConvert, setOfferConvert] = useState<string | null>(null);
  const [convertNotes, setConvertNotes] = useState<string[]>([]);
  /** Editor text replaced by the last snippet load — one step of undo. */
  const [previousSql, setPreviousSql] = useState<string | null>(null);

  const runSql = useCallback(
    async (sql: string, maxRows = 200): Promise<QueryResult> => {
      if (!active) throw new Error("No active connection");
      return invokeNative<QueryResult>("db_query", { engine: active.engine, connStr: buildConnString(active, passwords[active.id] ?? ""), sql, maxRows });
    },
    [active, passwords],
  );

  const activeStatus: ConnStatus = (active && status[active.id]) || { state: "unknown" };
  const mark = (id: string, s: ConnStatus) => setStatus((cur) => ({ ...cur, [id]: s }));

  async function detectLocal() {
    if (!isTauri()) return;
    setDetecting(true);
    try {
      const procs = await invokeNative<{ name: string }[]>("list_processes", {}).catch(() => []);
      const rows = await Promise.all(
        LOCAL_PROBES.map(async (p) => {
          const tcp = await invokeNative<{ open: boolean }>("tcp_check", { host: "localhost", port: p.port }).catch(() => ({ open: false }));
          const running = procs.some((pr) => pr.name.toLowerCase().includes(p.proc));
          return { ...p, open: tcp.open, running };
        }),
      );
      setDetected(await expandMssqlInstances(rows));
    } finally {
      setDetecting(false);
    }
  }

  /**
   * Replace the fixed 1433 row with one row per real instance. A local SQL Server is
   * usually a named instance on a dynamic port, where probing 1433 reports "process up,
   * port closed" and tells the user nothing about where to connect.
   */
  async function expandMssqlInstances(rows: DetectRow[]): Promise<DetectRow[]> {
    const base = rows.find((r) => r.engine === "mssql");
    if (!base || (!base.running && !base.open)) return rows;

    const instances = await invokeNative<MssqlInstance[]>("mssql_instances", { host: "localhost" }).catch((e) => {
      // Not fatal — fall back to the fixed-port row, but say why in the log.
      log.warn("db:detect", `Instance discovery failed: ${e instanceof Error ? e.message : String(e)}`);
      return [] as MssqlInstance[];
    });
    if (instances.length === 0) {
      log.warn("db:detect", "No SQL Server instances reported; showing the default port probe only.");
      return rows;
    }
    log.success(
      "db:detect",
      `Found ${instances.length} SQL Server instance(s)`,
      instances
        .map((i) => {
          const tcp = i.tcpEnabled === false ? "TCP/IP DISABLED" : i.tcpEnabled ? "tcp on" : "tcp unknown";
          return `${i.instance}:${i.tcpPort ?? "no port"} (${tcp}${i.internalName ? `, ${i.internalName}` : ""})`;
        })
        .join(", "),
    );

    const expanded: DetectRow[] = await Promise.all(
      instances.map(async (i) => {
        const port = i.tcpPort ?? base.port;
        const tcp = await invokeNative<{ open: boolean }>("tcp_check", { host: "localhost", port }).catch(() => ({
          open: false,
        }));
        const isDefault = i.instance.toLowerCase() === "mssqlserver";
        return {
          engine: "mssql" as DbEngine,
          proc: base.proc,
          port,
          open: tcp.open,
          running: true,
          instance: isDefault ? undefined : i.instance,
          label: isDefault ? "SQL Server" : `SQL Server \\${i.instance}`,
          tcpEnabled: i.tcpEnabled ?? undefined,
          internalName: i.internalName ?? undefined,
        };
      }),
    );

    return rows.flatMap((r) => (r.engine === "mssql" ? expanded : [r]));
  }

  function createFromDetected(p: DetectRow) {
    const label = DB_ENGINES.find((e) => e.id === p.engine)?.label ?? p.engine;
    const defaults = ENGINE_DEFAULTS[p.engine];
    setEditing({
      ...blankConnection(),
      engine: p.engine,
      name: p.instance ? `Local SQL Server (${p.instance})` : `Local ${label}`,
      host: p.instance ? `localhost\\${p.instance}` : "localhost",
      port: p.port,
      // Without a user and database, PostgreSQL and MySQL reject the connection string
      // outright ("invalid configuration") — prefill the conventional local values.
      database: defaults.database,
      user: defaults.user,
      integratedSecurity: p.engine === "mssql",
      trustServerCertificate: true,
    });
  }

  // A password verified against one database on a server opens the others too, so it is
  // applied to the active connection without asking again.
  const reused = active ? findCredential(credentials, active) : undefined;
  useEffect(() => {
    if (active && !passwords[active.id] && applyCredential(active)) {
      log.info("db:credentials", `Reused the saved password for ${credentialKey(active)}`);
    }
  }, [active, passwords, applyCredential]);

  const engineReady = (e: DbEngine) => DB_ENGINES.find((x) => x.id === e)?.ready ?? false;
  const needsPassword =
    !!active && active.engine !== "sqlite" && !active.integratedSecurity && !active.usesRawConnString && !passwords[active.id];

  const connString = () => (active ? buildConnString(active, passwords[active.id] ?? "") : "");

  const findings = useMemo(() => analyzeSql(sql), [sql]);
  const risk = highestRisk(findings);

  const engine = active?.engine ?? "sqlite";
  /** Risk findings as editor squiggles: destructive is an error, the rest warnings. */
  const editorMarkers = useMemo<EditorMarker[]>(
    () => sqlMarkers(sql).map((m) => ({
      start: m.start,
      end: m.end,
      severity: m.risk === "destructive" ? "error" : "warning",
      message: m.message,
    })),
    [sql],
  );
  // A getter, not a list: the suggest widget then always reads the objects and
  // result columns loaded at the moment the user typed.
  const completions = useCallback(
    () => sqlCompletions({ engine, objects, columns: result?.columns }),
    [engine, objects, result],
  );

  function formatQuery() {
    try {
      setSql(formatSql(sql, { language: formatterDialect(engine), uppercase: true, tabWidth: 2 }));
    } catch (e) {
      toast.error(`Could not format this SQL: ${(e as Error).message}`);
    }
  }

  async function testConn(conn: DbConnection) {
    if (!isTauri()) return;
    // Catch missing fields here: the drivers report them as unreadable configuration errors.
    const problems = connectionProblems(conn);
    if (problems.length > 0) {
      const msg = `This connection is incomplete:\n${problems.map((p) => `• ${p}`).join("\n")}`;
      mark(conn.id, { state: "fail", error: msg });
      setError(msg);
      log.warn("db:test", "Blocked an incomplete connection", problems.join(" "));
      return;
    }
    setBusy("test");
    setError("");
    try {
      const password = passwords[conn.id] ?? "";
      const version = await invokeNative<string>("db_test", { engine: conn.engine, connStr: buildConnString(conn, password) });
      mark(conn.id, { state: "ok", version });
      // Only a password that actually opened a connection is worth keeping.
      if (password) {
        rememberCredential(conn, password);
        const key = credentialKey(conn);
        if (key) log.success("db:credentials", `Remembered the password for ${key} (this session only)`);
      }
      // A pasted string is never written to disk, so this connection would be gone
      // next session. Now that it is known to work, offer to keep it.
      setOfferConvert(conn.usesRawConnString && conn.engine === "mssql" ? conn.id : null);
      setConvertNotes([]);
      toast.success(`Connected — ${version.slice(0, 60)}`);
    } catch (e) {
      const raw = (e as Error).message;
      // SQL Server failures are cryptic; add the fix when the cause is recognisable.
      const hint = conn.engine === "mssql" ? explainMssqlError(raw) : null;
      const msg = hint ? `${raw}\n\n${hint}` : raw;
      mark(conn.id, { state: "fail", error: msg });
      setError(msg);
      toast.error("Connection failed");
    } finally {
      setBusy(null);
    }
  }

  /**
   * Keep a working pasted connection string as a normal saved connection.
   *
   * The string itself stays off disk. Its server, database and login move into the
   * persisted fields, and its password goes to the session store and the credential
   * vault — the same place a typed password lives.
   */
  function convertRaw(conn: DbConnection) {
    try {
      const { conn: next, password, notes } = convertRawConnection(conn);
      upsert(next);
      if (password) {
        setPassword(next.id, password);
        rememberCredential(next, password);
      }
      mark(next.id, { state: "ok", version: status[next.id]?.version });
      setOfferConvert(null);
      setConvertNotes(notes);
      log.success("db:convert", `Saved ${next.name} as fields`, notes.join(" ") || undefined);
      toast.success("Saved — this connection is now available on every start.");
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function listDatabases() {
    if (!active || !isTauri() || !DB_LIST_SQL[active.engine]) return;
    setLoadingDbs(true);
    setError("");
    try {
      const r = await invokeNative<QueryResult>("db_query", {
        engine: active.engine,
        connStr: connString(),
        sql: DB_LIST_SQL[active.engine],
        maxRows: 500,
      });
      setDatabases(r.rows.map((row) => row[0] ?? "").filter(Boolean));
      mark(active.id, { state: "ok", version: activeStatus.version });
    } catch (e) {
      const msg = (e as Error).message;
      mark(active.id, { state: "fail", error: msg });
      setError(msg);
    } finally {
      setLoadingDbs(false);
    }
  }

  function switchDatabase(name: string) {
    if (!active) return;
    upsert({ ...active, database: name });
    setObjects([]);
    setResult(null);
    setPaged(null);
    toast.success(`Database → ${name}`);
  }

  async function loadObjects() {
    if (!active || !isTauri()) return;
    setBusy("objects");
    setError("");
    try {
      setObjects(await invokeNative<DbObject[]>("db_objects", { engine: active.engine, connStr: connString() }));
      mark(active.id, { state: "ok", version: activeStatus.version });
    } catch (e) {
      const msg = (e as Error).message;
      mark(active.id, { state: "fail", error: msg });
      setError(msg);
    } finally {
      setBusy(null);
    }
  }

  async function runQuery() {
    if (!active || !isTauri()) return;
    const effectiveSql = bindSqlParams(sql, sqlParamsText);
    if (active.readOnly && !/^\s*(SELECT|WITH|SHOW|EXPLAIN|DESCRIBE|PRAGMA)\b/i.test(effectiveSql)) {
      toast.error("Read-only mode is enabled for this connection — only SELECT/EXPLAIN/SHOW queries are allowed.");
      return;
    }
    // Safe mode blocks any write/DDL outright.
    if (active.safeMode && isWriteSql(effectiveSql)) {
      toast.error("Safe mode is on for this connection — writes and schema changes are blocked.");
      return;
    }
    // Risky statements require an explicit confirm first.
    if (risk && !confirmRisk) {
      setConfirmRisk(true);
      return;
    }
    // A single windowless SELECT can be walked page by page instead of being cut
    // off at Max rows. Anything else runs exactly as written.
    const q = pageableStatement(effectiveSql);
    const token = ++runToken.current;
    setResultKey((k) => k + 1);
    setPaged(q);
    setPage(0);
    setTotal(null);
    setPageSize(maxRows);
    setBusy("query");
    setError("");
    setResult(null);
    setBatchResults([]);
    try {
      const spans = statementSpans(effectiveSql);
      if (spans.length > 1) {
        const collected: { sql: string; result: QueryResult }[] = [];
        for (const sp of spans) {
          if (runToken.current !== token) return;
          const r = await invokeNative<QueryResult>("db_query", {
            engine: active.engine,
            connStr: connString(),
            sql: sp.text,
            maxRows,
          });
          collected.push({ sql: sp.text, result: r });
        }
        if (runToken.current !== token) return;
        setBatchResults(collected);
        const lastRes = collected[collected.length - 1]?.result ?? null;
        setResult(lastRes);
        setSqlTabs((prev) => prev.map((t) => (t.id === activeQueryTabId ? { ...t, sql, result: lastRes } : t)));
        setConfirmRisk(false);
        mark(active.id, { state: "ok", version: activeStatus.version });
        return;
      }

      const r = await invokeNative<QueryResult>("db_query", {
        engine: active.engine,
        connStr: connString(),
        sql: q ? pagedSql(active.engine, q, 0, maxRows) : effectiveSql,
        maxRows,
      });
      if (runToken.current !== token) return;
      setResult(r);
      setSqlTabs((prev) => prev.map((t) => (t.id === activeQueryTabId ? { ...t, sql, result: r } : t)));
      setConfirmRisk(false);
      mark(active.id, { state: "ok", version: activeStatus.version });
      pushHistory({ connId: active.id, sql, ok: true, rowCount: r.rowCount });
      // Naming the database matters as much as the count: "0 rows" from the wrong
      // database looks identical to "0 rows" from the right one.
      log.success(
        "db:query",
        `${r.rowCount} row(s) · ${active.database || "server default database"} · ${active.name}`,
        firstLine(sql),
      );
      // A total makes the pager exact. Without one it can still step forward for
      // as long as pages come back full, so this stays best-effort.
      if (q) loadTotal(q, token);
    } catch (e) {
      if (runToken.current !== token) return;
      const msg = (e as Error).message;
      mark(active.id, { state: "fail", error: msg });
      setError(msg);
      setPaged(null);
      pushHistory({ connId: active.id, sql, ok: false });
    } finally {
      setBusy(null);
    }
  }

  async function runTx(commit: boolean) {
    if (!active || !isTauri()) return;
    const effectiveSql = bindSqlParams(sql, sqlParamsText);
    if (active.readOnly && !/^\s*(SELECT|WITH|SHOW|EXPLAIN|DESCRIBE|PRAGMA)\b/i.test(effectiveSql)) {
      toast.error("Read-only mode is enabled for this connection.");
      return;
    }
    if (active.safeMode && commit && isWriteSql(effectiveSql)) {
      toast.error("Safe mode is on — committed writes are blocked (use Tx: Rollback for dry-run).");
      return;
    }
    const spans = statementSpans(effectiveSql);
    if (spans.length === 0) return;
    setBusy("query");
    setError("");
    try {
      const r = await invokeNative<QueryResult>("db_tx_run", {
        engine: active.engine,
        connStr: connString(),
        statements: spans.map((s) => s.text),
        commit,
        maxRows,
      });
      setResult(r);
      toast.success(commit ? "Transaction committed" : "Transaction rolled back (dry-run)");
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(null);
    }
  }

  async function runExplain() {
    if (!active || !isTauri() || !sql.trim()) return;
    if (active.safeMode && isWriteSql(sql)) {
      toast.error("Safe mode is on — write statements cannot be executed for EXPLAIN.");
      return;
    }
    const clean = sql.trim().replace(/;+\s*$/, "");
    let planSql = "";
    if (active.engine === "postgres") {
      planSql = isWriteSql(clean) ? `EXPLAIN ${clean}` : `EXPLAIN (ANALYZE, BUFFERS) ${clean}`;
    } else if (active.engine === "mysql") {
      planSql = `EXPLAIN ${clean}`;
    } else if (active.engine === "sqlite") {
      planSql = `EXPLAIN QUERY PLAN ${clean}`;
    } else if (active.engine === "mssql") {
      planSql = `SET STATISTICS PROFILE ON;\n${clean};\nSET STATISTICS PROFILE OFF;`;
    } else {
      toast.error(`Execution plan is not supported for ${active.engine}`);
      return;
    }
    setBusy("query");
    setError("");
    setPaged(null);
    setResultKey((k) => k + 1);
    try {
      const r = await invokeNative<QueryResult>("db_query", {
        engine: active.engine,
        connStr: connString(),
        sql: planSql,
        maxRows: 500,
      });
      setResult(r);
      setSqlTabs((prev) => prev.map((t) => (t.id === activeQueryTabId ? { ...t, result: r } : t)));
      toast.success("Execution plan generated");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  function switchQueryTab(tabId: string) {
    setSqlTabs((prev) =>
      prev.map((t) => (t.id === activeQueryTabId ? { ...t, sql, result } : t)),
    );
    const target = sqlTabs.find((t) => t.id === tabId);
    if (target) {
      setActiveQueryTabId(tabId);
      setSql(target.sql);
      setResult(target.result);
      setPaged(null);
      setError("");
    }
  }

  function addQueryTab() {
    const num = sqlTabs.length + 1;
    const id = `q-${Date.now()}`;
    const newTab = { id, title: `Query ${num}`, sql: "", result: null };
    setSqlTabs((prev) => [
      ...prev.map((t) => (t.id === activeQueryTabId ? { ...t, sql, result } : t)),
      newTab,
    ]);
    setActiveQueryTabId(id);
    setSql("");
    setResult(null);
    setPaged(null);
    setError("");
  }

  function closeQueryTab(tabId: string) {
    if (sqlTabs.length <= 1) return;
    const remaining = sqlTabs.filter((t) => t.id !== tabId);
    setSqlTabs(remaining);
    if (activeQueryTabId === tabId) {
      const next = remaining[0];
      setActiveQueryTabId(next.id);
      setSql(next.sql);
      setResult(next.result);
      setPaged(null);
    }
  }

  /**
   * Row count for the whole result set, in the background.
   *
   * Deliberately silent on failure: COUNT(*) has to wrap the statement in a
   * derived table, which a query with duplicate column names rejects. An
   * unknown total is a working pager, not an error worth showing.
   */
  async function loadTotal(q: PageableQuery, token: number) {
    if (!active) return;
    const sql = countSql(active.engine, q);
    if (!sql) return;
    try {
      const c = await invokeNative<QueryResult>("db_query", { engine: active.engine, connStr: connString(), sql, maxRows: 1 });
      const n = Number(c.rows[0]?.[0]);
      if (Number.isFinite(n) && runToken.current === token) setTotal(n);
    } catch {
      /* total stays unknown */
    }
  }

  /** Re-run the captured statement windowed to another page. */
  async function goPage(p: number) {
    if (!active || !paged || p < 0 || busy !== null) return;
    setBusy("query");
    setError("");
    try {
      const r = await invokeNative<QueryResult>("db_query", {
        engine: active.engine,
        connStr: connString(),
        sql: pagedSql(active.engine, paged, p * pageSize, pageSize),
        maxRows: pageSize,
      });
      setResult(r);
      setPage(p);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  /**
   * Put a snippet in the editor, keeping one step of undo.
   *
   * Replacing is right — these are whole statements, and appending would build a
   * multi-statement script that the pager refuses and that runs both halves. The
   * previous text is held so a mis-click is one button from being undone.
   */
  function loadSnippet(next: string, title: string) {
    if (sql.trim() && sql.trim() !== next.trim()) setPreviousSql(sql);
    setSql(next);
    setTab("query");
    toast.success(`Loaded: ${title}`);
  }

  function selectFrom(obj: DbObject) {
    // Engine-aware: LIMIT is not valid T-SQL, and identifiers may need quoting.
    setSql(selectPreviewSql(engine, obj));
    setTab("query");
  }


  const togglePinObject = (key: string) => {
    setPinnedObjects((prev) => {
      const next = prev.includes(key) ? prev.filter((k) => k !== key) : [key, ...prev].slice(0, 30);
      try { localStorage.setItem("devhelper:db:pinnedObjects", JSON.stringify(next)); } catch {}
      return next;
    });
  };

  const filteredObjects = objects.filter(
    (o) =>
      (objKindFilter === "all" || o.kind === objKindFilter) &&
      o.name.toLowerCase().includes(objFilter.toLowerCase()),
  );

  const groupedObjects = useMemo(() => {
    const groups: Record<DbObject["kind"], DbObject[]> = { table: [], view: [], procedure: [], function: [] };
    for (const o of filteredObjects) groups[o.kind].push(o);
    return groups;
  }, [filteredObjects]);

  const lastPage = lastPageIndex(total, pageSize);
  // With no total, a full page is the only evidence that more rows may exist.
  const atLastPage = lastPage !== null ? page >= lastPage : (result?.rows.length ?? 0) < pageSize;

  return (
    <ToolShell
      toolId="database-toolkit"
      title="Database Studio"
      description="Full-width SQL Studio for PostgreSQL, MySQL, SQL Server & SQLite with DPAPI-encrypted credentials."
      requiresNative
      fullBleed
      actions={
        <div className="flex items-center gap-1.5">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setSidebarOpen((v) => !v)}
            title={sidebarOpen ? "Collapse connections" : "Expand connections"}
          >
            {sidebarOpen ? <PanelLeftClose className="size-4" /> : <PanelLeftOpen className="size-4" />}
            <span className="hidden sm:inline">{sidebarOpen ? "Hide Connections" : "Connections"}</span>
          </Button>
          {active && tab === "query" && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setExplorerOpen((v) => !v);
                if (!explorerOpen && objects.length === 0) void loadObjects();
              }}
            >
              <Table2 className="size-3.5" />
              <span className="hidden sm:inline">{explorerOpen ? "Hide Schema" : "Schema Tree"}</span>
            </Button>
          )}
          {active && (
            <Button
              size="sm"
              variant={fullscreen ? "secondary" : "ghost"}
              onClick={() => setFullscreen((v) => !v)}
              title={fullscreen ? "Exit full-screen workspace" : "Full-screen workspace"}
            >
              {fullscreen ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
              <span className="hidden sm:inline">{fullscreen ? "Exit Fullscreen" : "Fullscreen"}</span>
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={() => setEditing(blankConnection())}>
            <Plus /> New connection
          </Button>
        </div>
      }
    >
      <div className={cn("flex h-full min-h-0 overflow-hidden", fullscreen && "fixed inset-0 z-40 bg-background")}>
        {/* Collapsible Connections Sidebar */}
        {sidebarOpen && (
          <aside className="flex w-72 shrink-0 flex-col gap-2 overflow-y-auto border-r border-border bg-card/30 p-3">
            {!isTauri() && <NativeNotice what="Database connections" />}
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Connections</div>
              <div className="flex items-center gap-0.5">
                <input ref={importFileRef} type="file" accept=".json,application/json" className="hidden" onChange={onImportFile} />
                <button title="Export connections" aria-label="Export connections" className="rounded p-1 text-muted-foreground hover:bg-secondary hover:text-foreground" onClick={exportConnections}><Download className="size-3.5" /></button>
                <button title="Import connections" aria-label="Import connections" className="rounded p-1 text-muted-foreground hover:bg-secondary hover:text-foreground" onClick={() => importFileRef.current?.click()}><Upload className="size-3.5" /></button>
                <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={!isTauri() || detecting} onClick={detectLocal}>
                  <RefreshCw className={cn("size-3.5", detecting && "animate-spin")} /> Detect
                </Button>
              </div>
            </div>

            {envDbRefs.length > 0 && (
              <select
                value=""
                onChange={(e) => {
                  const ref = envDbRefs.find((r) => r.id === e.target.value);
                  if (ref) setEditing({ ...dbConnectionFromEnvRef(ref, activeEnv!.name), id: "" });
                }}
                className="h-8 rounded-md border border-input bg-transparent px-2 text-xs"
                title="Prefill a connection from the active environment"
              >
                <option value="">From environment ({activeEnv?.name})…</option>
                {envDbRefs.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            )}

            {detected && (
              <div className="rounded-md border border-border bg-secondary/30 p-2">
                <div className="mb-1 text-[11px] font-medium text-muted-foreground">Local servers</div>
                <div className="flex flex-col gap-1">
                  {detected.map((d) => {
                    const label = d.label ?? DB_ENGINES.find((e) => e.id === d.engine)?.label ?? d.engine;
                    const found = d.open || d.running;
                    return (
                      <div key={`${d.engine}:${d.instance ?? ""}:${d.port}`} className="flex items-center gap-1.5 text-[11px]">
                        <span className={cn("size-2 rounded-full", d.open ? "bg-success" : d.running ? "bg-warning" : "bg-muted-foreground/40")} />
                        <span className="truncate">{label}</span>
                        <span className="text-muted-foreground">:{d.port}</span>
                        <span className="ml-auto text-muted-foreground">
                          {d.tcpEnabled === false ? "TCP/IP off" : d.open ? "port open" : d.running ? "process up" : "not found"}
                        </span>
                        {found && d.engine !== "oracle" && (
                          <Button size="sm" variant="ghost" className="h-6 px-1.5 text-[11px]" onClick={() => createFromDetected(d)}>Use</Button>
                        )}
                      </div>
                    );
                  })}
                  <p className="mt-1 text-[10px] text-muted-foreground">Green = port reachable · amber = process running but port closed.</p>
                  {detected.some((d) => d.tcpEnabled === false) && (
                    <div className="mt-1 flex flex-col gap-1">
                      <p className="text-[10px] text-destructive">
                        SQL Server is running with TCP/IP switched off. Enable TCP/IP to connect.
                      </p>
                      <Tips
                        error="10061"
                        domain="mssql"
                        context={(() => {
                          const off = detected.find((d) => d.tcpEnabled === false);
                          return {
                            internalName: off?.internalName,
                            serviceName: serviceNameFor(off?.instance),
                            host: "localhost",
                          };
                        })()}
                      />
                    </div>
                  )}
                </div>
              </div>
            )}

            {connections.length === 0 && <p className="text-xs text-muted-foreground">No connections yet.</p>}
            {connections.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {["ALL", "LOCAL", "DEV", "QA", "PROD"].map((env) => (
                  <button
                    key={env}
                    type="button"
                    onClick={() => setEnvFilter(env)}
                    className={cn(
                      "rounded border px-1.5 py-0.5 text-[10px]",
                      envFilter === env ? "border-primary bg-primary/15 text-primary" : "border-border text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {env}
                  </button>
                ))}
              </div>
            )}
            {connections
              .filter((c) => envFilter === "ALL" || (c.environment || (c.isProduction ? "PROD" : "LOCAL")).toUpperCase() === envFilter)
              .map((c) => {
              const eng = DB_ENGINES.find((e) => e.id === c.engine);
              const isVaulted = vaultedIds.includes(c.id);
              return (
                <button
                  key={c.id}
                  onClick={() => setActive(c.id)}
                  className={cn(
                    "group rounded-md border px-3 py-2 text-left transition-colors",
                    c.id === activeId ? "border-primary/50 bg-primary/10" : "border-border hover:bg-secondary",
                  )}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        "size-2 shrink-0 rounded-full",
                        status[c.id]?.state === "ok" ? "bg-success" : status[c.id]?.state === "fail" ? "bg-destructive" : "bg-muted-foreground/40",
                      )}
                      title={status[c.id]?.state === "ok" ? "Connected" : status[c.id]?.state === "fail" ? status[c.id]?.error ?? "Failed" : "Not tested"}
                    />
                    <DbIcon className="size-4 shrink-0 text-indigo-500" />
                    <span className="truncate text-sm font-medium">{c.name}</span>
                    {isVaulted && <span title="Credential encrypted via Windows DPAPI"><Lock className="size-3 shrink-0 text-success" /></span>}
                    {c.isProduction && <Badge variant="destructive" className="ml-auto shrink-0">PROD</Badge>}
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
                    {eng?.label} · {connTarget(c)}
                  </div>
                  <div className="mt-1.5 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                    <IconBtn title="Edit" onClick={(e) => { e.stopPropagation(); setEditing(c); }}><Code2 className="size-3.5" /></IconBtn>
                    <IconBtn title="Duplicate" onClick={(e) => { e.stopPropagation(); const id = duplicate(c.id); if (id) toast.success("Duplicated"); }}><Files className="size-3.5" /></IconBtn>
                    <IconBtn title="Delete" onClick={(e) => { e.stopPropagation(); setConfirmDeleteConn(c); }}><Trash2 className="size-3.5 text-destructive" /></IconBtn>
                  </div>
                </button>
              );
            })}
          </aside>
        )}

        {/* Main Studio Workspace */}
        <div className="min-w-0 flex-1 overflow-y-auto p-4">
          {editing ? (
            <ConnectionForm
              initial={editing}
              isVaulted={!!editing.id && vaultedIds.includes(editing.id)}
              existingPassword={editing.id ? passwords[editing.id] : undefined}
              onForgetVault={async (connId) => {
                await deleteVaultPassword(connId);
                toast.success("Stored credential removed");
              }}
              onCancel={() => setEditing(null)}
              onSave={async (conn, password, persistSecret) => {
                const id = upsert(conn);
                if (password) {
                  setPassword(id, password);
                  if (persistSecret) {
                    await persistVaultPassword(id, password);
                  }
                }
                setActive(id);
                setEditing(null);
                toast.success(password && persistSecret && isTauri() ? "Connection saved (credential encrypted via DPAPI)" : "Connection saved");
              }}
            />
          ) : !active ? (
            <div className="grid h-64 place-items-center text-sm text-muted-foreground">
              Select or create a connection to begin.
            </div>
          ) : (
            <div className="flex h-full min-h-0 flex-col gap-3">
              {/* Active connection header */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium">{active.name}</span>
                <Badge variant="secondary">{DB_ENGINES.find((e) => e.id === active.engine)?.label}</Badge>
                <StatusBadge status={activeStatus} />
                {active.safeMode && <Badge variant="warning" className="gap-1"><ShieldAlert className="size-3" /> Safe mode</Badge>}
                {vaultedIds.includes(active.id) && (
                  <Badge variant="success" className="gap-1"><Lock className="size-3" /> DPAPI Secured</Badge>
                )}
                {!engineReady(active.engine) && <Badge variant="warning">Not supported yet</Badge>}
                {reused && passwords[active.id] && (
                  <Badge variant="secondary" className="gap-1" title={`Verified ${new Date(reused.verifiedAt).toLocaleTimeString()}`}>
                    <KeyRound className="size-3" /> {credentialLabel(reused)}
                    <button
                      className="ml-1 text-muted-foreground hover:text-destructive"
                      title="Forget this password"
                      aria-label="Forget this password"
                      onClick={() => {
                        forgetCredential(reused.key);
                        void deleteVaultPassword(active.id);
                        log.info("db:credentials", `Forgot the password for ${reused.key}`);
                      }}
                    >
                      <X className="size-3" />
                    </button>
                  </Badge>
                )}
                <div className="ml-auto flex flex-wrap items-center gap-1">
                  <Button
                    size="sm"
                    variant={active.readOnly ? "destructive" : "outline"}
                    className="h-7 px-2 text-[11px]"
                    title="Toggle hard read-only mode (only SELECT/EXPLAIN/SHOW allowed)"
                    onClick={() => upsert({ ...active, readOnly: !active.readOnly })}
                  >
                    {active.readOnly ? "Read-Only ON" : "Read-Only"}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 px-2 text-[11px]"
                    title="Open Test Data Generator to generate seed rows"
                    onClick={() => useAppStore.getState().openTool("test-data-generator")}
                  >
                    Seed Data
                  </Button>
                  <CopyButton value={formatConnStringAs(active, "cli")} label="CLI" />
                  <CopyButton value={formatConnStringAs(active, "ado")} label="ADO.NET" />
                  <CopyButton value={formatConnStringAs(active, "jdbc")} label="JDBC" />
                  <CopyButton value={formatConnStringAs(active, "ef")} label="EF" />
                  <Button size="sm" variant="outline" disabled={!isTauri() || busy !== null || needsPassword} onClick={() => testConn(active)}>
                    <Plug /> Test
                  </Button>
                </div>
              </div>

              {activeStatus.state === "ok" && activeStatus.version && (
                <div className="flex items-center gap-1.5 rounded-md border border-success/40 bg-success/10 p-2 text-xs">
                  <CheckCircle2 className="size-3.5 text-success" />
                  <span className="truncate">Connected — {activeStatus.version}</span>
                </div>
              )}

              {offerConvert === active.id && (
                <div className="flex flex-wrap items-center gap-2 rounded-md border border-primary/40 bg-primary/5 p-2 text-xs">
                  <KeyRound className="size-3.5 shrink-0" />
                  <span>
                    This connection is a pasted string, which is never written to disk. Save its server, database and login as fields to keep it.
                  </span>
                  <div className="ml-auto flex gap-1">
                    <Button size="sm" onClick={() => convertRaw(active)}>Save connection</Button>
                    <Button size="sm" variant="ghost" onClick={() => setOfferConvert(null)}>Not now</Button>
                  </div>
                </div>
              )}

              {convertNotes.length > 0 && (
                <div className="rounded-md border border-border bg-secondary/40 p-2 text-[11px]">
                  <div className="mb-1 flex items-center gap-2 font-medium">
                    Saved with these changes
                    <button className="ml-auto text-muted-foreground hover:text-foreground" onClick={() => setConvertNotes([])}>
                      <X className="size-3" />
                    </button>
                  </div>
                  <ul className="list-disc pl-4">{convertNotes.map((n, i) => <li key={i}>{n}</li>)}</ul>
                </div>
              )}

              {needsPassword && (
                <PasswordUnlock
                  onSubmit={(pw) => setPassword(active.id, pw)}
                />
              )}

              {/* Database picker (server engines only) */}
              {active.engine !== "sqlite" && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-muted-foreground">Database</span>
                  {databases.length > 0 ? (
                    <select
                      value={active.database ?? ""}
                      onChange={(e) => switchDatabase(e.target.value)}
                      className="h-8 min-w-40 rounded-md border border-input bg-transparent px-2 text-sm"
                    >
                      {!databases.includes(active.database ?? "") && <option value={active.database ?? ""}>{active.database || "(none)"}</option>}
                      {databases.map((d) => <option key={d} value={d}>{d}</option>)}
                    </select>
                  ) : (
                    <span className="text-xs text-muted-foreground">{active.database || "(none)"}</span>
                  )}
                  <Button size="sm" variant="ghost" className="h-8" disabled={!isTauri() || loadingDbs || needsPassword} onClick={listDatabases}>
                    <RefreshCw className={cn("size-3.5", loadingDbs && "animate-spin")} /> {databases.length ? "Refresh" : "List databases"}
                  </Button>
                </div>
              )}

              {error && (
                <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-2 text-sm text-destructive">
                  <span className="min-w-0 flex-1 whitespace-pre-line break-words">{error}</span>
                  <AddToDebug
                    variant="ghost"
                    label="Debug"
                    makeEvent={() => ({
                      source: "database" as const,
                      status: "error" as const,
                      title: `${active.engine} · ${firstLine(sql)} → failed`,
                      service: active.name,
                      error,
                      payload: JSON.stringify({ sql, engine: active.engine }),
                    })}
                  />
                </div>
              )}

              {error && (
                <Tips
                  error={error}
                  domain={active.engine}
                  compact
                  context={{
                    host: (active.host || "localhost").split("\\")[0],
                    port: active.port ?? DEFAULT_PORTS[active.engine],
                    target: active.database,
                    serviceName: serviceNameFor(active.host?.split("\\")[1]),
                  }}
                />
              )}

              {/* Tabs */}
              <div className="flex gap-1 border-b border-border">
                {(["query", "explorer", "health", "diff", "backup"] as const).map((t) => (
                  <button
                    key={t}
                    onClick={() => { setTab(t); if (t === "explorer" && objects.length === 0) loadObjects(); }}
                    className={cn("px-3 py-1.5 text-sm capitalize", tab === t ? "border-b-2 border-primary text-primary" : "text-muted-foreground")}
                  >
                    {t}
                  </button>
                ))}
              </div>

              {tab === "explorer" ? (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center gap-2">
                    <Input value={objFilter} onChange={(e) => setObjFilter(e.target.value)} placeholder="Filter tables, views, procedures…" className="max-w-xs" />
                    <Button size="sm" variant="outline" disabled={!isTauri() || busy !== null || needsPassword} onClick={loadObjects}>
                      <RefreshCw className={cn(busy === "objects" && "animate-spin")} /> Refresh
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={objects.length === 0}
                      onClick={() => {
                        const ddl = objects
                          .map((o) => `-- ${o.kind.toUpperCase()}: ${o.schema ? `${o.schema}.` : ""}${o.name}`)
                          .join("\n");
                        downloadText(`${active.database || "schema"}-ddl.sql`, ddl, "text/sql");
                        toast.success(`Exported DDL manifest for ${objects.length} objects`);
                      }}
                    >
                      <Download className="size-3.5" /> Export DDL
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={objects.length === 0}
                      onClick={() => {
                        const tables = objects.filter((o) => o.kind === "table").slice(0, 40);
                        const lines = ["erDiagram"];
                        for (const t of tables) {
                          const safeName = `${t.schema ? `${t.schema}_` : ""}${t.name}`.replace(/[^a-zA-Z0-9_]/g, "_");
                          lines.push(`  ${safeName} {`);
                          lines.push(`    string table_ref "${t.schema ? `${t.schema}.` : ""}${t.name}"`);
                          lines.push("  }");
                        }
                        usePlatformStore.getState().dispatchHandoff({
                          kind: "mermaid-diagram",
                          title: `${active?.name ?? "Database"} Schema ER`,
                          code: lines.join("\n"),
                        });
                        useAppStore.getState().openTool("diagram-studio");
                        toast.success(`Exported ${tables.length} tables to Architecture Diagram Studio`);
                      }}
                    >
                      Export ER Diagram
                    </Button>
                    <span className="text-xs text-muted-foreground">{filteredObjects.length} objects</span>
                  </div>
                  <div className="space-y-2">
                    {(["table", "view", "procedure", "function"] as const).map((kind) => {
                      const items = groupedObjects[kind];
                      if (items.length === 0) return null;
                      const Icon = OBJECT_ICON[kind];
                      const open = openKinds[kind] !== false;
                      return (
                        <div key={kind} className="overflow-hidden rounded-md border border-border">
                          <button
                            onClick={() => setOpenKinds((k) => ({ ...k, [kind]: !open }))}
                            className="flex w-full items-center gap-2 bg-secondary/40 px-3 py-1.5 text-left text-xs font-semibold uppercase tracking-wide"
                          >
                            {open ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
                            <Icon className="size-3.5 text-muted-foreground" />
                            <span>{kind}s ({items.length})</span>
                          </button>
                          {open && items.map((o, i) => (
                            <div key={`${o.schema}.${o.name}-${i}`} className="flex items-center gap-2 border-t border-border px-3 py-1.5 hover:bg-secondary/30">
                              <Icon className="size-3.5 text-muted-foreground" />
                              <span className="text-sm">{o.schema ? `${o.schema}.` : ""}{o.name}</span>
                              <div className="ml-auto flex gap-1">
                                <Button size="sm" variant="ghost" onClick={() => setDetails(o)}>Inspect</Button>
                                {(o.kind === "table" || o.kind === "view") && (
                                  <Button size="sm" variant="ghost" onClick={() => selectFrom(o)}>SELECT</Button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      );
                    })}
                    {filteredObjects.length === 0 && (
                      <p className="rounded-md border border-border p-3 text-sm text-muted-foreground">No objects loaded. Click Refresh.</p>
                    )}
                  </div>

                  {details && active && (
                    <DbObjectDetails
                      key={`${details.schema}.${details.name}`}
                      obj={details}
                      engine={active.engine}
                      runSql={runSql}
                      onClose={() => setDetails(null)}
                      onSelect={() => selectFrom(details)}
                    />
                  )}
                </div>
              ) : tab === "health" ? (
                <DbMonitor engine={active.engine} runSql={runSql} onOpenInEditor={loadSnippet} />
              ) : tab === "diff" ? (
                <DbSchemaDiff />
              ) : tab === "backup" ? (
                <DbBackupAndImport engine={active.engine} database={active.database || "app_db"} onLoadSql={(s) => loadSnippet(s, "Backup / Import SQL")} />
              ) : (
                <div className="grid min-h-0 flex-1 gap-3" style={{ gridTemplateColumns: explorerOpen ? "240px 1fr" : "1fr" }}>
                  {/* Expandable/Collapsible Schema Explorer Tree alongside Query Editor */}
                  {explorerOpen && (
                    <div className="flex min-h-0 flex-col overflow-hidden rounded-md border border-border bg-card/30">
                      <div className="border-b border-border p-2 space-y-1.5">
                        <div className="flex items-center gap-1">
                          <Input value={objFilter} onChange={(e) => setObjFilter(e.target.value)} placeholder="Filter schema…" className="h-7 text-xs" />
                          <Button size="icon" variant="ghost" className="size-7 shrink-0" disabled={!isTauri() || busy !== null || needsPassword} onClick={loadObjects} title="Refresh objects">
                            <RefreshCw className={cn("size-3.5", busy === "objects" && "animate-spin")} />
                          </Button>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {([["all", "All"], ["table", "Tbl"], ["view", "View"], ["procedure", "Proc"], ["function", "Fn"]] as const).map(([k, lbl]) => (
                            <button
                              key={k}
                              type="button"
                              onClick={() => setObjKindFilter(k)}
                              className={cn(
                                "rounded px-1.5 py-0.5 text-[10px] border transition-colors",
                                objKindFilter === k ? "border-primary bg-primary/15 text-primary" : "border-border text-muted-foreground hover:text-foreground",
                              )}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="flex-1 overflow-y-auto p-1.5 text-xs">
                        {pinnedObjects.length > 0 && filteredObjects.some((o) => pinnedObjects.includes(`${o.schema ?? ""}.${o.name}`)) && (
                          <div className="mb-2 border-b border-border/60 pb-1">
                            <div className="px-1.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-amber-400">Pinned</div>
                            {filteredObjects
                              .filter((o) => pinnedObjects.includes(`${o.schema ?? ""}.${o.name}`))
                              .map((o, i) => (
                                <div key={`pin-${o.schema}.${o.name}-${i}`} className="group flex items-center gap-1 rounded px-2 py-1 hover:bg-secondary/60">
                                  <button onClick={() => { setDetails(o); setTab("explorer"); }} className="min-w-0 flex-1 truncate text-left">
                                    {o.schema ? `${o.schema}.` : ""}{o.name}
                                  </button>
                                  <button onClick={() => togglePinObject(`${o.schema ?? ""}.${o.name}`)} className="text-amber-400 text-[10px]" title="Unpin">★</button>
                                </div>
                              ))}
                          </div>
                        )}
                        {(["table", "view", "procedure", "function"] as const).map((kind) => {
                          const items = groupedObjects[kind];
                          if (items.length === 0) return null;
                          const Icon = OBJECT_ICON[kind];
                          const open = openKinds[kind] !== false;
                          return (
                            <div key={kind} className="mb-1">
                              <button
                                onClick={() => setOpenKinds((k) => ({ ...k, [kind]: !open }))}
                                className="flex w-full items-center gap-1 rounded px-1.5 py-1 text-left font-semibold uppercase tracking-wide text-muted-foreground hover:bg-secondary/60"
                              >
                                {open ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}
                                <span className="text-[10px]">{kind}s ({items.length})</span>
                              </button>
                              {open && items.map((o, i) => (
                                <div key={`${o.schema}.${o.name}-${i}`} className="group flex items-center gap-1 rounded px-2 py-1 hover:bg-secondary/60">
                                  <Icon className="size-3 shrink-0 text-muted-foreground" />
                                  <button
                                    onClick={() => { setDetails(o); setTab("explorer"); }}
                                    className="min-w-0 flex-1 truncate text-left"
                                    title={`Inspect ${o.schema ? `${o.schema}.` : ""}${o.name}`}
                                  >
                                    {o.schema ? `${o.schema}.` : ""}{o.name}
                                  </button>
                                  <button
                                    onClick={() => togglePinObject(`${o.schema ?? ""}.${o.name}`)}
                                    className={cn("opacity-0 group-hover:opacity-100 text-[10px]", pinnedObjects.includes(`${o.schema ?? ""}.${o.name}`) && "opacity-100 text-amber-400")}
                                    title="Pin object"
                                  >
                                    {pinnedObjects.includes(`${o.schema ?? ""}.${o.name}`) ? "★" : "☆"}
                                  </button>
                                  {(o.kind === "table" || o.kind === "view") && (
                                    <button
                                      onClick={() => selectFrom(o)}
                                      className="hidden rounded px-1 text-[10px] text-primary hover:bg-primary/10 group-hover:inline"
                                      title="Generate SELECT"
                                    >
                                      SQL
                                    </button>
                                  )}
                                </div>
                              ))}
                            </div>
                          );
                        })}
                        {filteredObjects.length === 0 && (
                          <p className="p-2 text-[11px] text-muted-foreground">
                            {isTauri() ? "Click refresh to load tables, views & procedures." : "Connect in desktop mode to explore schema."}
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Large SQL Editor + Results Grid */}
                  <div className="flex min-w-0 flex-col gap-2">
                    <div className="flex flex-wrap items-center gap-1 border-b border-border pb-1.5">
                      {sqlTabs.map((qt) => (
                        <div
                          key={qt.id}
                          className={cn(
                            "flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs",
                            qt.id === activeQueryTabId
                              ? "border-primary/50 bg-primary/10 text-foreground font-medium"
                              : "border-border bg-card/40 text-muted-foreground hover:text-foreground",
                          )}
                        >
                          <button type="button" onClick={() => switchQueryTab(qt.id)}>
                            {qt.title}
                          </button>
                          {sqlTabs.length > 1 && (
                            <button
                              type="button"
                              onClick={() => closeQueryTab(qt.id)}
                              className="text-muted-foreground hover:text-destructive"
                              title="Close tab"
                            >
                              <X className="size-3" />
                            </button>
                          )}
                        </div>
                      ))}
                      <Button size="sm" variant="ghost" className="h-6 px-1.5 text-xs" onClick={addQueryTab} title="New query tab">
                        <Plus className="size-3.5" />
                      </Button>
                      {fullscreen && (
                        <Button size="sm" variant="outline" className="ml-auto h-6 px-2 text-xs" onClick={() => setFullscreen(false)}>
                          <Minimize2 className="size-3" /> Exit Fullscreen
                        </Button>
                      )}
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                      <span>SQL Editor (Ctrl+Enter to run · Ctrl+Space for autocomplete)</span>
                      <div className="flex items-center gap-1">
                        <span>Height:</span>
                        {([200, 260, 380] as const).map((h) => (
                          <button
                            key={h}
                            onClick={() => setEditorHeight(h)}
                            className={cn("rounded px-1.5 py-0.5", editorHeight === h ? "bg-primary/15 text-primary font-medium" : "hover:bg-secondary")}
                          >
                            {h === 200 ? "S" : h === 260 ? "M" : "L"}
                          </button>
                        ))}
                      </div>
                    </div>

                    <CodeEditor
                      value={sql}
                      onChange={(v) => { setSql(v); setConfirmRisk(false); }}
                      language={editorLanguage(active.engine)}
                      markers={editorMarkers}
                      completions={completions}
                      onRun={() => { if (!busy && !needsPassword && engineReady(active.engine)) runQuery(); }}
                      onFormat={formatQuery}
                      height={editorHeight}
                      placeholder="Write SQL… (Ctrl+Enter to run, Ctrl+Space for suggestions)"
                      ariaLabel="SQL query editor"
                    />

                    {risk && (
                      <div className={cn(
                        "rounded-md border p-2 text-sm",
                        risk === "destructive" ? "border-destructive/50 bg-destructive/10 text-destructive" : "border-warning/50 bg-warning/10",
                      )}>
                        <div className="flex items-center gap-1.5 font-medium">
                          <TriangleAlert className="size-4" /> {findings.length} risky statement{findings.length === 1 ? "" : "s"} detected
                        </div>
                        <ul className="mt-1 list-disc pl-5 text-xs">
                          {findings.slice(0, 4).map((f, i) => <li key={i}>{f.message}</li>)}
                        </ul>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        variant={confirmRisk ? "destructive" : "default"}
                        disabled={!isTauri() || busy !== null || needsPassword || !engineReady(active.engine)}
                        onClick={runQuery}
                      >
                        <Play /> {busy === "query" ? "Running…" : confirmRisk ? "Run anyway" : "Run"}
                      </Button>
                      {busy === "query" && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            runToken.current += 1;
                            setBusy(null);
                            toast.info("Cancelled waiting for query");
                          }}
                        >
                          Cancel
                        </Button>
                      )}
                      {confirmRisk && <Button size="sm" variant="ghost" onClick={() => setConfirmRisk(false)}>Cancel</Button>}
                      <Button size="sm" variant="outline" onClick={formatQuery} title="Format SQL (Ctrl+Shift+F)">
                        <Wand2 /> Format
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!isTauri() || busy !== null || needsPassword || !engineReady(active.engine)}
                        onClick={runExplain}
                        title="Run query execution plan (EXPLAIN)"
                      >
                        <Activity className="size-3.5" /> Explain
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!isTauri() || busy !== null || needsPassword || !engineReady(active.engine)}
                        onClick={() => void runTx(false)}
                        title="Execute in a transaction and ROLLBACK (safe dry-run)"
                      >
                        Tx: Rollback
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!isTauri() || busy !== null || needsPassword || !engineReady(active.engine)}
                        onClick={() => void runTx(true)}
                        title="Execute in a transaction and COMMIT"
                      >
                        Tx: Commit
                      </Button>
                      <DbSnippetPicker engine={active.engine} onInsert={loadSnippet} />
                      <Input
                        value={activeSchema}
                        onChange={(e) => setActiveSchema(e.target.value)}
                        placeholder="Schema (e.g. dbo, public)"
                        className="h-8 w-36 font-mono text-xs"
                        title="Target schema for quick reference"
                      />
                      <Input
                        value={sqlParamsText}
                        onChange={(e) => setSqlParamsText(e.target.value)}
                        placeholder="Params: @id=1, $1='ok'"
                        className="h-8 w-44 font-mono text-xs"
                        title="Bind @p or $1 parameters before running"
                      />
                      {previousSql !== null && (
                        <Button
                          size="sm"
                          variant="ghost"
                          title="Put back the SQL the snippet replaced"
                          onClick={() => { setSql(previousSql); setPreviousSql(null); }}
                        >
                          Restore previous
                        </Button>
                      )}
                      {connHistory.length > 0 && (
                        <select
                          value=""
                          onChange={(e) => { if (e.target.value) setSql(e.target.value); }}
                          className="h-8 max-w-[240px] rounded-md border border-input bg-transparent px-2 text-xs"
                          title="Query history for this connection"
                        >
                          <option value="">History ({connHistory.length})…</option>
                          {connHistory.map((h) => (
                            <option key={h.id} value={h.sql}>{h.ok ? "" : "✗ "}{firstLine(h.sql)}</option>
                          ))}
                        </select>
                      )}
                      {connHistory.length > 0 && (
                        <Button size="sm" variant="ghost" title="Clear history" onClick={() => clearHistory(active.id)}><Trash2 /></Button>
                      )}
                      <div className="ml-auto flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <span>Timeout</span>
                        <select
                          aria-label="Query timeout"
                          value={queryTimeoutSecs}
                          onChange={(e) => setQueryTimeoutSecs(Number(e.target.value))}
                          className="h-8 rounded border border-input bg-transparent px-1.5 font-mono text-[11px] text-foreground"
                        >
                          <option value={10}>10s</option>
                          <option value={30}>30s</option>
                          <option value={60}>60s</option>
                          <option value={120}>120s</option>
                        </select>
                        <span>Max rows</span>
                        {([100, 1000, 5000] as const).map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setMaxRows(preset)}
                            className={cn(
                              "rounded border px-1.5 py-0.5 font-mono text-[11px] transition-colors",
                              maxRows === preset
                                ? "border-primary bg-primary/15 text-primary"
                                : "border-border bg-secondary/40 hover:text-foreground",
                            )}
                          >
                            {preset === 1000 ? "1k" : preset === 5000 ? "5k" : "100"}
                          </button>
                        ))}
                        <Input type="number" value={maxRows} min={1} max={5000} onChange={(e) => setMaxRows(Math.max(1, Math.min(5000, Number(e.target.value) || 1000)))} className="h-8 w-20" />
                      </div>
                    </div>

                    {batchResults.length > 1 && (
                      <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-border bg-secondary/20 px-2.5 py-1.5 text-xs">
                        <span className="font-medium text-muted-foreground">Batch ({batchResults.length} statements):</span>
                        {batchResults.map((b, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => setResult(b.result)}
                            className={cn(
                              "rounded border px-2 py-0.5 font-mono text-[11px]",
                              result === b.result ? "border-primary bg-primary/15 text-primary" : "border-border bg-card hover:text-foreground",
                            )}
                            title={b.sql}
                          >
                            #{idx + 1} ({b.result.rows.length} rows)
                          </button>
                        ))}
                      </div>
                    )}
                    {result && paged && (
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <Button size="sm" variant="outline" className="h-7" disabled={busy !== null || page === 0} onClick={() => goPage(page - 1)}>
                          <ChevronLeft className="size-3.5" /> Prev
                        </Button>
                        <Button size="sm" variant="outline" className="h-7" disabled={busy !== null || atLastPage} onClick={() => goPage(page + 1)}>
                          Next <ChevronRight className="size-3.5" />
                        </Button>
                        <span>{pageLabel(page * pageSize, result.rows.length, total)}</span>
                        {lastPage !== null && <span>· page {page + 1} of {lastPage + 1}</span>}
                        <Button size="sm" variant="ghost" className="h-7" title="Reload this page" onClick={() => goPage(page)}>
                          <RefreshCw className={cn("size-3.5", busy === "query" && "animate-spin")} />
                        </Button>
                        {(total === null || total > result.rows.length) && (
                          <span className="text-[11px]">Copy and export cover this page only.</span>
                        )}
                        {result.rows.length > 0 && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="ml-auto h-7 text-[11px]"
                            onClick={() => {
                              usePlatformStore.getState().setHandoffData({
                                kind: "tabular-grid",
                                headers: result.columns,
                                rows: result.rows.map((r) => result.columns.map((_, i) => String(r[i] ?? ""))),
                              });
                              useAppStore.getState().openTool("markdown-excel");
                            }}
                          >
                            Open in Excel Studio
                          </Button>
                        )}
                      </div>
                    )}

                    {result && (
                      <ResultView
                        key={resultKey}
                        result={result}
                        codeGen={codeGen}
                        setCodeGen={setCodeGen}
                        debugEvent={() => ({
                          source: "database" as const,
                          status: "ok" as const,
                          title: `${active.engine} · ${firstLine(sql)} (${result.rowCount} rows)`,
                          service: active.name,
                          durationMs: result.elapsedMs,
                          payload: JSON.stringify({ sql, rowCount: result.rowCount, columns: result.columns }),
                        })}
                      />
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={!!confirmDeleteConn}
        title="Delete connection?"
        description={`Delete "${confirmDeleteConn?.name}" and remove any encrypted credentials stored for it?`}
        confirmLabel="Delete connection"
        onConfirm={() => {
          if (confirmDeleteConn) {
            remove(confirmDeleteConn.id);
            toast.success("Connection deleted");
          }
          setConfirmDeleteConn(null);
        }}
        onCancel={() => setConfirmDeleteConn(null)}
      />
    </ToolShell>
  );
}

function IconBtn({ children, title, onClick }: { children: React.ReactNode; title: string; onClick: (e: React.MouseEvent) => void }) {
  return (
    <span role="button" title={title} onClick={onClick} className="rounded p-1 hover:bg-secondary">
      {children}
    </span>
  );
}

function blankConnection(): DbConnection {
  return { id: "", name: "New connection", engine: "postgres", host: "localhost", port: 5432, database: "", user: "", safeMode: true };
}

function PasswordUnlock({ onSubmit }: { onSubmit: (pw: string) => void }) {
  const [pw, setPw] = useState("");
  return (
    <form
      onSubmit={(e) => { e.preventDefault(); onSubmit(pw); }}
      className="flex items-center gap-2 rounded-md border border-border bg-secondary/40 p-2"
    >
      <span className="text-xs text-muted-foreground">Password (session only, never saved):</span>
      <Input type="password" value={pw} onChange={(e) => setPw(e.target.value)} className="h-8 max-w-xs" autoFocus />
      <Button size="sm" type="submit" disabled={!pw}>Unlock</Button>
    </form>
  );
}

function ConnectionForm({
  initial,
  isVaulted,
  existingPassword,
  onForgetVault,
  onSave,
  onCancel,
}: {
  initial: DbConnection;
  isVaulted: boolean;
  existingPassword?: string;
  onForgetVault: (id: string) => Promise<void>;
  onSave: (c: DbConnection, password?: string, persistSecret?: boolean) => Promise<void> | void;
  onCancel: () => void;
}) {
  const [c, setC] = useState<DbConnection>(initial);
  const [pastedPassword, setPastedPassword] = useState<string | undefined>(existingPassword);
  const [showPassword, setShowPassword] = useState(false);
  const [persistSecret, setPersistSecret] = useState(isTauri());
  const [testing, setTesting] = useState(false);
  const [testBanner, setTestBanner] = useState<{ ok: boolean; msg: string } | null>(null);
  /** What a connection-string conversion changed or dropped. */
  const [convertNotes, setConvertNotes] = useState<string[]>([]);
  const patch = (p: Partial<DbConnection>) => setC((cur) => ({ ...cur, ...p }));
  const isFile = c.engine === "sqlite";

  const credentials = useDbStore((s) => s.credentials);
  const knownCredential = findCredential(credentials, c);

  const testFormConn = async () => {
    if (!isTauri()) return;
    const problems = connectionProblems(c);
    if (problems.length > 0) {
      setTestBanner({ ok: false, msg: problems.join(" ") });
      return;
    }
    setTesting(true);
    setTestBanner(null);
    try {
      const pw = pastedPassword ?? knownCredential?.password ?? "";
      const version = await invokeNative<string>("db_test", { engine: c.engine, connStr: buildConnString(c, pw) });
      setTestBanner({ ok: true, msg: `Connected — ${version.slice(0, 80)}` });
    } catch (e) {
      const raw = (e as Error).message;
      const hint = c.engine === "mssql" ? explainMssqlError(raw) : null;
      setTestBanner({ ok: false, msg: hint ? `${raw}\n${hint}` : raw });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="max-w-2xl rounded-lg border border-border p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold">{initial.id ? "Edit" : "New"} connection</h3>
        {isVaulted && (
          <Badge variant="success" className="gap-1 text-[10px]">
            <Lock className="size-3" /> Encrypted credential saved
          </Badge>
        )}
      </div>
      <div className="flex flex-col gap-3">
        <Field label="Connection name"><Input value={c.name} onChange={(e) => patch({ name: e.target.value })} /></Field>
        <Field label="Database type">
          <select
            value={c.engine}
            onChange={(e) => { const engine = e.target.value as DbEngine; patch({ engine, port: DEFAULT_PORTS[engine] }); }}
            className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm"
          >
            {DB_ENGINES.map((e) => <option key={e.id} value={e.id}>{e.label}{e.ready ? "" : " (needs special build)"}</option>)}
          </select>
        </Field>
        {DB_ENGINES.find((e) => e.id === c.engine)?.note && (
          <p className="rounded-md border border-warning/40 bg-warning/10 p-2 text-[11px]">
            {DB_ENGINES.find((e) => e.id === c.engine)?.note}
          </p>
        )}

        {isFile ? (
          <Field label="Database file path">
            <Input value={c.filePath ?? ""} onChange={(e) => patch({ filePath: e.target.value })} placeholder="C:\\path\\to\\app.db" />
            <Hint>Absolute path to a .db / .sqlite file. It is created if it does not exist.</Hint>
          </Field>
        ) : (
          <>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={!!c.usesRawConnString} onChange={(e) => patch({ usesRawConnString: e.target.checked })} />
              Paste a connection string (advanced)
            </label>

            {c.usesRawConnString ? (
              <Field label="Connection string">
                <Textarea mono value={c.rawConnString ?? ""} onChange={(e) => patch({ rawConnString: e.target.value })} className="min-h-24" placeholder={RAW_HINT[c.engine]} />
                <Hint>
                  Passed straight to the driver — expected format: <span className="mono">{RAW_HINT[c.engine]}</span>.
                  Not written to localStorage.
                </Hint>
                {c.engine === "mssql" && (c.rawConnString ?? "").trim() && (
                  <div className="flex flex-col gap-1">
                    <Button
                      size="sm"
                      variant="outline"
                      className="self-start"
                      onClick={() => {
                        try {
                          const { conn: next, password, notes } = convertRawConnection(c);
                          setC(next);
                          if (password) setPastedPassword(password);
                          setConvertNotes(notes);
                        } catch (e) {
                          toast.error((e as Error).message);
                        }
                      }}
                    >
                      Convert to fields
                    </Button>
                    {convertNotes.map((n, i) => <p key={i} className="text-[11px] text-muted-foreground">• {n}</p>)}
                  </div>
                )}
              </Field>
            ) : (
              <>
                {c.engine === "mssql" && (
                  <MssqlQuickConnect
                    conn={c}
                    onFill={(fields, password) => {
                      patch(fields);
                      if (password !== undefined) setPastedPassword(password);
                    }}
                  />
                )}

                <div className="grid grid-cols-[1fr_120px] gap-2">
                  <Field label="Host"><Input value={c.host ?? ""} onChange={(e) => patch({ host: e.target.value })} placeholder="localhost" /></Field>
                  <Field label="Port">
                    <Input
                      type="number"
                      value={c.port ?? ""}
                      placeholder={c.engine === "mssql" ? "auto" : ""}
                      onChange={(e) => patch({ port: e.target.value === "" ? undefined : Number(e.target.value) })}
                    />
                  </Field>
                </div>
                {c.engine === "mssql" && (
                  <Hint>
                    Write a named instance straight into Host — <span className="mono">HOST\SQLEXPRESS</span> — and leave Port empty for SQL Browser discovery.
                  </Hint>
                )}
                <Field label="Database name"><Input value={c.database ?? ""} onChange={(e) => patch({ database: e.target.value })} placeholder={c.engine === "mssql" ? "master" : ""} /></Field>

                {c.engine === "mssql" && (
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={!!c.integratedSecurity} onChange={(e) => patch({ integratedSecurity: e.target.checked })} />
                    Windows authentication (integrated security)
                  </label>
                )}

                {!(c.engine === "mssql" && c.integratedSecurity) && (
                  <>
                    <Field label="Username">
                      <Input value={c.user ?? ""} onChange={(e) => patch({ user: e.target.value })} placeholder={c.engine === "mssql" ? "sa" : ""} />
                    </Field>
                    <Field label="Password">
                      <div className="flex gap-1.5">
                        <Input
                          type={showPassword ? "text" : "password"}
                          autoComplete="off"
                          value={pastedPassword ?? ""}
                          onChange={(e) => setPastedPassword(e.target.value)}
                          placeholder={isVaulted ? "•••••••• (encrypted in DPAPI vault — type to update)" : knownCredential ? "Using verified server credential" : "Enter password"}
                        />
                        <Button
                          type="button"
                          size="icon"
                          variant="outline"
                          className="shrink-0"
                          onClick={() => setShowPassword((v) => !v)}
                          title={showPassword ? "Hide password" : "Show password"}
                          aria-label={showPassword ? "Hide password" : "Show password"}
                        >
                          {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                        </Button>
                        {isVaulted && initial.id && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="shrink-0 text-destructive"
                            onClick={async () => {
                              await onForgetVault(initial.id);
                              setPastedPassword("");
                            }}
                          >
                            Forget
                          </Button>
                        )}
                      </div>
                      <label className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                        <input
                          type="checkbox"
                          checked={persistSecret}
                          disabled={!isTauri()}
                          onChange={(e) => setPersistSecret(e.target.checked)}
                        />
                        {isTauri()
                          ? "Encrypt & persist password at rest using Windows DPAPI (never stored as plaintext)"
                          : "Desktop DPAPI persistence unavailable in browser dev mode (memory only)"}
                      </label>
                    </Field>
                  </>
                )}

                {/* SSL / TLS settings */}
                <div className="rounded-md border border-border bg-secondary/20 p-3 space-y-2">
                  <div className="text-xs font-medium">SSL / TLS Settings</div>
                  <label className="flex items-center gap-2 text-xs">
                    <input type="checkbox" checked={c.trustServerCertificate !== false} onChange={(e) => patch({ trustServerCertificate: e.target.checked })} />
                    Trust self-signed / local server certificate
                  </label>
                  <Field label="Encryption mode">
                    <select
                      value={c.encrypt === undefined ? "" : String(c.encrypt)}
                      onChange={(e) => patch({ encrypt: e.target.value === "" ? undefined : e.target.value === "true" })}
                      className="h-8 w-full rounded-md border border-input bg-transparent px-2 text-xs"
                    >
                      <option value="">Driver default</option>
                      <option value="true">Required (TLS / Encrypt=true)</option>
                      <option value="false">Disabled (Encrypt=false)</option>
                    </select>
                  </Field>
                </div>
              </>
            )}
          </>
        )}

        <div className="grid grid-cols-2 gap-2">
          <Field label="Environment">
            <Input value={c.environment ?? ""} onChange={(e) => patch({ environment: e.target.value })} placeholder="DEV / QA / PROD" />
            {looksLikeSecret(c.environment) && (
              <p className="flex items-start gap-1 text-[11px] text-destructive">
                <TriangleAlert className="mt-0.5 size-3 shrink-0" />
                This looks like a password. Put credentials in the Password field above.
              </p>
            )}
          </Field>
          <div className="flex flex-col justify-end gap-2 pb-1">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!c.isProduction} onChange={(e) => patch({ isProduction: e.target.checked })} /> Production</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!c.safeMode} onChange={(e) => patch({ safeMode: e.target.checked })} /> Safe mode (block writes)</label>
          </div>
        </div>

        {testBanner && (
          <div className={cn("rounded-md border p-2 text-xs whitespace-pre-line", testBanner.ok ? "border-success/40 bg-success/10 text-success" : "border-destructive/40 bg-destructive/10 text-destructive")}>
            {testBanner.msg}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => onSave(c, pastedPassword, persistSecret)} disabled={!c.name.trim()}>Save Configuration</Button>
          <Button size="sm" variant="outline" onClick={testFormConn} disabled={!isTauri() || testing}>
            <Plug className="size-3.5" /> {testing ? "Testing…" : "Test Connection"}
          </Button>
          <Button size="sm" variant="ghost" onClick={onCancel}>Cancel</Button>
        </div>
      </div>
    </div>
  );
}

/**
 * The two things that actually block a SQL Server connection: not knowing which instances
 * exist, and having a connection string rather than fields. Both are handled here.
 */
function MssqlQuickConnect({
  conn,
  onFill,
}: {
  conn: DbConnection;
  onFill: (fields: Partial<DbConnection>, password?: string) => void;
}) {
  const [instances, setInstances] = useState<MssqlInstance[] | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState("");
  const [paste, setPaste] = useState("");
  const [notes, setNotes] = useState<string[]>([]);
  const [showPaste, setShowPaste] = useState(false);

  // Scan the host already typed in, ignoring any instance suffix.
  const scanHost = (conn.host || "localhost").split("\\")[0] || "localhost";

  const discover = async () => {
    setScanning(true);
    setScanError("");
    setInstances(null);
    try {
      const found = await invokeNative<MssqlInstance[]>("mssql_instances", { host: scanHost });
      setInstances(found);
      if (found.length === 0) setScanError(`No instances reported by ${scanHost}.`);
    } catch (e) {
      const msg = String(e);
      setScanError([msg, explainMssqlError(msg)].filter(Boolean).join(" "));
    } finally {
      setScanning(false);
    }
  };

  const applyInstance = (i: MssqlInstance) => {
    const isDefault = i.instance.toLowerCase() === "mssqlserver";
    onFill({
      host: isDefault ? i.server : formatServerAddress(i.server, i.instance),
      // A resolved port is kept — it saves a SQL Browser round trip on every connect.
      port: i.tcpPort ?? undefined,
    });
    toast.success(`Using ${isDefault ? i.server : `${i.server}\\${i.instance}`}${i.tcpPort ? ` on port ${i.tcpPort}` : ""}`);
  };

  const applyPaste = () => {
    try {
      const { conn: fields, password, notes: parsedNotes } = parseMssqlConnString(paste);
      onFill(fields, password);
      setNotes(parsedNotes);
      toast.success("Fields filled from the connection string");
    } catch (e) {
      setNotes([]);
      toast.error(String(e instanceof Error ? e.message : e));
    }
  };

  return (
    <div className="flex flex-col gap-2 rounded-md border border-border bg-muted/20 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium">Quick connect</span>
        <Button size="sm" variant="outline" disabled={!isTauri() || scanning} onClick={discover}>
          <RefreshCw className={cn(scanning && "animate-spin")} />
          {scanning ? "Scanning…" : `Find instances on ${scanHost}`}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setShowPaste((v) => !v)}>
          Paste a connection string
        </Button>
      </div>

      {!isTauri() && <Hint>Instance discovery needs the desktop app.</Hint>}

      {showPaste && (
        <div className="flex flex-col gap-2">
          <Textarea
            mono
            className="min-h-20 text-[12px]"
            value={paste}
            onChange={(e) => setPaste(e.target.value)}
            placeholder={'Server=HOST\\SQLEXPRESS;Database=App;Integrated Security=True\njdbc:sqlserver://host:1433;databaseName=App;user=sa;password=…'}
          />
          <div>
            <Button size="sm" variant="outline" disabled={!paste.trim()} onClick={applyPaste}>
              Fill the fields
            </Button>
          </div>
          <Hint>Accepts an SSMS / ADO.NET / JDBC string. Any password in it is kept for this session only.</Hint>
        </div>
      )}

      {notes.length > 0 && (
        <ul className="list-disc pl-4 text-[11px] text-muted-foreground">
          {notes.map((n) => <li key={n}>{n}</li>)}
        </ul>
      )}

      {scanError && <p className="text-[11px] text-destructive">{scanError}</p>}

      {instances && instances.length > 0 && (
        <div className="flex flex-col gap-1">
          {instances.map((i) => (
            <button
              key={`${i.server}\\${i.instance}`}
              onClick={() => applyInstance(i)}
              className="flex items-center gap-2 rounded border border-border px-2 py-1 text-left text-xs hover:bg-muted"
            >
              <DbIcon className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="font-medium">
                {i.instance.toLowerCase() === "mssqlserver" ? `${i.server} (default instance)` : `${i.server}\\${i.instance}`}
              </span>
              <span className="text-muted-foreground">{i.tcpPort ? `port ${i.tcpPort}` : "no TCP port"}</span>
              {i.tcpEnabled === false && <Badge variant="destructive" className="text-[10px]">TCP/IP off</Badge>}
              {i.version && <span className="ml-auto text-muted-foreground">v{i.version}</span>}
            </button>
          ))}
          <Hint>
            Found via {instances[0].source === "browser" ? "the SQL Browser" : "the local registry"}. Click one to fill Host and Port.
          </Hint>
          {instances.some((i) => i.tcpEnabled === false) && (
            <>
              <p className="text-[11px] text-destructive">
                An instance has the TCP/IP protocol disabled — it accepts Shared Memory connections (so SSMS works) but
                refuses every TCP driver, including this one. Enable TCP/IP and restart the service.
              </p>
              <Tips
                error="10061"
                domain="mssql"
                context={(() => {
                  const off = instances.find((i) => i.tcpEnabled === false);
                  return {
                    internalName: off?.internalName,
                    serviceName: serviceNameFor(off?.instance),
                    host: off?.server,
                  };
                })()}
              />
            </>
          )}
        </div>
      )}
    </div>
  );
}

function StatusBadge({ status }: { status: ConnStatus }) {
  if (status.state === "ok") {
    return (
      <Badge variant="success" className="gap-1.5">
        <span className="size-2 rounded-full bg-emerald-400 animate-live-pulse" />
        Connected
      </Badge>
    );
  }
  if (status.state === "fail") return <Badge variant="destructive" className="gap-1" title={status.error}><XCircle className="size-3" /> Failed</Badge>;
  return <Badge variant="outline" className="gap-1 text-muted-foreground"><Circle className="size-3" /> Not tested</Badge>;
}

function Hint({ children }: { children: React.ReactNode }) {
  return <p className="text-[11px] leading-snug text-muted-foreground">{children}</p>;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

function firstLine(sql: string): string {
  const s = sql.trim().split("\n")[0].slice(0, 60);
  return s + (sql.trim().length > s.length ? "…" : "");
}

function ResultView({ result, codeGen, setCodeGen, debugEvent }: { result: QueryResult; codeGen: CodeGen | null; setCodeGen: (c: CodeGen | null) => void; debugEvent: () => import("@/tools/lib/debugSession").ParsedEvent }) {
  const cols = useMemo(() => inferColumns(result), [result]);
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState<{ col: number; dir: "asc" | "desc" } | null>(null);
  const [openRow, setOpenRow] = useState<number | null>(null);
  const [gridPage, setGridPage] = useState(0);
  const [prettyCell, setPrettyCell] = useState<{ col: string; value: string } | null>(null);
  const [showChart, setShowChart] = useState(false);
  const [editingRow, setEditingRow] = useState(false);
  const [editedCells, setEditedCells] = useState<(string | null)[]>([]);

  const generated = useMemo(() => {
    if (!codeGen) return "";
    if (codeGen === "csharp-class") return toCsharpClass(cols);
    if (codeGen === "csharp-record") return toCsharpRecord(cols);
    if (codeGen === "ef-entity") return toEfEntity(cols);
    if (codeGen === "ts-interface") return toTsInterface(cols);
    return toJsonExample(result, cols);
  }, [codeGen, cols, result]);

  // Filter, then sort, keeping the original row index for the detail/INSERT view.
  const view = useMemo(() => {
    const q = filter.trim().toLowerCase();
    let rows = result.rows.map((row, idx) => ({ row, idx }));
    if (q) rows = rows.filter(({ row }) => row.some((c) => (c ?? "").toLowerCase().includes(q)));
    if (sort) {
      const { col, dir } = sort;
      rows = [...rows].sort((a, b) => {
        const av = a.row[col] ?? "", bv = b.row[col] ?? "";
        const na = Number(av), nb = Number(bv);
        const cmp = !Number.isNaN(na) && !Number.isNaN(nb) && av !== "" && bv !== "" ? na - nb : av.localeCompare(bv);
        return dir === "asc" ? cmp : -cmp;
      });
    }
    return rows;
  }, [result.rows, filter, sort]);

  const cycleSort = (col: number) =>
    setSort((cur) => (cur?.col !== col ? { col, dir: "asc" } : cur.dir === "asc" ? { col, dir: "desc" } : null));

  // Paginate the (filtered + sorted) view so we never render thousands of DOM rows at once.
  const GRID_PAGE = 100;
  const totalPages = Math.max(1, Math.ceil(view.length / GRID_PAGE));
  const pageClamped = Math.min(gridPage, totalPages - 1);
  const pageRows = view.slice(pageClamped * GRID_PAGE, pageClamped * GRID_PAGE + GRID_PAGE);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span>{result.rowCount} row{result.rowCount === 1 ? "" : "s"}</span>
        <span>· {result.elapsedMs} ms</span>
        {result.truncated && <Badge variant="warning">truncated to {result.rows.length}</Badge>}
        {result.columns.length > 0 && (
          <Input value={filter} onChange={(e) => { setFilter(e.target.value); setGridPage(0); }} placeholder="Filter rows…" className="h-7 w-40" />
        )}
        {filter && <span>{view.length} match</span>}
        {view.length > GRID_PAGE && (
          <span className="flex items-center gap-1">
            <Button size="sm" variant="ghost" className="h-6 px-1" disabled={pageClamped === 0} onClick={() => setGridPage(pageClamped - 1)}>‹</Button>
            page {pageClamped + 1}/{totalPages}
            <Button size="sm" variant="ghost" className="h-6 px-1" disabled={pageClamped >= totalPages - 1} onClick={() => setGridPage(pageClamped + 1)}>›</Button>
          </span>
        )}
        <div className="ml-auto flex gap-1">
          <Button
            size="sm"
            variant={showChart ? "secondary" : "ghost"}
            onClick={() => setShowChart((v) => !v)}
            title="Toggle numeric column chart"
          >
            Chart
          </Button>
          <AddToDebug makeEvent={debugEvent} label="Debug" variant="ghost" />
          <CopyButton value={toCsv(result)} label="Copy CSV" />
          <CopyButton value={toMarkdown(result)} label="Copy MD" />
          <CopyButton value={toTsv(result)} label="Copy TSV" />
          <Button
            size="sm"
            variant="outline"
            title="Download CSV file"
            onClick={() => downloadText("query-result.csv", toCsv(result), "text/csv")}
          >
            <Download className="size-3.5" /> CSV
          </Button>
          <CopyButton value={JSON.stringify(toObjects(result), null, 2)} label="Copy JSON" />
          <Button
            size="sm"
            variant="outline"
            title="Download JSON file"
            onClick={() => downloadText("query-result.json", JSON.stringify(toObjects(result), null, 2), "application/json")}
          >
            <Download className="size-3.5" /> JSON
          </Button>
          <Button
            size="sm"
            variant="outline"
            title="Download Excel (.xlsx) workbook"
            onClick={() => {
              const bytes = buildXlsxBytes(result.columns, result.rows);
              const blob = new Blob([bytes.buffer as ArrayBuffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              a.href = url;
              a.download = "query-result.xlsx";
              a.click();
              URL.revokeObjectURL(url);
            }}
          >
            <Download className="size-3.5" /> Excel
          </Button>
          <select
            value={codeGen ?? ""}
            onChange={(e) => setCodeGen((e.target.value || null) as CodeGen | null)}
            className="h-8 rounded-md border border-input bg-transparent px-2 text-xs"
          >
            <option value="">Generate code…</option>
            <option value="csharp-class">C# class</option>
            <option value="csharp-record">C# record</option>
            <option value="ef-entity">EF Core entity</option>
            <option value="ts-interface">TS interface</option>
            <option value="json">JSON example</option>
          </select>
        </div>
      </div>

      {generated && (
        <div className="relative rounded-md border border-border bg-secondary/30 p-3">
          <CopyButton value={generated} className="absolute right-2 top-2" />
          <pre className="mono overflow-x-auto whitespace-pre pr-16 text-xs">{generated}</pre>
        </div>
      )}

      {showChart && (() => {
        const numColIdx = result.columns.findIndex((_, ci) =>
          result.rows.some((r) => r[ci] !== null && r[ci] !== "" && !Number.isNaN(Number(r[ci]))),
        );
        if (numColIdx === -1) {
          return <div className="rounded border border-border p-3 text-xs text-muted-foreground">No numeric column found to chart.</div>;
        }
        const labelColIdx = numColIdx === 0 ? (result.columns.length > 1 ? 1 : 0) : 0;
        const pts = view.slice(0, 20).map(({ row }) => ({
          label: row[labelColIdx] ?? "—",
          val: Number(row[numColIdx]) || 0,
        }));
        const maxVal = Math.max(1, ...pts.map((p) => Math.abs(p.val)));
        return (
          <div className="rounded-md border border-border bg-secondary/20 p-3 space-y-1.5">
            <div className="text-xs font-medium text-muted-foreground">
              Chart: <span className="font-mono text-foreground">{result.columns[numColIdx]}</span> (top {pts.length} rows)
            </div>
            {pts.map((p, i) => (
              <div key={i} className="grid grid-cols-[120px_1fr_70px] items-center gap-2 text-xs">
                <span className="truncate font-mono text-muted-foreground">{p.label}</span>
                <div className="h-2.5 overflow-hidden rounded bg-secondary">
                  <div className="h-full rounded bg-primary" style={{ width: `${Math.max(2, Math.round((Math.abs(p.val) / maxVal) * 100))}%` }} />
                </div>
                <span className="text-right font-mono">{p.val}</span>
              </div>
            ))}
          </div>
        );
      })()}

      {result.columns.length > 0 ? (
        <div className="max-h-[420px] overflow-auto rounded-md border border-border">
          <table className="w-full text-sm">
            <thead className="sticky top-0 border-b border-border bg-card text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-2 py-1.5 font-medium">#</th>
                {result.columns.map((col, ci) => (
                  <th key={col} onClick={() => cycleSort(ci)} className="cursor-pointer select-none whitespace-nowrap px-3 py-1.5 font-medium hover:text-foreground" title="Click to sort">
                    {col}{sort?.col === ci ? (sort.dir === "asc" ? " ▲" : " ▼") : ""}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {pageRows.map(({ row, idx }) => (
                <tr key={idx} className={cn("cursor-pointer hover:bg-secondary/40", openRow === idx && "bg-primary/5")} onClick={() => setOpenRow(openRow === idx ? null : idx)}>
                  <td className="px-2 py-1 text-xs text-muted-foreground">{idx + 1}</td>
                  {row.map((cell, ci) => (
                    <td key={ci} className={cn("mono max-w-[360px] truncate px-3 py-1", cell === null && "italic text-muted-foreground")} title={cell ?? "NULL"}>
                      {cell === null ? "NULL" : cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {/* An empty grid under a successful query reads as a broken tool unless it
              says which of the three reasons applies. */}
          {pageRows.length === 0 && (
            <p className="p-3 text-sm text-muted-foreground">
              {result.rows.length === 0
                ? "The query ran and matched no rows."
                : `All ${result.rows.length} fetched rows are hidden by the filter "${filter}".`}
            </p>
          )}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Statement executed. {result.rowCount} row(s) affected.</p>
      )}

      {openRow !== null && result.rows[openRow] && (
        <div className="rounded-md border border-border bg-secondary/20 p-3">
          <div className="mb-2 flex items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">Row {openRow + 1}</span>
            <div className="ml-auto flex gap-1">
              <Button
                size="sm"
                variant={editingRow ? "secondary" : "outline"}
                onClick={() => {
                  if (!editingRow) setEditedCells([...result.rows[openRow]]);
                  setEditingRow((v) => !v);
                }}
              >
                {editingRow ? "Done Editing" : "Edit Cells"}
              </Button>
              {editingRow ? (
                <CopyButton value={toUpdateSql(result.columns, editedCells)} label="Copy Edited UPDATE" />
              ) : (
                <>
                  <CopyButton value={toInsert(result.columns, result.rows[openRow])} label="INSERT" />
                  <CopyButton value={toUpdateSql(result.columns, result.rows[openRow])} label="UPDATE" />
                </>
              )}
              <CopyButton value={JSON.stringify(rowObject(result, openRow), null, 2)} label="JSON" />
              <Button size="sm" variant="ghost" onClick={() => { setOpenRow(null); setEditingRow(false); }}>Close</Button>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2">
            {result.columns.map((col, ci) => {
              const rawCell = result.rows[openRow][ci];
              const isJsonLike = !!rawCell && (/^\s*\{[\s\S]*\}\s*$/.test(rawCell) || /^\s*\[[\s\S]*\]\s*$/.test(rawCell));
              const isXmlLike = !!rawCell && /^\s*<[^>]+>[\s\S]*<\/[^>]+>\s*$/.test(rawCell);
              return (
                <div key={col} className="flex items-start gap-2 text-xs">
                  <span className="min-w-32 shrink-0 text-muted-foreground">{col}</span>
                  {editingRow ? (
                    <Input
                      value={editedCells[ci] ?? ""}
                      onChange={(e) => setEditedCells((prev) => prev.map((v, idx) => (idx === ci ? e.target.value : v)))}
                      className="h-7 flex-1 font-mono text-xs"
                    />
                  ) : (
                    <span className={cn("mono break-all flex-1", rawCell === null && "italic text-muted-foreground")}>
                      {rawCell ?? "NULL"}
                    </span>
                  )}
                  {(isJsonLike || isXmlLike) && rawCell && (
                    <button
                      type="button"
                      className="shrink-0 rounded border border-border px-1 py-0.5 text-[10px] text-primary hover:bg-secondary"
                      onClick={() => {
                        if (isJsonLike) {
                          try {
                            setPrettyCell({ col, value: JSON.stringify(JSON.parse(rawCell), null, 2) });
                          } catch {
                            setPrettyCell({ col, value: rawCell });
                          }
                        } else {
                          setPrettyCell({ col, value: formatXmlSimple(rawCell) });
                        }
                      }}
                    >
                      Pretty
                    </button>
                  )}
                  {rawCell !== null && rawCell.length > 0 && (
                    <button
                      type="button"
                      className="shrink-0 rounded border border-border px-1 py-0.5 text-[10px] text-muted-foreground hover:text-foreground"
                      title="Download cell content (BLOB / text)"
                      onClick={() => downloadText(`${col}.txt`, rawCell, "application/octet-stream")}
                    >
                      Save
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          {prettyCell && (
            <div className="mt-3 rounded border border-border bg-zinc-950 p-2.5">
              <div className="mb-1 flex items-center justify-between text-[11px] text-zinc-400">
                <span className="font-mono">{prettyCell.col} (formatted)</span>
                <button type="button" className="hover:text-zinc-100" onClick={() => setPrettyCell(null)}>Close</button>
              </div>
              <pre className="max-h-48 overflow-auto font-mono text-[11px] text-emerald-300">{prettyCell.value}</pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function rowObject(r: QueryResult, idx: number): Record<string, string | null> {
  const o: Record<string, string | null> = {};
  r.columns.forEach((c, i) => (o[c] = r.rows[idx][i]));
  return o;
}

function toObjects(r: QueryResult): Record<string, string | null>[] {
  return r.rows.map((row) => {
    const o: Record<string, string | null> = {};
    r.columns.forEach((c, i) => (o[c] = row[i]));
    return o;
  });
}

function formatConnStringAs(conn: DbConnection, kind: "ado" | "jdbc" | "ef" | "cli"): string {
  const host = conn.host || "localhost";
  const db = conn.database || "db";
  const user = conn.user || "user";
  const port = conn.port || (conn.engine === "postgres" ? 5432 : conn.engine === "mysql" ? 3306 : conn.engine === "mssql" ? 1433 : 1521);
  if (kind === "cli") {
    if (conn.engine === "postgres") return `psql -h ${host} -p ${port} -U ${user} -d ${db}`;
    if (conn.engine === "mysql") return `mysql -h ${host} -P ${port} -u ${user} -p ${db}`;
    if (conn.engine === "mssql") return `sqlcmd -S ${host},${port} -U ${user} -d ${db}`;
    if (conn.engine === "sqlite") return `sqlite3 "${conn.filePath || db}"`;
    return `sqlplus ${user}@//${host}:${port}/${db}`;
  }
  if (kind === "jdbc") {
    if (conn.engine === "postgres") return `jdbc:postgresql://${host}:${port}/${db}?user=${user}`;
    if (conn.engine === "mysql") return `jdbc:mysql://${host}:${port}/${db}?user=${user}`;
    if (conn.engine === "mssql") return `jdbc:sqlserver://${host}:${port};databaseName=${db};user=${user};`;
    if (conn.engine === "sqlite") return `jdbc:sqlite:${conn.filePath || db}`;
    return `jdbc:oracle:thin:@//${host}:${port}/${db}`;
  }
  if (kind === "ef") {
    return `builder.Services.AddDbContext<AppDbContext>(o => o.Use${conn.engine === "postgres" ? "Npgsql" : conn.engine === "mysql" ? "MySql" : conn.engine === "sqlite" ? "Sqlite" : "SqlServer"}("${formatConnStringAs(conn, "ado")}"));`;
  }
  if (conn.engine === "postgres") return `Host=${host};Port=${port};Database=${db};Username=${user};Password=***`;
  if (conn.engine === "mysql") return `Server=${host};Port=${port};Database=${db};Uid=${user};Pwd=***;`;
  if (conn.engine === "sqlite") return `Data Source=${conn.filePath || db}`;
  return `Server=${host},${port};Database=${db};User Id=${user};Password=***;TrustServerCertificate=True;`;
}

function formatXmlSimple(xml: string): string {
  let indent = 0;
  return xml
    .replace(/>\s*</g, ">\n<")
    .split("\n")
    .map((node) => {
      if (node.match(/^<\/\w/)) indent = Math.max(0, indent - 1);
      const pad = "  ".repeat(indent);
      if (node.match(/^<\w[^>]*[^/]>.*$/) && !node.includes("</")) indent++;
      return `${pad}${node}`;
    })
    .join("\n");
}

function bindSqlParams(sqlText: string, paramsRaw: string): string {
  const trimmed = paramsRaw.trim();
  if (!trimmed) return sqlText;
  let out = sqlText;
  for (const pair of trimmed.split(",")) {
    const eq = pair.indexOf("=");
    if (eq === -1) continue;
    const key = pair.slice(0, eq).trim();
    const val = pair.slice(eq + 1).trim();
    if (!key) continue;
    const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(`${escapedKey}\\b`, "g"), val);
  }
  return out;
}

function toUpdateSql(columns: string[], row: (string | null)[]): string {
  const lit = (v: string | null) => (v === null ? "NULL" : `'${v.replace(/'/g, "''")}'`);
  const setClause = columns.slice(1).map((c, i) => `${c} = ${lit(row[i + 1] ?? null)}`).join(", ");
  const whereCol = columns[0] ?? "id";
  return `UPDATE table_name SET ${setClause || `${whereCol} = ${lit(row[0] ?? null)}`} WHERE ${whereCol} = ${lit(row[0] ?? null)};`;
}

function DbBackupAndImport({
  engine,
  database,
  onLoadSql,
}: {
  engine: DbEngine;
  database: string;
  onLoadSql: (sql: string) => void;
}) {
  const [backupPath, setBackupPath] = useState(`C:\\backups\\${database}.bak`);
  const [csvTable, setCsvTable] = useState("imported_rows");
  const [csvInput, setCsvInput] = useState("id,name,role\n1,Alice,admin\n2,Bob,user");
  const [procName, setProcName] = useState("dbo.sp_GetUsers");
  const [procParams, setProcParams] = useState("@Active=1, @Limit=50");
  const [migrations, setMigrations] = useState<{ id: string; name: string; sql: string; applied: boolean }[]>([
    { id: "m1", name: "V001__init.sql", sql: "CREATE TABLE migrations_log (id INT PRIMARY KEY, applied_at TIMESTAMP);", applied: false },
  ]);

  const backupScript =
    engine === "mssql"
      ? `BACKUP DATABASE [${database}] TO DISK = N'${backupPath}' WITH FORMAT, MEDIANAME = 'DevHelperBackup', NAME = 'Full Backup of ${database}';`
      : engine === "postgres"
        ? `-- Run in terminal:\npg_dump -Fc -f "${backupPath}" "${database}"`
        : engine === "mysql"
          ? `-- Run in terminal:\nmysqldump -u root -p "${database}" > "${backupPath}.sql"`
          : `-- Run in sqlite3 CLI:\n.backup '${backupPath}'`;

  const restoreScript =
    engine === "mssql"
      ? `-- REVIEW CAREFULLY BEFORE RUNNING (DESTRUCTIVE)\nRESTORE DATABASE [${database}] FROM DISK = N'${backupPath}' WITH REPLACE, RECOVERY;\n\n-- Temporal table deleted-row recovery (if system-versioned):\nSELECT * FROM dbo.YourTable FOR SYSTEM_TIME AS OF '2026-01-01T00:00:00';`
      : engine === "postgres"
        ? `-- REVIEW CAREFULLY BEFORE RUNNING (DESTRUCTIVE)\npg_restore -d "${database}" --clean --if-exists "${backupPath}"`
        : engine === "mysql"
          ? `-- REVIEW CAREFULLY BEFORE RUNNING (DESTRUCTIVE)\nmysql -u root -p "${database}" < "${backupPath}.sql"`
          : `-- REVIEW CAREFULLY BEFORE RUNNING\n.restore '${backupPath}'`;

  const generatedImportSql = useMemo(() => {
    const lines = csvInput.trim().split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) return "-- Paste CSV with header + at least 1 row";
    const cols = lines[0].split(",").map((c) => c.trim().replace(/[^a-zA-Z0-9_]/g, "_") || "col");
    const ddl = `CREATE TABLE ${csvTable} (\n  ${cols.map((c) => `${c} VARCHAR(255)`).join(",\n  ")}\n);`;
    const inserts = lines.slice(1).map((line) => {
      const vals = line.split(",").map((v) => `'${v.trim().replace(/'/g, "''")}'`);
      return `INSERT INTO ${csvTable} (${cols.join(", ")}) VALUES (${vals.join(", ")});`;
    });
    return `${ddl}\n\n${inserts.join("\n")}`;
  }, [csvInput, csvTable]);

  return (
    <div className="space-y-4 overflow-y-auto pr-1 text-xs">
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="space-y-2 rounded-lg border border-border bg-card p-3">
          <div className="flex items-center justify-between">
            <span className="font-semibold">Backup Script ({engine})</span>
            <div className="flex gap-1">
              <CopyButton value={backupScript} label="Copy" />
              {engine === "mssql" && (
                <Button size="sm" variant="secondary" className="h-7 text-xs" onClick={() => onLoadSql(backupScript)}>
                  Open in Editor
                </Button>
              )}
            </div>
          </div>
          <Input value={backupPath} onChange={(e) => setBackupPath(e.target.value)} className="h-8 font-mono text-xs" />
          <pre className="overflow-auto rounded bg-zinc-950 p-2.5 font-mono text-[11px] text-emerald-300">{backupScript}</pre>
        </div>

        <div className="space-y-2 rounded-lg border border-amber-500/40 bg-card p-3">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-amber-400">Restore &amp; Recovery Guidance (Review Only)</span>
            <CopyButton value={restoreScript} label="Copy" />
          </div>
          <pre className="overflow-auto rounded bg-zinc-950 p-2.5 font-mono text-[11px] text-amber-200">{restoreScript}</pre>
        </div>
      </div>

      <div className="space-y-2 rounded-lg border border-border bg-card p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold">CSV → CREATE TABLE + INSERT Generator</span>
          <div className="flex items-center gap-2">
            <Input value={csvTable} onChange={(e) => setCsvTable(e.target.value)} className="h-7 w-40 font-mono text-xs" placeholder="Table name" />
            <CopyButton value={generatedImportSql} label="Copy SQL" />
            <Button size="sm" variant="secondary" className="h-7 text-xs" onClick={() => onLoadSql(generatedImportSql)}>
              Load in Editor
            </Button>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <Textarea value={csvInput} onChange={(e) => setCsvInput(e.target.value)} rows={6} className="font-mono text-xs" />
          <Textarea value={generatedImportSql} readOnly rows={6} className="font-mono text-xs bg-secondary/20" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="space-y-2 rounded-lg border border-border bg-card p-3">
          <div className="flex items-center justify-between">
            <span className="font-semibold">Stored Procedure Runner</span>
            <Button
              size="sm"
              variant="secondary"
              className="h-7 text-xs"
              onClick={() => {
                const callSql = engine === "mssql" ? `EXEC ${procName} ${procParams};` : `CALL ${procName}(${procParams});`;
                onLoadSql(callSql);
              }}
            >
              Load in Editor
            </Button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Input value={procName} onChange={(e) => setProcName(e.target.value)} placeholder="Procedure name" className="h-8 font-mono text-xs" />
            <Input value={procParams} onChange={(e) => setProcParams(e.target.value)} placeholder="Parameters" className="h-8 font-mono text-xs" />
          </div>
        </div>

        <div className="space-y-2 rounded-lg border border-border bg-card p-3">
          <div className="flex items-center justify-between">
            <span className="font-semibold">Migration Helper ({migrations.filter((m) => m.applied).length}/{migrations.length} applied)</span>
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs"
              onClick={() =>
                setMigrations((prev) => [
                  ...prev,
                  { id: String(Date.now()), name: `V00${prev.length + 1}__migration.sql`, sql: "-- SQL migration", applied: false },
                ])
              }
            >
              + Add Migration
            </Button>
          </div>
          <div className="space-y-1.5">
            {migrations.map((m) => (
              <div key={m.id} className="flex items-center justify-between gap-2 rounded border border-border/60 px-2 py-1">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={m.applied}
                    onChange={(e) => setMigrations((prev) => prev.map((x) => (x.id === m.id ? { ...x, applied: e.target.checked } : x)))}
                  />
                  <span className={cn("font-mono", m.applied && "line-through text-muted-foreground")}>{m.name}</span>
                </label>
                <Button size="sm" variant="ghost" className="h-6 px-2 text-[11px]" onClick={() => onLoadSql(m.sql)}>
                  Open
                </Button>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="space-y-2 rounded-lg border border-border bg-card p-3">
          <div className="flex items-center justify-between">
            <span className="font-semibold">Index Insights ({engine})</span>
            <Button
              size="sm"
              variant="secondary"
              className="h-7 text-xs"
              onClick={() => {
                const idxSql =
                  engine === "mssql"
                    ? `SELECT TOP 20 OBJECT_NAME(d.object_id) AS table_name, d.equality_columns, d.included_columns, s.user_seeks\nFROM sys.dm_db_missing_index_details d\nJOIN sys.dm_db_missing_index_groups g ON d.index_handle = g.index_handle\nJOIN sys.dm_db_missing_index_group_stats s ON g.index_group_handle = s.group_handle\nORDER BY s.user_seeks DESC;`
                    : engine === "postgres"
                      ? `SELECT relname AS table_name, indexrelname AS index_name, idx_scan, pg_size_pretty(pg_relation_size(indexrelid)) AS index_size\nFROM pg_stat_user_indexes\nORDER BY idx_scan ASC LIMIT 20;`
                      : `SELECT object_schema, object_name, index_name FROM performance_schema.table_io_waits_summary_by_index_usage WHERE index_name IS NOT NULL AND count_star = 0 LIMIT 20;`;
                onLoadSql(idxSql);
              }}
            >
              Load Index DMV Query
            </Button>
          </div>
          <p className="text-[11px] text-muted-foreground">
            Inspect missing or unused indexes using engine DMVs / catalog stats.
          </p>
        </div>

        <div className="space-y-2 rounded-lg border border-border bg-card p-3">
          <div className="font-semibold">Oracle Instant Client Setup</div>
          <p className="text-[11px] text-muted-foreground">
            Oracle support is feature-gated in Rust (`cargo build --features oracle`). Install Oracle Instant Client (ODPI-C) on PATH, then use Service Name or SID mode.
          </p>
        </div>
      </div>
    </div>
  );
}

function toCsv(r: QueryResult): string {
  const esc = (v: string | null) => {
    const s = v ?? "";
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const head = r.columns.map(esc).join(",");
  const body = r.rows.map((row) => row.map(esc).join(",")).join("\n");
  return `${head}\n${body}`;
}

function toTsv(r: QueryResult): string {
  const esc = (v: string | null) => (v ?? "").replace(/[\t\r\n]/g, " ");
  return [r.columns.map(esc).join("\t"), ...r.rows.map((row) => row.map(esc).join("\t"))].join("\n");
}

function toMarkdown(r: QueryResult): string {
  const esc = (v: string | null) => (v === null ? "*NULL*" : v.replace(/\|/g, "\\|").replace(/\r?\n/g, " "));
  const head = `| ${r.columns.map(esc).join(" | ")} |`;
  const sep = `| ${r.columns.map(() => "---").join(" | ")} |`;
  const body = r.rows.map((row) => `| ${row.map(esc).join(" | ")} |`).join("\n");
  return `${head}\n${sep}\n${body}`;
}

function downloadText(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
