import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  Clock,
  Compass,
  Copy,
  ExternalLink,
  FileCode2,
  FileText,
  Globe,
  Home,
  Image as ImageIcon,
  Layers,
  ListTree,
  Loader2,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/components/ui/toast";
import { executeRequest } from "@/lib/http";
import { aiStreamChat } from "@/lib/ai";
import { isTauri } from "@/lib/platform";
import { useBrowserStore } from "@/stores/useBrowserStore";
import { useAppStore } from "@/stores/useAppStore";
import { usePlatformStore } from "@/stores/usePlatformStore";
import {
  blocksToMarkdown,
  normalizeAddressBarUrl,
  parseHtmlForBrowser,
  resolveAddressBarInput,
  type BrowserViewMode,
  type ParsedWebPage,
} from "@/tools/lib/browserParser";
import { cn } from "@/lib/utils";

interface DevWebsite {
  name: string;
  url: string;
  category: "Docs" | "Tools" | "AI & Cloud" | "Healthcare";
  description: string;
  badge?: string;
}

const COMMONLY_USED_WEBSITES: DevWebsite[] = [
  // Docs
  { name: ".NET 10 & C# Docs", url: "https://learn.microsoft.com/en-us/dotnet/", category: "Docs", description: "Official C# 13, ASP.NET Core 10, Minimal APIs & EF Core reference", badge: ".NET" },
  { name: "MDN Web Docs", url: "https://developer.mozilla.org", category: "Docs", description: "Web standards, JavaScript APIs, CSS references & browser specs", badge: "Web" },
  { name: "DevDocs Fast Search", url: "https://devdocs.io", category: "Docs", description: "Instant fast lookup for 100+ developer documentation sets", badge: "Fast" },
  { name: "React Documentation", url: "https://react.dev", category: "Docs", description: "React 19 architecture, server components, hooks and state patterns", badge: "Frontend" },
  { name: "Rust The Book", url: "https://doc.rust-lang.org/book/", category: "Docs", description: "The Rust programming language official book & stdlib docs", badge: "Rust" },
  { name: "Tailwind CSS Docs", url: "https://tailwindcss.com/docs", category: "Docs", description: "Utility-first CSS framework class and theme documentation", badge: "CSS" },
  { name: "TypeScript Handbook", url: "https://www.typescriptlang.org/docs/", category: "Docs", description: "Static typing, generics, utility types and compiler reference", badge: "TS" },

  // Tools
  { name: "GitHub", url: "https://github.com", category: "Tools", description: "Code repositories, pull requests, actions, and discussions", badge: "Git" },
  { name: "Stack Overflow", url: "https://stackoverflow.com", category: "Tools", description: "Global developer community Q&A and troubleshooting", badge: "Q&A" },
  { name: "Regex101", url: "https://regex101.com", category: "Tools", description: "Interactive regular expression tester with explanation and syntax breakdown", badge: "Regex" },
  { name: "HTTPBin REST Tester", url: "https://httpbin.org", category: "Tools", description: "HTTP request & response testing service for REST APIs", badge: "HTTP" },
  { name: "JSONPlaceholder", url: "https://jsonplaceholder.typicode.com", category: "Tools", description: "Free fake REST API for prototyping and client integration", badge: "Mock" },

  // AI & Cloud
  { name: "Groq Cloud Console", url: "https://console.groq.com", category: "AI & Cloud", description: "LPU inference engine dashboard, API keys, and model analytics", badge: "Groq" },
  { name: "OpenRouter Unified API", url: "https://openrouter.ai", category: "AI & Cloud", description: "Unified gateway providing access to hundreds of AI models", badge: "AI" },
  { name: "Hugging Face Hub", url: "https://huggingface.co", category: "AI & Cloud", description: "Open source ML models, datasets, spaces, and documentation", badge: "ML" },

  // Healthcare
  { name: "HL7 FHIR R4 Specification", url: "https://hl7.org/fhir/R4/", category: "Healthcare", description: "Official HL7 FHIR Release 4 specification and resource schemas", badge: "FHIR" },
  { name: "US Core Implementation Guide", url: "https://hl7.org/fhir/us/core/", category: "Healthcare", description: "ONC USCDI compliant US Realm implementation guide", badge: "USCDI" },
  { name: "LOINC Search Portal", url: "https://loinc.org", category: "Healthcare", description: "Universal clinical laboratory and observation code system", badge: "LOINC" },
];

function highlightText(text: string, query: string): React.ReactNode {
  const q = query.trim();
  if (!q) return text;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const parts = text.split(new RegExp(`(${escaped})`, "gi"));
  return parts.map((part, idx) =>
    part.toLowerCase() === q.toLowerCase() ? (
      <mark key={idx} className="rounded bg-amber-300/80 px-0.5 text-slate-900">
        {part}
      </mark>
    ) : (
      part
    )
  );
}

function LiteImage({ src, alt }: { src: string; alt: string }) {
  const [revealed, setRevealed] = useState(false);
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div className="my-3 flex items-center gap-2 rounded-lg border border-border/70 bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
        <ImageIcon className="h-4 w-4 shrink-0" />
        <span className="truncate">Image unavailable: {alt}</span>
      </div>
    );
  }

  return (
    <figure className="my-3 overflow-hidden rounded-lg border border-border/80 bg-muted/20 p-2">
      <div className="flex items-center justify-between gap-2 pb-1.5 text-[11px] text-muted-foreground">
        <span className="truncate font-medium">{alt}</span>
        <button
          type="button"
          onClick={() => setRevealed((v) => !v)}
          className="shrink-0 rounded border border-border px-1.5 py-0.5 text-[10px] hover:bg-muted"
        >
          {revealed ? "Low-Res View" : "Enhance Clarity"}
        </button>
      </div>
      <div className="overflow-hidden rounded bg-black/5">
        <img
          src={src}
          alt={alt}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className={cn(
            "mx-auto max-h-72 w-auto object-contain transition-all duration-200",
            !revealed && "scale-[0.99] contrast-90 saturate-75 blur-[1px] opacity-90"
          )}
        />
      </div>
    </figure>
  );
}

export interface CustomBrowserProps {
  initialUrl?: string;
  embedded?: boolean;
  onClose?: () => void;
}

export function CustomBrowser({ initialUrl, embedded = false, onClose }: CustomBrowserProps = {}) {
  const {
    homeUrl,
    defaultMode,
    bookmarks,
    history,
    setDefaultMode,
    addBookmark,
    removeBookmark,
    pushHistory,
    clearHistory,
  } = useBrowserStore();

  const openTool = useAppStore((s) => s.openTool);
  const dispatchHandoff = usePlatformStore((s) => s.dispatchHandoff);
  const startUrl = initialUrl || homeUrl;
  const [mode, setMode] = useState<BrowserViewMode>(defaultMode);
  const [addressInput, setAddressInput] = useState(startUrl);
  const [currentUrl, setCurrentUrl] = useState(startUrl);
  const [navStack, setNavStack] = useState<string[]>([startUrl]);
  const [navIndex, setNavIndex] = useState(0);

  const [loading, setLoading] = useState(false);
  const [statusInfo, setStatusInfo] = useState<{ status?: number; timeMs?: number; sizeBytes?: number } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [page, setPage] = useState<ParsedWebPage | null>(null);

  const [sidebarOpen, setSidebarOpen] = useState(!embedded);
  const [sidebarTab, setSidebarTab] = useState<"bookmarks" | "history">("bookmarks");

  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState("");
  const [showSpeedDial, setShowSpeedDial] = useState<boolean>(false);
  const [speedDialCategory, setSpeedDialCategory] = useState<"All" | "Docs" | "Tools" | "AI & Cloud" | "Healthcare">("All");
  const [speedDialSearch, setSpeedDialSearch] = useState<string>("");
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [fontScale, setFontScale] = useState<"sm" | "md" | "lg">("md");
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiAnswer, setAiAnswer] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const aiAbortRef = useRef<AbortController | null>(null);
  const addressInputRef = useRef<HTMLInputElement | null>(null);

  const isBookmarked = useMemo(
    () => bookmarks.some((b) => b.url === currentUrl),
    [bookmarks, currentUrl]
  );

  const addressSuggestions = useMemo(() => {
    const q = addressInput.trim().toLowerCase();
    if (!q || q === currentUrl.toLowerCase()) return [];
    const seen = new Set<string>();
    const out: { title: string; url: string; source: "Bookmark" | "History" | "Speed Dial" }[] = [];
    const add = (title: string, url: string, source: "Bookmark" | "History" | "Speed Dial") => {
      if (seen.has(url)) return;
      if (title.toLowerCase().includes(q) || url.toLowerCase().includes(q)) {
        seen.add(url);
        out.push({ title, url, source });
      }
    };
    bookmarks.forEach((b) => add(b.title, b.url, "Bookmark"));
    history.forEach((h) => add(h.title, h.url, "History"));
    COMMONLY_USED_WEBSITES.forEach((s) => add(s.name, s.url, "Speed Dial"));
    return out.slice(0, 6);
  }, [addressInput, currentUrl, bookmarks, history]);

  const loadPage = useCallback(
    async (rawUrl: string, opts?: { pushNav?: boolean; targetMode?: BrowserViewMode }) => {
      setShowSpeedDial(false);
      setSuggestionsOpen(false);
      const normalized = resolveAddressBarInput(rawUrl);
      if (!normalized) {
        setErrorMsg("Invalid URL or empty query. Enter an http(s) URL or search phrase.");
        return;
      }

      const activeMode = opts?.targetMode ?? mode;
      setAddressInput(normalized);
      setCurrentUrl(normalized);
      setErrorMsg(null);
      setAiAnswer("");
      setOutlineOpen(false);

      if (opts?.pushNav !== false) {
        setNavStack((prev) => {
          const sliced = prev.slice(0, navIndex + 1);
          if (sliced[sliced.length - 1] === normalized) return sliced;
          const next = [...sliced, normalized];
          setNavIndex(next.length - 1);
          return next;
        });
      }

      if (activeMode === "original") {
        setStatusInfo(null);
        pushHistory({ title: normalized, url: normalized, mode: activeMode });
        return;
      }

      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setLoading(true);

      try {
        const res = await executeRequest(
          {
            method: "GET",
            url: normalized,
            headers: {
              Accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8",
              "User-Agent": "DevHelper-CustomBrowser/1.0",
            },
          },
          ctrl.signal,
          { timeoutMs: 15000, followRedirects: true }
        );

        setStatusInfo({ status: res.status, timeMs: res.timeMs, sizeBytes: res.sizeBytes });

        if (!res.ok) {
          setErrorMsg(
            `HTTP ${res.status} ${res.statusText || "Error"} — Access or resource restriction returned by remote host.`
          );
          setPage(null);
          return;
        }

        const contentType = Object.entries(res.headers).find(
          ([k]) => k.toLowerCase() === "content-type"
        )?.[1] ?? "";

        let parsed: ParsedWebPage;
        if (contentType.includes("text/plain") || contentType.includes("application/json")) {
          parsed = {
            title: normalized,
            url: normalized,
            description: contentType,
            plainText: res.body,
            blocks: [{ kind: "code", text: res.body }],
            links: [],
            images: [],
            hasRobotsNoIndex: false,
          };
        } else {
          parsed = parseHtmlForBrowser(res.body, normalized);
        }

        setPage(parsed);
        pushHistory({ title: parsed.title, url: normalized, mode: activeMode });
      } catch (err) {
        if (ctrl.signal.aborted) return;
        setErrorMsg(err instanceof Error ? err.message : String(err));
        setPage(null);
      } finally {
        if (!ctrl.signal.aborted) {
          setLoading(false);
        }
      }
    },
    [mode, navIndex, pushHistory]
  );

  useEffect(() => {
    void loadPage(startUrl, { pushNav: false });
    return () => abortRef.current?.abort();
    // Initial navigation on mount or when embedded initialUrl changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialUrl]);

  const handleModeChange = (nextMode: BrowserViewMode) => {
    setMode(nextMode);
    setDefaultMode(nextMode);
    if (nextMode !== "original" && (!page || page.url !== currentUrl)) {
      void loadPage(currentUrl, { pushNav: false, targetMode: nextMode });
    }
  };

  const canGoBack = navIndex > 0;
  const canGoForward = navIndex < navStack.length - 1;

  const goBack = () => {
    if (!canGoBack) return;
    const nextIdx = navIndex - 1;
    setNavIndex(nextIdx);
    void loadPage(navStack[nextIdx], { pushNav: false });
  };

  const goForward = () => {
    if (!canGoForward) return;
    const nextIdx = navIndex + 1;
    setNavIndex(nextIdx);
    void loadPage(navStack[nextIdx], { pushNav: false });
  };

  const openExternal = async (target: string) => {
    const safe = normalizeAddressBarUrl(target);
    if (!safe) return;
    try {
      if (isTauri()) {
        const { openUrl } = await import("@tauri-apps/plugin-opener");
        await openUrl(safe);
      } else {
        window.open(safe, "_blank", "noopener,noreferrer");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not open external URL");
    }
  };

  const copyPageText = async () => {
    const text = page?.plainText || currentUrl;
    await navigator.clipboard.writeText(text);
    toast.success("Copied page text to clipboard");
  };

  const copyPageMarkdown = async () => {
    if (!page) return;
    await navigator.clipboard.writeText(blocksToMarkdown(page));
    toast.success("Copied page as Markdown");
  };

  const readingStats = useMemo(() => {
    if (!page?.plainText) return { words: 0, minutes: 0 };
    const words = page.plainText.trim().split(/\s+/).filter(Boolean).length;
    return { words, minutes: Math.max(1, Math.round(words / 220)) };
  }, [page?.plainText]);

  const headingsList = useMemo(() => {
    if (!page) return [];
    return page.blocks
      .map((b, idx) => (b.kind === "heading" ? { idx, level: b.level, text: b.text } : null))
      .filter((x): x is { idx: number; level: 1 | 2 | 3 | 4 | 5 | 6; text: string } => x !== null);
  }, [page]);

  const runAiReader = useCallback(
    async (customQuestion?: string) => {
      if (!page?.plainText) return;
      aiAbortRef.current?.abort();
      const ctrl = new AbortController();
      aiAbortRef.current = ctrl;
      setAiOpen(true);
      setAiLoading(true);
      setAiAnswer("");
      const snippet = page.plainText.slice(0, 8000);
      const userTask = customQuestion?.trim()
        ? `Answer this question about the web page "${page.title}" (${page.url}):\n\nQuestion: ${customQuestion.trim()}\n\nPage content:\n${snippet}`
        : `Summarize the key takeaways, main points, and actionable insights from "${page.title}" (${page.url}) in concise bullet points:\n\n${snippet}`;
      try {
        await aiStreamChat(
          [
            {
              role: "system",
              content: "You are a concise technical reading assistant. Use crisp bullet points and markdown.",
            },
            { role: "user", content: userTask },
          ],
          (delta) => setAiAnswer((prev) => prev + delta),
          { signal: ctrl.signal }
        );
      } catch (err) {
        if (!ctrl.signal.aborted) {
          setAiAnswer(
            err instanceof Error
              ? `AI unavailable: ${err.message}`
              : "AI unavailable. Configure an AI provider in Settings."
          );
        }
      } finally {
        if (!ctrl.signal.aborted) setAiLoading(false);
      }
    },
    [page]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "l") {
        e.preventDefault();
        addressInputRef.current?.focus();
        addressInputRef.current?.select();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        setFindOpen(true);
      } else if (e.altKey && e.key === "ArrowLeft") {
        e.preventDefault();
        goBack();
      } else if (e.altKey && e.key === "ArrowRight") {
        e.preventDefault();
        goForward();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canGoBack, canGoForward, navIndex, navStack]);

  const findMatchesCount = useMemo(() => {
    const q = findQuery.trim().toLowerCase();
    if (!q || !page?.plainText) return 0;
    let count = 0;
    let idx = 0;
    const hay = page.plainText.toLowerCase();
    while ((idx = hay.indexOf(q, idx)) !== -1) {
      count += 1;
      idx += q.length;
    }
    return count;
  }, [findQuery, page?.plainText]);

  const browserBody = (
      <div className="flex h-full min-h-0 flex-col bg-background">
        {/* Navigation + View Mode Toolbar */}
        <div className="flex flex-wrap items-center gap-2 border-b border-border bg-card/50 px-3 py-2">
          <div className="flex items-center gap-1">
            <Button
              size="icon"
              variant="ghost"
              onClick={() => setSidebarOpen((v) => !v)}
              title={sidebarOpen ? "Hide sidebar" : "Show bookmarks & history"}
            >
              {sidebarOpen ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
            </Button>
            <Button size="icon" variant="ghost" disabled={!canGoBack} onClick={goBack} title="Back">
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <Button size="icon" variant="ghost" disabled={!canGoForward} onClick={goForward} title="Forward">
              <ArrowRight className="h-4 w-4" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              onClick={() => loadPage(currentUrl, { pushNav: false })}
              title="Refresh"
            >
              <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
            </Button>
            <Button
              size="icon"
              variant={showSpeedDial ? "default" : "ghost"}
              onClick={() => setShowSpeedDial((v) => !v)}
              title="Developer Speed Dial Hub"
            >
              <Compass className="h-4 w-4" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              onClick={() => {
                setShowSpeedDial(false);
                loadPage(homeUrl);
              }}
              title="Home"
            >
              <Home className="h-4 w-4" />
            </Button>
          </div>

          <form
            className="flex min-w-[240px] flex-1 items-center gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              void loadPage(addressInput);
            }}
          >
            <div className="relative flex-1">
              <Globe className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                ref={addressInputRef}
                value={addressInput}
                onFocus={() => setSuggestionsOpen(true)}
                onBlur={() => setTimeout(() => setSuggestionsOpen(false), 150)}
                onChange={(e) => {
                  setAddressInput(e.target.value);
                  setSuggestionsOpen(true);
                }}
                placeholder="Enter URL or search web (Ctrl+L)..."
                className="h-8 pl-8 pr-8 font-mono text-xs"
              />
              {loading && (
                <Loader2 className="absolute right-2.5 top-2 h-4 w-4 animate-spin text-primary" />
              )}
              {suggestionsOpen && addressInput.trim() && (addressSuggestions.length > 0 || !addressInput.includes(".")) && (
                <div className="absolute left-0 right-0 top-9 z-40 overflow-hidden rounded-lg border border-border bg-popover shadow-lg">
                  {addressSuggestions.map((s) => (
                    <button
                      key={s.url}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        void loadPage(s.url);
                      }}
                      className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-muted/70"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium text-foreground">{s.title}</div>
                        <div className="truncate font-mono text-[10px] text-muted-foreground">{s.url}</div>
                      </div>
                      <Badge variant="outline" className="shrink-0 text-[9px]">{s.source}</Badge>
                    </button>
                  ))}
                  {!/^https?:\/\//i.test(addressInput.trim()) && (
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        void loadPage(addressInput);
                      }}
                      className="flex w-full items-center gap-2 border-t border-border/60 bg-muted/30 px-3 py-2 text-left text-xs text-primary hover:bg-muted/70"
                    >
                      <Search className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">
                        {addressInput.includes(".") ? `Go to ${addressInput.trim()}` : `Search web for "${addressInput.trim()}"`}
                      </span>
                    </button>
                  )}
                </div>
              )}
            </div>
            <Button size="sm" type="submit" disabled={loading}>
              Go
            </Button>
            <Button
              size="icon"
              type="button"
              variant="ghost"
              onClick={() =>
                isBookmarked
                  ? removeBookmark(currentUrl)
                  : addBookmark(page?.title || currentUrl, currentUrl)
              }
              title={isBookmarked ? "Remove bookmark" : "Bookmark page"}
            >
              {isBookmarked ? (
                <BookmarkCheck className="h-4 w-4 text-amber-500" />
              ) : (
                <Bookmark className="h-4 w-4" />
              )}
            </Button>
            <Button
              size="sm"
              variant={showSpeedDial ? "default" : "outline"}
              className="h-8 text-xs shrink-0"
              type="button"
              onClick={() => setShowSpeedDial((v) => !v)}
              title="Quick Websites Speed Dial"
            >
              <Compass className="mr-1 h-3.5 w-3.5 text-primary" /> Speed Dial
            </Button>
          </form>

          {/* 3 View Modes */}
          <div className="flex items-center rounded-lg border border-border bg-muted/40 p-0.5">
            <button
              type="button"
              onClick={() => handleModeChange("text")}
              className={cn(
                "flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                mode === "text" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
              )}
            >
              <FileText className="h-3.5 w-3.5" />
              Text Mode
            </button>
            <button
              type="button"
              onClick={() => handleModeChange("lite")}
              className={cn(
                "flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                mode === "lite" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
              )}
            >
              <ImageIcon className="h-3.5 w-3.5" />
              Low Quality Images
            </button>
            <button
              type="button"
              onClick={() => handleModeChange("original")}
              className={cn(
                "flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                mode === "original" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Layers className="h-3.5 w-3.5" />
              Original Mode
            </button>
          </div>
          {embedded && (
            <div className="ml-auto flex items-center gap-1">
              {statusInfo?.status && (
                <Badge variant={statusInfo.status < 400 ? "success" : "destructive"} className="text-[10px]">
                  {statusInfo.status} · {statusInfo.timeMs}ms
                </Badge>
              )}
              {page && mode !== "original" && (
                <Button
                  size="sm"
                  variant={aiOpen ? "secondary" : "ghost"}
                  className="h-7 px-2 text-xs"
                  onClick={() => (aiAnswer ? setAiOpen((v) => !v) : void runAiReader())}
                  title="AI Summarize & Ask Page"
                >
                  <Sparkles className="mr-1 h-3.5 w-3.5 text-primary" /> AI
                </Button>
              )}
              <Button
                size="icon"
                variant={findOpen ? "secondary" : "ghost"}
                className="h-7 w-7"
                onClick={() => setFindOpen((v) => !v)}
                title="Find in page (Ctrl+F)"
              >
                <Search className="h-3.5 w-3.5" />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="h-7 w-7"
                onClick={() => openExternal(currentUrl)}
                title="Open in external browser"
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </Button>
              {onClose && (
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7"
                  onClick={onClose}
                  title="Close split browser"
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          )}
        </div>

        {/* Find in page bar */}
        {findOpen && (
          <div className="flex items-center gap-2 border-b border-border bg-muted/30 px-4 py-1.5 text-xs">
            <Search className="h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={findQuery}
              onChange={(e) => setFindQuery(e.target.value)}
              placeholder="Search text on current page..."
              className="h-7 max-w-xs text-xs"
              autoFocus
            />
            {findQuery.trim() && (
              <span className="text-muted-foreground">{findMatchesCount} matches</span>
            )}
            <Button size="icon" variant="ghost" className="ml-auto h-6 w-6" onClick={() => setFindOpen(false)}>
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        )}

        {/* Main Workspace: Collapsible Bookmarks/History + Viewport */}
        <div className="flex min-h-0 flex-1">
          {sidebarOpen && (
            <aside className="flex w-64 shrink-0 flex-col border-r border-border bg-card/30">
              <div className="grid grid-cols-2 border-b border-border text-xs font-medium">
                <button
                  type="button"
                  onClick={() => setSidebarTab("bookmarks")}
                  className={cn(
                    "flex items-center justify-center gap-1.5 py-2 transition-colors",
                    sidebarTab === "bookmarks"
                      ? "border-b-2 border-primary text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <Bookmark className="h-3.5 w-3.5" />
                  Bookmarks ({bookmarks.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSidebarTab("history")}
                  className={cn(
                    "flex items-center justify-center gap-1.5 py-2 transition-colors",
                    sidebarTab === "history"
                      ? "border-b-2 border-primary text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <Clock className="h-3.5 w-3.5" />
                  History ({history.length})
                </button>
              </div>

              <div className="min-h-0 flex-1 overflow-auto p-2">
                {sidebarTab === "bookmarks" ? (
                  <div className="space-y-1">
                    {bookmarks.map((bm) => (
                      <div
                        key={bm.id}
                        className={cn(
                          "group flex items-center justify-between gap-1 rounded-md px-2 py-1.5 text-xs hover:bg-muted/70",
                          bm.url === currentUrl && "bg-primary/10 text-primary"
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => loadPage(bm.url)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="truncate font-medium">{bm.title}</div>
                          <div className="truncate text-[10px] text-muted-foreground">{bm.url}</div>
                        </button>
                        <button
                          type="button"
                          onClick={() => removeBookmark(bm.url)}
                          className="opacity-0 transition-opacity group-hover:opacity-100 text-muted-foreground hover:text-destructive"
                          title="Remove bookmark"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {history.length > 0 && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 w-full justify-start text-xs text-muted-foreground"
                        onClick={clearHistory}
                      >
                        <Trash2 className="mr-1.5 h-3 w-3" />
                        Clear browsing history
                      </Button>
                    )}
                    {history.length === 0 ? (
                      <p className="px-2 py-4 text-center text-xs text-muted-foreground">
                        No pages visited yet.
                      </p>
                    ) : (
                      history.map((h) => (
                        <button
                          key={h.id}
                          type="button"
                          onClick={() => loadPage(h.url)}
                          className="block w-full rounded-md px-2 py-1.5 text-left text-xs hover:bg-muted/70"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="truncate font-medium">{h.title}</span>
                            <Badge variant="outline" className="px-1 text-[9px] uppercase">
                              {h.mode}
                            </Badge>
                          </div>
                          <div className="truncate text-[10px] text-muted-foreground">{h.url}</div>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            </aside>
          )}

          {/* Active Viewport */}
          <div className="min-h-0 flex-1 overflow-auto">
            {mode === "original" ? (
              <div className="flex h-full flex-col">
                <div className="flex items-center justify-between gap-3 border-b border-border bg-amber-500/10 px-4 py-2 text-xs text-amber-700 dark:text-amber-300">
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="h-4 w-4 shrink-0" />
                    <span>
                      Original Mode uses a sandboxed frame. Sites enforcing <code>X-Frame-Options</code> or strict CSP
                      frame restrictions may refuse embedding — switch to Text / Low Quality Image Mode or open externally.
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => handleModeChange("lite")}>
                      Reader Mode
                    </Button>
                    <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => openExternal(currentUrl)}>
                      Open Browser
                    </Button>
                  </div>
                </div>
                <iframe
                  title={currentUrl}
                  src={currentUrl}
                  sandbox="allow-same-origin allow-scripts allow-forms allow-popups"
                  referrerPolicy="no-referrer"
                  className="h-full w-full flex-1 border-0 bg-white"
                />
              </div>
            ) : errorMsg ? (
              <div className="mx-auto my-12 max-w-xl rounded-xl border border-destructive/40 bg-destructive/10 p-6 text-sm">
                <div className="flex items-center gap-2 font-semibold text-destructive">
                  <ShieldAlert className="h-5 w-5" />
                  Unable to load page
                </div>
                <p className="mt-2 text-muted-foreground">{errorMsg}</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => loadPage(currentUrl, { pushNav: false })}>
                    Retry
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => handleModeChange("original")}>
                    Try Original Sandbox Mode
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => openExternal(currentUrl)}>
                    Open in System Browser
                  </Button>
                </div>
              </div>
            ) : showSpeedDial || (!page && !loading) ? (
              <div className="mx-auto max-w-5xl px-6 py-6 animate-in fade-in">
                <div className="mb-6 flex flex-col gap-2 border-b border-border pb-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Compass className="h-5 w-5 text-primary" />
                      <h2 className="text-xl font-bold tracking-tight">Developer Speed Dial &amp; Portals</h2>
                    </div>
                    <Badge variant="outline" className="text-xs">
                      {COMMONLY_USED_WEBSITES.length} Curated Developer Resources
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Frequently accessed technical documentations, API services, AI platforms, and healthcare standards.
                  </p>

                  {/* Category Pills & Search */}
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap gap-1.5">
                      {(["All", "Docs", "Tools", "AI & Cloud", "Healthcare"] as const).map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setSpeedDialCategory(cat)}
                          className={cn(
                            "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                            speedDialCategory === cat
                              ? "bg-primary text-primary-foreground font-semibold shadow-sm"
                              : "bg-muted text-muted-foreground hover:bg-muted/80"
                          )}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>
                    <div className="relative w-64">
                      <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                      <Input
                        value={speedDialSearch}
                        onChange={(e) => setSpeedDialSearch(e.target.value)}
                        placeholder="Filter speed dial..."
                        className="h-8 pl-8 text-xs font-sans"
                      />
                    </div>
                  </div>
                </div>

                {/* Grid of speed dial cards */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {COMMONLY_USED_WEBSITES.filter(
                    (s) =>
                      (speedDialCategory === "All" || s.category === speedDialCategory) &&
                      (s.name.toLowerCase().includes(speedDialSearch.toLowerCase()) ||
                        s.description.toLowerCase().includes(speedDialSearch.toLowerCase()) ||
                        s.url.toLowerCase().includes(speedDialSearch.toLowerCase()))
                  ).map((site) => (
                    <div
                      key={site.url}
                      className="group flex flex-col justify-between rounded-xl border border-border/80 bg-card p-3.5 transition-all hover:border-primary/50 hover:shadow-md"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-xs text-foreground group-hover:text-primary transition-colors">
                            {site.name}
                          </span>
                          {site.badge && (
                            <Badge variant="secondary" className="text-[10px] shrink-0 font-mono">
                              {site.badge}
                            </Badge>
                          )}
                        </div>
                        <p className="text-[11px] text-muted-foreground line-clamp-2 leading-relaxed">
                          {site.description}
                        </p>
                        <p className="text-[10px] text-muted-foreground/70 font-mono truncate">
                          {site.url}
                        </p>
                      </div>

                      <div className="mt-3 flex items-center justify-between border-t border-border/50 pt-2.5">
                        <Button
                          size="sm"
                          variant="default"
                          className="h-7 text-xs px-2.5"
                          onClick={() => loadPage(site.url)}
                        >
                          <Globe className="mr-1 h-3 w-3" /> Browse
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 text-xs px-2 text-muted-foreground hover:text-foreground"
                          onClick={() => openExternal(site.url)}
                          title="Open in System Browser"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : !page ? (
              <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-primary" /> Loading page...
              </div>
            ) : (
              <article className="mx-auto max-w-4xl px-6 py-6">
                <header className="mb-6 border-b border-border pb-4">
                  <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <Badge variant="outline">{mode === "text" ? "Text-Only Reader" : "Low-Quality Image Mode"}</Badge>
                    {page.hasRobotsNoIndex && (
                      <Badge variant="warning">robots: noindex declared</Badge>
                    )}
                    {readingStats.words > 0 && (
                      <span>~{readingStats.minutes} min read · {readingStats.words} words</span>
                    )}
                    {statusInfo?.sizeBytes != null && (
                      <span>· {(statusInfo.sizeBytes / 1024).toFixed(1)} KB</span>
                    )}
                    <span>· {page.links.length} links</span>
                    {mode === "lite" && <span>· {page.images.length} images</span>}
                  </div>
                  <h2 className="text-2xl font-bold tracking-tight">{highlightText(page.title, findQuery)}</h2>
                  {page.description && (
                    <p className="mt-2 text-sm text-muted-foreground">
                      {highlightText(page.description, findQuery)}
                    </p>
                  )}

                  {/* Smart Reader Action Strip */}
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <Button
                      size="sm"
                      variant={aiOpen ? "default" : "outline"}
                      className="h-7 text-xs"
                      onClick={() => (aiAnswer ? setAiOpen((v) => !v) : void runAiReader())}
                    >
                      <Sparkles className="mr-1 h-3 w-3" />
                      {aiLoading ? "Summarizing..." : "AI Summarize"}
                    </Button>
                    {headingsList.length > 0 && (
                      <Button
                        size="sm"
                        variant={outlineOpen ? "secondary" : "outline"}
                        className="h-7 text-xs"
                        onClick={() => setOutlineOpen((v) => !v)}
                      >
                        <ListTree className="mr-1 h-3 w-3" />
                        Outline ({headingsList.length})
                      </Button>
                    )}
                    <Button size="sm" variant="outline" className="h-7 text-xs" onClick={copyPageMarkdown}>
                      <FileCode2 className="mr-1 h-3 w-3" />
                      Copy Markdown
                    </Button>
                    <div className="ml-auto flex items-center rounded-md border border-border bg-muted/30 p-0.5 text-[11px]">
                      {(["sm", "md", "lg"] as const).map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => setFontScale(sz)}
                          className={cn(
                            "rounded px-1.5 py-0.5 uppercase transition-colors",
                            fontScale === sz ? "bg-background font-semibold text-foreground shadow-sm" : "text-muted-foreground"
                          )}
                          title={`Font size: ${sz}`}
                        >
                          {sz === "sm" ? "A-" : sz === "md" ? "A" : "A+"}
                        </button>
                      ))}
                    </div>
                  </div>

                  {outlineOpen && headingsList.length > 0 && (
                    <div className="mt-3 max-h-48 overflow-auto rounded-lg border border-border bg-muted/30 p-2.5 text-xs">
                      <div className="mb-1.5 font-semibold text-muted-foreground">Page Outline</div>
                      <div className="space-y-1">
                        {headingsList.map((h) => (
                          <button
                            key={h.idx}
                            type="button"
                            onClick={() => {
                              document.getElementById(`cb-heading-${h.idx}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
                            }}
                            style={{ paddingLeft: `${Math.max(0, h.level - 1) * 10}px` }}
                            className="block w-full truncate text-left text-foreground/85 hover:text-primary"
                          >
                            {h.text}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {aiOpen && (
                    <div className="mt-3 space-y-2 rounded-lg border border-primary/30 bg-primary/5 p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 font-semibold text-primary">
                          <Sparkles className="h-3.5 w-3.5" /> AI Page Assistant
                        </span>
                        <div className="flex items-center gap-1">
                          <Button size="sm" variant="ghost" className="h-6 px-2 text-[11px]" onClick={() => void runAiReader()}>
                            Re-summarize
                          </Button>
                          <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => setAiOpen(false)}>
                            <X className="h-3 w-3" />
                          </Button>
                        </div>
                      </div>
                      <form
                        className="flex items-center gap-1.5"
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (aiPrompt.trim()) void runAiReader(aiPrompt);
                        }}
                      >
                        <Input
                          value={aiPrompt}
                          onChange={(e) => setAiPrompt(e.target.value)}
                          placeholder="Ask a question about this page..."
                          className="h-7 text-xs"
                        />
                        <Button size="sm" type="submit" className="h-7 px-2.5 text-xs" disabled={aiLoading || !aiPrompt.trim()}>
                          <Send className="h-3 w-3" />
                        </Button>
                      </form>
                      {(aiAnswer || aiLoading) && (
                        <div className="max-h-56 overflow-auto whitespace-pre-wrap rounded border border-border/60 bg-background/80 p-2.5 leading-relaxed text-foreground">
                          {aiAnswer || "Thinking..."}
                        </div>
                      )}
                    </div>
                  )}
                </header>

                <div
                  className={cn(
                    "space-y-4",
                    fontScale === "sm" && "text-xs leading-6",
                    fontScale === "md" && "text-sm leading-7",
                    fontScale === "lg" && "text-base leading-8"
                  )}
                >
                  {page.blocks.length === 0 && (
                    <p className="text-muted-foreground">
                      No readable text blocks extracted. Try switching to Original Mode or opening externally.
                    </p>
                  )}
                  {page.blocks.map((block, i) => {
                    if (block.kind === "heading") {
                      const cls =
                        block.level <= 2
                          ? "mt-6 text-lg font-semibold tracking-tight"
                          : "mt-4 text-base font-semibold";
                      return (
                        <div id={`cb-heading-${i}`} key={i} className={cls}>
                          {highlightText(block.text, findQuery)}
                        </div>
                      );
                    }
                    if (block.kind === "paragraph") {
                      return (
                        <div key={i} className="space-y-1">
                          <p className="text-foreground/95">{highlightText(block.text, findQuery)}</p>
                          {block.links.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {block.links.slice(0, 6).map((lnk, j) => (
                                <button
                                  key={j}
                                  type="button"
                                  onClick={() => loadPage(lnk.href)}
                                  className="inline-flex items-center rounded bg-primary/10 px-1.5 py-0.5 text-[11px] text-primary hover:underline"
                                >
                                  {lnk.label}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    }
                    if (block.kind === "quote") {
                      return (
                        <blockquote
                          key={i}
                          className="border-l-4 border-primary/50 bg-muted/30 px-4 py-2 italic text-muted-foreground"
                        >
                          {highlightText(block.text, findQuery)}
                        </blockquote>
                      );
                    }
                    if (block.kind === "code") {
                      return (
                        <pre
                          key={i}
                          className="overflow-x-auto rounded-lg border border-border bg-muted/60 p-3 font-mono text-xs leading-5"
                        >
                          {block.text}
                        </pre>
                      );
                    }
                    if (block.kind === "list") {
                      const ListTag = block.ordered ? "ol" : "ul";
                      return (
                        <ListTag
                          key={i}
                          className={cn(
                            "space-y-1 pl-6",
                            block.ordered ? "list-decimal" : "list-disc"
                          )}
                        >
                          {block.items.map((item, j) => (
                            <li key={j}>{highlightText(item, findQuery)}</li>
                          ))}
                        </ListTag>
                      );
                    }
                    if (block.kind === "table") {
                      return (
                        <div key={i} className="overflow-x-auto rounded-lg border border-border">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-muted/50">
                              <tr>
                                {block.headers.map((h, j) => (
                                  <th key={j} className="border-b border-border px-3 py-2 font-semibold">
                                    {h}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {block.rows.map((r, rIdx) => (
                                <tr key={rIdx} className="border-b border-border/50 last:border-0">
                                  {r.map((cell, cIdx) => (
                                    <td key={cIdx} className="px-3 py-1.5">
                                      {highlightText(cell, findQuery)}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      );
                    }
                    if (block.kind === "image" && mode === "lite") {
                      return <LiteImage key={i} src={block.src} alt={block.alt} />;
                    }
                    return null;
                  })}
                </div>

                {page.links.length > 0 && (
                  <section className="mt-10 border-t border-border pt-5">
                    <h3 className="mb-3 text-sm font-semibold">Extracted Links ({page.links.length})</h3>
                    <div className="grid gap-1.5 sm:grid-cols-2">
                      {page.links.slice(0, 40).map((lnk, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => loadPage(lnk.href)}
                          className="flex items-center justify-between gap-2 rounded-md border border-border/70 px-2.5 py-1.5 text-left text-xs hover:bg-muted/50"
                        >
                          <span className="truncate font-medium text-primary">{lnk.label}</span>
                          <span className="max-w-[140px] truncate text-[10px] text-muted-foreground">
                            {lnk.href}
                          </span>
                        </button>
                      ))}
                    </div>
                  </section>
                )}
              </article>
            )}
          </div>
        </div>
      </div>
  );

  if (embedded) {
    return browserBody;
  }

  return (
    <ToolShell
      toolId="custom-browser"
      title="Custom Browser"
      description="Multi-mode web reader with Text Mode, Low Quality Image Mode, Original Sandbox Mode, bookmarks & history"
      fullBleed
      actions={
        <div className="flex items-center gap-1.5">
          {statusInfo?.status && (
            <Badge variant={statusInfo.status < 400 ? "success" : "destructive"}>
              HTTP {statusInfo.status} · {statusInfo.timeMs}ms
            </Badge>
          )}
          <Button
            size="sm"
            variant={findOpen ? "secondary" : "ghost"}
            onClick={() => setFindOpen((v) => !v)}
            title="Find in page"
          >
            <Search className="mr-1 h-3.5 w-3.5" />
            Find
          </Button>
          <Button size="sm" variant="ghost" onClick={copyPageText} title="Copy extracted text">
            <Copy className="mr-1 h-3.5 w-3.5" />
            Copy Text
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              dispatchHandoff({ kind: "open-url", url: currentUrl });
              openTool("browser-automation");
            }}
            title="Automate this URL in Browser Automation Studio"
          >
            Automate
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => openExternal(currentUrl)}
            title="Open in default system browser"
          >
            <ExternalLink className="mr-1 h-3.5 w-3.5" />
            External
          </Button>
        </div>
      }
    >
      {browserBody}
    </ToolShell>
  );
}
