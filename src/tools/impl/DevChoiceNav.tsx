import { Building2, Compass, Layers, Newspaper, Scale, Server, ShieldCheck } from "lucide-react";
import { useAppStore } from "@/stores/useAppStore";
import { cn } from "@/lib/utils";

const ITEMS = [
  { id: "devchoice-advisor", label: "Stack Advisor", icon: Compass },
  { id: "devchoice-compare", label: "Comparator", icon: Scale },
  { id: "devchoice-patterns", label: "Reliability Patterns", icon: ShieldCheck },
  { id: "devchoice-product", label: "Product Architecture", icon: Building2 },
  { id: "devchoice-production", label: "Production & SRE", icon: Server },
  { id: "devchoice-news", label: "Tech News", icon: Newspaper },
] as const;

export function DevChoiceNav({ activeId }: { activeId: string }) {
  const openTool = useAppStore((s) => s.openTool);

  return (
    <div className="mb-4 flex flex-wrap items-center gap-1.5 rounded-xl border border-border bg-card/85 p-1.5 backdrop-blur-sm">
      <span className="inline-flex items-center gap-1 px-2 text-[11px] font-semibold uppercase tracking-wider text-violet-600 dark:text-violet-400">
        <Layers className="size-3.5" />
        devchoice
      </span>
      <div className="h-4 w-px bg-border" />
      <div className="flex flex-wrap gap-1">
        {ITEMS.map((item) => {
          const Icon = item.icon;
          const active = item.id === activeId;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => openTool(item.id)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-all",
                active
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:bg-secondary hover:text-foreground",
              )}
            >
              <Icon className="size-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
