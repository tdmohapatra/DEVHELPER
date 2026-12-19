import { create } from "zustand";
import { persist } from "zustand/middleware";

export type AgentExecutionMode = "read_only" | "assisted" | "controlled" | "advanced";

export interface AuditEntry {
  id: string;
  at: number;
  actor: "user" | "ai_agent" | "workflow" | "tool";
  toolId: string;
  action: string;
  detail: string;
  mode: AgentExecutionMode;
  status: "allowed" | "blocked" | "pending_approval" | "completed" | "failed";
}

export interface ToolContextSnapshot {
  toolId: string;
  summary: string;
  payload?: string;
  error?: string;
  updatedAt: number;
}

export type IntegrationPayload =
  | {
      kind: "api-request";
      method: string;
      url: string;
      headers?: Record<string, string>;
      body?: string;
      name?: string;
    }
  | {
      kind: "code-diff";
      leftTitle: string;
      left: string;
      rightTitle: string;
      right: string;
      language?: string;
    }
  | {
      kind: "sql-schema";
      ddl: string;
      sourceName?: string;
    }
  | {
      kind: "mermaid-diagram";
      title: string;
      code: string;
    }
  | {
      kind: "open-url";
      url: string;
    }
  | {
      kind: "ai-prompt";
      prompt: string;
      toolId?: string;
    }
  | {
      kind: "open-log";
      path: string;
      isDir?: boolean;
    }
  | {
      kind: "open-terminal";
      cwd: string;
      command?: string;
    };

const SECRET_RE = /(password|secret|token|api[_-]?key|authorization|ssn)\s*[:=]\s*["']?([^\s"',;}]+)/gi;

export function redactSensitiveText(input: string): string {
  return input.replace(SECRET_RE, (_m, key) => `${key}=***REDACTED***`);
}

export type AgentMode = AgentExecutionMode;

interface PlatformState {
  executionMode: AgentExecutionMode;
  agentMode: AgentExecutionMode;
  auditLog: AuditEntry[];
  auditLogs: AuditEntry[];
  toolSnapshots: Record<string, ToolContextSnapshot>;
  pendingHandoff: IntegrationPayload | null;
  handoffData: any;
  contextualAiOpen: boolean;
  mockServerRunningPort: number | null;
  aiDrawerPromptDraft: string | null;
  activeProfile: { name: string; path?: string } | null;
  contextualAiChats: Record<string, { role: "user" | "assistant"; content: string }[]>;

  setExecutionMode: (mode: AgentExecutionMode) => void;
  setAgentMode: (mode: AgentExecutionMode) => void;
  recordAudit: (entry: Omit<AuditEntry, "id" | "at">) => void;
  logAudit: (log: { source: string; action: string; details: string; status: "allowed" | "blocked" | "pending_approval" | "completed" | "failed" }) => void;
  clearAuditLog: () => void;
  setToolSnapshot: (toolId: string, snapshot: Omit<ToolContextSnapshot, "toolId" | "updatedAt">) => void;
  dispatchHandoff: (payload: IntegrationPayload) => void;
  setHandoffData: (data: any) => void;
  consumeHandoff: (expectedKind?: IntegrationPayload["kind"]) => IntegrationPayload | null;
  setContextualAiOpen: (open: boolean) => void;
  toggleContextualAi: () => void;
  setMockServerRunningPort: (port: number | null) => void;
  setAiDrawerPromptDraft: (prompt: string | null) => void;
  setActiveProfile: (profile: { name: string; path?: string } | null) => void;
  appendContextualAiMessage: (toolId: string, msg: { role: "user" | "assistant"; content: string }) => void;
  clearContextualAiChat: (toolId: string) => void;
}

export const usePlatformStore = create<PlatformState>()(
  persist(
    (set, get) => ({
      executionMode: "assisted",
      agentMode: "assisted",
      auditLog: [],
      auditLogs: [],
      toolSnapshots: {},
      pendingHandoff: null,
      handoffData: null,
      contextualAiOpen: false,
      mockServerRunningPort: null,
      aiDrawerPromptDraft: null,
      activeProfile: null,
      contextualAiChats: {},

      setExecutionMode: (mode) => {
        const prev = get().executionMode;
        set({ executionMode: mode, agentMode: mode });
        get().recordAudit({
          actor: "user",
          toolId: "platform",
          action: "execution_mode_changed",
          detail: `${prev} -> ${mode}`,
          mode,
          status: "completed",
        });
      },

      setAgentMode: (mode) => {
        get().setExecutionMode(mode);
      },

      recordAudit: (entry) =>
        set((s) => {
          const newEntry: AuditEntry = {
            ...entry,
            detail: redactSensitiveText(entry.detail),
            id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
            at: Date.now(),
          };
          const nextLogs = [newEntry, ...s.auditLog].slice(0, 250);
          return {
            auditLog: nextLogs,
            auditLogs: nextLogs,
          };
        }),

      logAudit: (log) => {
        get().recordAudit({
          actor: "ai_agent",
          toolId: log.source,
          action: log.action,
          detail: log.details,
          mode: get().executionMode,
          status: log.status,
        });
      },

      clearAuditLog: () => set({ auditLog: [], auditLogs: [] }),

      setToolSnapshot: (toolId, snapshot) =>
        set((s) => ({
          toolSnapshots: {
            ...s.toolSnapshots,
            [toolId]: {
              toolId,
              summary: redactSensitiveText(snapshot.summary),
              payload: snapshot.payload ? redactSensitiveText(snapshot.payload.slice(0, 4000)) : undefined,
              error: snapshot.error ? redactSensitiveText(snapshot.error) : undefined,
              updatedAt: Date.now(),
            },
          },
        })),

      dispatchHandoff: (payload) => set({ pendingHandoff: payload, handoffData: payload }),
      setHandoffData: (data) => set({ handoffData: data }),

      consumeHandoff: (expectedKind) => {
        const current = get().pendingHandoff;
        if (!current) return null;
        if (expectedKind && current.kind !== expectedKind) return null;
        set({ pendingHandoff: null, handoffData: null });
        return current;
      },

      setContextualAiOpen: (open) => set({ contextualAiOpen: open }),
      toggleContextualAi: () => set((s) => ({ contextualAiOpen: !s.contextualAiOpen })),
      setMockServerRunningPort: (port) => set({ mockServerRunningPort: port }),
      setAiDrawerPromptDraft: (prompt) => set({ aiDrawerPromptDraft: prompt }),
      setActiveProfile: (profile) => set({ activeProfile: profile }),
      appendContextualAiMessage: (toolId, msg) =>
        set((s) => {
          const prev = s.contextualAiChats[toolId] ?? [];
          const next = [...prev, { role: msg.role, content: redactSensitiveText(msg.content) }].slice(-24);
          return { contextualAiChats: { ...s.contextualAiChats, [toolId]: next } };
        }),
      clearContextualAiChat: (toolId) =>
        set((s) => {
          const { [toolId]: _, ...rest } = s.contextualAiChats;
          return { contextualAiChats: rest };
        }),
    }),
    {
      name: "devhelper.platform.v1",
      version: 1,
      partialize: (s) => ({
        executionMode: s.executionMode,
        agentMode: s.executionMode,
        auditLog: s.auditLog.slice(0, 120),
        auditLogs: s.auditLog.slice(0, 120),
        contextualAiChats: s.contextualAiChats,
      }),
    }
  )
);

