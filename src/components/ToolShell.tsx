import type { ReactNode } from "react";
import { Bot, Star, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ContextualAiDrawer } from "@/components/ContextualAiDrawer";
import { ToolHoverTrigger } from "@/components/ToolHoverInfo";
import { ToolBackgroundVisualization } from "@/components/ToolBackgroundVisualization";
import { getTool } from "@/tools/registry";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/stores/useAppStore";
import { usePlatformStore } from "@/stores/usePlatformStore";

interface ToolShellProps {
  toolId: string;
  title: string;
  description: string;
  requiresNative?: boolean;
  children: ReactNode;
  /** Optional toolbar rendered on the right of the header. */
  actions?: ReactNode;
  /** Remove outer padding & let tool fill the entire viewport (studios, chat, browser, map). */
  fullBleed?: boolean;
}

/** Consistent header + scrollable body + in-tool AI Copilot drawer for every tool screen. */
export function ToolShell({ toolId, title, description, requiresNative, children, actions, fullBleed }: ToolShellProps) {
  const isFavorite = useAppStore((s) => s.favorites.includes(toolId));
  const toggleFavorite = useAppStore((s) => s.toggleFavorite);
  const contextualAiOpen = usePlatformStore((s) => s.contextualAiOpen);
  const toggleContextualAi = usePlatformStore((s) => s.toggleContextualAi);
  const toolMeta = getTool(toolId);

  return (
    <div className="flex h-full flex-col">
      <header className={cn(
        "flex items-center justify-between gap-4 border-b border-border bg-background/70 backdrop-blur",
        fullBleed ? "px-4 py-2.5" : "items-start px-6 py-4",
      )}>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className={cn("truncate font-semibold tracking-tight", fullBleed ? "text-base" : "text-lg")}>{title}</h1>
            {toolMeta && (
              <ToolHoverTrigger tool={toolMeta} side="bottom" className="inline-flex">
                <span
                  className="inline-flex cursor-help items-center rounded-full p-0.5 text-muted-foreground hover:bg-secondary hover:text-primary"
                  aria-label="Tool capabilities info"
                >
                  <Info className="size-3.5" />
                </span>
              </ToolHoverTrigger>
            )}
            {requiresNative && <Badge variant="warning">Desktop only</Badge>}
          </div>
          {!fullBleed && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {actions}
          <Button
            variant={contextualAiOpen ? "secondary" : "outline"}
            size="sm"
            onClick={toggleContextualAi}
            title="Toggle contextual AI Copilot for this tool"
          >
            <Bot className="mr-1 size-3.5 text-fuchsia-400" />
            AI Copilot
          </Button>
          <Button
            variant="ghost"
            size="icon"
            title={isFavorite ? "Remove from favorites" : "Add to favorites"}
            aria-label={isFavorite ? "Remove from favorites" : "Add to favorites"}
            aria-pressed={isFavorite}
            onClick={() => toggleFavorite(toolId)}
          >
            <Star className={cn("transition-colors", isFavorite && "fill-warning text-warning")} />
          </Button>
        </div>
      </header>
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
          <ToolBackgroundVisualization toolId={toolId} category={toolMeta?.category} fullBleed={fullBleed} />
          <div className={cn("relative z-10 h-full w-full animate-tool-enter", fullBleed ? "overflow-hidden" : "overflow-auto p-6")}>{children}</div>
        </div>
        <ContextualAiDrawer toolId={toolId} toolTitle={title} toolDescription={description} />
      </div>
    </div>
  );
}
