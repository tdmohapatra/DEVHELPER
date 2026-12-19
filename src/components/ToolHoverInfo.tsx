import { useState, type ReactNode } from "react";
import { Check, Sparkles } from "lucide-react";
import type { Tool } from "@/tools/types";
import { CATEGORIES } from "@/tools/types";
import { CATEGORY_COLORS } from "@/tools/categoryColors";
import { getToolCapabilities } from "@/tools/toolCapabilities";
import { playSound } from "@/lib/sound";
import { cn } from "@/lib/utils";

/**
 * Wraps any tool trigger (Sidebar row, Rail item, Dashboard ToolCard) and displays a
 * fixed-position rich capability popover on hover without being clipped by scroll containers.
 */
export function ToolHoverTrigger({
  tool,
  side = "right",
  sound = true,
  children,
  className,
}: {
  tool: Tool;
  side?: "right" | "bottom";
  sound?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  const onEnter = (e: React.MouseEvent<HTMLDivElement>) => {
    if (sound) playSound("hover");
    const rect = e.currentTarget.getBoundingClientRect();
    const cardW = 288;
    const cardH = 210;
    if (side === "bottom") {
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - cardW - 12));
      const top =
        rect.bottom + 8 + cardH < window.innerHeight
          ? rect.bottom + 8
          : Math.max(8, rect.top - cardH - 8);
      setPos({ left, top });
    } else {
      const left =
        rect.right + 10 + cardW < window.innerWidth
          ? rect.right + 10
          : Math.max(8, rect.left - cardW - 10);
      const top = Math.max(8, Math.min(rect.top - 4, window.innerHeight - cardH - 12));
      setPos({ left, top });
    }
  };

  const capabilities = getToolCapabilities(tool);
  const color = CATEGORY_COLORS[tool.category];
  const catLabel = CATEGORIES.find((c) => c.id === tool.category)?.label ?? tool.category;
  const Icon = tool.icon;

  return (
    <div
      onMouseEnter={onEnter}
      onMouseLeave={() => setPos(null)}
      className={className}
    >
      {children}
      {pos && (
        <div
          style={{ left: pos.left, top: pos.top }}
          role="tooltip"
          className="pointer-events-none fixed z-50 w-72 rounded-xl border border-border bg-card/95 p-3 text-left shadow-2xl backdrop-blur-md animate-fade-in"
        >
          <div className="flex items-start gap-2">
            <div className={cn("mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md", color.bg, color.text)}>
              <Icon className="size-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-xs font-semibold text-foreground">{tool.name}</span>
                {tool.requiresNative && (
                  <span className="shrink-0 rounded bg-amber-500/15 px-1 py-0.5 text-[9px] font-medium text-amber-700 dark:text-amber-300">
                    Desktop
                  </span>
                )}
              </div>
              <div className="text-[10px] text-muted-foreground">{catLabel}{tool.shortcut ? ` · ${tool.shortcut}` : ""}</div>
            </div>
          </div>

          <p className="mt-2 text-[11px] leading-snug text-foreground/90">{tool.description}</p>

          <div className="mt-2.5 space-y-1 border-t border-border/60 pt-2">
            <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-primary">
              <Sparkles className="size-3" /> Capabilities
            </div>
            {capabilities.slice(0, 4).map((cap, idx) => (
              <div key={idx} className="flex items-start gap-1.5 text-[11px] leading-tight text-muted-foreground">
                <Check className="mt-0.5 size-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>{cap}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
