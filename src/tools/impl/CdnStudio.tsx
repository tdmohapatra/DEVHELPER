import { useMemo, useState } from "react";
import { Cloud, Globe, Search, ShieldCheck, Zap } from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { CopyButton } from "@/components/CopyButton";
import { executeRequest } from "@/lib/http";
import { toast } from "@/components/ui/toast";

interface CdnLib {
  name: string;
  latest: string;
  version?: string;
  description?: string;
}

export function CdnStudio() {
  const [tab, setTab] = useState<"libs" | "inspect" | "policy">("libs");

  // CDN Library Search
  const [libQuery, setLibQuery] = useState("react");
  const [libs, setLibs] = useState<CdnLib[]>([]);
  const [searching, setSearching] = useState(false);

  // Header & Cache Inspector
  const [inspectUrl, setInspectUrl] = useState("https://cdnjs.cloudflare.com/ajax/libs/lodash.js/4.17.21/lodash.min.js");
  const [inspecting, setInspecting] = useState(false);
  const [inspectResult, setInspectResult] = useState<{ status: number; timeMs: number; headers: Record<string, string> } | null>(null);

  // Cache-Control Builder
  const [visibility, setVisibility] = useState<"public" | "private" | "no-store">("public");
  const [maxAge, setMaxAge] = useState(3600);
  const [sMaxAge, setSMaxAge] = useState(86400);
  const [swr, setSwr] = useState(60);
  const [immutable, setImmutable] = useState(false);

  const searchCdnLibs = async () => {
    const q = libQuery.trim();
    if (!q) return;
    setSearching(true);
    try {
      const res = await executeRequest({
        method: "GET",
        url: `https://api.cdnjs.com/libraries?search=${encodeURIComponent(q)}&fields=version,description&limit=20`,
        headers: { Accept: "application/json" },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = JSON.parse(res.body) as { results?: CdnLib[] };
      setLibs(data.results ?? []);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to search cdnjs");
    } finally {
      setSearching(false);
    }
  };

  const inspectHeaders = async () => {
    const u = inspectUrl.trim();
    if (!u) return;
    setInspecting(true);
    try {
      const res = await executeRequest({ method: "GET", url: u, headers: {} });
      setInspectResult({ status: res.status, timeMs: res.timeMs, headers: res.headers });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to inspect URL");
    } finally {
      setInspecting(false);
    }
  };

  const cacheHeader = useMemo(() => {
    if (visibility === "no-store") return "Cache-Control: no-store, no-cache, must-revalidate";
    const parts = [visibility, `max-age=${maxAge}`];
    if (sMaxAge > 0) parts.push(`s-maxage=${sMaxAge}`);
    if (swr > 0) parts.push(`stale-while-revalidate=${swr}`);
    if (immutable) parts.push("immutable");
    return `Cache-Control: ${parts.join(", ")}`;
  }, [visibility, maxAge, sMaxAge, swr, immutable]);

  const cdnKeys = ["cache-control", "cf-cache-status", "x-cache", "age", "etag", "vary", "content-encoding", "server"];

  return (
    <ToolShell
      toolId="cdn-studio"
      title="CDN & Edge Cache Studio"
      description="Search cdnjs/jsDelivr libraries, inspect CDN cache headers (CF-Cache-Status, Age, ETag), and build Cache-Control policies"
      actions={
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant={tab === "libs" ? "secondary" : "ghost"} onClick={() => setTab("libs")}>
            <Cloud className="mr-1 size-3.5" /> CDN Libraries
          </Button>
          <Button size="sm" variant={tab === "inspect" ? "secondary" : "ghost"} onClick={() => setTab("inspect")}>
            <Globe className="mr-1 size-3.5" /> Header Inspector
          </Button>
          <Button size="sm" variant={tab === "policy" ? "secondary" : "ghost"} onClick={() => setTab("policy")}>
            <Zap className="mr-1 size-3.5" /> Cache-Control Builder
          </Button>
        </div>
      }
    >
      {tab === "libs" && (
        <div className="space-y-4">
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void searchCdnLibs();
            }}
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
              <Input
                value={libQuery}
                onChange={(e) => setLibQuery(e.target.value)}
                placeholder="Search cdnjs libraries (e.g. react, lodash, tailwindcss, chart.js)..."
                className="h-9 pl-8 text-xs"
              />
            </div>
            <Button size="sm" type="submit" disabled={searching}>
              {searching ? "Searching..." : "Search cdnjs"}
            </Button>
          </form>

          <div className="grid gap-2.5 md:grid-cols-2">
            {libs.map((lib) => {
              const isCss = lib.latest.endsWith(".css");
              const tag = isCss ? `<link rel="stylesheet" href="${lib.latest}" />` : `<script src="${lib.latest}"></script>`;
              return (
                <div key={lib.name} className="rounded-lg border border-border bg-card p-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm">{lib.name}</span>
                    {lib.version && <Badge variant="outline" className="font-mono text-[10px]">v{lib.version}</Badge>}
                  </div>
                  {lib.description && <p className="line-clamp-2 text-[11px] text-muted-foreground">{lib.description}</p>}
                  <div className="truncate font-mono text-[10px] text-primary">{lib.latest}</div>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <CopyButton value={lib.latest} label="Copy URL" size="sm" variant="outline" />
                    <CopyButton value={tag} label={isCss ? "Copy <link>" : "Copy <script>"} size="sm" variant="secondary" />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === "inspect" && (
        <div className="space-y-4">
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void inspectHeaders();
            }}
          >
            <Input value={inspectUrl} onChange={(e) => setInspectUrl(e.target.value)} placeholder="https://..." className="h-9 flex-1 font-mono text-xs" />
            <Button size="sm" type="submit" disabled={inspecting}>
              {inspecting ? "Checking..." : "Inspect Headers"}
            </Button>
          </form>

          {inspectResult && (
            <div className="space-y-3 rounded-lg border border-border bg-card p-4 text-xs">
              <div className="flex items-center gap-2">
                <Badge variant={inspectResult.status < 400 ? "success" : "destructive"}>HTTP {inspectResult.status}</Badge>
                <span className="font-mono text-muted-foreground">{inspectResult.timeMs} ms</span>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {Object.entries(inspectResult.headers)
                  .filter(([k]) => cdnKeys.includes(k.toLowerCase()))
                  .map(([k, v]) => (
                    <div key={k} className="rounded border border-border/60 bg-muted/20 p-2">
                      <div className="font-mono text-[10px] font-semibold uppercase text-primary">{k}</div>
                      <div className="mt-0.5 break-all font-mono text-[11px]">{v}</div>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === "policy" && (
        <div className="max-w-xl space-y-4 rounded-lg border border-border bg-card p-4 text-xs">
          <div className="flex items-center gap-2 font-semibold text-sm">
            <ShieldCheck className="size-4 text-primary" /> Cache-Control Header Builder
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-muted-foreground">Visibility</span>
              <select
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as typeof visibility)}
                className="h-8 w-full rounded-md border border-border bg-background px-2 text-xs"
              >
                <option value="public">public (CDN + Browser)</option>
                <option value="private">private (Browser only)</option>
                <option value="no-store">no-store (Never cache)</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">Browser max-age (sec)</span>
              <Input type="number" value={maxAge} onChange={(e) => setMaxAge(Math.max(0, Number(e.target.value) || 0))} className="h-8 font-mono" />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">CDN s-maxage (sec)</span>
              <Input type="number" value={sMaxAge} onChange={(e) => setSMaxAge(Math.max(0, Number(e.target.value) || 0))} className="h-8 font-mono" />
            </label>
            <label className="space-y-1">
              <span className="text-muted-foreground">stale-while-revalidate (sec)</span>
              <Input type="number" value={swr} onChange={(e) => setSwr(Math.max(0, Number(e.target.value) || 0))} className="h-8 font-mono" />
            </label>
          </div>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={immutable} onChange={(e) => setImmutable(e.target.checked)} />
            <span>immutable (for fingerprinted assets)</span>
          </label>
          <div className="flex items-center justify-between gap-2 rounded border border-border bg-muted/30 p-3 font-mono text-xs">
            <span>{cacheHeader}</span>
            <CopyButton value={cacheHeader} label="Copy" size="sm" variant="outline" />
          </div>
        </div>
      )}
    </ToolShell>
  );
}
