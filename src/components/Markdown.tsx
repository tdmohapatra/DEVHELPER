import { Fragment, useState, type ReactNode } from "react";
import {
  Info,
  Lightbulb,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  ChevronRight,
  Download,
  Terminal,
  GitBranch,
} from "lucide-react";
import { parseMarkdown, parseInline, type CalloutKind } from "@/lib/markdown";
import { CopyButton } from "@/components/CopyButton";
import { cn } from "@/lib/utils";

const TERMINAL_LANGS = new Set(["bash", "sh", "shell", "zsh", "powershell", "ps1", "cmd", "terminal", "console"]);

const EXT_MAP: Record<string, string> = {
  csharp: "cs",
  cs: "cs",
  typescript: "ts",
  ts: "ts",
  tsx: "tsx",
  javascript: "js",
  js: "js",
  jsx: "jsx",
  python: "py",
  py: "py",
  sql: "sql",
  tsql: "sql",
  pgsql: "sql",
  json: "json",
  yaml: "yaml",
  yml: "yml",
  xml: "xml",
  html: "html",
  css: "css",
  bash: "sh",
  sh: "sh",
  powershell: "ps1",
  ps1: "ps1",
  nginx: "conf",
  dockerfile: "Dockerfile",
  mermaid: "mmd",
};

function downloadCode(code: string, lang: string) {
  const ext = EXT_MAP[lang.toLowerCase()] ?? "txt";
  const filename = ext === "Dockerfile" ? "Dockerfile" : `snippet.${ext}`;
  const blob = new Blob([code], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Render a rich, sanitized subset of Markdown as pure React JSX — zero raw HTML injection. */
export function Markdown({ content, className }: { content: string; className?: string }) {
  const blocks = parseMarkdown(content);
  return (
    <div className={cn("text-sm leading-relaxed", className)}>
      {blocks.map((b, i) => {
        switch (b.type) {
          case "heading": {
            const size =
              b.level <= 1
                ? "text-base font-bold border-b border-border/60 pb-1"
                : b.level === 2
                  ? "text-[15px] font-semibold"
                  : "text-[13px] font-semibold text-foreground/90";
            return (
              <div key={i} className={cn("mb-1.5 mt-3.5 tracking-tight first:mt-0", size)}>
                {inline(b.text)}
              </div>
            );
          }
          case "hr":
            return <hr key={i} className="my-3 border-border" />;
          case "blockquote":
            return (
              <blockquote key={i} className="my-2 border-l-2 border-primary/50 pl-3 text-xs italic text-muted-foreground">
                <Markdown content={b.text} />
              </blockquote>
            );
          case "callout":
            return <CalloutBlock key={i} kind={b.kind} title={b.title} body={b.body} />;
          case "details":
            return <DetailsBlock key={i} summary={b.summary} body={b.body} />;
          case "table":
            return (
              <div key={i} className="my-2 overflow-x-auto rounded-md border border-border">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border bg-secondary/50 font-semibold text-foreground">
                    <tr>
                      {b.headers.map((h, hi) => (
                        <th key={hi} className="whitespace-nowrap px-3 py-2">{inline(h)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {b.rows.map((row, ri) => (
                      <tr key={ri} className="hover:bg-secondary/20">
                        {b.headers.map((_, ci) => (
                          <td key={ci} className="px-3 py-1.5 align-top">{inline(row[ci] ?? "")}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case "code":
            if (b.lang.toLowerCase() === "mermaid") {
              return <MermaidDiagramBlock key={i} code={b.code} />;
            }
            return <CodeFenceBlock key={i} lang={b.lang} code={b.code} />;
          case "list": {
            const Tag = b.ordered ? "ol" : "ul";
            return (
              <Tag key={i} className={cn("my-1.5 space-y-1 pl-5", b.ordered ? "list-decimal" : "list-disc")}>
                {b.items.map((it, j) => (
                  <li key={j}>{inline(it)}</li>
                ))}
              </Tag>
            );
          }
          case "para":
            return (
              <p key={i} className="my-1.5 whitespace-pre-wrap first:mt-0">
                {inline(b.text)}
              </p>
            );
        }
      })}
    </div>
  );
}

function CalloutBlock({ kind, title, body }: { kind: CalloutKind; title: string; body: string }) {
  const styles: Record<CalloutKind, { box: string; icon: ReactNode; titleCls: string }> = {
    info: {
      box: "border-blue-500/40 bg-blue-500/10",
      icon: <Info className="size-4 shrink-0 text-blue-500" />,
      titleCls: "text-blue-500",
    },
    tip: {
      box: "border-purple-500/40 bg-purple-500/10",
      icon: <Lightbulb className="size-4 shrink-0 text-purple-500" />,
      titleCls: "text-purple-500",
    },
    success: {
      box: "border-success/40 bg-success/10",
      icon: <CheckCircle2 className="size-4 shrink-0 text-success" />,
      titleCls: "text-success",
    },
    warning: {
      box: "border-warning/40 bg-warning/10",
      icon: <AlertTriangle className="size-4 shrink-0 text-warning" />,
      titleCls: "text-warning",
    },
    error: {
      box: "border-destructive/40 bg-destructive/10",
      icon: <XCircle className="size-4 shrink-0 text-destructive" />,
      titleCls: "text-destructive",
    },
  };
  const s = styles[kind];
  return (
    <div className={cn("my-2.5 rounded-lg border p-3", s.box)}>
      <div className={cn("mb-1 flex items-center gap-1.5 text-xs font-semibold", s.titleCls)}>
        {s.icon}
        <span>{title}</span>
      </div>
      {body && <div className="text-xs text-foreground/90"><Markdown content={body} /></div>}
    </div>
  );
}

function DetailsBlock({ summary, body }: { summary: string; body: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="my-2 rounded-md border border-border bg-secondary/20">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center gap-1.5 px-3 py-2 text-left text-xs font-medium hover:bg-secondary/40"
      >
        <ChevronRight className={cn("size-3.5 shrink-0 transition-transform", open && "rotate-90")} />
        <span>{inline(summary)}</span>
      </button>
      {open && (
        <div className="border-t border-border px-3 py-2 text-xs">
          <Markdown content={body} />
        </div>
      )}
    </div>
  );
}

function CodeFenceBlock({ lang, code }: { lang: string; code: string }) {
  const normalized = lang.toLowerCase();
  const isTerminal = TERMINAL_LANGS.has(normalized);
  const displayCode = normalized === "json" ? formatJsonSafe(code) : code;

  return (
    <div className={cn("my-2.5 overflow-hidden rounded-lg border border-border", isTerminal ? "bg-zinc-950 text-zinc-100" : "bg-secondary/35")}>
      <div className={cn("flex items-center justify-between border-b px-3 py-1 text-[11px]", isTerminal ? "border-zinc-800 bg-zinc-900 text-zinc-400" : "border-border bg-secondary/60 text-muted-foreground")}>
        <span className="flex items-center gap-1.5 font-mono uppercase tracking-wide">
          {isTerminal && <Terminal className="size-3 text-emerald-400" />}
          {lang || "code"}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => downloadCode(displayCode, lang)}
            title="Download snippet"
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] hover:bg-background/40 hover:text-foreground"
          >
            <Download className="size-3" />
            <span>Save</span>
          </button>
          <CopyButton value={displayCode} size="sm" variant="ghost" className="h-6 px-1.5 text-[11px]" />
        </div>
      </div>
      <pre className="mono overflow-x-auto p-3 text-xs leading-relaxed">
        <code>{highlightCode(displayCode, normalized)}</code>
      </pre>
    </div>
  );
}

/** Safe visual SVG renderer for Mermaid-style flowcharts/diagrams + raw source toggle. */
function MermaidDiagramBlock({ code }: { code: string }) {
  const [showRaw, setShowRaw] = useState(false);
  const edges = parseMermaidEdges(code);
  const nodes = [...new Set(edges.flatMap((e) => [e.from, e.to]))];
  const cols = Math.min(3, Math.max(1, nodes.length));
  const positions = new Map<string, { x: number; y: number }>();
  nodes.forEach((n, idx) => {
    positions.set(n, { x: 24 + (idx % cols) * 210, y: 24 + Math.floor(idx / cols) * 92 });
  });
  const svgW = Math.max(440, cols * 210 + 24);
  const svgH = Math.max(130, Math.ceil(Math.max(1, nodes.length) / cols) * 92 + 24);

  return (
    <div className="my-2.5 overflow-hidden rounded-lg border border-border bg-card">
      <div className="flex items-center justify-between border-b border-border bg-secondary/50 px-3 py-1.5 text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1.5 font-medium">
          <GitBranch className="size-3.5 text-primary" /> Architecture / Flow Diagram ({nodes.length} nodes)
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setShowRaw((s) => !s)}
            className="rounded px-2 py-0.5 hover:bg-secondary hover:text-foreground"
          >
            {showRaw ? "Visual" : "Source"}
          </button>
          <CopyButton value={code} size="sm" variant="ghost" className="h-6 px-1.5 text-[11px]" />
        </div>
      </div>
      {!showRaw && edges.length > 0 ? (
        <div className="overflow-x-auto bg-background/40 p-2">
          <svg width={svgW} height={svgH} className="block">
            <defs>
              <marker id="md-mermaid-arrow" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                <polygon points="0 0, 8 3, 0 6" fill="currentColor" className="text-primary" />
              </marker>
            </defs>
            {edges.map((e, idx) => {
              const a = positions.get(e.from);
              const b = positions.get(e.to);
              if (!a || !b) return null;
              const x1 = a.x + 85;
              const y1 = a.y + 22;
              const x2 = b.x + 85;
              const y2 = b.y + 22;
              const mx = (x1 + x2) / 2;
              const my = (y1 + y2) / 2;
              return (
                <g key={idx}>
                  <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="currentColor" strokeWidth={1.5} className="text-primary/60" markerEnd="url(#md-mermaid-arrow)" />
                  {e.label && (
                    <text x={mx} y={my - 4} textAnchor="middle" className="fill-muted-foreground text-[10px]">
                      {e.label.slice(0, 24)}
                    </text>
                  )}
                </g>
              );
            })}
            {nodes.map((n) => {
              const p = positions.get(n)!;
              return (
                <g key={n} transform={`translate(${p.x}, ${p.y})`}>
                  <rect width={170} height={44} rx={8} className="fill-card stroke-primary/50" strokeWidth={1.5} />
                  <text x={85} y={26} textAnchor="middle" className="fill-foreground text-[11px] font-medium">
                    {n.length > 22 ? `${n.slice(0, 20)}…` : n}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      ) : (
        <pre className="mono overflow-x-auto p-3 text-xs text-muted-foreground">{code}</pre>
      )}
    </div>
  );
}

function parseMermaidEdges(code: string): { from: string; label?: string; to: string }[] {
  const edges: { from: string; label?: string; to: string }[] = [];
  for (const rawLine of code.split("\n")) {
    const line = rawLine.trim();
    if (!line || /^(graph|flowchart|sequenceDiagram|classDiagram|erDiagram|subgraph|end|%%)/i.test(line)) continue;
    const m = line.match(/^([A-Za-z0-9_.-]+(?:\[[^\]]+\]|\([^)]+\))?)\s*(?:--+>|==+>|-\.-+>|->|->>)\s*(?:\|([^|]+)\|)?\s*([A-Za-z0-9_.-]+(?:\[[^\]]+\]|\([^)]+\))?)(?:\s*:\s*(.+))?$/);
    if (m) {
      const clean = (s: string) => s.replace(/^[\w.-]+\[([^\]]+)\]$/, "$1").replace(/^[\w.-]+\(([^)]+)\)$/, "$1").replace(/^"|"$/g, "");
      edges.push({
        from: clean(m[1]),
        label: (m[2] ?? m[4])?.trim(),
        to: clean(m[3]),
      });
    }
  }
  return edges;
}

function formatJsonSafe(raw: string): string {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

const KEYWORDS = new Set([
  "public", "private", "protected", "internal", "static", "readonly", "async", "await", "return",
  "class", "interface", "record", "struct", "enum", "namespace", "using", "var", "const", "let",
  "function", "export", "import", "from", "type", "if", "else", "for", "while", "switch", "case",
  "try", "catch", "finally", "throw", "new", "null", "true", "false", "void", "string", "int",
  "bool", "Task", "def", "self", "None", "True", "False", "SELECT", "FROM", "WHERE", "JOIN",
  "LEFT", "RIGHT", "INNER", "ON", "GROUP", "BY", "ORDER", "INSERT", "INTO", "VALUES", "UPDATE",
  "SET", "DELETE", "CREATE", "TABLE", "INDEX", "BEGIN", "COMMIT", "ROLLBACK", "AS", "AND", "OR",
  "NOT", "IN", "NULL", "LIMIT", "OFFSET", "TOP", "select", "from", "where", "join", "order",
  "server", "listen", "location", "proxy_pass", "proxy_set_header",
]);

/** Pure-JSX safe syntax highlighter (strings, comments, numbers, keywords) — zero HTML injection. */
function highlightCode(code: string, lang: string): ReactNode {
  if (!lang || lang === "text" || lang === "txt") return code;
  const tokenRe = /(\/\/[^\n]*|#[^\n]*|--[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g;
  const out: ReactNode[] = [];
  let last = 0;
  let idx = 0;
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(code))) {
    if (m.index > last) out.push(code.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith("//") || tok.startsWith("/*") || (tok.startsWith("--") && lang.includes("sql")) || (tok.startsWith("#") && (lang === "py" || lang === "python" || lang === "yaml" || lang === "yml" || lang === "bash" || lang === "sh" || lang === "nginx"))) {
      out.push(<span key={idx++} className="text-muted-foreground italic">{tok}</span>);
    } else if (tok.startsWith('"') || tok.startsWith("'")) {
      out.push(<span key={idx++} className="text-emerald-500">{tok}</span>);
    } else if (/^\d/.test(tok)) {
      out.push(<span key={idx++} className="text-amber-500">{tok}</span>);
    } else if (KEYWORDS.has(tok)) {
      out.push(<span key={idx++} className="font-medium text-sky-400">{tok}</span>);
    } else {
      out.push(tok);
    }
    last = tokenRe.lastIndex;
  }
  if (last < code.length) out.push(code.slice(last));
  return out;
}

function inline(text: string): ReactNode {
  return parseInline(text).map((t, i) => {
    switch (t.type) {
      case "bold":
        return <strong key={i} className="font-semibold">{t.value}</strong>;
      case "italic":
        return <em key={i}>{t.value}</em>;
      case "code":
        return <code key={i} className="mono rounded bg-secondary px-1 py-0.5 text-[0.85em]">{t.value}</code>;
      case "link":
        return (
          <a key={i} href={t.href} target="_blank" rel="noreferrer" className="text-primary underline underline-offset-2">
            {t.value}
          </a>
        );
      default:
        return <Fragment key={i}>{t.value}</Fragment>;
    }
  });
}
