import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bot,
  Plus,
  Send,
  Square,
  RotateCcw,
  Trash2,
  Pencil,
  Check,
  X,
  Download,
  Paperclip,
  PanelLeftClose,
  PanelLeftOpen,
  Settings2,
  Sparkles,
  FolderKanban,
  KeyRound,
  Eye,
  EyeOff,
  FileCode2,
  ShieldAlert,
} from "lucide-react";
import { detectPotentialSecrets, redactPromptSecrets } from "@/lib/secrets";
import { ToolShell } from "@/components/ToolShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { CopyButton } from "@/components/CopyButton";
import { Markdown } from "@/components/Markdown";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { isTauri } from "@/lib/platform";
import { aiDestinationLabel, aiStreamChat, type ChatMessage } from "@/lib/ai";
import { AI_PROVIDER_MODELS, useAiStore, type AiConversation, type AiProvider } from "@/stores/useAiStore";
import { useProjectStore } from "@/stores/useProjectStore";

interface SystemPreset {
  id: string;
  label: string;
  prompt: string;
  starter: string;
}

const PRESETS: SystemPreset[] = [
  {
    id: "general",
    label: "Full-Stack Architect",
    prompt: "You are a principal full-stack software architect. Give clear, concise, production-grade answers using Markdown headings, tables, callouts (> [!NOTE], > [!WARNING]), and well-structured code blocks.",
    starter: "Design a resilient outbox pattern in .NET 10 with EF Core and RabbitMQ.",
  },
  {
    id: "codegen",
    label: "Code Gen & Explain",
    prompt: "Generate clean, idiomatic, well-typed code with brief explanations of edge cases and complexity. Use fenced code blocks with accurate language tags.",
    starter: "Write a typed React hook for debounced search with AbortController cancellation.",
  },
  {
    id: "debug",
    label: "Debug & Optimize",
    prompt: "Diagnose bugs, memory/CPU bottlenecks, N+1 queries, and race conditions. Identify root cause first, then provide the minimal verified fix.",
    starter: "Analyze why an async EF Core query causes DbContext concurrency exceptions.",
  },
  {
    id: "sql",
    label: "SQL Architect",
    prompt: "You are a senior database performance engineer (SQL Server, PostgreSQL, MySQL, Oracle). Write optimized SQL, explain execution plans, indexing strategies, and warn on lock/isolation risks.",
    starter: "Write a PostgreSQL keyset-paginated query with composite index recommendation.",
  },
  {
    id: "apidocs",
    label: "API Docs & Contracts",
    prompt: "Generate clear OpenAPI 3.1 specs, request/response JSON payloads, status code tables, and curl examples.",
    starter: "Generate OpenAPI documentation for a paginated Orders REST endpoint with JWT auth.",
  },
  {
    id: "error",
    label: "Error Troubleshooter",
    prompt: "Analyze stack traces, HTTP errors, Docker/NGINX logs, and environment issues. Structure output into: Root Cause, Immediate Fix, Prevention.",
    starter: "Troubleshoot: System.InvalidOperationException: Cannot consume scoped service from singleton.",
  },
];

function downloadFile(filename: string, content: string, mime = "text/plain;charset=utf-8") {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function AiAssistant() {
  const ai = useAiStore();
  const profiles = useProjectStore((s) => s.profiles);

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [configOpen, setConfigOpen] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [searchChats, setSearchChats] = useState("");
  const [input, setInput] = useState("");
  const [attachedFile, setAttachedFile] = useState<{ name: string; content: string } | null>(null);
  const [streaming, setStreaming] = useState(false);
  const [editingChatId, setEditingChatId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<AiConversation | null>(null);
  const [secretBypass, setSecretBypass] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    ai.hydrateVaultKeys();
    // Ensure at least one chat exists on first visit.
    if (useAiStore.getState().conversations.length === 0) {
      useAiStore.getState().newChat("general", "New Chat");
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const activeChat = useMemo(
    () => ai.conversations.find((c) => c.id === ai.activeChatId) ?? ai.conversations[0] ?? null,
    [ai.conversations, ai.activeChatId],
  );

  const filteredChats = useMemo(() => {
    const q = searchChats.trim().toLowerCase();
    if (!q) return ai.conversations;
    return ai.conversations.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.messages.some((m) => m.content.toLowerCase().includes(q)),
    );
  }, [ai.conversations, searchChats]);

  useEffect(() => {
    if (typeof scrollRef.current?.scrollTo === "function") {
      scrollRef.current.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
    }
  }, [activeChat?.messages.length, streaming]);

  const activePreset = PRESETS.find((p) => p.id === (activeChat?.presetId ?? "general")) ?? PRESETS[0];
  const activeProject = profiles.find((p) => p.id === activeChat?.projectId);
  const chatProvider: AiProvider = activeChat?.provider ?? ai.provider;
  const chatModel: string = activeChat?.model || (
    chatProvider === "ollama" ? ai.ollamaModel :
    chatProvider === "openai" ? ai.openaiModel :
    chatProvider === "anthropic" ? ai.anthropicModel :
    chatProvider === "gemini" ? ai.geminiModel :
    chatProvider === "groq" ? ai.groqModel :
    chatProvider === "deepseek" ? ai.deepseekModel :
    chatProvider === "openrouter" ? ai.openrouterModel : ai.mistralModel
  );

  const estimatedTokens = useMemo(() => {
    const msgChars = (activeChat?.messages ?? []).reduce((sum, m) => sum + m.content.length, 0);
    const totalChars = activePreset.prompt.length + msgChars + input.length + (attachedFile?.content.slice(0, 24000).length ?? 0);
    return Math.ceil(totalChars / 4);
  }, [activeChat?.messages, activePreset.prompt, input.length, attachedFile]);

  const buildSystemPrompt = () => {
    const parts = [activePreset.prompt];
    if (activeProject) {
      parts.push(
        `\nProject Context (${activeProject.name}):\n- Tech Stack: ${activeProject.technologies.join(", ") || "Not specified"}\n- Notes: ${activeProject.notes || "None"}`,
      );
    }
    return parts.join("\n");
  };

  const runCompletion = async (chatId: string, historyForApi: ChatMessage[]) => {
    setStreaming(true);
    const ac = new AbortController();
    abortRef.current = ac;

    const assistantMsgId = ai.addMessage(chatId, {
      role: "assistant",
      content: "",
      model: chatModel,
      provider: chatProvider,
    });

    try {
      const full = await aiStreamChat(
        historyForApi,
        (partial) => ai.updateMessage(chatId, assistantMsgId, partial),
        { signal: ac.signal, provider: chatProvider, model: chatModel },
      );
      if (!full.trim()) {
        ai.updateMessage(chatId, assistantMsgId, "_(Empty response returned by model)_");
      }
    } catch (e) {
      const err = e as Error;
      if (err.name === "AbortError") {
        const current = useAiStore
          .getState()
          .conversations.find((c) => c.id === chatId)
          ?.messages.find((m) => m.id === assistantMsgId)?.content;
        ai.updateMessage(
          chatId,
          assistantMsgId,
          current ? `${current}\n\n> [!WARNING] Generation stopped by user.` : "> [!WARNING] Generation stopped by user.",
        );
      } else {
        ai.updateMessage(chatId, assistantMsgId, `> [!CAUTION] ${err.message}`, { error: true });
        toast.error(err.message);
      }
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  };

  const detectedSecrets = useMemo(() => {
    if (chatProvider === "ollama") return [];
    const combined = `${input}\n${attachedFile?.content.slice(0, 24000) ?? ""}`;
    return detectPotentialSecrets(combined);
  }, [chatProvider, input, attachedFile]);

  const send = async (overrideText?: string, forceAllowSecrets = false) => {
    if (streaming) return;
    const raw = (overrideText ?? input).trim();
    if (!raw && !attachedFile) return;

    if (!overrideText && !forceAllowSecrets && !secretBypass && detectedSecrets.length > 0) {
      toast.error(`Potential secrets detected (${detectedSecrets[0]}). Redact before sending to cloud AI or click "Send As-Is".`);
      return;
    }
    setSecretBypass(false);

    const chatId = activeChat?.id ?? ai.newChat("general", "New Chat");
    const composed = attachedFile
      ? `${raw || "Analyze this file:"}\n\n**Attached File: \`${attachedFile.name}\`**\n\`\`\`\n${attachedFile.content.slice(0, 24000)}\n\`\`\``
      : raw;

    const existing = useAiStore.getState().conversations.find((c) => c.id === chatId)?.messages ?? [];
    ai.addMessage(chatId, { role: "user", content: composed });
    if (!overrideText) {
      setInput("");
      setAttachedFile(null);
    }

    const apiMessages: ChatMessage[] = [
      { role: "system", content: buildSystemPrompt() },
      ...existing.filter((m) => !m.error).map((m) => ({ role: m.role, content: m.content })),
      { role: "user", content: composed },
    ];
    await runCompletion(chatId, apiMessages);
  };

  const regenerate = async (assistantMsgId: string) => {
    if (!activeChat || streaming) return;
    const idx = activeChat.messages.findIndex((m) => m.id === assistantMsgId);
    if (idx < 0) return;
    const prior = activeChat.messages.slice(0, idx);
    ai.removeMessagesFrom(activeChat.id, assistantMsgId);

    const apiMessages: ChatMessage[] = [
      { role: "system", content: buildSystemPrompt() },
      ...prior.filter((m) => !m.error).map((m) => ({ role: m.role, content: m.content })),
    ];
    await runCompletion(activeChat.id, apiMessages);
  };

  const exportChat = (fmt: "md" | "json") => {
    if (!activeChat) return;
    const safeName = activeChat.title.replace(/[^a-z0-9-_]+/gi, "_").toLowerCase() || "chat";
    if (fmt === "json") {
      downloadFile(`${safeName}.json`, JSON.stringify(activeChat, null, 2), "application/json");
    } else {
      const md = [
        `# ${activeChat.title}`,
        `Exported: ${new Date().toISOString()}`,
        "",
        ...activeChat.messages.map((m) => `## ${m.role === "user" ? "User" : `Assistant (${m.model ?? "AI"})`}\n\n${m.content}\n`),
      ].join("\n");
      downloadFile(`${safeName}.md`, md, "text/markdown");
    }
    toast.success(`Exported ${fmt.toUpperCase()}`);
  };

  const onAttachFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 512 * 1024) {
      toast.error("File is over 512 KB — paste the relevant excerpt instead.");
      e.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setAttachedFile({ name: file.name, content: String(reader.result ?? "") });
    reader.readAsText(file);
    e.target.value = "";
  };

  return (
    <ToolShell
      toolId="ai-assistant"
      title="AI Assistant"
      description="Multi-provider streaming developer chatbot with project context, code analysis, and rich rendering."
      fullBleed
      actions={
        <div className="flex items-center gap-1.5">
          <Badge variant={ai.isConfigured() ? "success" : "warning"} className="hidden sm:inline-flex">
            {ai.provider} · {ai.activeModel()}
          </Badge>
          <Button size="sm" variant="outline" onClick={() => setConfigOpen((v) => !v)}>
            <Settings2 className="size-3.5" /> Models &amp; Keys
          </Button>
          {activeChat && activeChat.messages.length > 0 && (
            <>
              <Button size="sm" variant="ghost" title="Export Markdown" onClick={() => exportChat("md")}>
                <Download className="size-3.5" /> MD
              </Button>
              <Button size="sm" variant="ghost" title="Export JSON" onClick={() => exportChat("json")}>
                <Download className="size-3.5" /> JSON
              </Button>
            </>
          )}
        </div>
      }
    >
      <div className="flex h-full min-h-0 overflow-hidden">
        {/* Conversations sidebar */}
        {sidebarOpen && (
          <aside className="flex w-64 shrink-0 flex-col border-r border-border bg-card/30">
            <div className="flex items-center gap-1.5 border-b border-border p-2.5">
              <Button size="sm" className="flex-1" onClick={() => ai.newChat(activePreset.id, "New Chat")}>
                <Plus className="size-3.5" /> New Chat
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="size-8"
                title="Collapse chats"
                onClick={() => setSidebarOpen(false)}
              >
                <PanelLeftClose className="size-4" />
              </Button>
            </div>
            <div className="border-b border-border p-2">
              <Input
                value={searchChats}
                onChange={(e) => setSearchChats(e.target.value)}
                placeholder="Search history…"
                className="h-7 text-xs"
              />
            </div>
            <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
              {filteredChats.map((c) => {
                const isActive = c.id === activeChat?.id;
                const isEditing = editingChatId === c.id;
                return (
                  <div
                    key={c.id}
                    className={cn(
                      "group flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs transition-colors",
                      isActive ? "bg-primary/15 text-foreground font-medium" : "text-muted-foreground hover:bg-secondary hover:text-foreground",
                    )}
                  >
                    {isEditing ? (
                      <form
                        className="flex flex-1 items-center gap-1"
                        onSubmit={(e) => {
                          e.preventDefault();
                          ai.renameChat(c.id, renameText);
                          setEditingChatId(null);
                        }}
                      >
                        <input
                          value={renameText}
                          onChange={(e) => setRenameText(e.target.value)}
                          autoFocus
                          className="h-6 min-w-0 flex-1 rounded border border-input bg-background px-1.5 text-xs"
                        />
                        <button type="submit" className="text-success"><Check className="size-3.5" /></button>
                        <button type="button" onClick={() => setEditingChatId(null)}><X className="size-3.5" /></button>
                      </form>
                    ) : (
                      <>
                        <button
                          onClick={() => ai.setActiveChat(c.id)}
                          className="min-w-0 flex-1 truncate text-left"
                          title={c.title}
                        >
                          {c.title}
                        </button>
                        <div className="flex shrink-0 items-center gap-0.5 opacity-0 group-hover:opacity-100">
                          <button
                            onClick={() => { setEditingChatId(c.id); setRenameText(c.title); }}
                            title="Rename"
                            className="rounded p-0.5 hover:bg-secondary"
                          >
                            <Pencil className="size-3" />
                          </button>
                          <button
                            onClick={() => setConfirmDelete(c)}
                            title="Delete"
                            className="rounded p-0.5 hover:bg-secondary hover:text-destructive"
                          >
                            <Trash2 className="size-3" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="border-t border-border p-2.5 text-[11px] text-muted-foreground">
              Destination: <span className="font-medium text-foreground">{aiDestinationLabel()}</span>
            </div>
          </aside>
        )}

        {/* Main Chat Area */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Context & Mode Bar */}
          <div className="flex flex-wrap items-center gap-2 border-b border-border bg-background/50 px-3 py-2 text-xs">
            {!sidebarOpen && (
              <Button size="icon" variant="ghost" className="size-7" title="Show chats" onClick={() => setSidebarOpen(true)}>
                <PanelLeftOpen className="size-4" />
              </Button>
            )}
            <label className="flex items-center gap-1.5">
              <Sparkles className="size-3.5 text-fuchsia-500" />
              <select
                value={activeChat?.presetId ?? "general"}
                onChange={(e) => activeChat && ai.setChatContext(activeChat.id, { presetId: e.target.value })}
                className="h-7 rounded-md border border-input bg-transparent px-2 text-xs"
              >
                {PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>{p.label}</option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-1.5">
              <FolderKanban className="size-3.5 text-lime-500" />
              <select
                value={activeChat?.projectId ?? ""}
                onChange={(e) => activeChat && ai.setChatContext(activeChat.id, { projectId: e.target.value || undefined })}
                className="h-7 rounded-md border border-input bg-transparent px-2 text-xs"
              >
                <option value="">No project context</option>
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>Project: {p.name}</option>
                ))}
              </select>
            </label>
            <div className="ml-auto flex items-center gap-2">
              <Badge variant={estimatedTokens > 24000 ? "warning" : "outline"} className="text-[10px]" title="Approximate prompt + history context tokens">
                ~{estimatedTokens.toLocaleString()} tok{estimatedTokens > 24000 ? " (high context)" : ""}
              </Badge>
              <select
                value={chatProvider}
                onChange={(e) => {
                  const p = e.target.value as AiProvider;
                  ai.set({ provider: p });
                  if (activeChat) ai.setChatContext(activeChat.id, { provider: p, model: undefined });
                }}
                className="h-7 rounded-md border border-input bg-transparent px-2 text-xs"
                title="Provider for this chat"
              >
                <option value="ollama">Ollama (Local)</option>
                <option value="groq">Groq (Ultra-Fast)</option>
                <option value="deepseek">DeepSeek</option>
                <option value="openai">OpenAI / Compatible</option>
                <option value="anthropic">Anthropic Claude</option>
                <option value="gemini">Google Gemini</option>
                <option value="openrouter">OpenRouter</option>
                <option value="mistral">Mistral AI</option>
              </select>
              <select
                value={chatModel}
                onChange={(e) => {
                  if (activeChat) ai.setChatContext(activeChat.id, { provider: chatProvider, model: e.target.value });
                }}
                className="h-7 max-w-44 rounded-md border border-input bg-transparent px-2 text-xs font-mono"
                title="Model override for this chat"
              >
                {![chatModel, ...AI_PROVIDER_MODELS[chatProvider]].includes(chatModel) && (
                  <option value={chatModel}>{chatModel}</option>
                )}
                {[...new Set([chatModel, ...AI_PROVIDER_MODELS[chatProvider]])].map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Inline Model & API Key Configuration Drawer */}
          {configOpen && (
            <div className="border-b border-border bg-secondary/25 px-4 py-3 text-xs">
              <div className="mb-2 flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-semibold">
                  <KeyRound className="size-3.5 text-primary" /> Provider Configuration &amp; API Key Vault
                  <Badge variant={isTauri() ? "success" : "secondary"} className="text-[10px]">
                    {isTauri() ? "Windows DPAPI encrypted" : "Session memory"}
                  </Badge>
                </span>
                <Button size="sm" variant="ghost" className="h-6 px-2" onClick={() => setConfigOpen(false)}>Done</Button>
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                {ai.provider === "ollama" ? (
                  <>
                    <label className="flex flex-col gap-1">
                      <span className="text-muted-foreground">Ollama URL</span>
                      <Input className="h-8 text-xs" value={ai.ollamaUrl} onChange={(e) => ai.set({ ollamaUrl: e.target.value })} />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-muted-foreground">Model</span>
                      <Input
                        className="h-8 text-xs"
                        list="ollama-models"
                        value={ai.ollamaModel}
                        onChange={(e) => ai.set({ ollamaModel: e.target.value })}
                      />
                      <datalist id="ollama-models">
                        {AI_PROVIDER_MODELS.ollama.map((m) => <option key={m} value={m} />)}
                      </datalist>
                    </label>
                  </>
                ) : (
                  <>
                    {ai.provider === "openai" && (
                      <label className="flex flex-col gap-1">
                        <span className="text-muted-foreground">Base URL</span>
                        <Input className="h-8 text-xs" value={ai.openaiBaseUrl} onChange={(e) => ai.set({ openaiBaseUrl: e.target.value })} />
                      </label>
                    )}
                    <label className="flex flex-col gap-1">
                      <span className="text-muted-foreground">Model</span>
                      <Input
                        className="h-8 text-xs"
                        list={`models-${ai.provider}`}
                        value={ai.activeModel()}
                        onChange={(e) => {
                          const m = e.target.value;
                          if (ai.provider === "openai") ai.set({ openaiModel: m });
                          else if (ai.provider === "anthropic") ai.set({ anthropicModel: m });
                          else if (ai.provider === "gemini") ai.set({ geminiModel: m });
                          else if (ai.provider === "groq") ai.set({ groqModel: m });
                          else if (ai.provider === "deepseek") ai.set({ deepseekModel: m });
                          else if (ai.provider === "openrouter") ai.set({ openrouterModel: m });
                          else if (ai.provider === "mistral") ai.set({ mistralModel: m });
                        }}
                      />
                      <datalist id={`models-${ai.provider}`}>
                        {AI_PROVIDER_MODELS[ai.provider].map((m) => <option key={m} value={m} />)}
                      </datalist>
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-muted-foreground">API Key (masked)</span>
                      <div className="flex gap-1">
                        <Input
                          className="h-8 text-xs font-mono"
                          type={showKey ? "text" : "password"}
                          placeholder="Paste API key…"
                          value={ai.activeKey()}
                          onChange={(e) => ai.setApiKey(ai.provider as Exclude<AiProvider, "ollama">, e.target.value)}
                        />
                        <Button size="icon" variant="outline" className="size-8 shrink-0" onClick={() => setShowKey((s) => !s)} title="Toggle visibility">
                          {showKey ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                        </Button>
                      </div>
                    </label>
                  </>
                )}
                <div className="flex items-end gap-2">
                  <label className="flex flex-1 flex-col gap-1">
                    <span className="text-muted-foreground">Temperature ({ai.temperature})</span>
                    <input
                      type="range"
                      min={0}
                      max={1.2}
                      step={0.1}
                      value={ai.temperature}
                      onChange={(e) => ai.set({ temperature: Number(e.target.value) })}
                    />
                  </label>
                  <label className="flex w-24 flex-col gap-1">
                    <span className="text-muted-foreground">Max tokens</span>
                    <Input
                      type="number"
                      className="h-8 text-xs"
                      value={ai.maxTokens}
                      onChange={(e) => ai.set({ maxTokens: Math.max(256, Number(e.target.value) || 2048) })}
                    />
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* Messages */}
          <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
            {!activeChat || activeChat.messages.length === 0 ? (
              <div className="mx-auto flex max-w-2xl flex-col items-center justify-center py-10 text-center">
                <div className="mb-3 flex size-12 items-center justify-center rounded-2xl bg-fuchsia-500/15 text-fuchsia-500">
                  <Bot className="size-6" />
                </div>
                <h2 className="text-base font-semibold">DevHelper AI Workstation</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  {ai.isConfigured()
                    ? `Connected to ${aiDestinationLabel()} (${ai.activeModel()}). Ask anything or pick a prompt below.`
                    : "Configure Ollama (local) or an API key via Models & Keys above to start chatting."}
                </p>
                <div className="mt-5 grid w-full grid-cols-1 gap-2 sm:grid-cols-2">
                  {PRESETS.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => {
                        if (activeChat) ai.setChatContext(activeChat.id, { presetId: p.id });
                        send(p.starter);
                      }}
                      className="rounded-lg border border-border bg-card/60 p-3 text-left transition-colors hover:border-primary/40 hover:bg-secondary/40"
                    >
                      <div className="text-xs font-semibold">{p.label}</div>
                      <div className="mt-0.5 line-clamp-2 text-[11px] text-muted-foreground">{p.starter}</div>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="mx-auto flex max-w-4xl flex-col gap-4">
                {activeChat.messages.map((m) => (
                  <div
                    key={m.id}
                    className={cn(
                      "rounded-xl border p-3.5",
                      m.role === "user"
                        ? "ml-8 border-primary/30 bg-primary/5"
                        : "mr-4 border-border bg-card/60",
                    )}
                  >
                    <div className="mb-2 flex items-center gap-2 text-[11px] text-muted-foreground">
                      <span className="font-semibold text-foreground">{m.role === "user" ? "You" : "Assistant"}</span>
                      {m.model && <Badge variant="secondary" className="text-[10px]">{m.model}</Badge>}
                      <span className="ml-auto">{new Date(m.at).toLocaleTimeString()}</span>
                      {m.role === "assistant" && (
                        <div className="flex items-center gap-1">
                          <CopyButton value={m.content} size="sm" variant="ghost" className="h-6 px-1.5 text-[11px]" />
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-6 px-1.5 text-[11px]"
                            disabled={streaming}
                            onClick={() => regenerate(m.id)}
                            title="Regenerate response"
                          >
                            <RotateCcw className="size-3" /> Regenerate
                          </Button>
                        </div>
                      )}
                    </div>
                    {m.role === "user" ? (
                      <Markdown content={m.content} />
                    ) : m.content ? (
                      <Markdown content={m.content} />
                    ) : (
                      <span className="text-xs italic text-muted-foreground animate-pulse">Thinking…</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Composer */}
          <div className="border-t border-border bg-background/80 p-3">
            <div className="mx-auto flex max-w-4xl flex-col gap-2">
              {detectedSecrets.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 rounded-md border border-warning/50 bg-warning/10 px-3 py-1.5 text-xs">
                  <ShieldAlert className="size-4 shrink-0 text-warning" />
                  <span>
                    Detected potential secret ({detectedSecrets.join(", ")}) before sending to <strong>{chatProvider}</strong>.
                  </span>
                  <div className="ml-auto flex items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-6 px-2 text-[11px]"
                      onClick={() => {
                        setInput((v) => redactPromptSecrets(v));
                        if (attachedFile) {
                          setAttachedFile({ ...attachedFile, content: redactPromptSecrets(attachedFile.content) });
                        }
                        toast.success("Redacted secrets from prompt");
                      }}
                    >
                      Redact Secrets
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 px-2 text-[11px] text-warning"
                      onClick={() => void send(undefined, true)}
                    >
                      Send As-Is
                    </Button>
                  </div>
                </div>
              )}
              {attachedFile && (
                <div className="flex items-center gap-2 rounded-md border border-border bg-secondary/40 px-2.5 py-1 text-xs">
                  <FileCode2 className="size-3.5 text-primary" />
                  <span className="truncate font-mono">{attachedFile.name}</span>
                  <span className="text-muted-foreground">({attachedFile.content.length} chars)</span>
                  <button onClick={() => setAttachedFile(null)} className="ml-auto text-muted-foreground hover:text-destructive">
                    <X className="size-3.5" />
                  </button>
                </div>
              )}
              <div className="flex items-end gap-2">
                <input ref={fileInputRef} type="file" className="hidden" onChange={onAttachFile} />
                <Button
                  size="icon"
                  variant="outline"
                  className="size-10 shrink-0"
                  title="Attach code or text file for analysis"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Paperclip className="size-4" />
                </Button>
                <Textarea
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      send();
                    }
                  }}
                  placeholder="Ask about code, SQL, architecture, debugging, APIs… (Enter to send, Shift+Enter for newline)"
                  className="min-h-[44px] max-h-40 flex-1 resize-y text-sm"
                />
                {streaming ? (
                  <Button size="sm" variant="destructive" className="h-10 px-4" onClick={() => abortRef.current?.abort()}>
                    <Square className="size-3.5" /> Stop
                  </Button>
                ) : (
                  <Button size="sm" className="h-10 px-4" onClick={() => send()} disabled={!input.trim() && !attachedFile}>
                    <Send className="size-3.5" /> Send
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={!!confirmDelete}
        title="Delete conversation?"
        description={`Delete "${confirmDelete?.title}" and all its messages? This cannot be undone.`}
        confirmLabel="Delete chat"
        onConfirm={() => {
          if (confirmDelete) ai.deleteChat(confirmDelete.id);
          setConfirmDelete(null);
        }}
        onCancel={() => setConfirmDelete(null)}
      />
    </ToolShell>
  );
}
