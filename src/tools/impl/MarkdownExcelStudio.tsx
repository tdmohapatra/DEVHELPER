import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bold,
  Code,
  Download,
  FileSpreadsheet,
  FileText,
  Heading1,
  Heading2,
  Italic,
  Link as LinkIcon,
  List,
  Plus,
  Search,
  Table2,
  Trash2,
  Upload,
} from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { CopyButton } from "@/components/CopyButton";
import MonacoEditor from "@/components/MonacoEditor";
import { ResizableSplitPane } from "@/components/ui/resizable-split";
import { usePlatformStore } from "@/stores/usePlatformStore";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

const SAMPLE_MD = `# Project Release Notes

Welcome to **Markdown & Excel Studio**. Edit on the left and preview live on the right.

## Key Features
- Live split-screen Markdown editor & reader
- Interactive spreadsheet cell modifier
- Export to \`.md\`, \`.html\`, \`.csv\`, \`.tsv\`, or Excel \`.xls\`

| Module | Status | Owner |
| --- | --- | --- |
| API Gateway | Ready | Core |
| Auth Service | In Review | Security |

\`\`\`ts
export function greet(name: string) {
  return \`Hello, \${name}!\`;
}
\`\`\`
`;

const SAMPLE_GRID: string[][] = [
  ["ID", "Name", "Role", "Status"],
  ["1", "Alice", "Backend Engineer", "Active"],
  ["2", "Bob", "Data Scientist", "Active"],
  ["3", "Charlie", "DevOps", "Pending"],
];

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderInlineMd(text: string): string {
  let out = escapeHtml(text);
  out = out.replace(/`([^`]+)`/g, '<code class="rounded bg-muted px-1 py-0.5 font-mono text-xs">$1</code>');
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/\*([^*]+)\*/g, "<em>$1</em>");
  out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer" class="text-primary underline">$1</a>');
  return out;
}

function markdownToHtml(md: string): string {
  const lines = md.replace(/\r\n/g, "\n").split("\n");
  const html: string[] = [];
  let inCode = false;
  let codeBuf: string[] = [];
  let inList = false;
  let tableRows: string[][] = [];

  const flushList = () => {
    if (inList) {
      html.push("</ul>");
      inList = false;
    }
  };
  const flushTable = () => {
    if (tableRows.length === 0) return;
    const [head, ...body] = tableRows;
    html.push('<div class="overflow-x-auto my-3"><table class="w-full border-collapse border border-border text-xs">');
    html.push(`<thead><tr class="bg-muted/60">${head.map((c) => `<th class="border border-border px-2.5 py-1.5 text-left font-semibold">${renderInlineMd(c)}</th>`).join("")}</tr></thead>`);
    html.push(`<tbody>${body.map((r) => `<tr>${r.map((c) => `<td class="border border-border px-2.5 py-1.5">${renderInlineMd(c)}</td>`).join("")}</tr>`).join("")}</tbody>`);
    html.push("</table></div>");
    tableRows = [];
  };

  for (const line of lines) {
    if (line.trim().startsWith("```")) {
      flushList();
      flushTable();
      if (inCode) {
        html.push(`<pre class="my-3 overflow-x-auto rounded-lg border border-border bg-muted/50 p-3 font-mono text-xs">${escapeHtml(codeBuf.join("\n"))}</pre>`);
        codeBuf = [];
        inCode = false;
      } else {
        inCode = true;
      }
      continue;
    }
    if (inCode) {
      codeBuf.push(line);
      continue;
    }

    if (line.trim().startsWith("|") && line.trim().endsWith("|")) {
      flushList();
      const cells = line.trim().slice(1, -1).split("|").map((c) => c.trim());
      if (cells.every((c) => /^:?-{2,}:?$/.test(c))) continue;
      tableRows.push(cells);
      continue;
    }
    flushTable();

    if (/^#{1,6}\s+/.test(line)) {
      flushList();
      const level = line.match(/^(#+)/)?.[1].length ?? 1;
      const text = line.replace(/^#+\s+/, "");
      const cls = level === 1 ? "text-2xl font-bold mt-4 mb-2" : level === 2 ? "text-xl font-semibold mt-4 mb-2" : "text-base font-semibold mt-3 mb-1";
      html.push(`<h${level} class="${cls}">${renderInlineMd(text)}</h${level}>`);
    } else if (/^[-*]\s+/.test(line.trim())) {
      if (!inList) {
        html.push('<ul class="list-disc pl-6 my-2 space-y-1">');
        inList = true;
      }
      html.push(`<li>${renderInlineMd(line.trim().replace(/^[-*]\s+/, ""))}</li>`);
    } else if (line.trim().startsWith("> ")) {
      flushList();
      html.push(`<blockquote class="border-l-4 border-primary/50 bg-muted/30 px-3 py-1.5 my-2 italic text-muted-foreground">${renderInlineMd(line.trim().slice(2))}</blockquote>`);
    } else if (/^---+$/.test(line.trim())) {
      flushList();
      html.push('<hr class="my-4 border-border" />');
    } else if (line.trim() === "") {
      flushList();
    } else {
      flushList();
      html.push(`<p class="my-1.5 leading-relaxed">${renderInlineMd(line)}</p>`);
    }
  }
  flushList();
  flushTable();
  return html.join("\n");
}

function parseCsvText(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  const delim = text.includes("\t") && !text.includes(",") ? "\t" : ",";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delim) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.length > 0 ? rows : [["Column 1"]];
}

function gridToCsv(grid: string[][], sep = ","): string {
  return grid
    .map((r) =>
      r
        .map((c) => (c.includes(sep) || c.includes('"') || c.includes("\n") ? `"${c.replace(/"/g, '""')}"` : c))
        .join(sep)
    )
    .join("\n");
}

function gridToExcelXml(grid: string[][]): string {
  const rowsXml = grid
    .map(
      (r) =>
        `<Row>${r.map((c) => `<Cell><Data ss:Type="String">${escapeHtml(c)}</Data></Cell>`).join("")}</Row>`
    )
    .join("");
  return `<?xml version="1.0"?>\n<?mso-application progid="Excel.Sheet"?>\n<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Sheet1"><Table>${rowsXml}</Table></Worksheet></Workbook>`;
}

export function MarkdownExcelStudio() {
  const [tab, setTab] = useState<"markdown" | "excel">("markdown");
  const [mdText, setMdText] = useState(SAMPLE_MD);
  const [mdFileName, setMdFileName] = useState("notes.md");

  const [grid, setGrid] = useState<string[][]>(SAMPLE_GRID);
  const [sheetFileName, setSheetFileName] = useState("data.csv");
  const [sheetSearch, setSheetSearch] = useState("");
  const [colWidth, setColWidth] = useState(140);
  const [fontSize, setFontSize] = useState(12);
  const [zoomPct, setZoomPct] = useState(100);
  const [sortCol, setSortCol] = useState(0);
  const [sortAsc, setSortAsc] = useState(true);
  const [findText, setFindText] = useState("");
  const [replaceText, setReplaceText] = useState("");

  const mdFileRef = useRef<HTMLInputElement>(null);
  const sheetFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const hd = usePlatformStore.getState().handoffData as
      | { kind?: string; headers?: string[]; rows?: string[][] }
      | null;
    if (hd?.kind === "tabular-grid" && Array.isArray(hd.headers) && Array.isArray(hd.rows)) {
      setGrid([hd.headers, ...hd.rows]);
      setSheetFileName("sql_result.csv");
      setTab("excel");
      usePlatformStore.getState().setHandoffData(null);
      toast.success(`Loaded ${hd.rows.length} SQL rows into Excel Studio`);
    }
  }, []);

  const renderedHtml = useMemo(() => markdownToHtml(mdText), [mdText]);

  const downloadFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
  };

  const insertMdSnippet = (snippet: string) => {
    setMdText((prev) => `${prev}\n${snippet}`);
  };

  const updateCell = (rIdx: number, cIdx: number, val: string) => {
    setGrid((prev) => prev.map((row, ri) => (ri === rIdx ? row.map((c, ci) => (ci === cIdx ? val : c)) : row)));
  };

  const addRow = () => {
    const cols = grid[0]?.length || 1;
    setGrid((prev) => [...prev, Array.from({ length: cols }, () => "")]);
  };

  const addCol = () => {
    setGrid((prev) => prev.map((row, ri) => [...row, ri === 0 ? `Col ${row.length + 1}` : ""]));
  };

  const deleteRow = (rIdx: number) => {
    if (grid.length <= 1) return;
    setGrid((prev) => prev.filter((_, i) => i !== rIdx));
  };

  const deleteCol = (cIdx: number) => {
    if ((grid[0]?.length ?? 0) <= 1) return;
    setGrid((prev) => prev.map((r) => r.filter((_, i) => i !== cIdx)));
  };

  const sortByColumn = (cIdx: number) => {
    if (grid.length <= 2) return;
    const nextAsc = sortCol === cIdx ? !sortAsc : true;
    setSortCol(cIdx);
    setSortAsc(nextAsc);
    const [head, ...body] = grid;
    const sorted = [...body].sort((a, b) => {
      const va = a[cIdx] ?? "";
      const vb = b[cIdx] ?? "";
      const na = Number(va);
      const nb = Number(vb);
      if (va !== "" && vb !== "" && !Number.isNaN(na) && !Number.isNaN(nb)) {
        return nextAsc ? na - nb : nb - na;
      }
      return nextAsc ? va.localeCompare(vb) : vb.localeCompare(va);
    });
    setGrid([head, ...sorted]);
  };

  const deduplicateRows = () => {
    if (grid.length <= 2) return;
    const [head, ...body] = grid;
    const seen = new Set<string>();
    const unique = body.filter((r) => {
      const key = JSON.stringify(r);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    setGrid([head, ...unique]);
    toast.success(`Removed ${body.length - unique.length} duplicate row(s)`);
  };

  const trimAllCells = () => {
    setGrid((prev) => prev.map((r) => r.map((c) => c.trim())));
    toast.success("Trimmed whitespace from all cells");
  };

  const transposeGrid = () => {
    if (grid.length === 0) return;
    const cols = Math.max(...grid.map((r) => r.length));
    const next = Array.from({ length: cols }, (_, c) => grid.map((r) => r[c] ?? ""));
    setGrid(next);
    toast.success("Transposed rows and columns");
  };

  const clearEmptyRows = () => {
    if (grid.length <= 1) return;
    const [head, ...body] = grid;
    const kept = body.filter((r) => r.some((c) => c.trim() !== ""));
    setGrid([head, ...kept]);
    toast.success(`Removed ${body.length - kept.length} empty row(s)`);
  };

  const replaceAllCells = () => {
    if (!findText) return;
    let count = 0;
    setGrid((prev) =>
      prev.map((r) =>
        r.map((c) => {
          if (c.includes(findText)) {
            count++;
            return c.split(findText).join(replaceText);
          }
          return c;
        })
      )
    );
    toast.success(`Replaced in ${count} cell(s)`);
  };

  const columnStats = useMemo(() => {
    if (grid.length <= 1) return null;
    const body = grid.slice(1);
    const nums = body.map((r) => Number(r[sortCol])).filter((n) => !Number.isNaN(n) && Number.isFinite(n));
    const nonEmpty = body.filter((r) => (r[sortCol] ?? "").trim() !== "").length;
    if (nums.length === 0) return { label: grid[0]?.[sortCol] ?? `Col ${sortCol + 1}`, nonEmpty, numeric: false as const };
    const sum = nums.reduce((a, b) => a + b, 0);
    return {
      label: grid[0]?.[sortCol] ?? `Col ${sortCol + 1}`,
      nonEmpty,
      numeric: true as const,
      sum: Number(sum.toFixed(2)),
      avg: Number((sum / nums.length).toFixed(2)),
      min: Math.min(...nums),
      max: Math.max(...nums),
    };
  }, [grid, sortCol]);

  const sendGridToMarkdown = () => {
    if (grid.length === 0) return;
    const [head, ...body] = grid;
    const mdTable = [
      `| ${head.join(" | ")} |`,
      `| ${head.map(() => "---").join(" | ")} |`,
      ...body.map((r) => `| ${r.join(" | ")} |`),
    ].join("\n");
    setMdText((prev) => `${prev}\n\n${mdTable}\n`);
    setTab("markdown");
    toast.success("Inserted spreadsheet table into Markdown editor");
  };

  const filteredRows = useMemo(() => {
    const q = sheetSearch.trim().toLowerCase();
    if (!q) return grid.map((r, i) => ({ r, i }));
    return grid
      .map((r, i) => ({ r, i }))
      .filter(({ r, i }) => i === 0 || r.some((c) => c.toLowerCase().includes(q)));
  }, [grid, sheetSearch]);

  return (
    <ToolShell
      toolId="markdown-excel"
      title="Markdown & Excel Studio"
      description="Read, edit, and export Markdown (.md) documents and CSV/Excel spreadsheets with live preview and cell editing"
      fullBleed
      actions={
        <div className="flex items-center gap-1.5">
          <div className="flex items-center rounded-lg border border-border bg-muted/40 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setTab("markdown")}
              className={cn(
                "flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors",
                tab === "markdown" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
              )}
            >
              <FileText className="size-3.5" /> Markdown (.md)
            </button>
            <button
              type="button"
              onClick={() => setTab("excel")}
              className={cn(
                "flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors",
                tab === "excel" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
              )}
            >
              <FileSpreadsheet className="size-3.5" /> Excel / CSV
            </button>
          </div>
        </div>
      }
    >
      {tab === "markdown" ? (
        <div className="flex h-full min-h-0 flex-col">
          <div className="flex flex-wrap items-center gap-1.5 border-b border-border bg-card/50 px-3 py-2 text-xs">
            <input
              ref={mdFileRef}
              type="file"
              accept=".md,.markdown,.txt"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setMdFileName(file.name);
                file.text().then((txt) => setMdText(txt));
              }}
            />
            <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => mdFileRef.current?.click()}>
              <Upload className="size-3.5" /> Open .md
            </Button>
            <Badge variant="outline" className="font-mono text-[10px]">{mdFileName}</Badge>
            <div className="mx-1 h-4 w-px bg-border" />
            <Button size="icon" variant="ghost" className="h-7 w-7" title="Heading 1" onClick={() => insertMdSnippet("# Heading 1")}>
              <Heading1 className="size-3.5" />
            </Button>
            <Button size="icon" variant="ghost" className="h-7 w-7" title="Heading 2" onClick={() => insertMdSnippet("## Heading 2")}>
              <Heading2 className="size-3.5" />
            </Button>
            <Button size="icon" variant="ghost" className="h-7 w-7" title="Bold" onClick={() => insertMdSnippet("**bold text**")}>
              <Bold className="size-3.5" />
            </Button>
            <Button size="icon" variant="ghost" className="h-7 w-7" title="Italic" onClick={() => insertMdSnippet("*italic text*")}>
              <Italic className="size-3.5" />
            </Button>
            <Button size="icon" variant="ghost" className="h-7 w-7" title="Code Block" onClick={() => insertMdSnippet("```\ncode\n```")}>
              <Code className="size-3.5" />
            </Button>
            <Button size="icon" variant="ghost" className="h-7 w-7" title="List" onClick={() => insertMdSnippet("- List item")}>
              <List className="size-3.5" />
            </Button>
            <Button size="icon" variant="ghost" className="h-7 w-7" title="Link" onClick={() => insertMdSnippet("[Link](https://example.com)")}>
              <LinkIcon className="size-3.5" />
            </Button>
            <Button size="icon" variant="ghost" className="h-7 w-7" title="Table" onClick={() => insertMdSnippet("| Col 1 | Col 2 |\n| --- | --- |\n| Val 1 | Val 2 |")}>
              <Table2 className="size-3.5" />
            </Button>
            <div className="ml-auto flex items-center gap-1.5">
              <CopyButton value={mdText} label="Copy MD" size="sm" variant="ghost" />
              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => downloadFile(mdText, mdFileName, "text/markdown;charset=utf-8")}>
                <Download className="size-3.5" /> Save .md
              </Button>
              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => downloadFile(renderedHtml, mdFileName.replace(/\.md$/i, ".html"), "text/html;charset=utf-8")}>
                Export .html
              </Button>
            </div>
          </div>

          <div className="min-h-0 flex-1">
            <ResizableSplitPane
              initialLeftPct={50}
              minPct={25}
              maxPct={75}
              left={<MonacoEditor value={mdText} onChange={(v) => setMdText(v)} language="markdown" className="h-full" />}
              right={
                <div
                  className="h-full overflow-auto p-6 text-sm"
                  dangerouslySetInnerHTML={{ __html: renderedHtml }}
                />
              }
            />
          </div>
        </div>
      ) : (
        <div className="flex h-full min-h-0 flex-col">
          <div className="flex flex-wrap items-center gap-1.5 border-b border-border bg-card/50 px-3 py-2 text-xs">
            <input
              ref={sheetFileRef}
              type="file"
              accept=".csv,.tsv,.txt"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setSheetFileName(file.name);
                file.text().then((txt) => setGrid(parseCsvText(txt)));
              }}
            />
            <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => sheetFileRef.current?.click()}>
              <Upload className="size-3.5" /> Open CSV/TSV
            </Button>
            <Badge variant="outline" className="font-mono text-[10px]">
              {sheetFileName} · {grid.length} rows × {grid[0]?.length ?? 0} cols
            </Badge>
            <Button size="sm" variant="outline" className="h-7 text-xs" onClick={addRow}>
              <Plus className="size-3" /> Row
            </Button>
            <Button size="sm" variant="outline" className="h-7 text-xs" onClick={addCol}>
              <Plus className="size-3" /> Col
            </Button>
            <div className="relative w-44">
              <Search className="pointer-events-none absolute left-2 top-2 size-3 text-muted-foreground" />
              <Input
                value={sheetSearch}
                onChange={(e) => setSheetSearch(e.target.value)}
                placeholder="Filter rows..."
                className="h-7 pl-7 text-xs"
              />
            </div>
            <div className="ml-auto flex flex-wrap items-center gap-1.5">
              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={deduplicateRows}>
                Dedupe
              </Button>
              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={trimAllCells}>
                Trim
              </Button>
              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={transposeGrid}>
                Transpose
              </Button>
              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={clearEmptyRows}>
                Drop Empty
              </Button>
              <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={sendGridToMarkdown}>
                To Markdown
              </Button>
              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => downloadFile(gridToCsv(grid, ","), sheetFileName.replace(/\.[^.]+$/, ".csv"), "text/csv;charset=utf-8")}>
                <Download className="size-3" /> CSV
              </Button>
              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => downloadFile(gridToCsv(grid, "\t"), sheetFileName.replace(/\.[^.]+$/, ".tsv"), "text/tab-separated-values;charset=utf-8")}>
                TSV
              </Button>
              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => downloadFile(gridToExcelXml(grid), sheetFileName.replace(/\.[^.]+$/, ".xls"), "application/vnd.ms-excel")}>
                Excel (.xls)
              </Button>
            </div>
          </div>

          {/* Sliders, Zoom +/-, Find/Replace & Column Stats Bar */}
          <div className="flex flex-wrap items-center gap-3 border-b border-border/70 bg-muted/20 px-3 py-1.5 text-[11px]">
            <div className="flex items-center gap-1 rounded border border-border/70 bg-background/60 px-1.5 py-0.5">
              <span className="text-muted-foreground mr-1">Zoom</span>
              <button
                type="button"
                onClick={() => setZoomPct((z) => Math.max(70, z - 10))}
                className="px-1.5 font-bold hover:text-primary"
                title="Zoom Out (-)"
              >
                -
              </button>
              <span className="w-9 text-center font-mono">{zoomPct}%</span>
              <button
                type="button"
                onClick={() => setZoomPct((z) => Math.min(150, z + 10))}
                className="px-1.5 font-bold hover:text-primary"
                title="Zoom In (+)"
              >
                +
              </button>
            </div>
            <label className="flex items-center gap-2">
              <span className="text-muted-foreground">Col Width ({colWidth}px)</span>
              <input
                type="range"
                min={80}
                max={260}
                step={10}
                value={colWidth}
                onChange={(e) => setColWidth(Number(e.target.value))}
                className="h-1.5 w-24 accent-primary"
              />
            </label>
            <label className="flex items-center gap-2">
              <span className="text-muted-foreground">Font ({fontSize}px)</span>
              <input
                type="range"
                min={10}
                max={16}
                step={1}
                value={fontSize}
                onChange={(e) => setFontSize(Number(e.target.value))}
                className="h-1.5 w-20 accent-primary"
              />
            </label>
            <div className="flex items-center gap-1">
              <Input
                value={findText}
                onChange={(e) => setFindText(e.target.value)}
                placeholder="Find..."
                className="h-6 w-24 text-[11px]"
              />
              <Input
                value={replaceText}
                onChange={(e) => setReplaceText(e.target.value)}
                placeholder="Replace..."
                className="h-6 w-24 text-[11px]"
              />
              <Button size="sm" variant="outline" className="h-6 px-2 text-[10px]" onClick={replaceAllCells} disabled={!findText}>
                Replace All
              </Button>
            </div>
            {columnStats && (
              <div className="ml-auto flex flex-wrap items-center gap-2 font-mono text-[10px] text-muted-foreground">
                <Badge variant="outline" className="text-[10px]">{columnStats.label}</Badge>
                <span>Non-empty: {columnStats.nonEmpty}</span>
                {columnStats.numeric && (
                  <>
                    <span>Sum: {columnStats.sum}</span>
                    <span>Avg: {columnStats.avg}</span>
                    <span>Min: {columnStats.min}</span>
                    <span>Max: {columnStats.max}</span>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="min-h-0 flex-1 overflow-auto p-3">
            <table
              className="border-collapse border border-border"
              style={{ fontSize: `${Math.round((fontSize * zoomPct) / 100)}px` }}
            >
              <tbody>
                {filteredRows.map(({ r, i: rIdx }) => (
                  <tr key={rIdx} className={rIdx === 0 ? "bg-muted/60 font-semibold" : "hover:bg-muted/20"}>
                    <td className="w-10 border border-border bg-muted/30 px-2 py-1 text-center font-mono text-[10px] text-muted-foreground">
                      {rIdx === 0 ? "#" : rIdx}
                    </td>
                    {r.map((cell, cIdx) => (
                      <td key={cIdx} className="border border-border p-0" style={{ minWidth: `${colWidth}px`, width: `${colWidth}px` }}>
                        <div className="flex items-center">
                          <input
                            value={cell}
                            onChange={(e) => updateCell(rIdx, cIdx, e.target.value)}
                            onFocus={() => setSortCol(cIdx)}
                            className={cn(
                              "w-full bg-transparent px-2 py-1.5 outline-none focus:bg-primary/10",
                              rIdx === 0 && "font-semibold"
                            )}
                          />
                          {rIdx === 0 && (
                            <div className="flex shrink-0 items-center pr-1">
                              <button
                                type="button"
                                onClick={() => sortByColumn(cIdx)}
                                className="px-1 text-[10px] text-muted-foreground hover:text-primary"
                                title="Sort column"
                              >
                                {sortCol === cIdx ? (sortAsc ? "▲" : "▼") : "⇅"}
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteCol(cIdx)}
                                className="px-1 text-[10px] text-muted-foreground hover:text-destructive"
                                title="Delete column"
                              >
                                ×
                              </button>
                            </div>
                          )}
                        </div>
                      </td>
                    ))}
                    <td className="w-8 border border-border text-center">
                      {rIdx > 0 && (
                        <button
                          type="button"
                          onClick={() => deleteRow(rIdx)}
                          className="p-1 text-muted-foreground hover:text-destructive"
                          title="Delete row"
                        >
                          <Trash2 className="size-3" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </ToolShell>
  );
}
