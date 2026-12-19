import { useState, type ReactNode } from "react";
import { Sparkles, Star, History, Search, ArrowRight, SlidersHorizontal, RotateCcw, FolderKanban, Activity, CheckCircle2, XCircle, RefreshCw, Scale } from "lucide-react";
import { TOOLS, getTool } from "@/tools/registry";
import { ToolCard } from "@/components/ToolCard";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { invokeNative, isTauri } from "@/lib/platform";
import { useAppStore } from "@/stores/useAppStore";
import { useAiStore } from "@/stores/useAiStore";
import { useProjectStore } from "@/stores/useProjectStore";
import { useApiStore } from "@/stores/useApiStore";
import { useDbStore } from "@/stores/useDbStore";
import { usePlatformStore } from "@/stores/usePlatformStore";
import type { Tool } from "@/tools/types";

function Section({ icon, title, tools, empty }: { icon: ReactNode; title: string; tools: Tool[]; empty?: string }) {
  if (tools.length === 0 && empty === undefined) return null;
  return (
    <section className="mb-9">
      <h2 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {icon} {title}
      </h2>
      {tools.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {tools.map((t) => (
            <ToolCard key={t.id} tool={t} />
          ))}
        </div>
      )}
    </section>
  );
}

const openPalette = () => window.dispatchEvent(new CustomEvent("devhelper:open-palette"));

export function Dashboard() {
  const favorites = useAppStore((s) => s.favorites);
  const recent = useAppStore((s) => s.recent);
  const openTool = useAppStore((s) => s.openTool);
  const dashboardSections = useAppStore((s) => s.dashboardSections);
  const setDashboardSection = useAppStore((s) => s.setDashboardSection);
  const pinnedJumps = useAppStore((s) => s.pinnedJumps);
  const togglePinnedJump = useAppStore((s) => s.togglePinnedJump);
  const resetDashboardLayout = useAppStore((s) => s.resetDashboardLayout);

  const profiles = useProjectStore((s) => s.profiles);
  const activeProfileId = useProjectStore((s) => s.activeId);
  const setActiveProfile = useProjectStore((s) => s.setActive);
  const ollamaUrl = useAiStore((s) => s.ollamaUrl);
  const [customizing, setCustomizing] = useState(false);
  const [healthChecking, setHealthChecking] = useState(false);
  const [healthResults, setHealthResults] = useState<{ id: string; label: string; toolId: string; ok: boolean; detail: string }[] | null>(null);

  const runHealthCheck = async () => {
    setHealthChecking(true);
    try {
      const ollamaCheck = fetch(`${ollamaUrl.replace(/\/$/, "")}/api/tags`, { signal: AbortSignal.timeout(2500) })
        .then((r) => ({ id: "ollama", label: "Ollama AI", toolId: "ai-assistant", ok: r.ok, detail: r.ok ? "reachable" : `HTTP ${r.status}` }))
        .catch(() => ({ id: "ollama", label: "Ollama AI", toolId: "ai-assistant", ok: false, detail: "offline" }));

      if (!isTauri()) {
        setHealthResults([await ollamaCheck]);
        return;
      }

      const probes: { id: string; label: string; port: number; toolId: string }[] = [
        { id: "postgres", label: "PostgreSQL (:5432)", port: 5432, toolId: "database-toolkit" },
        { id: "mssql", label: "SQL Server (:1433)", port: 1433, toolId: "database-toolkit" },
        { id: "mysql", label: "MySQL (:3306)", port: 3306, toolId: "database-toolkit" },
        { id: "redis", label: "Redis (:6379)", port: 6379, toolId: "redis" },
        { id: "rabbitmq", label: "RabbitMQ (:15672)", port: 15672, toolId: "rabbitmq" },
        { id: "nats", label: "NATS (:8222)", port: 8222, toolId: "nats" },
      ];

      const dockerCheck = invokeNative("docker_version_info")
        .then(() => ({ id: "docker", label: "Docker Engine", toolId: "docker", ok: true, detail: "running" }))
        .catch(() => ({ id: "docker", label: "Docker Engine", toolId: "docker", ok: false, detail: "unavailable" }));

      const tcpChecks = probes.map((p) =>
        invokeNative<{ open: boolean }>("tcp_check", { host: "localhost", port: p.port })
          .then((r) => ({ id: p.id, label: p.label, toolId: p.toolId, ok: r.open, detail: r.open ? "listening" : "closed" }))
          .catch(() => ({ id: p.id, label: p.label, toolId: p.toolId, ok: false, detail: "error" })),
      );

      setHealthResults(await Promise.all([ollamaCheck, dockerCheck, ...tcpChecks]));
    } finally {
      setHealthChecking(false);
    }
  };

  const favTools = favorites.map(getTool).filter(Boolean) as Tool[];
  const recentTools = recent.map(getTool).filter(Boolean) as Tool[];
  const quickTools = TOOLS.filter((t) => t.category === "quick");
  const devchoiceTools = TOOLS.filter((t) => t.category === "devchoice");
  const jumps = pinnedJumps.map(getTool).filter(Boolean) as Tool[];

  return (
    <div className="h-full overflow-y-auto">
      {/* Hero */}
      <div className="relative border-b border-border">
        <div className="pointer-events-none absolute inset-0 bg-grid opacity-60" aria-hidden />
        <div className="relative mx-auto max-w-6xl px-6 pb-8 pt-10">
          <div className="flex flex-wrap items-center gap-2.5 mb-2">
            <span className="inline-flex items-center rounded-md bg-primary/15 px-2.5 py-0.5 text-xs font-bold text-primary border border-primary/30 tracking-wide">
              TDM-DEV-HELPER
            </span>
            <span className="text-xs text-muted-foreground font-medium">by TARAKANTA DASMOHAPATRA</span>
            <div className="ml-auto flex items-center gap-2">
              {profiles.length > 0 && (
                <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <FolderKanban className="size-3.5 text-primary" />
                  <select
                    value={activeProfileId ?? ""}
                    onChange={(e) => {
                      const pid = e.target.value || null;
                      setActiveProfile(pid);
                      const prof = profiles.find((p) => p.id === pid);
                      usePlatformStore.getState().setActiveProfile(prof ? { name: prof.name, path: prof.workspacePath } : null);
                      if (prof?.defaultEnvId) useApiStore.getState().setActiveEnv(prof.defaultEnvId);
                      if (prof?.defaultDbConnId) useDbStore.getState().setActive(prof.defaultDbConnId);
                    }}
                    className="h-7 rounded-md border border-border bg-card/80 px-2 text-xs text-foreground"
                    title="Active project context shared across AI and tools"
                  >
                    <option value="">No project profile</option>
                    {profiles.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </label>
              )}
              <Button
                size="sm"
                variant="outline"
                className="h-7 px-2.5 text-xs"
                disabled={healthChecking}
                onClick={() => void runHealthCheck()}
                title="Probe local Docker, databases, Redis, RabbitMQ, NATS, and Ollama"
              >
                {healthChecking ? <RefreshCw className="size-3.5 animate-spin" /> : <Activity className="size-3.5 text-emerald-400" />} Health Check
              </Button>
              <Button
                size="sm"
                variant={customizing ? "secondary" : "outline"}
                className="h-7 px-2.5 text-xs"
                onClick={() => setCustomizing((v) => !v)}
              >
                <SlidersHorizontal className="size-3.5" /> Customize
              </Button>
            </div>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">Developer Command Centre</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">Everything for your daily workflow — search, run, inspect, debug.</p>

          <button
            onClick={openPalette}
            className="group mt-5 flex w-full max-w-xl items-center gap-3 rounded-xl border border-border bg-card/60 px-4 py-3 text-left shadow-premium transition-all duration-150 hover:border-primary/40 hover:bg-card"
          >
            <Search className="size-4 text-muted-foreground transition-colors group-hover:text-primary" />
            <span className="text-sm text-muted-foreground">Search {TOOLS.length} tools &amp; actions…</span>
            <kbd className="ml-auto rounded border border-border bg-background px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">Ctrl K</kbd>
          </button>

          <div className="mt-4 flex flex-wrap gap-1.5">
            {jumps.map((t) => (
              <button
                key={t.id}
                onClick={() => openTool(t.id)}
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary/40 px-3 py-1 text-xs text-foreground/80 transition-colors hover:border-primary/40 hover:text-foreground"
              >
                <t.icon className="size-3.5" /> {t.name}
              </button>
            ))}
          </div>

          {healthResults && (
            <div className="mt-4 rounded-xl border border-border bg-card/90 p-3 text-xs">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-semibold">Local Dev Service Health</span>
                <div className="flex items-center gap-2">
                  {!isTauri() && <Badge variant="secondary" className="text-[10px]">Browser mode: TCP/Docker probes desktop-only</Badge>}
                  <button type="button" onClick={() => setHealthResults(null)} className="text-muted-foreground hover:text-foreground">Dismiss</button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {healthResults.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => openTool(h.toolId)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background/60 px-2.5 py-1 hover:border-primary/40"
                    title={`Open ${h.toolId}`}
                  >
                    {h.ok ? <CheckCircle2 className="size-3.5 text-success" /> : <XCircle className="size-3.5 text-muted-foreground" />}
                    <span className="font-medium">{h.label}</span>
                    <span className="text-[10px] text-muted-foreground">({h.detail})</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {customizing && (
            <div className="mt-4 rounded-xl border border-border bg-card/90 p-4 text-xs space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold">Customize Dashboard</span>
                <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={resetDashboardLayout}>
                  <RotateCcw className="size-3" /> Reset defaults
                </Button>
              </div>
              <div className="flex flex-wrap gap-4">
                {(
                  [
                    ["favorites", "Show Favorites"],
                    ["recent", "Show Recently Used"],
                    ["quick", "Show Quick Tools"],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={dashboardSections[key]}
                      onChange={(e) => setDashboardSection(key, e.target.checked)}
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
              <div>
                <div className="mb-1.5 text-muted-foreground">Pinned Quick Jumps:</div>
                <div className="flex max-h-28 flex-wrap gap-1 overflow-y-auto">
                  {TOOLS.map((t) => {
                    const active = pinnedJumps.includes(t.id);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => togglePinnedJump(t.id)}
                        className={
                          active
                            ? "rounded-full border border-primary/50 bg-primary/15 px-2 py-0.5 text-[11px] text-primary font-medium"
                            : "rounded-full border border-border bg-background/50 px-2 py-0.5 text-[11px] text-muted-foreground hover:text-foreground"
                        }
                      >
                        {active ? "✓ " : "+ "}{t.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Sections */}
      <div className="mx-auto max-w-6xl px-6 py-8">
        {dashboardSections.favorites && (
          <Section icon={<Star className="size-4" />} title="Favorites" tools={favTools} empty="Star a tool to pin it here." />
        )}
        {dashboardSections.recent && (
          <Section icon={<History className="size-4" />} title="Recently used" tools={recentTools.slice(0, 8)} />
        )}
        {dashboardSections.quick && (
          <Section icon={<Sparkles className="size-4" />} title="Quick tools" tools={quickTools} />
        )}
        <Section icon={<Scale className="size-4 text-violet-500" />} title="devchoice — Senior Architect Guides" tools={devchoiceTools} />

        <button onClick={openPalette} className="group flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground">
          Browse all {TOOLS.length} tools <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
        </button>
      </div>
    </div>
  );
}
