import { useEffect, useMemo, useRef, useState } from "react";
import { Bot, ExternalLink, Send, Settings as SettingsIcon, Sparkles, Square, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Markdown } from "@/components/Markdown";
import { CopyButton } from "@/components/CopyButton";
import { aiDestinationLabel, AiNotConfiguredError, aiStreamChat, type ChatMessage } from "@/lib/ai";
import { useAiStore } from "@/stores/useAiStore";
import { useAppStore } from "@/stores/useAppStore";
import { usePlatformStore } from "@/stores/usePlatformStore";
import { useProjectStore } from "@/stores/useProjectStore";
import { useLogBus, type LogEntry } from "@/lib/logBus";

const TOOL_SUGGESTIONS: Record<string, string[]> = {
  "api-tester": ["Generate sample JSON request & cURL", "Diagnose last 4xx/5xx API error", "Write response assertions"],
  "database-toolkit": ["Optimize my current SQL query", "Suggest missing indexes for schema", "Explain this execution error"],
  docker: ["Diagnose container crash/exit logs", "Generate hardened multi-stage Dockerfile", "Write docker-compose healthchecks"],
  "nginx-studio": ["Audit my reverse proxy security headers", "Debug 502 Bad Gateway routing", "Add WebSocket & rate limiting rules"],
  redis: ["Diagnose high memory / eviction keys", "Recommend TTL & cache invalidation strategy", "Explain Slowlog bottlenecks"],
  "kafka-inspector": ["Diagnose consumer group lag", "Recommend partitioning & retry/DLQ strategy", "Generate sample Avro/JSON event"],
  "code-diff": ["Summarize breaking changes in this diff", "Review modified hunks for bugs & security risks", "Generate clean PR summary"],
  "diagram-studio": ["Generate C4 / Sequence Mermaid diagram", "Document system architecture & failure modes", "Add async retry/DLQ flows"],
  "er-migration": ["Review migration for destructive data loss", "Generate safe expand-and-contract steps", "Suggest foreign key indexes"],
  "git-workbench": ["Draft Conventional Commit message for changes", "Review staged diff for regressions", "Explain how to resolve merge conflict safely"],
  "file-explorer": ["Explain project architecture & entry points", "Identify outdated configs or large files", "Locate authentication & API routes"],
  terminal: ["Explain last command error & fix", "Write PowerShell / CMD one-liner for this task", "Check open ports & running services safely"],
  "log-viewer": ["Summarize recurring ERROR patterns", "Identify root cause from stack traces", "Suggest log filtering regex"],
  "custom-browser": ["Summarize current webpage & stack", "Extract API endpoints & generate tests", "Review DOM & console errors"],
  "rag-playground": ["Recommend optimal chunk size & overlap", "Diagnose low vector retrieval similarity", "Design hybrid BM25 + semantic pipeline"],
  "ssh-manager": ["Troubleshoot SSH key / tunnel permission denied", "Explain local vs remote port forwarding", "Secure sshd_config hardening checklist"],
  "workspace-cleaner": ["Identify safe cleanable build caches", "Explain impact of deleting target/bin/node_modules", "Generate .gitignore rules"],
  "healthcare-studio": ["Map business workflow to FHIR R4 resources & X12", "Identify HIPAA/PHI boundary risks", "Generate synthetic HL7/FHIR test bundle"],
  "fhir-toolkit": ["Validate US Core mandatory elements & extensions", "Generate Bundle transaction payload", "Explain SMART on FHIR scopes"],
  "hl7-toolkit": ["Explain HL7 v2 segment/field mapping", "Diagnose ACK/NACK AE rejection error", "Map ADT/ORU to FHIR Patient/Observation"],
};

interface Props {
  toolId: string;
  toolTitle: string;
  toolDescription: string;
}

export function ContextualAiDrawer({ toolId, toolTitle, toolDescription }: Props) {
  const {
    contextualAiOpen,
    setContextualAiOpen,
    toolSnapshots,
    executionMode,
    recordAudit,
    aiDrawerPromptDraft,
    setAiDrawerPromptDraft,
    contextualAiChats,
    appendContextualAiMessage,
    clearContextualAiChat,
  } = usePlatformStore();
  const configured = useAiStore((s) => s.isConfigured());
  const openView = useAppStore((s) => s.openView);
  const openTool = useAppStore((s) => s.openTool);
  const activeProject = useProjectStore((s) => s.profiles.find((p) => p.id === s.activeId));
  const logs = useLogBus();
  const recentLogs = useMemo(
    () => logs.filter((e) => e.source === toolId || e.level === "error").slice(-6),
    [logs, toolId]
  );

  const [input, setInput] = useState("");
  const messages = contextualAiChats[toolId] ?? [];
  const [streamingText, setStreamingText] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const abortRef = useRef<AbortController | null>(null);

  const snapshot = toolSnapshots[toolId];

  useEffect(() => {
    if (aiDrawerPromptDraft && contextualAiOpen) {
      setInput(aiDrawerPromptDraft);
      setAiDrawerPromptDraft(null);
    }
  }, [aiDrawerPromptDraft, contextualAiOpen, setAiDrawerPromptDraft]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const suggestions = useMemo(
    () =>
      TOOL_SUGGESTIONS[toolId] ?? [
        `Explain how to use ${toolTitle}`,
        "Generate realistic sample data & test input",
        "Analyze current context & troubleshoot errors",
      ],
    [toolId, toolTitle]
  );

  if (!contextualAiOpen) return null;

  const sendPrompt = async (text?: string) => {
    const query = (text ?? input).trim();
    if (!query || loading) return;

    setError("");
    if (!text) setInput("");
    const nextHistory = [...messages, { role: "user" as const, content: query }];
    appendContextualAiMessage(toolId, { role: "user", content: query });
    setLoading(true);
    setStreamingText("");

    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;

    const contextBlock = [
      `Active Tool: ${toolTitle} (${toolId})`,
      `Tool Purpose: ${toolDescription}`,
      `Agent Execution Mode: ${executionMode}`,
      activeProject ? `Project Profile: ${activeProject.name} (${activeProject.technologies.join(", ")})` : "",
      snapshot ? `Active Tool State: ${snapshot.summary}\n${snapshot.payload ?? ""}${snapshot.error ? `\nLatest Error: ${snapshot.error}` : ""}` : "",
      recentLogs.length > 0
        ? `Recent Telemetry/Logs:\n${recentLogs.map((l: LogEntry) => `[${l.level}] ${l.source}: ${l.message}`).join("\n")}`
        : "",
    ]
      .filter(Boolean)
      .join("\n");

    const systemMsg: ChatMessage = {
      role: "system",
      content:
        "You are DevHelper Contextual AI Copilot embedded directly inside the active developer tool. Be concise, technical, security-conscious (never fabricate execution results, distinguish verified facts vs assumptions, and do not suggest sending secrets or real PHI to external services).\n\n" +
        contextBlock,
    };

    try {
      const reply = await aiStreamChat(
        [systemMsg, ...nextHistory.slice(-8)],
        (partial) => setStreamingText(partial),
        { signal: ac.signal }
      );
      appendContextualAiMessage(toolId, { role: "assistant", content: reply });
      setStreamingText("");
      recordAudit({
        actor: "ai_agent",
        toolId,
        action: "contextual_copilot_query",
        detail: `Query (${query.slice(0, 80)})`,
        mode: executionMode,
        status: "completed",
      });
    } catch (err) {
      if (!ac.signal.aborted) {
        setError(err instanceof AiNotConfiguredError ? err.message : (err as Error).message);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <aside className="flex h-full w-80 xl:w-96 shrink-0 flex-col border-l border-border bg-card/85 backdrop-blur animate-tool-enter">
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
        <div className="flex items-center gap-2 min-w-0">
          <Bot className="size-4 shrink-0 text-fuchsia-400" />
          <span className="truncate text-xs font-semibold">AI Copilot · {toolTitle}</span>
        </div>
        <div className="flex items-center gap-1">
          <Button
            size="icon"
            variant="ghost"
            className="h-6 w-6"
            title="Open full AI Agent Orchestrator"
            onClick={() => openTool("ai-agent-hub")}
          >
            <ExternalLink className="size-3.5" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="h-6 w-6"
            title="Clear copilot chat"
            onClick={() => {
              clearContextualAiChat(toolId);
              setError("");
            }}
          >
            <Trash2 className="size-3.5" />
          </Button>
          <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => setContextualAiOpen(false)}>
            <X className="size-3.5" />
          </Button>
        </div>
      </div>

      <div className="border-b border-border/70 bg-muted/25 px-3 py-1.5 text-[11px] text-muted-foreground flex items-center justify-between">
        <span className="truncate">
          Context: {snapshot ? snapshot.summary : activeProject ? activeProject.name : toolId}
        </span>
        <Badge variant="outline" className="ml-1 text-[9px] uppercase">
          {executionMode.replace("_", " ")}
        </Badge>
      </div>

      {!configured && (
        <div className="m-2 rounded-md border border-warning/40 bg-warning/10 p-2 text-xs flex items-center justify-between gap-2">
          <span>Configure an AI provider to run Copilot.</span>
          <Button size="sm" variant="outline" className="h-6 text-[11px]" onClick={() => openView({ kind: "settings" })}>
            <SettingsIcon className="mr-1 size-3" /> Setup
          </Button>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-auto p-3 space-y-3">
        {messages.length === 0 && !streamingText && (
          <div className="space-y-2">
            <p className="text-xs text-muted-foreground">
              Ask about <strong className="text-foreground">{toolTitle}</strong> or run a quick contextual prompt:
            </p>
            <div className="space-y-1.5">
              {suggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={!configured || loading}
                  onClick={() => void sendPrompt(s)}
                  className="flex w-full items-center gap-2 rounded-md border border-border bg-background/60 px-2.5 py-2 text-left text-xs hover:bg-muted/60 disabled:opacity-50"
                >
                  <Sparkles className="size-3.5 shrink-0 text-fuchsia-400" />
                  <span>{s}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m, idx) => (
          <div
            key={idx}
            className={
              m.role === "user"
                ? "ml-6 rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-xs"
                : "rounded-lg border border-border bg-background/80 p-2.5 text-xs"
            }
          >
            {m.role === "user" ? (
              <div className="whitespace-pre-wrap">{m.content}</div>
            ) : (
              <div className="space-y-2">
                <div className="flex justify-end">
                  <CopyButton value={m.content} />
                </div>
                <Markdown content={m.content} />
              </div>
            )}
          </div>
        ))}

        {streamingText && (
          <div className="rounded-lg border border-border bg-background/80 p-2.5 text-xs">
            <Markdown content={streamingText} />
          </div>
        )}

        {error && <div className="rounded-md border border-destructive/40 bg-destructive/10 p-2 text-xs text-destructive">{error}</div>}
      </div>

      <div className="border-t border-border p-2.5 space-y-1.5">
        <div className="text-[10px] text-muted-foreground truncate">Target: {aiDestinationLabel()}</div>
        <div className="flex gap-1.5">
          <Textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void sendPrompt();
              }
            }}
            placeholder={`Ask Copilot about ${toolTitle}...`}
            className="min-h-[54px] max-h-28 text-xs resize-none"
          />
          {loading ? (
            <Button size="icon" variant="destructive" onClick={() => abortRef.current?.abort()} title="Stop generation">
              <Square className="size-3.5" />
            </Button>
          ) : (
            <Button size="icon" disabled={!configured || !input.trim()} onClick={() => void sendPrompt()} title="Send">
              <Send className="size-3.5" />
            </Button>
          )}
        </div>
      </div>
    </aside>
  );
}
