import { useMemo, useState } from "react";
import { AlertTriangle, CheckSquare, Layers, ShieldCheck } from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CopyButton } from "@/components/CopyButton";
import { DevChoiceNav } from "./DevChoiceNav";
import { cn } from "@/lib/utils";
import { RELIABILITY_PATTERNS } from "@/tools/lib/devchoiceData";

export function DevChoicePatterns() {
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState(RELIABILITY_PATTERNS[0].id);
  const [codeIdx, setCodeIdx] = useState(0);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return RELIABILITY_PATTERNS;
    return RELIABILITY_PATTERNS.filter((p) =>
      [p.name, p.category, p.situation, p.solutionSummary].join(" ").toLowerCase().includes(q),
    );
  }, [query]);

  const active = useMemo(
    () => RELIABILITY_PATTERNS.find((p) => p.id === selectedId) ?? filtered[0] ?? RELIABILITY_PATTERNS[0],
    [selectedId, filtered],
  );

  const code = active.codeExamples[codeIdx] ?? active.codeExamples[0];

  return (
    <ToolShell
      toolId="devchoice-patterns"
      title="devchoice: Reliability & Architecture Blueprints"
      description="Production-grade architecture concepts (Idempotency, Outbox, Stampede Guards, Circuit Breakers, Zero-Downtime Migrations & Probes) — why naive code fails and how to build them."
    >
      <div className="mx-auto max-w-6xl">
      <DevChoiceNav activeId="devchoice-patterns" />

      <div className="mb-4">
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search reliability patterns (idempotency, outbox, stampede, migration, probe)…"
          className="max-w-md"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
        <div className="space-y-1.5 lg:sticky lg:top-0 lg:col-span-4 lg:max-h-[calc(100vh-14rem)] lg:overflow-y-auto lg:pr-1">
          {filtered.map((pat) => {
            const isSelected = pat.id === active.id;
            return (
              <button
                key={pat.id}
                type="button"
                onClick={() => {
                  setSelectedId(pat.id);
                  setCodeIdx(0);
                }}
                className={cn(
                  "flex w-full flex-col items-start rounded-lg border p-3 text-left transition-all",
                  isSelected
                    ? "border-primary bg-primary/10"
                    : "border-border bg-card/75 hover:border-primary/40 hover:bg-card",
                )}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-foreground">{pat.name}</span>
                  <Badge variant="secondary" className="text-[10px]">{pat.category}</Badge>
                </div>
                <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{pat.situation}</p>
              </button>
            );
          })}
        </div>

        <div className="space-y-4 lg:col-span-8">
          <Card className="bg-card/90">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-base">
                  <ShieldCheck className="size-4 text-primary" />
                  {active.name}
                </CardTitle>
                <Badge variant="outline">{active.category}</Badge>
              </div>
              <p className="text-xs text-muted-foreground">{active.situation}</p>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="rounded-lg border border-rose-500/25 bg-rose-500/5 p-3">
                  <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-rose-600 dark:text-rose-400">
                    <AlertTriangle className="size-3.5" /> Why Naive Implementations Break
                  </div>
                  <p className="leading-relaxed text-foreground/90">{active.naiveFailure}</p>
                </div>

                <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/5 p-3">
                  <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-emerald-600 dark:text-emerald-400">
                    <Layers className="size-3.5" /> Senior Architect Solution
                  </div>
                  <p className="leading-relaxed text-foreground/90">{active.solutionSummary}</p>
                </div>
              </div>

              <div className="rounded-lg border border-border bg-background/60 p-3">
                <div className="mb-2 font-semibold text-foreground">Implementation Flow</div>
                <ol className="space-y-1.5 text-muted-foreground">
                  {active.steps.map((step, i) => (
                    <li key={i}>
                      <span className="font-semibold text-foreground">{i + 1}. </span>
                      {step}
                    </li>
                  ))}
                </ol>
              </div>

              <div className="rounded-lg border border-border bg-background/60 p-3">
                <div className="mb-2 flex items-center gap-1.5 font-semibold text-foreground">
                  <CheckSquare className="size-3.5 text-primary" /> Production Checklist
                </div>
                <ul className="space-y-1 text-muted-foreground">
                  {active.checklist.map((item, i) => (
                    <li key={i}>• {item}</li>
                  ))}
                </ul>
              </div>

              {code && (
                <div className="rounded-lg border border-border bg-background/80">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2">
                    <div className="flex flex-wrap gap-1">
                      {active.codeExamples.map((ex, idx) => (
                        <button
                          key={ex.label}
                          type="button"
                          onClick={() => setCodeIdx(idx)}
                          className={cn(
                            "rounded px-2 py-0.5 text-[11px] font-medium",
                            codeIdx === idx || (!active.codeExamples[codeIdx] && idx === 0)
                              ? "bg-primary/15 text-primary"
                              : "text-muted-foreground hover:text-foreground",
                          )}
                        >
                          {ex.label}
                        </button>
                      ))}
                    </div>
                    <CopyButton value={code.snippet} />
                  </div>
                  <pre className="mono overflow-x-auto p-3 text-[12px] text-foreground">
                    <code>{code.snippet}</code>
                  </pre>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
      </div>
    </ToolShell>
  );
}
