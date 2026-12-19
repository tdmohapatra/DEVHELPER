import { useMemo, useState } from "react";
import { AlertOctagon, AlertTriangle, CheckCircle2, CheckSquare, ClipboardCheck, Flame, RotateCcw, ServerCog, Square } from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CopyButton } from "@/components/CopyButton";
import { DevChoiceNav } from "./DevChoiceNav";
import { cn } from "@/lib/utils";
import {
  GO_LIVE_CHECKLIST,
  INCIDENT_RUNBOOKS,
  PRODUCTION_TOPICS,
} from "@/tools/lib/devchoiceProductionData";

type ProdTab = "infra" | "checklist" | "runbooks";

export function DevChoiceProduction() {
  const [tab, setTab] = useState<ProdTab>("infra");
  const [query, setQuery] = useState("");
  const [selectedTopicId, setSelectedTopicId] = useState(PRODUCTION_TOPICS[0].id);
  const [selectedRunbookId, setSelectedRunbookId] = useState(INCIDENT_RUNBOOKS[0].id);
  const [checkedIds, setCheckedIds] = useState<string[]>([]);

  const filteredTopics = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return PRODUCTION_TOPICS;
    return PRODUCTION_TOPICS.filter((t) =>
      [t.name, t.badge, t.summary, ...t.productionRules].join(" ").toLowerCase().includes(q),
    );
  }, [query]);

  const activeTopic = useMemo(
    () => PRODUCTION_TOPICS.find((t) => t.id === selectedTopicId) ?? filteredTopics[0] ?? PRODUCTION_TOPICS[0],
    [selectedTopicId, filteredTopics],
  );

  const activeRunbook = useMemo(
    () => INCIDENT_RUNBOOKS.find((r) => r.id === selectedRunbookId) ?? INCIDENT_RUNBOOKS[0],
    [selectedRunbookId],
  );

  const toggleCheck = (id: string) => {
    setCheckedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const checklistMarkdown = useMemo(() => {
    const lines = [`# Production Go-Live Readiness (${checkedIds.length}/${GO_LIVE_CHECKLIST.length} verified)`, ""];
    for (const item of GO_LIVE_CHECKLIST) {
      lines.push(`- [${checkedIds.includes(item.id) ? "x" : " "}] **${item.group}** — ${item.title}`);
    }
    return lines.join("\n");
  }, [checkedIds]);

  const groups = ["Security & Edge", "Database & Integrity", "Resilience & Traffic", "Observability & Deploys"] as const;

  return (
    <ToolShell
      toolId="devchoice-production"
      title="devchoice: Production Readiness & SRE Guide"
      description="Production operations engineering: Observability, Connection Pools & Timeouts, Edge NGINX hardening, Secret Rotation, DR Drills, Interactive Go-Live Gate & 3 AM Incident Runbooks."
    >
      <div className="mx-auto max-w-6xl">
      <DevChoiceNav activeId="devchoice-production" />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1 rounded-lg border border-border bg-card/80 p-1">
          <button
            type="button"
            onClick={() => setTab("infra")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
              tab === "infra" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <ServerCog className="size-3.5" />
            Production Architecture
          </button>
          <button
            type="button"
            onClick={() => setTab("checklist")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
              tab === "checklist" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <ClipboardCheck className="size-3.5" />
            Go-Live Checklist ({checkedIds.length}/{GO_LIVE_CHECKLIST.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("runbooks")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
              tab === "runbooks" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Flame className="size-3.5" />
            Incident Runbooks
          </button>
        </div>

        {tab === "infra" && (
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter production topics (otel, pooling, nginx, secrets, dr)…"
            className="max-w-xs"
          />
        )}
      </div>

      {tab === "infra" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
          <div className="space-y-1.5 lg:sticky lg:top-0 lg:col-span-4 lg:max-h-[calc(100vh-14rem)] lg:overflow-y-auto lg:pr-1">
            {filteredTopics.map((topic) => (
              <button
                key={topic.id}
                type="button"
                onClick={() => setSelectedTopicId(topic.id)}
                className={cn(
                  "flex w-full flex-col items-start rounded-lg border p-3 text-left transition-all",
                  topic.id === activeTopic.id
                    ? "border-primary bg-primary/10"
                    : "border-border bg-card/75 hover:border-primary/40 hover:bg-card",
                )}
              >
                <div className="text-sm font-semibold text-foreground">{topic.name}</div>
                <div className="mt-0.5 text-[11px] font-medium text-primary/90">{topic.badge}</div>
                <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{topic.summary}</p>
              </button>
            ))}
          </div>

          <div className="space-y-4 lg:col-span-8">
            <Card className="bg-card/90">
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <ServerCog className="size-4 text-primary" />
                    {activeTopic.name}
                  </CardTitle>
                  <Badge variant="outline">{activeTopic.badge}</Badge>
                </div>
                <p className="text-xs text-muted-foreground">{activeTopic.summary}</p>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                <div className="rounded-lg border border-primary/25 bg-primary/5 p-3">
                  <div className="mb-1.5 font-semibold text-primary">Why Production Systems Need This</div>
                  <ul className="space-y-1 text-foreground/95">
                    {activeTopic.whyMatters.map((w, i) => (
                      <li key={i}>• {w}</li>
                    ))}
                  </ul>
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/5 p-3">
                    <div className="mb-2 flex items-center gap-1.5 font-semibold text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="size-3.5" /> Production Rules
                    </div>
                    <ul className="space-y-1.5 text-foreground/90">
                      {activeTopic.productionRules.map((r, i) => (
                        <li key={i} className="flex gap-1.5">
                          <span className="text-emerald-600 dark:text-emerald-400">•</span>
                          <span>{r}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="rounded-lg border border-rose-500/25 bg-rose-500/5 p-3">
                    <div className="mb-2 flex items-center gap-1.5 font-semibold text-rose-600 dark:text-rose-400">
                      <AlertTriangle className="size-3.5" /> Production Anti-Patterns
                    </div>
                    <ul className="space-y-1.5 text-foreground/90">
                      {activeTopic.antiPatterns.map((a, i) => (
                        <li key={i} className="flex gap-1.5">
                          <span className="text-rose-600 dark:text-rose-400">!</span>
                          <span>{a}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="rounded-lg border border-border bg-background/80">
                  <div className="flex items-center justify-between border-b border-border px-3 py-2">
                    <span className="text-[11px] font-semibold text-primary">{activeTopic.codeExample.label}</span>
                    <CopyButton value={activeTopic.codeExample.snippet} />
                  </div>
                  <pre className="mono overflow-x-auto p-3 text-[12px] text-foreground">
                    <code>{activeTopic.codeExample.snippet}</code>
                  </pre>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {tab === "checklist" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card/85 px-4 py-3">
            <div className="text-xs">
              <span className="font-semibold text-foreground">
                Verified {checkedIds.length} / {GO_LIVE_CHECKLIST.length} production readiness gates
              </span>
              <span className="ml-2 text-muted-foreground">
                ({Math.round((checkedIds.length / GO_LIVE_CHECKLIST.length) * 100)}%)
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={() => setCheckedIds(GO_LIVE_CHECKLIST.map((c) => c.id))}>
                Check All
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setCheckedIds([])}>
                <RotateCcw className="mr-1 size-3.5" /> Reset
              </Button>
              <CopyButton value={checklistMarkdown} />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {groups.map((grp) => (
              <Card key={grp} className="bg-card/90">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">{grp}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  {GO_LIVE_CHECKLIST.filter((c) => c.group === grp).map((item) => {
                    const checked = checkedIds.includes(item.id);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => toggleCheck(item.id)}
                        className={cn(
                          "flex w-full items-start gap-2.5 rounded-md border p-2.5 text-left transition-colors",
                          checked
                            ? "border-emerald-500/40 bg-emerald-500/10"
                            : "border-border bg-background/60 hover:border-primary/40",
                        )}
                      >
                        {checked ? (
                          <CheckSquare className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <Square className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                        )}
                        <div>
                          <div className={cn("font-medium", checked ? "text-emerald-700 dark:text-emerald-300" : "text-foreground")}>
                            {item.title}
                          </div>
                          <div className="mt-0.5 text-[11px] text-muted-foreground">{item.detail}</div>
                        </div>
                      </button>
                    );
                  })}
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}

      {tab === "runbooks" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
          <div className="space-y-1.5 lg:sticky lg:top-0 lg:col-span-4 lg:max-h-[calc(100vh-14rem)] lg:overflow-y-auto lg:pr-1">
            {INCIDENT_RUNBOOKS.map((rb) => (
              <button
                key={rb.id}
                type="button"
                onClick={() => setSelectedRunbookId(rb.id)}
                className={cn(
                  "flex w-full flex-col items-start rounded-lg border p-3 text-left transition-all",
                  rb.id === activeRunbook.id
                    ? "border-rose-500/50 bg-rose-500/10"
                    : "border-border bg-card/75 hover:border-primary/40 hover:bg-card",
                )}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <Badge variant={rb.severity === "SEV-1" ? "destructive" : "warning"} className="text-[10px]">
                    {rb.severity}
                  </Badge>
                </div>
                <div className="mt-1.5 text-sm font-semibold text-foreground">{rb.symptom}</div>
              </button>
            ))}
          </div>

          <div className="space-y-4 lg:col-span-8">
            <Card className="bg-card/90">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <AlertOctagon className="size-4 text-rose-600 dark:text-rose-400" />
                    {activeRunbook.symptom}
                  </CardTitle>
                  <Badge variant={activeRunbook.severity === "SEV-1" ? "destructive" : "warning"}>
                    {activeRunbook.severity}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                <div className="rounded-lg border border-amber-500/25 bg-amber-500/5 p-3">
                  <div className="mb-1.5 font-semibold text-amber-700 dark:text-amber-400">Most Likely Root Causes</div>
                  <ul className="space-y-1 text-foreground/90">
                    {activeRunbook.likelyCauses.map((c, i) => (
                      <li key={i}>• {c}</li>
                    ))}
                  </ul>
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div className="rounded-lg border border-rose-500/25 bg-rose-500/5 p-3">
                    <div className="mb-2 font-semibold text-rose-600 dark:text-rose-400">First 60 Seconds (Stop the Bleeding)</div>
                    <ol className="space-y-1.5 text-foreground/90">
                      {activeRunbook.first60Seconds.map((step, i) => (
                        <li key={i}>
                          <span className="font-semibold">{i + 1}. </span>
                          {step}
                        </li>
                      ))}
                    </ol>
                  </div>

                  <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/5 p-3">
                    <div className="mb-2 font-semibold text-emerald-600 dark:text-emerald-400">Permanent Engineering Fix</div>
                    <ul className="space-y-1.5 text-foreground/90">
                      {activeRunbook.permanentFix.map((fix, i) => (
                        <li key={i}>• {fix}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="rounded-lg border border-border bg-background/80">
                  <div className="flex items-center justify-between border-b border-border px-3 py-2">
                    <span className="text-[11px] font-semibold text-primary">{activeRunbook.diagnosticSnippet.label}</span>
                    <CopyButton value={activeRunbook.diagnosticSnippet.snippet} />
                  </div>
                  <pre className="mono overflow-x-auto p-3 text-[12px] text-foreground">
                    <code>{activeRunbook.diagnosticSnippet.snippet}</code>
                  </pre>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      )}
      </div>
    </ToolShell>
  );
}
