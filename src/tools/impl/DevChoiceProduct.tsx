import { useMemo, useState } from "react";
import { AlertTriangle, Building2, CheckCircle2, Layers, Rocket, Shield, Sparkles } from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CopyButton } from "@/components/CopyButton";
import { DevChoiceNav } from "./DevChoiceNav";
import { useAppStore } from "@/stores/useAppStore";
import { cn } from "@/lib/utils";
import { PRODUCT_BLUEPRINTS, PRODUCT_BUILDING_BLOCKS } from "@/tools/lib/devchoiceProductData";

type ProductTab = "domains" | "blocks";

export function DevChoiceProduct() {
  const openTool = useAppStore((s) => s.openTool);
  const [tab, setTab] = useState<ProductTab>("domains");
  const [query, setQuery] = useState("");
  const [selectedDomainId, setSelectedDomainId] = useState(PRODUCT_BLUEPRINTS[0].id);
  const [selectedBlockId, setSelectedBlockId] = useState(PRODUCT_BUILDING_BLOCKS[0].id);

  const filteredDomains = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return PRODUCT_BLUEPRINTS;
    return PRODUCT_BLUEPRINTS.filter((d) =>
      [d.name, d.badge, d.targetAudience, ...d.whyThisArchitecture, ...d.recommendedStack.map((r) => r.pick)]
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [query]);

  const filteredBlocks = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return PRODUCT_BUILDING_BLOCKS;
    return PRODUCT_BUILDING_BLOCKS.filter((b) =>
      [b.name, b.category, b.problem, b.architectChoice, ...b.why].join(" ").toLowerCase().includes(q),
    );
  }, [query]);

  const activeDomain = useMemo(
    () => PRODUCT_BLUEPRINTS.find((d) => d.id === selectedDomainId) ?? filteredDomains[0] ?? PRODUCT_BLUEPRINTS[0],
    [selectedDomainId, filteredDomains],
  );

  const activeBlock = useMemo(
    () => PRODUCT_BUILDING_BLOCKS.find((b) => b.id === selectedBlockId) ?? filteredBlocks[0] ?? PRODUCT_BUILDING_BLOCKS[0],
    [selectedBlockId, filteredBlocks],
  );

  return (
    <ToolShell
      toolId="devchoice-product"
      title="devchoice: Product Architecture & SaaS Guide"
      description="Senior Architect blueprints by product type (B2B SaaS, E-Commerce, FinTech, AI RAG, Healthcare, Analytics) & essential product systems (Billing, Feature Flags, Notifications, API Quotas)."
    >
      <div className="mx-auto max-w-6xl">
      <DevChoiceNav activeId="devchoice-product" />

      {/* Top Mode Switch + Filter */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 rounded-lg border border-border bg-card/80 p-1">
          <button
            type="button"
            onClick={() => setTab("domains")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
              tab === "domains" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Building2 className="size-3.5" />
            Product Types & Lifecycle
          </button>
          <button
            type="button"
            onClick={() => setTab("blocks")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
              tab === "blocks" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Layers className="size-3.5" />
            Core Product Building Blocks
          </button>
        </div>

        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={tab === "domains" ? "Filter products (saas, ecommerce, fintech, ai, hipaa)…" : "Filter blocks (billing, flags, otp, rate limit)…"}
          className="max-w-xs"
        />
      </div>

      {tab === "domains" ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
          <div className="space-y-1.5 lg:sticky lg:top-0 lg:col-span-4 lg:max-h-[calc(100vh-14rem)] lg:overflow-y-auto lg:pr-1">
            {filteredDomains.map((dom) => (
              <button
                key={dom.id}
                type="button"
                onClick={() => setSelectedDomainId(dom.id)}
                className={cn(
                  "flex w-full flex-col items-start rounded-lg border p-3 text-left transition-all",
                  dom.id === activeDomain.id
                    ? "border-primary bg-primary/10"
                    : "border-border bg-card/75 hover:border-primary/40 hover:bg-card",
                )}
              >
                <div className="text-sm font-semibold text-foreground">{dom.name}</div>
                <div className="mt-0.5 text-[11px] font-medium text-primary/90">{dom.badge}</div>
                <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{dom.targetAudience}</p>
              </button>
            ))}
          </div>

          <div className="space-y-4 lg:col-span-8">
            <Card className="bg-card/90">
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Building2 className="size-4 text-primary" />
                    {activeDomain.name}
                  </CardTitle>
                  <Badge variant="outline">{activeDomain.badge}</Badge>
                </div>
                <p className="text-xs text-muted-foreground">{activeDomain.targetAudience}</p>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                {/* Recommended Stack Layers */}
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="flex items-center gap-1.5 font-semibold text-foreground">
                      <Sparkles className="size-3.5 text-primary" /> Recommended Product Stack
                    </span>
                    <button
                      type="button"
                      onClick={() => openTool("devchoice-advisor")}
                      className="text-[11px] text-primary hover:underline"
                    >
                      Open Stack Advisor →
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {activeDomain.recommendedStack.map((layer) => (
                      <button
                        key={layer.layer}
                        type="button"
                        onClick={() => openTool("devchoice-advisor")}
                        className="rounded-md border border-border/80 bg-background/60 p-2.5 text-left transition-colors hover:border-primary/40 hover:bg-background"
                      >
                        <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                          {layer.layer}
                        </div>
                        <div className="mt-0.5 font-medium text-foreground">{layer.pick}</div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Why vs Pitfalls */}
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/5 p-3">
                    <div className="mb-2 flex items-center gap-1.5 font-semibold text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="size-3.5" /> Why This Architecture Wins
                    </div>
                    <ul className="space-y-1.5 text-foreground/90">
                      {activeDomain.whyThisArchitecture.map((w, i) => (
                        <li key={i} className="flex gap-1.5">
                          <span className="text-emerald-600 dark:text-emerald-400">•</span>
                          <span>{w}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="rounded-lg border border-rose-500/25 bg-rose-500/5 p-3">
                    <div className="mb-2 flex items-center gap-1.5 font-semibold text-rose-600 dark:text-rose-400">
                      <AlertTriangle className="size-3.5" /> Product Pitfalls to Avoid
                    </div>
                    <ul className="space-y-1.5 text-foreground/90">
                      {activeDomain.criticalPitfalls.map((p, i) => (
                        <li key={i} className="flex gap-1.5">
                          <span className="text-rose-600 dark:text-rose-400">!</span>
                          <span>{p}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* MVP vs Growth vs Enterprise Roadmap */}
                <div className="rounded-lg border border-border bg-background/60 p-3">
                  <div className="mb-2 flex items-center gap-1.5 font-semibold text-foreground">
                    <Rocket className="size-3.5 text-amber-600 dark:text-amber-400" /> Evolution by Product Stage (Avoid Over-Engineering Day 1)
                  </div>
                  <div className="space-y-2">
                    {activeDomain.mvpVsScale.map((row) => (
                      <div key={row.stage} className="rounded border border-border/60 bg-card/60 px-2.5 py-2">
                        <div className="font-semibold text-primary">{row.stage}</div>
                        <div className="mt-0.5 text-muted-foreground">{row.guidance}</div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Reference Snippet */}
                {activeDomain.codeExamples[0] && (
                  <div className="rounded-lg border border-border bg-background/80">
                    <div className="flex items-center justify-between border-b border-border px-3 py-2">
                      <span className="text-[11px] font-semibold text-primary">{activeDomain.codeExamples[0].label}</span>
                      <CopyButton value={activeDomain.codeExamples[0].snippet} />
                    </div>
                    <pre className="mono overflow-x-auto p-3 text-[12px] text-foreground">
                      <code>{activeDomain.codeExamples[0].snippet}</code>
                    </pre>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
          <div className="space-y-1.5 lg:sticky lg:top-0 lg:col-span-4 lg:max-h-[calc(100vh-14rem)] lg:overflow-y-auto lg:pr-1">
            {filteredBlocks.map((blk) => (
              <button
                key={blk.id}
                type="button"
                onClick={() => setSelectedBlockId(blk.id)}
                className={cn(
                  "flex w-full flex-col items-start rounded-lg border p-3 text-left transition-all",
                  blk.id === activeBlock.id
                    ? "border-primary bg-primary/10"
                    : "border-border bg-card/75 hover:border-primary/40 hover:bg-card",
                )}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-foreground">{blk.name}</span>
                  <Badge variant="secondary" className="text-[10px]">{blk.category}</Badge>
                </div>
                <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{blk.problem}</p>
              </button>
            ))}
          </div>

          <div className="space-y-4 lg:col-span-8">
            <Card className="bg-card/90">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Shield className="size-4 text-primary" />
                    {activeBlock.name}
                  </CardTitle>
                  <Badge variant="outline">{activeBlock.category}</Badge>
                </div>
                <p className="text-xs text-muted-foreground">{activeBlock.problem}</p>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                <div className="rounded-lg border border-primary/25 bg-primary/5 p-3">
                  <div className="mb-1 font-semibold text-primary">Recommended Architect Approach</div>
                  <p className="text-foreground">{activeBlock.architectChoice}</p>
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/5 p-3">
                    <div className="mb-2 font-semibold text-emerald-600 dark:text-emerald-400">Why It Matters for Product Scale</div>
                    <ul className="space-y-1.5 text-foreground/90">
                      {activeBlock.why.map((w, i) => (
                        <li key={i} className="flex gap-1.5">
                          <span className="text-emerald-600 dark:text-emerald-400">•</span>
                          <span>{w}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="rounded-lg border border-border bg-background/60 p-3">
                    <div className="mb-2 font-semibold text-foreground">How to Implement</div>
                    <ol className="space-y-1.5 text-muted-foreground">
                      {activeBlock.howToBuild.map((step, i) => (
                        <li key={i}>
                          <span className="font-semibold text-foreground">{i + 1}. </span>
                          {step}
                        </li>
                      ))}
                    </ol>
                  </div>
                </div>

                <div className="rounded-lg border border-border bg-background/80">
                  <div className="flex items-center justify-between border-b border-border px-3 py-2">
                    <span className="text-[11px] font-semibold text-primary">{activeBlock.codeExample.label}</span>
                    <CopyButton value={activeBlock.codeExample.snippet} />
                  </div>
                  <pre className="mono overflow-x-auto p-3 text-[12px] text-foreground">
                    <code>{activeBlock.codeExample.snippet}</code>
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
