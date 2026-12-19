import { useMemo, useState } from "react";
import {
  FileSpreadsheet,
  FileText,
  Upload,
  Sparkles,
  Download,
  ArrowUpDown,
} from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { CopyButton } from "@/components/CopyButton";
import { toast } from "@/components/ui/toast";
import { usePlatformStore } from "@/stores/usePlatformStore";
import {
  inspectPdfBytes,
  jsonArrayToCsv,
  parseDelimited,
  tabularToJson,
  tabularToSqlInserts,
  type PdfInspectionResult,
} from "@/tools/lib/tabularPdf";

const SAMPLE_CSV = `id,service,status,latency_ms,owner
1,orders-api,200,42,alice
2,payments-api,502,812,bob
3,auth-service,200,18,carol
4,inventory-api,200,64,alice`;

export function TabularPdfStudio() {
  const { setContextualAiOpen, setAiDrawerPromptDraft, setToolSnapshot } = usePlatformStore();

  const [tab, setTab] = useState<"csv" | "pdf">("csv");
  const [rawCsv, setRawCsv] = useState(SAMPLE_CSV);
  const [filter, setFilter] = useState("");
  const [sortCol, setSortCol] = useState<number | null>(null);
  const [sortAsc, setSortAsc] = useState(true);
  const [tableName, setTableName] = useState("imported_rows");
  const [exportMode, setExportMode] = useState<"json" | "sql" | "csv-from-json">("json");
  const [exportOut, setExportOut] = useState("");
  const [pdfResult, setPdfResult] = useState<PdfInspectionResult | null>(null);

  const parsed = useMemo(() => parseDelimited(rawCsv), [rawCsv]);

  const displayedRows = useMemo(() => {
    const q = filter.trim().toLowerCase();
    let list = parsed.rows;
    if (q) {
      list = list.filter((r) => r.some((c) => c.toLowerCase().includes(q)));
    }
    if (sortCol !== null) {
      list = [...list].sort((a, b) => {
        const av = a[sortCol] ?? "";
        const bv = b[sortCol] ?? "";
        const an = Number(av);
        const bn = Number(bv);
        const cmp = !Number.isNaN(an) && !Number.isNaN(bn) ? an - bn : av.localeCompare(bv);
        return sortAsc ? cmp : -cmp;
      });
    }
    return list;
  }, [parsed.rows, filter, sortCol, sortAsc]);

  const runConvert = () => {
    try {
      if (exportMode === "json") {
        const out = JSON.stringify(tabularToJson(parsed), null, 2);
        setExportOut(out);
      } else if (exportMode === "sql") {
        setExportOut(tabularToSqlInserts(parsed, tableName.trim() || "imported_rows"));
      } else {
        setRawCsv(jsonArrayToCsv(rawCsv));
        toast.success("Converted JSON array into CSV table");
      }
      setToolSnapshot("tabular-pdf", {
        summary: `${parsed.rows.length} rows x ${parsed.headers.length} columns`,
        payload: rawCsv.slice(0, 3000),
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const uploadCsv = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    f.text().then((txt) => {
      setRawCsv(txt);
      toast.success(`Loaded ${f.name}`);
    });
  };

  const uploadPdf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const buf = await f.arrayBuffer();
    const res = inspectPdfBytes(new Uint8Array(buf));
    setPdfResult(res);
    setToolSnapshot("tabular-pdf", {
      summary: `PDF (${res.headerVersion}, ~${res.estimatedPages} pages, ${res.sizeBytes} bytes)`,
      payload: res.extractedText.slice(0, 3500),
    });
    toast.success(`Inspected ${f.name}`);
  };

  const downloadCsv = () => {
    const blob = new Blob([rawCsv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "table-export.csv";
    a.click();
  };

  return (
    <ToolShell
      toolId="tabular-pdf"
      title="CSV / Spreadsheet & PDF Studio"
      description="Inspect & filter CSV/TSV tables, convert CSV ↔ JSON ↔ SQL INSERT statements, and inspect local PDF metadata & text."
      fullBleed
      actions={
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant={tab === "csv" ? "default" : "outline"} onClick={() => setTab("csv")}>
            <FileSpreadsheet className="size-3.5" /> CSV / Tabular Grid
          </Button>
          <Button size="sm" variant={tab === "pdf" ? "default" : "outline"} onClick={() => setTab("pdf")}>
            <FileText className="size-3.5" /> PDF Inspector
          </Button>
        </div>
      }
    >
      {tab === "csv" ? (
        <div className="flex h-full min-h-0 flex-col">
          <div className="flex flex-wrap items-center gap-2 border-b border-border bg-card/40 p-2.5 text-xs">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1.5 hover:bg-secondary">
              <Upload className="size-3.5" /> Load CSV/TSV
              <input type="file" accept=".csv,.tsv,.txt,.json" className="hidden" onChange={uploadCsv} />
            </label>
            <Button size="sm" variant="outline" onClick={downloadCsv}>
              <Download className="size-3.5" /> Download CSV
            </Button>
            <Badge variant="outline">
              {parsed.rows.length} rows · {parsed.headers.length} cols
            </Badge>
            <Input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter rows…"
              className="h-8 w-48 text-xs"
            />
            <div className="ml-auto flex flex-wrap items-center gap-1.5">
              <select
                value={exportMode}
                onChange={(e) => setExportMode(e.target.value as typeof exportMode)}
                className="h-8 rounded-md border border-border bg-background px-2 text-xs"
              >
                <option value="json">Export → JSON</option>
                <option value="sql">Export → SQL INSERT</option>
                <option value="csv-from-json">Convert JSON Array → CSV</option>
              </select>
              {exportMode === "sql" && (
                <Input
                  value={tableName}
                  onChange={(e) => setTableName(e.target.value)}
                  className="h-8 w-36 font-mono text-xs"
                  placeholder="Table name"
                />
              )}
              <Button size="sm" onClick={runConvert}>Convert</Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setAiDrawerPromptDraft(`Analyze this tabular dataset (${parsed.headers.join(", ")}) for anomalies, schema improvements, and summary insights:\n\n${rawCsv.slice(0, 5000)}`);
                  setContextualAiOpen(true);
                }}
              >
                <Sparkles className="size-3.5 text-fuchsia-400" /> AI Analyze
              </Button>
            </div>
          </div>

          <div className="grid min-h-0 flex-1 lg:grid-cols-[360px_1fr]">
            <div className="flex min-h-0 flex-col border-r border-border p-2.5 gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Raw CSV / TSV (or JSON Array input)
              </span>
              <Textarea
                value={rawCsv}
                onChange={(e) => setRawCsv(e.target.value)}
                className="min-h-0 flex-1 resize-none font-mono text-xs"
              />
              {exportOut && (
                <div className="flex h-44 flex-col gap-1 border-t border-border pt-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-emerald-400">Converted Output</span>
                    <CopyButton value={exportOut} size="sm" variant="ghost" />
                  </div>
                  <pre className="min-h-0 flex-1 overflow-auto rounded bg-zinc-950/80 p-2 font-mono text-[11px]">
                    {exportOut}
                  </pre>
                </div>
              )}
            </div>

            <div className="min-h-0 overflow-auto p-3">
              {parsed.headers.length === 0 ? (
                <div className="py-12 text-center text-xs text-muted-foreground">
                  Paste or load CSV/TSV data to view the interactive grid.
                </div>
              ) : (
                <div className="overflow-auto rounded-md border border-border">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-muted/70 text-[11px]">
                      <tr>
                        <th className="w-10 px-2 py-1.5 text-muted-foreground">#</th>
                        {parsed.headers.map((h, colIdx) => (
                          <th key={h + colIdx} className="px-2.5 py-1.5 font-mono">
                            <button
                              type="button"
                              onClick={() => {
                                if (sortCol === colIdx) setSortAsc((v) => !v);
                                else {
                                  setSortCol(colIdx);
                                  setSortAsc(true);
                                }
                              }}
                              className="inline-flex items-center gap-1 hover:text-primary"
                            >
                              {h} <ArrowUpDown className="size-3 opacity-60" />
                            </button>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50">
                      {displayedRows.slice(0, 500).map((r, rIdx) => (
                        <tr key={rIdx} className="hover:bg-secondary/40">
                          <td className="px-2 py-1 text-[10px] text-muted-foreground">{rIdx + 1}</td>
                          {r.map((cell, cIdx) => (
                            <td key={cIdx} className="max-w-[260px] truncate px-2.5 py-1 font-mono text-[11px]">
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex h-full min-h-0 flex-col p-4 gap-4 overflow-auto">
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card p-3">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-primary/50 bg-primary/10 px-3 py-1.5 text-xs font-medium hover:bg-primary/20">
              <Upload className="size-3.5" /> Select Local PDF File
              <input type="file" accept=".pdf,application/pdf" className="hidden" onChange={(e) => void uploadPdf(e)} />
            </label>
            <span className="text-xs text-muted-foreground">
              100% local in-memory parsing — PDFs never leave your machine.
            </span>
          </div>

          {pdfResult ? (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <Badge variant="outline">{pdfResult.headerVersion}</Badge>
                <Badge variant="secondary">~{pdfResult.estimatedPages} page(s)</Badge>
                <Badge variant="outline">{(pdfResult.sizeBytes / 1024).toFixed(1)} KB</Badge>
              </div>
              <p className="text-xs text-muted-foreground">{pdfResult.note}</p>

              {Object.keys(pdfResult.metadata).length > 0 && (
                <div className="rounded-lg border border-border bg-card p-3 space-y-1.5 text-xs">
                  <div className="font-semibold">PDF Document Metadata</div>
                  {Object.entries(pdfResult.metadata).map(([k, v]) => (
                    <div key={k} className="flex gap-2 font-mono text-[11px]">
                      <span className="w-28 text-muted-foreground">{k}:</span>
                      <span className="flex-1 break-all">{v}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold">Extracted Text Preview</span>
                  <div className="flex items-center gap-1.5">
                    {pdfResult.extractedText && <CopyButton value={pdfResult.extractedText} size="sm" variant="ghost" />}
                    {pdfResult.extractedText && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setAiDrawerPromptDraft(`Summarize and extract key action items from this PDF text:\n\n${pdfResult.extractedText.slice(0, 7000)}`);
                          setContextualAiOpen(true);
                        }}
                      >
                        <Sparkles className="size-3.5 text-fuchsia-400" /> AI Summarize
                      </Button>
                    )}
                  </div>
                </div>
                <pre className="max-h-[420px] overflow-auto rounded-lg border border-border bg-zinc-950/80 p-3 font-mono text-xs whitespace-pre-wrap">
                  {pdfResult.extractedText || "(No literal text streams decoded)"}
                </pre>
              </div>
            </div>
          ) : (
            <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-border py-16 text-xs text-muted-foreground">
              Select a PDF file above to inspect its PDF version, page count, metadata dictionary, and readable text.
            </div>
          )}
        </div>
      )}
    </ToolShell>
  );
}
