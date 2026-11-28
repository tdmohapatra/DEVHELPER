import { create } from "zustand";
import { persist } from "zustand/middleware";
import { redactSensitiveText } from "./usePlatformStore";

export interface ScratchNote {
  id: string;
  title: string;
  projectId: string; // "" for global
  category: "note" | "snippet" | "runbook" | "checklist";
  language: "markdown" | "csharp" | "typescript" | "python" | "sql" | "bash";
  content: string;
  pinned: boolean;
  updatedAt: number;
}

export interface ClipboardItem {
  id: string;
  text: string;
  sensitiveMasked: boolean;
  pinned: boolean;
  capturedAt: number;
}

interface ScratchpadState {
  notes: ScratchNote[];
  clipboardHistory: ClipboardItem[];
  retentionLimit: number;
  maskSecretsInClipboard: boolean;

  addNote: (note: Omit<ScratchNote, "id" | "updatedAt">) => string;
  updateNote: (id: string, patch: Partial<ScratchNote>) => void;
  deleteNote: (id: string) => void;

  pushClipboard: (rawText: string) => void;
  togglePinClipboard: (id: string) => void;
  deleteClipboardItem: (id: string) => void;
  clearClipboardHistory: () => void;
  setRetentionLimit: (n: number) => void;
  setMaskSecretsInClipboard: (mask: boolean) => void;
}

const LIKELY_SECRET_RE = /(sk-[a-zA-Z0-9]{16,}|ghp_[a-zA-Z0-9]{16,}|Bearer\s+[A-Za-z0-9\-._~+/]+=*|Password\s*=\s*[^;\s]+)/i;

export const useScratchpadStore = create<ScratchpadState>()(
  persist(
    (set, get) => ({
      notes: [
        {
          id: "welcome-note",
          title: ".NET + React Release Checklist",
          projectId: "",
          category: "checklist",
          language: "markdown",
          pinned: true,
          updatedAt: Date.now(),
          content: "- [ ] `dotnet test`\n- [ ] `npm run typecheck && npm test`\n- [ ] Verify NGINX TLS & HSTS\n- [ ] Check EF Core migrations for locks",
        },
      ],
      clipboardHistory: [],
      retentionLimit: 50,
      maskSecretsInClipboard: true,

      addNote: (note) => {
        const id = crypto.randomUUID ? crypto.randomUUID() : String(Date.now());
        set((s) => ({
          notes: [{ ...note, id, updatedAt: Date.now() }, ...s.notes],
        }));
        return id;
      },

      updateNote: (id, patch) =>
        set((s) => ({
          notes: s.notes.map((n) => (n.id === id ? { ...n, ...patch, updatedAt: Date.now() } : n)),
        })),

      deleteNote: (id) =>
        set((s) => ({
          notes: s.notes.filter((n) => n.id !== id),
        })),

      pushClipboard: (rawText) => {
        const trimmed = rawText.trim();
        if (!trimmed) return;
        const { maskSecretsInClipboard, retentionLimit } = get();
        const isSecret = LIKELY_SECRET_RE.test(trimmed);
        const storedText = maskSecretsInClipboard && isSecret ? redactSensitiveText(trimmed) : trimmed;

        set((s) => {
          const filtered = s.clipboardHistory.filter((c) => c.text !== storedText || c.pinned);
          return {
            clipboardHistory: [
              {
                id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
                text: storedText,
                sensitiveMasked: maskSecretsInClipboard && isSecret,
                pinned: false,
                capturedAt: Date.now(),
              },
              ...filtered,
            ].slice(0, Math.max(10, retentionLimit)),
          };
        });
      },

      togglePinClipboard: (id) =>
        set((s) => ({
          clipboardHistory: s.clipboardHistory.map((c) => (c.id === id ? { ...c, pinned: !c.pinned } : c)),
        })),

      deleteClipboardItem: (id) =>
        set((s) => ({
          clipboardHistory: s.clipboardHistory.filter((c) => c.id !== id),
        })),

      clearClipboardHistory: () =>
        set((s) => ({
          clipboardHistory: s.clipboardHistory.filter((c) => c.pinned),
        })),

      setRetentionLimit: (n) => set({ retentionLimit: Math.max(10, Math.min(200, n)) }),
      setMaskSecretsInClipboard: (mask) => set({ maskSecretsInClipboard: mask }),
    }),
    {
      name: "devhelper.scratchpad.v1",
      version: 1,
    }
  )
);
