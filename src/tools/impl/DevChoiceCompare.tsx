import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Scale } from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DevChoiceNav } from "./DevChoiceNav";
import { cn } from "@/lib/utils";
import { COMPARISON_PRESETS, TECH_CHOICES, type TechChoice } from "@/tools/lib/devchoiceData";

const METRIC_ROWS: { key: keyof TechChoice["metrics"]; label: string }[] = [
  { key: "latency", label: "Latency Profile" },
  { key: "throughput", label: "Throughput Ceiling" },
  { key: "consistency", label: "Consistency / Durability" },
  { key: "scaling", label: "Scaling Model" },
  { key: "opsCost", label: "Operational Complexity" },
];

export function DevChoiceCompare() {
  const [selectedIds, setSelectedIds] = useState<string[]>(COMPARISON_PRESETS[0].ids);
  const [presetTakeaway, setPresetTakeaway] = useState<string>(COMPARISON_PRESETS[0].takeaway);

  const selectedItems = useMemo(
    () => selectedIds.map((id) => TECH_CHOICES.find((t) => t.id === id)).filter((x): x is TechChoice => Boolean(x)),
    [selectedIds],
  );

  const toggleItem = (id: string) => {
    setPresetTakeaway("");
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((x) => x !== id) : prev;
      }
      if (prev.length >= 4) return [...prev.slice(1), id];
      return [...prev, id];
    });
  };

  return (
    <ToolShell
      toolId="devchoice-compare"
      title="devchoice: Side-by-Side Stack Comparator"
      description="Compare SQL engines, caches, queues & backend runtimes side by side across latency, consistency, scaling & red flags."
    >
      <div className="mx-auto max-w-6xl">
      <DevChoiceNav activeId="devchoice-compare" />

      {/* Curated Presets */}
      <Card className="mb-4 bg-card/85">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Scale className="size-4 text-primary" />
            Architect Comparison Showdowns
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {COMPARISON_PRESETS.map((preset) => {
              const active = JSON.stringify(preset.ids) === JSON.stringify(selectedIds);
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setSelectedIds(preset.ids);
                    setPresetTakeaway(preset.takeaway);
                  }}
                  className={cn(
                    "rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
                    active
                      ? "border-primary bg-primary/15 text-primary"
                      : "border-border bg-background/60 text-muted-foreground hover:text-foreground",
                  )}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          {presetTakeaway && (
            <div className="rounded-md border border-primary/25 bg-primary/5 px-3 py-2 text-xs text-foreground">
              <span className="font-semibold text-primary">Architect Rule of Thumb: </span>
              {presetTakeaway}
            </div>
          )}

          {/* Custom Picker */}
          <div className="border-t border-border/60 pt-2">
            <div className="mb-1.5 text-[11px] font-medium text-muted-foreground">
              Or pick up to 4 technologies manually:
            </div>
            <div className="flex flex-wrap gap-1">
              {TECH_CHOICES.map((tech) => {
                const picked = selectedIds.includes(tech.id);
                return (
                  <button
                    key={tech.id}
                    type="button"
                    onClick={() => toggleItem(tech.id)}
                    className={cn(
                      "rounded px-2 py-0.5 text-[11px] transition-colors",
                      picked
                        ? "bg-primary text-primary-foreground"
                        : "bg-secondary/70 text-muted-foreground hover:bg-secondary hover:text-foreground",
                    )}
                  >
                    {tech.name}
                  </button>
                );
              })}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Comparison Matrix */}
      <div className="overflow-x-auto rounded-lg border border-border bg-card/90">
        <table className="w-full min-w-[720px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-border bg-secondary/40">
              <th className="w-44 p-3 font-semibold text-muted-foreground">Dimension</th>
              {selectedItems.map((item) => (
                <th key={item.id} className="p-3 align-top">
                  <div className="text-sm font-semibold text-foreground">{item.name}</div>
                  <Badge variant="outline" className="mt-1 text-[10px]">
                    {item.badge}
                  </Badge>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            <tr>
              <td className="p-3 font-medium text-muted-foreground">Architect Verdict</td>
              {selectedItems.map((item) => (
                <td key={item.id} className="p-3 align-top leading-relaxed text-foreground/90">
                  {item.verdict}
                </td>
              ))}
            </tr>

            {METRIC_ROWS.map((row) => (
              <tr key={row.key}>
                <td className="p-3 font-medium text-muted-foreground">{row.label}</td>
                {selectedItems.map((item) => (
                  <td key={item.id} className="p-3 align-top font-medium text-foreground">
                    {item.metrics[row.key]}
                  </td>
                ))}
              </tr>
            ))}

            <tr>
              <td className="p-3 align-top font-medium text-emerald-600 dark:text-emerald-400">Strengths / Why</td>
              {selectedItems.map((item) => (
                <td key={item.id} className="p-3 align-top">
                  <ul className="space-y-1.5 text-foreground/90">
                    {item.whyUse.slice(0, 3).map((w, i) => (
                      <li key={i} className="flex gap-1.5">
                        <CheckCircle2 className="mt-0.5 size-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        <span>{w}</span>
                      </li>
                    ))}
                  </ul>
                </td>
              ))}
            </tr>

            <tr>
              <td className="p-3 align-top font-medium text-rose-600 dark:text-rose-400">Avoid When / Risks</td>
              {selectedItems.map((item) => (
                <td key={item.id} className="p-3 align-top">
                  <ul className="space-y-1.5 text-muted-foreground">
                    {item.whenNotToUse.map((w, i) => (
                      <li key={i} className="flex gap-1.5">
                        <AlertTriangle className="mt-0.5 size-3 shrink-0 text-rose-600 dark:text-rose-400" />
                        <span>{w}</span>
                      </li>
                    ))}
                  </ul>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      </div>
    </ToolShell>
  );
}
