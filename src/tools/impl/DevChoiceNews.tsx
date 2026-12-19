import { useCallback, useEffect, useMemo, useState } from "react";
import { ExternalLink, Globe, Newspaper, Plus, RefreshCw, Settings2, Sparkles, Trash2, X } from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { TableSkeleton } from "@/components/ui/skeleton";
import { ResizableSplitPane } from "@/components/ui/resizable-split";
import { DevChoiceNav } from "./DevChoiceNav";
import { CustomBrowser } from "./CustomBrowser";
import { executeRequest } from "@/lib/http";
import { cn } from "@/lib/utils";

export interface NewsChannel {
  id: string;
  name: string;
  url: string;
  kind: "hn" | "devto" | "lobsters" | "reddit" | "rss";
  enabled: boolean;
  builtIn?: boolean;
}

interface TechNewsItem {
  id: string;
  title: string;
  url: string;
  source: string;
  author: string;
  scoreOrReactions: number;
  comments?: number;
  tags: string[];
  publishedAt: string;
  summary?: string;
}

const DEFAULT_CHANNELS: NewsChannel[] = [
  { id: "hn", name: "Hacker News", url: "https://hacker-news.firebaseio.com/v0/topstories.json", kind: "hn", enabled: true, builtIn: true },
  { id: "devto", name: "DEV.to", url: "https://dev.to/api/articles", kind: "devto", enabled: true, builtIn: true },
  { id: "lobsters", name: "Lobsters", url: "https://lobste.rs/hottest.json", kind: "lobsters", enabled: true, builtIn: true },
  { id: "reddit", name: "Reddit r/programming", url: "https://www.reddit.com/r/programming/hot.json?limit=10", kind: "reddit", enabled: true, builtIn: true },
];

const CHANNELS_KEY = "devhelper:devchoice:newsChannels";

function loadChannels(): NewsChannel[] {
  try {
    const raw = localStorage.getItem(CHANNELS_KEY);
    if (!raw) return DEFAULT_CHANNELS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_CHANNELS;
  } catch {
    return DEFAULT_CHANNELS;
  }
}

const TOPIC_TAGS = [
  { id: "all", label: "All Tech", devTag: "" },
  { id: "architecture", label: "Architecture", devTag: "architecture" },
  { id: "database", label: "Databases", devTag: "database" },
  { id: "ai", label: "AI & ML", devTag: "ai" },
  { id: "devops", label: "DevOps & K8s", devTag: "devops" },
  { id: "rust", label: "Rust", devTag: "rust" },
  { id: "typescript", label: "TypeScript", devTag: "typescript" },
] as const;

function parseRssItems(xml: string, sourceName: string): TechNewsItem[] {
  const out: TechNewsItem[] = [];
  const itemMatches = xml.match(/<(?:item|entry)[\s\S]*?<\/(?:item|entry)>/gi) ?? [];
  for (let i = 0; i < Math.min(12, itemMatches.length); i++) {
    const block = itemMatches[i];
    const title = (block.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").replace(/<!\[CDATA\[|\]\]>/g, "").trim();
    const link =
      block.match(/<link[^>]*href=["']([^"']+)["']/i)?.[1] ??
      block.match(/<link[^>]*>([\s\S]*?)<\/link>/i)?.[1]?.trim() ??
      "";
    const pub =
      block.match(/<(?:pubDate|updated|published)[^>]*>([\s\S]*?)<\/(?:pubDate|updated|published)>/i)?.[1]?.trim() ?? "";
    const author = block.match(/<(?:author|dc:creator)[^>]*>([\s\S]*?)<\/(?:author|dc:creator)>/i)?.[1]?.replace(/<[^>]+>/g, "").trim() || sourceName;
    if (title && link) {
      out.push({
        id: `${sourceName}-${i}`,
        title,
        url: link,
        source: sourceName,
        author,
        scoreOrReactions: 0,
        tags: ["rss"],
        publishedAt: pub ? new Date(pub).toLocaleDateString() : "",
      });
    }
  }
  return out;
}

export function DevChoiceNews() {
  const [channels, setChannels] = useState<NewsChannel[]>(() => loadChannels());
  const [configOpen, setConfigOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newUrl, setNewUrl] = useState("");
  const [topic, setTopic] = useState<(typeof TOPIC_TAGS)[number]["id"]>("all");
  const [sourceFilter, setSourceFilter] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<TechNewsItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [activeUrl, setActiveUrl] = useState<string | null>(null);

  const saveChannels = (next: NewsChannel[]) => {
    setChannels(next);
    try {
      localStorage.setItem(CHANNELS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const fetchNews = useCallback(async () => {
    setLoading(true);
    setError("");
    const activeTopic = TOPIC_TAGS.find((t) => t.id === topic) ?? TOPIC_TAGS[0];
    const enabledChannels = channels.filter((c) => c.enabled);
    const results: TechNewsItem[] = [];

    try {
      await Promise.allSettled(
        enabledChannels.map(async (ch) => {
          if (ch.kind === "devto") {
            const devUrl = activeTopic.devTag
              ? `${ch.url}?per_page=12&tag=${encodeURIComponent(activeTopic.devTag)}`
              : `${ch.url}?per_page=12&top=7`;
            const res = await executeRequest({ method: "GET", url: devUrl, headers: { Accept: "application/json" } });
            if (!res.ok) return;
            const articles = JSON.parse(res.body) as Array<{
              id: number;
              title: string;
              url: string;
              description?: string;
              user?: { name?: string };
              public_reactions_count?: number;
              comments_count?: number;
              tag_list?: string[];
              published_at?: string;
            }>;
            for (const a of articles) {
              results.push({
                id: `dev-${a.id}`,
                title: a.title,
                url: a.url,
                source: ch.name,
                author: a.user?.name ?? ch.name,
                scoreOrReactions: a.public_reactions_count ?? 0,
                comments: a.comments_count,
                tags: Array.isArray(a.tag_list) ? a.tag_list.slice(0, 3) : [],
                publishedAt: a.published_at ? new Date(a.published_at).toLocaleDateString() : "",
                summary: a.description,
              });
            }
          } else if (ch.kind === "hn") {
            const res = await executeRequest({ method: "GET", url: ch.url, headers: { Accept: "application/json" } });
            if (!res.ok) return;
            const ids = (JSON.parse(res.body) as number[]).slice(0, 10);
            const stories = await Promise.allSettled(
              ids.map((id) =>
                executeRequest({
                  method: "GET",
                  url: `https://hacker-news.firebaseio.com/v0/item/${id}.json`,
                  headers: { Accept: "application/json" },
                }),
              ),
            );
            for (const sr of stories) {
              if (sr.status === "fulfilled" && sr.value.ok) {
                const st = JSON.parse(sr.value.body) as {
                  id: number;
                  title?: string;
                  url?: string;
                  by?: string;
                  score?: number;
                  descendants?: number;
                  time?: number;
                };
                if (!st?.title) continue;
                results.push({
                  id: `hn-${st.id}`,
                  title: st.title,
                  url: st.url || `https://news.ycombinator.com/item?id=${st.id}`,
                  source: ch.name,
                  author: st.by ?? "hn",
                  scoreOrReactions: st.score ?? 0,
                  comments: st.descendants,
                  tags: ["hacker-news"],
                  publishedAt: st.time ? new Date(st.time * 1000).toLocaleDateString() : "",
                });
              }
            }
          } else if (ch.kind === "lobsters") {
            const res = await executeRequest({ method: "GET", url: ch.url, headers: { Accept: "application/json" } });
            if (!res.ok) return;
            const list = JSON.parse(res.body) as Array<{
              short_id: string;
              title: string;
              url: string;
              comments_url?: string;
              submitter_user?: string;
              score?: number;
              comment_count?: number;
              tags?: string[];
              created_at?: string;
            }>;
            for (const it of list.slice(0, 10)) {
              results.push({
                id: `lob-${it.short_id}`,
                title: it.title,
                url: it.url || it.comments_url || "https://lobste.rs",
                source: ch.name,
                author: it.submitter_user ?? "lobsters",
                scoreOrReactions: it.score ?? 0,
                comments: it.comment_count,
                tags: Array.isArray(it.tags) ? it.tags.slice(0, 3) : [],
                publishedAt: it.created_at ? new Date(it.created_at).toLocaleDateString() : "",
              });
            }
          } else if (ch.kind === "reddit") {
            const res = await executeRequest({ method: "GET", url: ch.url, headers: { Accept: "application/json" } });
            if (!res.ok) return;
            const parsed = JSON.parse(res.body) as {
              data?: {
                children?: Array<{
                  data?: {
                    id: string;
                    title: string;
                    url: string;
                    author?: string;
                    score?: number;
                    num_comments?: number;
                    created_utc?: number;
                  };
                }>;
              };
            };
            for (const child of parsed.data?.children ?? []) {
              const d = child.data;
              if (!d?.title) continue;
              results.push({
                id: `rd-${d.id}`,
                title: d.title,
                url: d.url,
                source: ch.name,
                author: d.author ?? "reddit",
                scoreOrReactions: d.score ?? 0,
                comments: d.num_comments,
                tags: ["programming"],
                publishedAt: d.created_utc ? new Date(d.created_utc * 1000).toLocaleDateString() : "",
              });
            }
          } else {
            const res = await executeRequest({ method: "GET", url: ch.url, headers: { Accept: "application/xml, text/xml, application/rss+xml" } });
            if (res.ok) results.push(...parseRssItems(res.body, ch.name));
          }
        }),
      );

      if (results.length === 0) {
        setError("Could not fetch from enabled news channels (offline or blocked).");
      }
      setItems(results);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [channels, topic]);

  useEffect(() => {
    void fetchNews();
  }, [fetchNews]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (sourceFilter !== "all" && item.source !== sourceFilter) return false;
      if (!q) return true;
      return `${item.title} ${item.author} ${item.source} ${item.tags.join(" ")}`.toLowerCase().includes(q);
    });
  }, [items, sourceFilter, query]);

  const feedContent = (
    <div className={cn("space-y-4", activeUrl && "p-4")}>
      <DevChoiceNav activeId="devchoice-news" />
        {configOpen && (
          <div className="space-y-3 rounded-lg border border-border bg-card p-3.5 text-xs animate-tool-enter">
            <div className="flex items-center justify-between">
              <span className="font-semibold">Configurable News Channels &amp; Trustable Sites</span>
              <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => saveChannels(DEFAULT_CHANNELS)}>
                Reset Defaults
              </Button>
            </div>
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              {channels.map((ch) => (
                <div key={ch.id} className="flex items-center justify-between gap-2 rounded border border-border/60 bg-secondary/20 px-2.5 py-1.5">
                  <label className="flex min-w-0 flex-1 items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ch.enabled}
                      onChange={() =>
                        saveChannels(channels.map((c) => (c.id === ch.id ? { ...c, enabled: !c.enabled } : c)))
                      }
                    />
                    <div className="min-w-0">
                      <div className="font-medium truncate">{ch.name}</div>
                      <div className="truncate font-mono text-[10px] text-muted-foreground">{ch.url}</div>
                    </div>
                  </label>
                  {!ch.builtIn && (
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-6 text-destructive"
                      onClick={() => saveChannels(channels.filter((c) => c.id !== ch.id))}
                    >
                      <Trash2 className="size-3" />
                    </Button>
                  )}
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Channel Name (e.g. Martin Fowler)"
                className="h-8 w-48 text-xs"
              />
              <Input
                value={newUrl}
                onChange={(e) => setNewUrl(e.target.value)}
                placeholder="RSS / Atom feed URL (https://.../feed.xml)"
                className="h-8 flex-1 font-mono text-xs"
              />
              <Button
                size="sm"
                disabled={!newName.trim() || !newUrl.trim()}
                onClick={() => {
                  saveChannels([
                    ...channels,
                    { id: `rss-${Date.now()}`, name: newName.trim(), url: newUrl.trim(), kind: "rss", enabled: true },
                  ]);
                  setNewName("");
                  setNewUrl("");
                }}
              >
                <Plus className="size-3.5" /> Add Website
              </Button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1">
            {TOPIC_TAGS.map((t) => (
              <Button
                key={t.id}
                size="sm"
                variant={topic === t.id ? "default" : "outline"}
                onClick={() => setTopic(t.id)}
              >
                {t.label}
              </Button>
            ))}
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
              className="h-8 rounded-md border border-input bg-transparent px-2 text-xs"
              aria-label="Filter by news source"
            >
              <option value="all">All Sources</option>
              {channels.filter((c) => c.enabled).map((c) => (
                <option key={c.id} value={c.name}>{c.name}</option>
              ))}
            </select>
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter headlines…"
              className="h-8 w-48 text-xs"
            />
          </div>
        </div>

        {error && (
          <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
            {error}
          </div>
        )}

        {loading && items.length === 0 ? (
          <TableSkeleton rows={6} />
        ) : (
          <div className={cn("grid grid-cols-1 gap-2.5", !activeUrl && "md:grid-cols-2")}>
            {filtered.map((item) => {
              const isSelected = activeUrl === item.url;
              return (
                <div
                  key={item.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setActiveUrl(item.url)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setActiveUrl(item.url);
                    }
                  }}
                  className={cn(
                    "group flex cursor-pointer flex-col justify-between gap-2 rounded-lg border p-3.5 text-left transition-all hover:border-primary/50 hover:bg-secondary/30",
                    isSelected ? "border-primary bg-primary/5 shadow-sm" : "border-border bg-card"
                  )}
                >
                  <div className="space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-sm font-semibold leading-snug group-hover:text-primary">{item.title}</div>
                      <div className="flex shrink-0 items-center gap-1">
                        <Globe className="size-3.5 text-primary/70 opacity-75 group-hover:opacity-100" />
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          title="Open in external browser"
                          className="rounded p-0.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
                        >
                          <ExternalLink className="size-3" />
                        </a>
                      </div>
                    </div>
                    {item.summary && (
                      <p className="line-clamp-2 text-xs text-muted-foreground">{item.summary}</p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                    <Badge variant="secondary" className="text-[10px]">
                      <Newspaper className="mr-1 size-2.5" /> {item.source}
                    </Badge>
                    <span>by {item.author}</span>
                    {item.publishedAt && <span>· {item.publishedAt}</span>}
                    {item.scoreOrReactions > 0 && (
                      <span className="inline-flex items-center gap-0.5 text-foreground/80">
                        · <Sparkles className="size-2.5 text-primary" /> {item.scoreOrReactions}
                      </span>
                    )}
                    {item.comments !== undefined && <span>· {item.comments} comments</span>}
                    {item.tags.slice(0, 2).map((tg) => (
                      <Badge key={tg} variant="outline" className="text-[9px] px-1 py-0">{tg}</Badge>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
    </div>
  );

  return (
    <ToolShell
      toolId="devchoice-news"
      title="DevChoice — Latest Tech News"
      description="Live engineering, architecture, database, AI, and DevOps updates from trustable tech channels & custom RSS feeds"
      fullBleed={Boolean(activeUrl)}
      actions={
        <div className="flex items-center gap-1.5">
          {activeUrl && (
            <Button size="sm" variant="ghost" onClick={() => setActiveUrl(null)}>
              <X className="size-3.5" /> Close Browser
            </Button>
          )}
          <Button size="sm" variant={configOpen ? "secondary" : "outline"} onClick={() => setConfigOpen((v) => !v)}>
            <Settings2 className="size-3.5" /> Channels ({channels.filter((c) => c.enabled).length})
          </Button>
          <Button size="sm" variant="outline" disabled={loading} onClick={() => void fetchNews()}>
            <RefreshCw className={loading ? "size-3.5 animate-spin" : "size-3.5"} /> Refresh
          </Button>
        </div>
      }
    >
      {activeUrl ? (
        <ResizableSplitPane
          initialLeftPct={42}
          minPct={25}
          maxPct={75}
          left={feedContent}
          right={
            <CustomBrowser
              initialUrl={activeUrl}
              embedded
              onClose={() => setActiveUrl(null)}
            />
          }
        />
      ) : (
        feedContent
      )}
    </ToolShell>
  );
}
