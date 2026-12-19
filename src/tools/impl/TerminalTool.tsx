import { useEffect, useRef, useState } from "react";
import {
  TerminalSquare,
  Plus,
  X,
  FolderOpen,
  Play,
  Trash2,
  Sparkles,
} from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { NativeNotice } from "@/components/NativeNotice";
import { CopyButton } from "@/components/CopyButton";
import { AddToDebug } from "@/components/AddToDebug";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { invokeNative, isTauri } from "@/lib/platform";
import { useAppStore } from "@/stores/useAppStore";
import { usePlatformStore } from "@/stores/usePlatformStore";
import { COMMAND_GROUPS } from "@/tools/lib/commandCheatsheet";
import { toast } from "@/components/ui/toast";

interface TerminalInfo {
  cwd: string;
  os: string;
  shells: string[];
}

interface TerminalOutput {
  stdout: string;
  stderr: string;
  exitCode: number;
  cwd: string;
  elapsedMs: number;
  timedOut: boolean;
}

interface ConsoleBlock {
  id: string;
  shell: string;
  cwd: string;
  command: string;
  stdout: string;
  stderr: string;
  exitCode: number;
  elapsedMs: number;
  timedOut: boolean;
}

interface TermTab {
  id: string;
  title: string;
  shell: string;
  cwd: string;
  history: string[];
  histIdx: number;
  blocks: ConsoleBlock[];
}

const QUICK_COMMANDS = [
  "git status -sb",
  "dir",
  "dotnet --info",
  "node -v && npm -v",
  "docker ps",
  "ipconfig",
  "netstat -ano | findstr LISTENING",
];

const COMMON_COMMANDS = [
  "git status",
  "git pull",
  "git push",
  "git log --oneline -n 10",
  "git diff --stat",
  "npm run dev",
  "npm run build",
  "npm test",
  "npm run typecheck",
  "cargo check",
  "cargo test",
  "docker compose up -d",
  "docker compose down",
  "kubectl get pods",
  "cls",
  "clear",
];

const HISTORY_STORAGE_KEY = "devhelper:terminal:history";
const MAX_PERSISTED_HISTORY = 200;

const TERMINAL_ALIASES: Record<string, string> = {
  gs: "git status -sb",
  gp: "git pull",
  gl: "git log --oneline -n 10",
  nt: "npm test",
  tc: "npm run typecheck",
  dps: "docker ps",
};

function expandAlias(command: string): string {
  const parts = command.trim().split(/\s+/);
  const head = parts[0]?.toLowerCase();
  if (head && TERMINAL_ALIASES[head]) {
    return [TERMINAL_ALIASES[head], ...parts.slice(1)].join(" ");
  }
  return command;
}

function renderOutputWithLinks(text: string) {
  const urlRe = /(https?:\/\/[^\s<>"']+)/g;
  const parts = text.split(urlRe);
  return parts.map((part, idx) =>
    /^https?:\/\//.test(part) ? (
      <a
        key={idx}
        href={part}
        target="_blank"
        rel="noreferrer"
        className="underline text-sky-400 hover:text-sky-300"
        onClick={(e) => e.stopPropagation()}
      >
        {part}
      </a>
    ) : (
      part
    ),
  );
}

function loadPersistedHistory(): string[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function savePersistedHistory(items: string[]) {
  try {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(items.slice(0, MAX_PERSISTED_HISTORY)));
  } catch {
    // ignore storage quota errors
  }
}

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()));

export function TerminalTool() {
  const activeProfile = usePlatformStore((s) => s.activeProfile);
  const consumeHandoff = usePlatformStore((s) => s.consumeHandoff);
  const setToolSnapshot = usePlatformStore((s) => s.setToolSnapshot);
  const setContextualAiOpen = usePlatformStore((s) => s.setContextualAiOpen);
  const setAiDrawerPromptDraft = usePlatformStore((s) => s.setAiDrawerPromptDraft);

  const [shells, setShells] = useState<string[]>(["powershell", "cmd"]);
  const [persistedHistory, setPersistedHistory] = useState<string[]>(() => loadPersistedHistory());
  const [tabs, setTabs] = useState<TermTab[]>(() => [
    {
      id: "term-1",
      title: "PowerShell",
      shell: "powershell",
      cwd: activeProfile?.path || "D:\\WORK ZONE\\MY PROJ\\DEV HELPER TOOL\\DEVHELPER",
      history: loadPersistedHistory(),
      histIdx: -1,
      blocks: [],
    },
  ]);
  const [activeId, setActiveId] = useState("term-1");
  const [cmd, setCmd] = useState("");
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [suggestionIdx, setSuggestionIdx] = useState(0);
  const [timeoutSecs, setTimeoutSecs] = useState(30);
  const [running, setRunning] = useState(false);

  const outputRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const activeTab = tabs.find((t) => t.id === activeId) ?? tabs[0];

  useEffect(() => {
    const h = consumeHandoff("open-terminal");
    if (h && h.kind === "open-terminal") {
      if (h.cwd) {
        setTabs((prev) =>
          prev.map((t, idx) => (idx === 0 ? { ...t, cwd: h.cwd } : t)),
        );
      }
      if (h.command) {
        setCmd(h.command);
        setTimeout(() => inputRef.current?.focus(), 0);
      }
    }
    if (!isTauri()) return;
    void invokeNative<TerminalInfo>("terminal_info")
      .then((info) => {
        if (info.shells.length > 0) setShells(info.shells);
        if (!activeProfile?.path && !(h && h.kind === "open-terminal")) {
          setTabs((prev) =>
            prev.map((t, idx) => (idx === 0 ? { ...t, cwd: info.cwd } : t)),
          );
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (typeof outputRef.current?.scrollTo === "function") {
      outputRef.current.scrollTo({ top: outputRef.current.scrollHeight });
    }
  }, [activeTab.blocks.length]);

  useEffect(() => {
    const last = activeTab.blocks[activeTab.blocks.length - 1];
    setToolSnapshot("terminal", {
      summary: last
        ? `Terminal (${activeTab.shell}) in ${activeTab.cwd}: "${last.command}" -> exit ${last.exitCode}`
        : `Terminal (${activeTab.shell}) in ${activeTab.cwd}`,
      error: last && last.exitCode !== 0 ? last.stderr || last.stdout.slice(0, 1000) : undefined,
      payload: last ? `$ ${last.command}\n${last.stdout}\n${last.stderr}`.slice(0, 3500) : undefined,
    });
  }, [activeTab.shell, activeTab.cwd, activeTab.blocks, setToolSnapshot]);

  const updateActive = (fn: (t: TermTab) => TermTab) => {
    setTabs((prev) => prev.map((t) => (t.id === activeTab.id ? fn(t) : t)));
  };

  const recordHistory = (command: string) => {
    setPersistedHistory((prev) => {
      const next = [command, ...prev.filter((c) => c !== command)].slice(0, MAX_PERSISTED_HISTORY);
      savePersistedHistory(next);
      return next;
    });
  };

  const trimmedCmd = cmd.trim();
  const referenceCommands = COMMAND_GROUPS.flatMap((g) => g.commands.map((c) => c.cmd));
  const suggestionPool = Array.from(
    new Set([...activeTab.history, ...persistedHistory, ...QUICK_COMMANDS, ...COMMON_COMMANDS, ...referenceCommands]),
  );
  const suggestions = trimmedCmd
    ? [
        ...suggestionPool.filter((c) => c.toLowerCase().startsWith(trimmedCmd.toLowerCase()) && c !== trimmedCmd),
        ...suggestionPool.filter(
          (c) =>
            !c.toLowerCase().startsWith(trimmedCmd.toLowerCase()) &&
            c.toLowerCase().includes(trimmedCmd.toLowerCase()) &&
            c !== trimmedCmd,
        ),
      ].slice(0, 6)
    : [];
  const ghostSuggestion =
    cmd.length > 0
      ? suggestions.find((s) => s.toLowerCase().startsWith(cmd.toLowerCase())) ?? ""
      : "";

  const runCommand = async (override?: string) => {
    const rawCommand = (override ?? cmd).trim();
    if (!rawCommand || running) return;
    if (!isTauri()) {
      toast.error("Integrated CMD / PowerShell Terminal requires DevHelper Desktop (Tauri).");
      return;
    }

    const command = expandAlias(rawCommand);
    recordHistory(rawCommand);
    setShowSuggestions(false);

    if (command.toLowerCase() === "cls" || command.toLowerCase() === "clear") {
      updateActive((t) => ({ ...t, blocks: [], history: [command, ...t.history].slice(0, 100), histIdx: -1 }));
      if (!override) setCmd("");
      return;
    }

    setRunning(true);
    if (!override) setCmd("");
    try {
      const res = await invokeNative<TerminalOutput>("terminal_exec", {
        shell: activeTab.shell,
        command,
        cwd: activeTab.cwd,
        timeoutSecs,
      });
      const block: ConsoleBlock = {
        id: uid(),
        shell: activeTab.shell,
        cwd: activeTab.cwd,
        command,
        stdout: res.stdout,
        stderr: res.stderr,
        exitCode: res.exitCode,
        elapsedMs: res.elapsedMs,
        timedOut: res.timedOut,
      };
      updateActive((t) => ({
        ...t,
        cwd: res.cwd || t.cwd,
        history: [command, ...t.history.filter((x) => x !== command)].slice(0, 100),
        histIdx: -1,
        blocks: [...t.blocks, block],
      }));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setRunning(false);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  };

  const addTab = (shellName = "powershell") => {
    const id = uid();
    const label = shellName === "cmd" ? "CMD" : shellName === "pwsh" ? "PowerShell 7" : shellName === "bash" ? "Bash" : "PowerShell";
    setTabs((prev) => [
      ...prev,
      {
        id,
        title: `${label} ${prev.length + 1}`,
        shell: shellName,
        cwd: activeTab.cwd,
        history: [],
        histIdx: -1,
        blocks: [],
      },
    ]);
    setActiveId(id);
  };

  const closeTab = (id: string) => {
    if (tabs.length <= 1) return;
    const next = tabs.filter((t) => t.id !== id);
    setTabs(next);
    if (activeId === id) setActiveId(next[0].id);
  };

  const browseCwd = async () => {
    if (!isTauri()) return;
    try {
      const picked = await invokeNative<string | null>("pick_folder", { title: "Select Working Directory" });
      if (picked) updateActive((t) => ({ ...t, cwd: picked }));
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const allTranscript = activeTab.blocks
    .map((b) => `[${b.shell}] ${b.cwd}> ${b.command}\n${b.stdout}${b.stderr ? `\n[stderr]\n${b.stderr}` : ""}`)
    .join("\n\n");

  const lastBlock = activeTab.blocks[activeTab.blocks.length - 1];

  return (
    <ToolShell
      toolId="terminal"
      title="CMD / PowerShell Terminal"
      description="Multi-tab integrated Windows CMD, PowerShell, and Bash command runner with directory tracking and AI diagnostics."
      requiresNative
      fullBleed
      actions={
        <div className="flex items-center gap-1.5">
          {lastBlock && (
            <AddToDebug
              label="Debug"
              variant="ghost"
              makeEvent={() => ({
                source: "custom",
                status: lastBlock.exitCode === 0 ? "ok" : "error",
                title: `${lastBlock.shell}: ${lastBlock.command} (exit ${lastBlock.exitCode})`,
                durationMs: lastBlock.elapsedMs,
                payload: `${lastBlock.stdout}\n${lastBlock.stderr}`.slice(0, 3000),
                error: lastBlock.exitCode !== 0 ? lastBlock.stderr || lastBlock.stdout.slice(0, 800) : undefined,
              })}
            />
          )}
          {lastBlock && lastBlock.exitCode !== 0 && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setAiDrawerPromptDraft(`Explain why this ${lastBlock.shell} command failed and how to fix it:\n\`${lastBlock.command}\``);
                setContextualAiOpen(true);
              }}
            >
              <Sparkles className="size-3.5 text-fuchsia-400" /> Explain Error
            </Button>
          )}
          {allTranscript && <CopyButton value={allTranscript} label="Copy All" size="sm" variant="ghost" />}
          <Button
            size="sm"
            variant="ghost"
            onClick={() => updateActive((t) => ({ ...t, blocks: [] }))}
            title="Clear console (or run cls / clear)"
          >
            <Trash2 className="size-3.5" /> Clear
          </Button>
        </div>
      }
    >
      <div className="flex h-full min-h-0 flex-col">
        {!isTauri() && (
          <div className="p-3 pb-0">
            <NativeNotice what="Executing local CMD / PowerShell commands" />
          </div>
        )}

        {/* Session Tabs & Shell Controls */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-border bg-card/40 px-3 py-2">
          {tabs.map((t) => (
            <div
              key={t.id}
              className={cn(
                "flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs",
                t.id === activeTab.id
                  ? "border-primary/50 bg-primary/15 text-foreground font-medium"
                  : "border-border bg-background/50 text-muted-foreground hover:text-foreground",
              )}
            >
              <button type="button" onClick={() => setActiveId(t.id)} className="flex items-center gap-1">
                <TerminalSquare className="size-3" /> {t.title}
              </button>
              {tabs.length > 1 && (
                <button type="button" onClick={() => closeTab(t.id)} className="hover:text-destructive">
                  <X className="size-3" />
                </button>
              )}
            </div>
          ))}
          <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => addTab(activeTab.shell)} title="New terminal tab">
            <Plus className="size-3.5" /> New Tab
          </Button>

          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            <select
              value={activeTab.shell}
              onChange={(e) => {
                const sh = e.target.value;
                const label = sh === "cmd" ? "CMD" : sh === "pwsh" ? "PowerShell 7" : sh === "bash" ? "Bash" : "PowerShell";
                updateActive((t) => ({ ...t, shell: sh, title: label }));
              }}
              className="h-7 rounded-md border border-input bg-background px-2 text-xs"
            >
              {shells.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>

            <Input
              value={activeTab.cwd}
              onChange={(e) => updateActive((t) => ({ ...t, cwd: e.target.value }))}
              className="h-7 w-64 font-mono text-xs"
              placeholder="Working directory"
              title="Working directory for this tab"
            />
            <Button size="icon" variant="outline" className="size-7" disabled={!isTauri()} onClick={() => void browseCwd()} title="Browse folder">
              <FolderOpen className="size-3.5" />
            </Button>

            <label className="flex items-center gap-1 text-[11px] text-muted-foreground">
              Timeout
              <Input
                type="number"
                min={1}
                max={120}
                value={timeoutSecs}
                onChange={(e) => setTimeoutSecs(Math.max(1, Math.min(120, Number(e.target.value) || 30)))}
                className="h-7 w-14 text-xs"
              />
              s
            </label>
          </div>
        </div>

        {/* Quick Command Chips */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-border/70 bg-background/40 px-3 py-1.5 text-[11px]">
          <span className="text-muted-foreground font-medium">Quick:</span>
          {QUICK_COMMANDS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={!isTauri() || running}
              onClick={() => void runCommand(q)}
              className="rounded border border-border bg-secondary/40 px-2 py-0.5 font-mono text-[11px] text-foreground/80 hover:border-primary/40 hover:text-foreground disabled:opacity-50"
            >
              {q}
            </button>
          ))}
          <button
            type="button"
            onClick={() => useAppStore.getState().openTool("command-cheatsheet")}
            className="ml-auto rounded border border-primary/40 bg-primary/10 px-2 py-0.5 font-medium text-[11px] text-primary hover:bg-primary/20"
            title="Browse all commands in Command Reference"
          >
            Command Reference ({referenceCommands.length})
          </button>
        </div>

        {/* Console Output */}
        <div
          ref={outputRef}
          onClick={() => inputRef.current?.focus()}
          className="min-h-0 flex-1 overflow-y-auto bg-zinc-950 p-4 font-mono text-xs text-zinc-100 space-y-4"
        >
          {activeTab.blocks.length === 0 && (
            <div className="text-zinc-500">
              <div>DevHelper Integrated Terminal ({activeTab.shell}) — CWD: {activeTab.cwd}</div>
              <div className="mt-1">Type a command below (supports `cd`, Up/Down history, `cls`/`clear`, and multi-tab sessions).</div>
            </div>
          )}
          {activeTab.blocks.map((b) => (
            <div key={b.id} className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-emerald-400">
                <span className="text-sky-400">{b.shell === "cmd" ? "CMD" : "PS"}</span>
                <span className="text-zinc-400">{b.cwd}&gt;</span>
                <span className="font-semibold text-zinc-100">{b.command}</span>
                <span className="ml-auto flex items-center gap-1.5">
                  <Badge variant={b.exitCode === 0 ? "success" : "destructive"} className="text-[10px] px-1.5 py-0">
                    exit {b.exitCode}{b.timedOut ? " (timeout)" : ""}
                  </Badge>
                  <span className="text-[10px] text-zinc-500">{b.elapsedMs} ms</span>
                </span>
              </div>
              {b.stdout && (
                <pre className="whitespace-pre-wrap break-words text-zinc-200 leading-relaxed">{renderOutputWithLinks(b.stdout)}</pre>
              )}
              {b.stderr && (
                <pre className="whitespace-pre-wrap break-words text-rose-400 leading-relaxed">{renderOutputWithLinks(b.stderr)}</pre>
              )}
            </div>
          ))}
        </div>

        {/* Prompt Input with History & Auto-Suggestion */}
        <div className="relative border-t border-border bg-zinc-900 px-3 py-2 font-mono text-xs text-zinc-100">
          {showSuggestions && suggestions.length > 0 && (
            <div className="absolute bottom-full left-3 right-3 z-20 mb-1 max-h-48 overflow-y-auto rounded-md border border-zinc-700 bg-zinc-900/95 p-1 shadow-xl backdrop-blur">
              <div className="flex items-center justify-between px-2 py-1 text-[10px] text-zinc-400">
                <span>Suggestions (Tab to accept, Esc to close)</span>
                <span>{suggestions.length} match{suggestions.length === 1 ? "" : "es"}</span>
              </div>
              {suggestions.map((item, idx) => (
                <button
                  key={item}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setCmd(item);
                    setShowSuggestions(false);
                    inputRef.current?.focus();
                  }}
                  className={cn(
                    "flex w-full items-center justify-between rounded px-2 py-1 text-left font-mono text-xs",
                    idx === suggestionIdx
                      ? "bg-emerald-500/20 text-emerald-300"
                      : "text-zinc-200 hover:bg-zinc-800",
                  )}
                >
                  <span className="truncate">{item}</span>
                  {persistedHistory.includes(item) && (
                    <span className="ml-2 shrink-0 text-[10px] text-zinc-500">history</span>
                  )}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center gap-2">
            <span className="shrink-0 text-emerald-400">
              {activeTab.shell === "cmd" ? "CMD>" : "PS>"}
            </span>
            <div className="relative flex-1">
              {ghostSuggestion && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 flex items-center overflow-hidden whitespace-pre text-zinc-600"
                >
                  <span className="invisible">{cmd}</span>
                  <span>{ghostSuggestion.slice(cmd.length)}</span>
                </div>
              )}
              <input
                ref={inputRef}
                value={cmd}
                onChange={(e) => {
                  const val = e.target.value;
                  setCmd(val);
                  setSuggestionIdx(0);
                  setShowSuggestions(val.trim().length > 0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Tab") {
                    const target = ghostSuggestion || (showSuggestions ? suggestions[suggestionIdx] : "");
                    if (target) {
                      e.preventDefault();
                      setCmd(target);
                      setShowSuggestions(false);
                    }
                  } else if (
                    e.key === "ArrowRight" &&
                    ghostSuggestion &&
                    e.currentTarget.selectionStart === cmd.length
                  ) {
                    e.preventDefault();
                    setCmd(ghostSuggestion);
                    setShowSuggestions(false);
                  } else if (e.key === "Escape") {
                    if (showSuggestions) {
                      e.preventDefault();
                      setShowSuggestions(false);
                    }
                  } else if (e.ctrlKey && e.key === " ") {
                    e.preventDefault();
                    setShowSuggestions((v) => !v);
                  } else if (e.ctrlKey && e.key.toLowerCase() === "r") {
                    e.preventDefault();
                    setShowSuggestions(true);
                    setSuggestionIdx(0);
                    inputRef.current?.focus();
                  } else if (e.key === "Enter") {
                    e.preventDefault();
                    void runCommand();
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    const nextIdx = Math.min(activeTab.history.length - 1, activeTab.histIdx + 1);
                    if (activeTab.history[nextIdx] !== undefined) {
                      updateActive((t) => ({ ...t, histIdx: nextIdx }));
                      setCmd(activeTab.history[nextIdx]);
                      setShowSuggestions(false);
                    }
                  } else if (e.key === "ArrowDown") {
                    e.preventDefault();
                    const nextIdx = activeTab.histIdx - 1;
                    if (nextIdx < 0) {
                      updateActive((t) => ({ ...t, histIdx: -1 }));
                      setCmd("");
                    } else {
                      updateActive((t) => ({ ...t, histIdx: nextIdx }));
                      setCmd(activeTab.history[nextIdx] ?? "");
                    }
                    setShowSuggestions(false);
                  } else if (e.ctrlKey && e.key.toLowerCase() === "l") {
                    e.preventDefault();
                    updateActive((t) => ({ ...t, blocks: [] }));
                  }
                }}
                placeholder={isTauri() ? "Enter command (Tab to autocomplete, Up/Down for history)…" : "Desktop mode required to run shell commands"}
                className="relative z-10 h-8 w-full bg-transparent text-zinc-100 outline-none placeholder:text-zinc-500"
                disabled={!isTauri() || running}
                autoFocus
              />
            </div>
            <Button size="sm" disabled={!isTauri() || running || !cmd.trim()} onClick={() => void runCommand()}>
              <Play className="size-3.5" /> {running ? "Running…" : "Run"}
            </Button>
          </div>
        </div>
      </div>
    </ToolShell>
  );
}
