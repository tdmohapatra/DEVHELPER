import { Bot, FolderKanban, ScrollText, Server, Shield, Workflow } from "lucide-react";
import { useAppStore } from "@/stores/useAppStore";
import { useProjectStore } from "@/stores/useProjectStore";
import { usePlatformStore, type AgentExecutionMode } from "@/stores/usePlatformStore";
import { useLogBus } from "@/lib/logBus";
import { cn } from "@/lib/utils";

const MODE_LABELS: Record<AgentExecutionMode, { label: string; tone: string }> = {
  read_only: { label: "AI: Read-Only", tone: "text-sky-400" },
  assisted: { label: "AI: Assisted", tone: "text-emerald-400" },
  controlled: { label: "AI: Controlled", tone: "text-amber-400" },
  advanced: { label: "AI: Advanced", tone: "text-rose-400" },
};

const MODES: AgentExecutionMode[] = ["read_only", "assisted", "controlled", "advanced"];

export function StatusBar() {
  const openTool = useAppStore((s) => s.openTool);
  const toggleLogDock = useAppStore((s) => s.toggleLogDock);
  const logDock = useAppStore((s) => s.logDock);
  const logDockOpen = logDock === "open";
  const logs = useLogBus();
  const errorCount = logs.filter((e) => e.level === "error").length;

  const activeProfile = useProjectStore((s) => s.profiles.find((p) => p.id === s.activeId));
  const { executionMode, setExecutionMode, contextualAiOpen, toggleContextualAi, mockServerRunningPort, auditLog } =
    usePlatformStore();

  const cycleMode = () => {
    const idx = MODES.indexOf(executionMode);
    setExecutionMode(MODES[(idx + 1) % MODES.length]);
  };

  const badge = MODE_LABELS[executionMode];

  return (
    <footer className="flex h-6 shrink-0 items-center justify-between border-t border-border bg-card/90 px-3 text-[11px] text-muted-foreground select-none">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={() => openTool("project-profiles")}
          className="flex items-center gap-1 hover:text-foreground truncate"
          title="Switch active project profile"
        >
          <FolderKanban className="size-3 text-primary" />
          <span className="truncate">{activeProfile ? activeProfile.name : "No Project Profile"}</span>
        </button>

        <button
          type="button"
          onClick={cycleMode}
          className={cn("flex items-center gap-1 font-medium hover:underline", badge.tone)}
          title="Click to cycle AI Agent execution permission mode"
        >
          <Shield className="size-3" />
          {badge.label}
        </button>

        {mockServerRunningPort && (
          <button
            type="button"
            onClick={() => openTool("mock-server")}
            className="flex items-center gap-1 text-emerald-400 hover:underline"
          >
            <Server className="size-3" />
            Mock :{mockServerRunningPort}
          </button>
        )}
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={() => openTool("ai-agent-hub")}
          className="flex items-center gap-1 hover:text-foreground"
          title="Open Unified AI Agent Orchestrator"
        >
          <Bot className="size-3 text-fuchsia-400" />
          Agent Hub
        </button>

        <button
          type="button"
          onClick={() => openTool("workflow-builder")}
          className="flex items-center gap-1 hover:text-foreground"
          title="Open Visual AI Workflow Studio"
        >
          <Workflow className="size-3 text-cyan-400" />
          Workflows
        </button>

        <button
          type="button"
          onClick={toggleContextualAi}
          className={cn("flex items-center gap-1 hover:text-foreground", contextualAiOpen && "text-primary font-medium")}
          title="Toggle in-tool Contextual AI Copilot"
        >
          <Bot className="size-3" />
          Tool Copilot
        </button>

        <button
          type="button"
          onClick={toggleLogDock}
          className={cn("flex items-center gap-1 hover:text-foreground", logDockOpen && "text-primary font-medium")}
          title="Toggle Log Dock (Ctrl+`)"
        >
          <ScrollText className="size-3" />
          Logs{errorCount > 0 ? ` (${errorCount} err)` : ""} · Audit ({auditLog.length})
        </button>
      </div>
    </footer>
  );
}
