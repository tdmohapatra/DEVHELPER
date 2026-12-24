import { create } from "zustand";
import { persist } from "zustand/middleware";
import { aiVaultKey, vaultDeleteSecret, vaultGetSecret, vaultSetSecret } from "@/lib/vault";

export type AiProvider = "ollama" | "openai" | "anthropic" | "gemini" | "groq" | "deepseek" | "openrouter" | "mistral" | "custom";
export type SttProvider = "native" | "openai_whisper" | "groq_whisper" | "custom_stt";

export interface AiChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  at: number;
  model?: string;
  provider?: AiProvider;
  error?: boolean;
}

export interface AiConversation {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  presetId: string;
  projectId?: string;
  provider?: AiProvider;
  model?: string;
  messages: AiChatMessage[];
}

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()));

export const AI_PROVIDER_MODELS: Record<AiProvider, string[]> = {
  ollama: ["llama3.1", "qwen2.5-coder:7b", "deepseek-coder-v2", "codellama", "mistral"],
  openai: ["gpt-4o-mini", "gpt-4o", "o3-mini", "gpt-4.1-mini"],
  anthropic: ["claude-3-5-sonnet-20241022", "claude-3-5-haiku-20241022", "claude-3-7-sonnet-20250219"],
  gemini: ["gemini-2.5-flash", "gemini-2.5-pro", "gemini-2.0-flash"],
  groq: ["llama-3.3-70b-versatile", "llama-3.1-8b-instant", "mixtral-8x7b-32768", "deepseek-r1-distill-llama-70b", "gemma2-9b-it"],
  deepseek: ["deepseek-chat", "deepseek-reasoner"],
  openrouter: ["anthropic/claude-3.5-sonnet", "google/gemini-2.0-flash-001", "openai/gpt-4o", "deepseek/deepseek-r1", "meta-llama/llama-3.3-70b-instruct"],
  mistral: ["mistral-large-latest", "codestral-latest", "mistral-small-latest"],
  custom: ["local-model", "gpt-4o-mini"],
};

interface AiState {
  provider: AiProvider;
  ollamaUrl: string;
  ollamaModel: string;
  openaiBaseUrl: string;
  openaiKey: string;
  openaiModel: string;
  anthropicKey: string;
  anthropicModel: string;
  geminiKey: string;
  geminiModel: string;
  groqKey: string;
  groqModel: string;
  deepseekKey: string;
  deepseekModel: string;
  openrouterKey: string;
  openrouterModel: string;
  mistralKey: string;
  mistralModel: string;
  customBaseUrl: string;
  customKey: string;
  customModel: string;
  customHeaders: string;
  temperature: number;
  maxTokens: number;
  sttProvider: SttProvider;
  sttBaseUrl: string;
  sttModel: string;
  sttKey: string;
  /** True when keys were hydrated from DPAPI vault. */
  vaultHydrated: boolean;

  conversations: AiConversation[];
  activeChatId: string | null;

  set: (patch: Partial<AiState>) => void;
  setApiKey: (provider: Exclude<AiProvider, "ollama">, key: string) => Promise<void>;
  setSttKey: (key: string) => Promise<void>;
  hydrateVaultKeys: () => Promise<void>;
  activeModel: () => string;
  activeKey: () => string;
  isConfigured: () => boolean;

  newChat: (presetId?: string, title?: string) => string;
  setActiveChat: (id: string) => void;
  renameChat: (id: string, title: string) => void;
  deleteChat: (id: string) => void;
  setChatContext: (id: string, patch: Partial<Pick<AiConversation, "presetId" | "projectId" | "provider" | "model">>) => void;
  addMessage: (chatId: string, msg: Omit<AiChatMessage, "id" | "at">) => string;
  updateMessage: (chatId: string, msgId: string, content: string, extra?: Partial<AiChatMessage>) => void;
  removeMessagesFrom: (chatId: string, msgId: string) => void;
}

export const useAiStore = create<AiState>()(
  persist(
    (set, get) => ({
      provider: "ollama",
      ollamaUrl: "http://localhost:11434",
      ollamaModel: "llama3.1",
      openaiBaseUrl: "https://api.openai.com/v1",
      openaiKey: "",
      openaiModel: "gpt-4o-mini",
      anthropicKey: "",
      anthropicModel: "claude-3-5-sonnet-20241022",
      geminiKey: "",
      geminiModel: "gemini-2.5-flash",
      groqKey: "",
      groqModel: "llama-3.3-70b-versatile",
      deepseekKey: "",
      deepseekModel: "deepseek-chat",
      openrouterKey: "",
      openrouterModel: "anthropic/claude-3.5-sonnet",
      mistralKey: "",
      mistralModel: "mistral-large-latest",
      customBaseUrl: "http://localhost:1234/v1",
      customKey: "",
      customModel: "local-model",
      customHeaders: "",
      temperature: 0.3,
      maxTokens: 4096,
      sttProvider: "native",
      sttBaseUrl: "https://api.openai.com/v1/audio/transcriptions",
      sttModel: "whisper-1",
      sttKey: "",
      vaultHydrated: false,

      conversations: [],
      activeChatId: null,

      set: (patch) => set(patch),

      setApiKey: async (provider, key) => {
        const clean = key.trim();
        if (provider === "openai") set({ openaiKey: clean });
        else if (provider === "anthropic") set({ anthropicKey: clean });
        else if (provider === "gemini") set({ geminiKey: clean });
        else if (provider === "groq") set({ groqKey: clean });
        else if (provider === "deepseek") set({ deepseekKey: clean });
        else if (provider === "openrouter") set({ openrouterKey: clean });
        else if (provider === "mistral") set({ mistralKey: clean });
        else if (provider === "custom") set({ customKey: clean });

        const vKey = aiVaultKey(provider);
        if (clean) await vaultSetSecret(vKey, clean);
        else await vaultDeleteSecret(vKey);
      },

      setSttKey: async (key) => {
        const clean = key.trim();
        set({ sttKey: clean });
        if (clean) await vaultSetSecret("ai:stt:key", clean);
        else await vaultDeleteSecret("ai:stt:key");
      },

      hydrateVaultKeys: async () => {
        if (get().vaultHydrated) return;
        const [oa, an, ge, gr, ds, or, mi, cu, stt] = await Promise.all([
          vaultGetSecret(aiVaultKey("openai")).catch(() => null),
          vaultGetSecret(aiVaultKey("anthropic")).catch(() => null),
          vaultGetSecret(aiVaultKey("gemini")).catch(() => null),
          vaultGetSecret(aiVaultKey("groq")).catch(() => null),
          vaultGetSecret(aiVaultKey("deepseek")).catch(() => null),
          vaultGetSecret(aiVaultKey("openrouter")).catch(() => null),
          vaultGetSecret(aiVaultKey("mistral")).catch(() => null),
          vaultGetSecret(aiVaultKey("custom")).catch(() => null),
          vaultGetSecret("ai:stt:key").catch(() => null),
        ]);
        set((s) => ({
          openaiKey: oa ?? s.openaiKey,
          anthropicKey: an ?? s.anthropicKey,
          geminiKey: ge ?? s.geminiKey,
          groqKey: gr ?? s.groqKey,
          deepseekKey: ds ?? s.deepseekKey,
          openrouterKey: or ?? s.openrouterKey,
          mistralKey: mi ?? s.mistralKey,
          customKey: cu ?? s.customKey,
          sttKey: stt ?? s.sttKey,
          vaultHydrated: true,
        }));
      },

      activeModel: () => {
        const s = get();
        if (s.provider === "ollama") return s.ollamaModel;
        if (s.provider === "openai") return s.openaiModel;
        if (s.provider === "anthropic") return s.anthropicModel;
        if (s.provider === "gemini") return s.geminiModel;
        if (s.provider === "groq") return s.groqModel;
        if (s.provider === "deepseek") return s.deepseekModel;
        if (s.provider === "openrouter") return s.openrouterModel;
        if (s.provider === "mistral") return s.mistralModel;
        if (s.provider === "custom") return s.customModel;
        return "";
      },

      activeKey: () => {
        const s = get();
        if (s.provider === "openai") return s.openaiKey;
        if (s.provider === "anthropic") return s.anthropicKey;
        if (s.provider === "gemini") return s.geminiKey;
        if (s.provider === "groq") return s.groqKey;
        if (s.provider === "deepseek") return s.deepseekKey;
        if (s.provider === "openrouter") return s.openrouterKey;
        if (s.provider === "mistral") return s.mistralKey;
        if (s.provider === "custom") return s.customKey;
        return "";
      },

      isConfigured: () => {
        const s = get();
        if (s.provider === "ollama") return !!s.ollamaUrl && !!s.ollamaModel;
        if (s.provider === "openai") return !!s.openaiKey && !!s.openaiModel;
        if (s.provider === "anthropic") return !!s.anthropicKey && !!s.anthropicModel;
        if (s.provider === "gemini") return !!s.geminiKey && !!s.geminiModel;
        if (s.provider === "groq") return !!s.groqKey && !!s.groqModel;
        if (s.provider === "deepseek") return !!s.deepseekKey && !!s.deepseekModel;
        if (s.provider === "openrouter") return !!s.openrouterKey && !!s.openrouterModel;
        if (s.provider === "mistral") return !!s.mistralKey && !!s.mistralModel;
        if (s.provider === "custom") return !!s.customBaseUrl.trim() && !!s.customModel.trim();
        return false;
      },

      newChat: (presetId = "general", title = "New Chat") => {
        const id = uid();
        const now = Date.now();
        const chat: AiConversation = { id, title, createdAt: now, updatedAt: now, presetId, messages: [] };
        set((s) => ({ conversations: [chat, ...s.conversations], activeChatId: id }));
        return id;
      },

      setActiveChat: (id) => set({ activeChatId: id }),

      renameChat: (id, title) =>
        set((s) => ({
          conversations: s.conversations.map((c) => (c.id === id ? { ...c, title: title.trim() || c.title, updatedAt: Date.now() } : c)),
        })),

      deleteChat: (id) =>
        set((s) => {
          const remaining = s.conversations.filter((c) => c.id !== id);
          return {
            conversations: remaining,
            activeChatId: s.activeChatId === id ? (remaining[0]?.id ?? null) : s.activeChatId,
          };
        }),

      setChatContext: (id, patch) =>
        set((s) => ({
          conversations: s.conversations.map((c) => (c.id === id ? { ...c, ...patch, updatedAt: Date.now() } : c)),
        })),

      addMessage: (chatId, msg) => {
        const id = uid();
        const full: AiChatMessage = { ...msg, id, at: Date.now() };
        set((s) => ({
          conversations: s.conversations.map((c) => {
            if (c.id !== chatId) return c;
            const autoTitle =
              c.messages.length === 0 && msg.role === "user" && c.title === "New Chat"
                ? msg.content.trim().split("\n")[0].slice(0, 44) || "New Chat"
                : c.title;
            return { ...c, title: autoTitle, updatedAt: Date.now(), messages: [...c.messages, full] };
          }),
        }));
        return id;
      },

      updateMessage: (chatId, msgId, content, extra) =>
        set((s) => ({
          conversations: s.conversations.map((c) =>
            c.id === chatId
              ? {
                  ...c,
                  updatedAt: Date.now(),
                  messages: c.messages.map((m) => (m.id === msgId ? { ...m, ...extra, content } : m)),
                }
              : c,
          ),
        })),

      removeMessagesFrom: (chatId, msgId) =>
        set((s) => ({
          conversations: s.conversations.map((c) => {
            if (c.id !== chatId) return c;
            const idx = c.messages.findIndex((m) => m.id === msgId);
            if (idx < 0) return c;
            return { ...c, updatedAt: Date.now(), messages: c.messages.slice(0, idx) };
          }),
        })),
    }),
    {
      name: "devhelper-ai",
      // Persist conversations and non-secret config; API keys are stored in the DPAPI vault on desktop.
      partialize: (s) => ({
        provider: s.provider,
        ollamaUrl: s.ollamaUrl,
        ollamaModel: s.ollamaModel,
        openaiBaseUrl: s.openaiBaseUrl,
        openaiModel: s.openaiModel,
        anthropicModel: s.anthropicModel,
        geminiModel: s.geminiModel,
        groqModel: s.groqModel,
        deepseekModel: s.deepseekModel,
        openrouterModel: s.openrouterModel,
        mistralModel: s.mistralModel,
        customBaseUrl: s.customBaseUrl,
        customModel: s.customModel,
        customHeaders: s.customHeaders,
        temperature: s.temperature,
        maxTokens: s.maxTokens,
        sttProvider: s.sttProvider,
        sttBaseUrl: s.sttBaseUrl,
        sttModel: s.sttModel,
        conversations: s.conversations,
        activeChatId: s.activeChatId,
      }),
    },
  ),
);
