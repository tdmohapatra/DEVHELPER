import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Compass, Cpu, Layers, Lightbulb, Sparkles } from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CopyButton } from "@/components/CopyButton";
import { DevChoiceNav } from "./DevChoiceNav";
import { cn } from "@/lib/utils";
import {
  DEVCHOICE_CATEGORIES,
  SITUATION_SCENARIOS,
  TECH_CHOICES,
  type DevChoiceCategory,
} from "@/tools/lib/devchoiceData";

export function DevChoiceAdvisor() {
  const [category, setCategory] = useState<DevChoiceCategory | "all">("all");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string>("redis");
  const [activeSituationId, setActiveSituationId] = useState<string | null>(null);
  const [codeTabIdx, setCodeTabIdx] = useState(0);

  const activeSituation = useMemo(
    () => SITUATION_SCENARIOS.find((s) => s.id === activeSituationId) ?? null,
    [activeSituationId],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return TECH_CHOICES.filter((item) => {
      if (category !== "all" && item.category !== category) return false;
      if (!q) return true;
      const hay = [
        item.name,
        item.badge,
        item.tagline,
        item.verdict,
        ...item.whyUse,
        ...item.idealSituations,
      ]
        .join(" ")
        .toLowerCase();
      return q.split(/\s+/).every((term) => hay.includes(term));
    });
  }, [category, query]);

  const selected = useMemo(
    () => TECH_CHOICES.find((t) => t.id === selectedId) ?? filtered[0] ?? TECH_CHOICES[0],
    [selectedId, filtered],
  );

  const selectTech = (id: string) => {
    setSelectedId(id);
    setCodeTabIdx(0);
  };

  const applySituation = (sitId: string) => {
    if (activeSituationId === sitId) {
      setActiveSituationId(null);
      return;
    }
    const sit = SITUATION_SCENARIOS.find((s) => s.id === sitId);
    setActiveSituationId(sitId);
    if (sit) {
      setCategory("all");
      selectTech(sit.primaryId);
    }
  };

  const activeCode = selected.codeExamples[codeTabIdx] ?? selected.codeExamples[0];

  return (
    <ToolShell
      toolId="devchoice-advisor"
      title="devchoice: Tech Stack & Situation Advisor"
      description="Senior Architect guide to choosing Redis, Postgres, MSSQL, ClickHouse, SQS, Kafka, Elasticsearch, .NET, Python & more — why, when not to use, and production patterns."
    >
      <div className="mx-auto max-w-6xl">
      <DevChoiceNav activeId="devchoice-advisor" />

      {/* Situation Matcher */}
      <Card className="mb-4 border-primary/25 bg-card/85 shadow-sm">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Lightbulb className="size-4 text-amber-600 dark:text-amber-400" />
            Pick Your Need / Production Bottleneck
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {SITUATION_SCENARIOS.map((sit) => (
              <button
                key={sit.id}
                type="button"
                onClick={() => applySituation(sit.id)}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-xs transition-colors",
                  activeSituationId === sit.id
                    ? "border-primary bg-primary/15 font-medium text-primary"
                    : "border-border bg-background/60 text-muted-foreground hover:border-primary/40 hover:text-foreground",
                )}
              >
                {sit.title}
              </button>
            ))}
          </div>

          {activeSituation && (
            <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-xs">
              <div className="font-medium text-foreground">{activeSituation.need}</div>
              <p className="mt-1 text-muted-foreground">{activeSituation.reasoning}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => selectTech(activeSituation.primaryId)}
                  className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 font-medium text-emerald-600 hover:bg-emerald-500/25 dark:text-emerald-400"
                >
                  <CheckCircle2 className="size-3" />
                  Primary: {TECH_CHOICES.find((t) => t.id === activeSituation.primaryId)?.name}
                </button>
                {activeSituation.runnerUpId && (
                  <button
                    type="button"
                    onClick={() => selectTech(activeSituation.runnerUpId!)}
                    className="inline-flex items-center gap-1 rounded bg-sky-500/15 px-2 py-0.5 font-medium text-sky-600 hover:bg-sky-500/25 dark:text-sky-400"
                  >
                    Runner-up: {TECH_CHOICES.find((t) => t.id === activeSituation.runnerUpId)?.name}
                  </button>
                )}
                {activeSituation.avoidId && (
                  <button
                    type="button"
                    onClick={() => selectTech(activeSituation.avoidId!)}
                    className="inline-flex items-center gap-1 rounded bg-rose-500/15 px-2 py-0.5 font-medium text-rose-600 hover:bg-rose-500/25 dark:text-rose-400"
                  >
                    <AlertTriangle className="size-3" />
                    Caution: {TECH_CHOICES.find((t) => t.id === activeSituation.avoidId)?.name}
                  </button>
                )}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Filter & Categories */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search tech, use case, e.g. redis, clickhouse, sqs, elastic, outbox…"
          className="max-w-sm"
        />
        <div className="flex flex-wrap gap-1">
          {DEVCHOICE_CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategory(c.id)}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                category === c.id
                  ? "bg-primary text-primary-foreground"
                  : "bg-secondary/70 text-muted-foreground hover:bg-secondary hover:text-foreground",
              )}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {/* Master-Detail Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
        {/* Tech Stack Sidebar List */}
        <div className="space-y-1.5 lg:sticky lg:top-0 lg:col-span-4 lg:max-h-[calc(100vh-14rem)] lg:overflow-y-auto lg:pr-1">
          {filtered.map((item) => {
            const active = item.id === selected.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectTech(item.id)}
                className={cn(
                  "flex w-full flex-col items-start rounded-lg border p-3 text-left transition-all",
                  active
                    ? "border-primary bg-primary/10 shadow-sm"
                    : "border-border bg-card/75 hover:border-primary/40 hover:bg-card",
                )}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-foreground">{item.name}</span>
                  <Badge variant="secondary" className="text-[10px]">
                    {item.category.toUpperCase()}
                  </Badge>
                </div>
                <div className="mt-0.5 text-[11px] font-medium text-primary/90">{item.badge}</div>
                <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{item.tagline}</p>
              </button>
            );
          })}
          {filtered.length === 0 && (
            <div className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
              No stack items match "{query}".
            </div>
          )}
        </div>

        {/* Senior Architect Detail Panel */}
        <div className="space-y-4 lg:col-span-8">
          <Card className="bg-card/90">
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <Compass className="size-4 text-primary" />
                    <CardTitle className="text-base">{selected.name}</CardTitle>
                    <Badge variant="outline">{selected.badge}</Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{selected.tagline}</p>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <div className="rounded-lg border border-primary/25 bg-primary/5 p-3">
                <div className="mb-1 flex items-center gap-1.5 font-semibold text-primary">
                  <Sparkles className="size-3.5" /> Senior Architect Verdict
                </div>
                <p className="leading-relaxed text-foreground/95">{selected.verdict}</p>
              </div>

              {/* Quick Metrics */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                <MetricTile label="Latency" value={selected.metrics.latency} />
                <MetricTile label="Throughput" value={selected.metrics.throughput} />
                <MetricTile label="Consistency" value={selected.metrics.consistency} />
                <MetricTile label="Scaling Model" value={selected.metrics.scaling} />
                <MetricTile label="Ops Complexity" value={selected.metrics.opsCost} />
              </div>

              {/* Why Use vs When NOT to Use */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/5 p-3">
                  <div className="mb-2 flex items-center gap-1.5 font-semibold text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="size-3.5" /> Why Choose This
                  </div>
                  <ul className="space-y-1.5 leading-snug text-foreground/90">
                    {selected.whyUse.map((point, idx) => (
                      <li key={idx} className="flex gap-1.5">
                        <span className="text-emerald-600 dark:text-emerald-400">•</span>
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-lg border border-rose-500/25 bg-rose-500/5 p-3">
                  <div className="mb-2 flex items-center gap-1.5 font-semibold text-rose-600 dark:text-rose-400">
                    <AlertTriangle className="size-3.5" /> When NOT to Use / Red Flags
                  </div>
                  <ul className="space-y-1.5 leading-snug text-foreground/90">
                    {selected.whenNotToUse.map((point, idx) => (
                      <li key={idx} className="flex gap-1.5">
                        <span className="text-rose-600 dark:text-rose-400">!</span>
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Ideal Situations & Production How-To */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="rounded-lg border border-border bg-background/60 p-3">
                  <div className="mb-2 flex items-center gap-1.5 font-semibold text-foreground">
                    <Layers className="size-3.5 text-sky-600 dark:text-sky-400" /> Best Situations
                  </div>
                  <ul className="space-y-1 text-muted-foreground">
                    {selected.idealSituations.map((s, idx) => (
                      <li key={idx}>• {s}</li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-lg border border-border bg-background/60 p-3">
                  <div className="mb-2 flex items-center gap-1.5 font-semibold text-foreground">
                    <Cpu className="size-3.5 text-amber-600 dark:text-amber-400" /> How to Use Properly
                  </div>
                  <ol className="space-y-1.5 text-muted-foreground">
                    {selected.howToSteps.map((step, idx) => (
                      <li key={idx}>
                        <span className="font-semibold text-foreground">{idx + 1}. </span>
                        {step}
                      </li>
                    ))}
                  </ol>
                </div>
              </div>

              {/* Code Examples */}
              {activeCode && (
                <div className="rounded-lg border border-border bg-background/80">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2">
                    <div className="flex flex-wrap gap-1">
                      {selected.codeExamples.map((ex, idx) => (
                        <button
                          key={ex.label}
                          type="button"
                          onClick={() => setCodeTabIdx(idx)}
                          className={cn(
                            "rounded px-2 py-0.5 text-[11px] font-medium transition-colors",
                            codeTabIdx === idx || (!selected.codeExamples[codeTabIdx] && idx === 0)
                              ? "bg-primary/15 text-primary"
                              : "text-muted-foreground hover:text-foreground",
                          )}
                        >
                          {ex.label}
                        </button>
                      ))}
                    </div>
                    <CopyButton value={activeCode.snippet} />
                  </div>
                  <pre className="mono overflow-x-auto p-3 text-[12px] text-foreground">
                    <code>{activeCode.snippet}</code>
                  </pre>
                </div>
              )}

              {/* Alternatives */}
              {selected.alternatives.length > 0 && (
                <div>
                  <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Alternatives & Related Picks
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {selected.alternatives.map((alt) => {
                      const target = TECH_CHOICES.find((t) => t.id === alt.id);
                      if (!target) return null;
                      return (
                        <button
                          key={alt.id}
                          type="button"
                          onClick={() => selectTech(alt.id)}
                          className="rounded-md border border-border bg-secondary/50 px-2.5 py-1.5 text-left hover:border-primary/50 hover:bg-secondary"
                        >
                          <div className="font-semibold text-foreground">{target.name} →</div>
                          <div className="text-[11px] text-muted-foreground">{alt.note}</div>
                        </button>
                      );
                    })}
                  </div>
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

function MetricTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-border/80 bg-background/60 px-2.5 py-2">
      <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="mt-0.5 text-xs font-medium text-foreground">{value}</div>
    </div>
  );
}
