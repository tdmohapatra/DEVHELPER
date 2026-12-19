import { useCallback, useEffect, useState } from "react";
import { Database, Search, Sparkles, Server, Play, Square, FolderOpen, Trash2 } from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { NativeNotice } from "@/components/NativeNotice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { CopyButton } from "@/components/CopyButton";
import { toast } from "@/components/ui/toast";
import { invokeNative, isTauri } from "@/lib/platform";
import { usePlatformStore } from "@/stores/usePlatformStore";

interface RagStats {
  chunkCount: number;
  fileCount: number;
  rootPath: string;
  indexedAt: number;
}

interface RagHit {
  id: number;
  path: string;
  relPath: string;
  startLine: number;
  endLine: number;
  score: number;
  content: string;
}

interface McpStatus {
  running: boolean;
  port: number | null;
  endpoint: string;
  requestCount: number;
}

export function McpRagTool() {
  const { activeProfile, setContextualAiOpen, setAiDrawerPromptDraft, setToolSnapshot } =
    usePlatformStore();

  const [tab, setTab] = useState<"rag" | "mcp">("rag");
  const [rootPath, setRootPath] = useState(
    () => activeProfile?.path || "D:\\WORK ZONE\\MY PROJ\\DEV HELPER TOOL\\DEVHELPER",
  );
  const [stats, setStats] = useState<RagStats | null>(null);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<RagHit[]>([]);
  const [indexing, setIndexing] = useState(false);

  const [mcpPort, setMcpPort] = useState("9390");
  const [mcpStatus, setMcpStatus] = useState<McpStatus>({
    running: false,
    port: null,
    endpoint: "Stopped",
    requestCount: 0,
  });

  const refresh = useCallback(async () => {
    if (!isTauri()) return;
    try {
      const [st, mcp] = await Promise.all([
        invokeNative<RagStats>("rag_index_stats"),
        invokeNative<McpStatus>("mcp_server_status"),
      ]);
      setStats(st);
      setMcpStatus(mcp);
    } catch {
      // ignore poll error
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const indexRepo = async () => {
    if (!isTauri()) return;
    setIndexing(true);
    try {
      const res = await invokeNative<RagStats>("rag_index_workspace", { root: rootPath });
      setStats(res);
      toast.success(`Indexed ${res.chunkCount} chunks across ${res.fileCount} source files`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setIndexing(false);
    }
  };

  const runSearch = async () => {
    if (!query.trim()) return;
    try {
      const res = await invokeNative<RagHit[]>("rag_query_workspace", { query, topK: 8 });
      setHits(res);
      setToolSnapshot("mcp-rag", {
        summary: `Code RAG "${query}" -> ${res.length} ranked chunks`,
        payload: res.slice(0, 4).map((h) => `${h.relPath}:${h.startLine}-${h.endLine}\n${h.content}`).join("\n\n"),
      });
      if (res.length === 0) toast.info("No indexed chunks matched that query.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const toggleMcp = async () => {
    try {
      const st = mcpStatus.running
        ? await invokeNative<McpStatus>("stop_mcp_server")
        : await invokeNative<McpStatus>("start_mcp_server", { port: Number(mcpPort) || 9390 });
      setMcpStatus(st);
      toast.info(st.running ? `MCP Server ready at ${st.endpoint}` : "MCP Server stopped");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const clientConfigSnippet = JSON.stringify(
    {
      mcpServers: {
        devhelper: {
          url: `http://127.0.0.1:${mcpStatus.port ?? (mcpPort || "9390")}/mcp`,
          transport: "http-jsonrpc",
        },
      },
    },
    null,
    2,
  );

  return (
    <ToolShell
      toolId="mcp-rag"
      title="Local Codebase RAG & MCP Server Studio"
      description="Index your repository into local SQLite for grounded AI Q&A, and expose DevHelper capabilities over a local MCP JSON-RPC endpoint for Cursor / VS Code / Antigravity."
      requiresNative
      fullBleed
      actions={
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant={tab === "rag" ? "default" : "outline"} onClick={() => setTab("rag")}>
            <Database className="size-3.5" /> Codebase RAG
          </Button>
          <Button size="sm" variant={tab === "mcp" ? "default" : "outline"} onClick={() => setTab("mcp")}>
            <Server className="size-3.5" /> MCP Server {mcpStatus.running ? `(:${mcpStatus.port})` : ""}
          </Button>
        </div>
      }
    >
      <div className="flex h-full min-h-0 flex-col p-3 gap-3">
        {!isTauri() && <NativeNotice what="SQLite codebase RAG indexing & local MCP HTTP JSON-RPC server" />}

        {tab === "rag" ? (
          <>
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-3 text-xs">
              <Input value={rootPath} onChange={(e) => setRootPath(e.target.value)} className="h-8 min-w-[240px] flex-1 font-mono text-xs" />
              {isTauri() && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    const p = await invokeNative<string | null>("pick_folder", { title: "Select Repository to Index" });
                    if (p) setRootPath(p);
                  }}
                >
                  <FolderOpen className="size-3.5" /> Browse
                </Button>
              )}
              <Button size="sm" disabled={indexing || !isTauri()} onClick={() => void indexRepo()}>
                {indexing ? "Indexing…" : "Index Workspace"}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="text-destructive"
                onClick={async () => {
                  await invokeNative("rag_clear_index");
                  setHits([]);
                  await refresh();
                }}
              >
                <Trash2 className="size-3.5" />
              </Button>
              {stats && (
                <Badge variant="outline">
                  {stats.chunkCount} chunks · {stats.fileCount} files
                </Badge>
              )}
            </div>

            <div className="flex gap-2">
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && void runSearch()}
                placeholder="Ask or search your indexed codebase (e.g. git_exec authentication, database retry logic)…"
                className="h-9 flex-1 text-xs"
              />
              <Button size="sm" onClick={() => void runSearch()} disabled={!query.trim()}>
                <Search className="size-3.5" /> Retrieve Chunks
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={hits.length === 0}
                onClick={() => {
                  const ctx = hits
                    .slice(0, 5)
                    .map((h) => `### ${h.relPath} (lines ${h.startLine}-${h.endLine})\n\`\`\`\n${h.content}\n\`\`\``)
                    .join("\n\n");
                  setAiDrawerPromptDraft(`Answer this question using ONLY the retrieved repository code chunks below.\n\nQuestion: ${query}\n\n${ctx}`);
                  setContextualAiOpen(true);
                }}
              >
                <Sparkles className="size-3.5 text-fuchsia-400" /> Ask AI With Context
              </Button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto space-y-2">
              {hits.map((h) => (
                <div key={h.id} className="rounded-lg border border-border bg-card p-3 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-semibold text-primary">
                      {h.relPath} <span className="text-muted-foreground">:{h.startLine}-{h.endLine}</span>
                    </span>
                    <Badge variant="secondary" className="font-mono text-[10px]">score {h.score.toFixed(1)}</Badge>
                  </div>
                  <pre className="max-h-52 overflow-auto rounded bg-zinc-950 p-2 font-mono text-[11px]">{h.content}</pre>
                </div>
              ))}
              {hits.length === 0 && (
                <div className="py-12 text-center text-xs text-muted-foreground">
                  Index your workspace once, then search symbols/concepts or ask AI grounded in your actual source files.
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2 text-xs">
            <div className="rounded-lg border border-border bg-card p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">DevHelper MCP Endpoint</span>
                <Badge variant={mcpStatus.running ? "success" : "outline"}>{mcpStatus.endpoint}</Badge>
              </div>
              <p className="text-muted-foreground">
                Exposes `devhelper_rag_search`, `devhelper_workspace_grep`, `devhelper_live_metrics`, and `devhelper_list_flows` over local HTTP JSON-RPC 2.0 (`MCP 2024-11-05`).
              </p>
              <div className="flex items-center gap-2">
                <Input value={mcpPort} onChange={(e) => setMcpPort(e.target.value)} disabled={mcpStatus.running} className="h-8 w-24 font-mono text-xs" />
                <Button size="sm" variant={mcpStatus.running ? "destructive" : "default"} onClick={() => void toggleMcp()} disabled={!isTauri()}>
                  {mcpStatus.running ? <Square className="size-3.5" /> : <Play className="size-3.5" />}
                  {mcpStatus.running ? "Stop MCP Server" : "Start MCP Server"}
                </Button>
                <Badge variant="secondary">{mcpStatus.requestCount} RPC calls</Badge>
              </div>
            </div>

            <div className="rounded-lg border border-border bg-card p-4 space-y-2">
              <div className="flex items-center justify-between font-semibold">
                <span>MCP Client Configuration Snippet</span>
                <CopyButton value={clientConfigSnippet} size="sm" variant="ghost" />
              </div>
              <pre className="rounded bg-zinc-950 p-3 font-mono text-[11px]">{clientConfigSnippet}</pre>
            </div>
          </div>
        )}
      </div>
    </ToolShell>
  );
}
