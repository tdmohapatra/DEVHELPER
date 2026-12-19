import { Star, Info } from "lucide-react";
import type { Tool } from "@/tools/types";
import { CATEGORY_COLORS } from "@/tools/categoryColors";
import { ToolHoverTrigger } from "@/components/ToolHoverInfo";
import { ToolCardBackdrop } from "@/components/ToolBackgroundVisualization";
import { useAppStore } from "@/stores/useAppStore";
import { cn } from "@/lib/utils";

export function ToolCard({ tool }: { tool: Tool }) {
  const openTool = useAppStore((s) => s.openTool);
  const isFavorite = useAppStore((s) => s.favorites.includes(tool.id));
  const toggleFavorite = useAppStore((s) => s.toggleFavorite);
  const Icon = tool.icon;
  const color = CATEGORY_COLORS[tool.category];

  return (
    <ToolHoverTrigger tool={tool} side="bottom">
      <div
        className={cn(
          "group relative flex h-full flex-col items-start gap-2 overflow-hidden rounded-lg border border-border bg-card p-4 text-left transition-all duration-150 ease-premium hover:-translate-y-0.5 hover:shadow-premium focus-within:ring-2 focus-within:ring-ring",
          color.hoverBorder,
        )}
      >
        <ToolCardBackdrop toolId={tool.id} category={tool.category} />
        <div className="relative z-10 flex w-full items-center justify-between">
          <button
            type="button"
            onClick={() => openTool(tool.id)}
            className="flex flex-1 items-center text-left focus:outline-none focus-visible:ring-0"
            aria-label={`Open ${tool.name}`}
          >
            <div className={cn("flex size-9 items-center justify-center rounded-md", color.bg, color.text)}>
              <Icon className="size-5" />
            </div>
          </button>
          <div className="flex items-center gap-0.5">
            <span className="rounded p-1 text-muted-foreground/60 group-hover:text-primary" aria-hidden="true">
              <Info className="size-3.5" />
            </span>
            <button
              type="button"
              onClick={() => toggleFavorite(tool.id)}
              aria-label={isFavorite ? `Remove ${tool.name} from favorites` : `Add ${tool.name} to favorites`}
              aria-pressed={isFavorite}
              className={cn(
                "relative z-10 rounded p-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 focus:opacity-100",
                isFavorite && "opacity-100",
              )}
            >
              <Star className={cn("size-4", isFavorite ? "fill-warning text-warning" : "text-muted-foreground")} />
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={() => openTool(tool.id)}
          className="relative z-10 w-full text-left focus:outline-none focus-visible:ring-0"
        >
          <div className="text-sm font-medium tracking-tight">{tool.name}</div>
          <div className="mt-1 line-clamp-2 text-xs text-muted-foreground">{tool.description}</div>
          {tool.shortcut && (
            <kbd className="mt-2 inline-block rounded border border-border px-1.5 py-0.5 text-[10px] text-muted-foreground">{tool.shortcut}</kbd>
          )}
        </button>
      </div>
    </ToolHoverTrigger>
  );
}
