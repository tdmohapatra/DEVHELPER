import { useMemo, useState } from "react";
import { BarChart3, BookOpen, FileCode2, Upload, Sparkles } from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  DS_INTERVIEW_TOPICS,
  cleanDatasetCsv,
  computeCorrelationMatrix,
  parseNotebook,
  profileDataset,
  rankTextSimilarity,
  runPromptEval,
} from "@/tools/lib/dataScience";
import { CopyButton } from "@/components/CopyButton";

const SAMPLE_CSV = `model,dataset,accuracy,f1_score,latency_ms,deployed
XGBoost,churn_v2,0.912,0.884,12.4,true
LightGBM,churn_v2,0.918,0.891,8.1,true
RandomForest,churn_v2,0.895,0.861,24.7,false
LogReg,churn_v2,0.842,0.790,2.3,false
CatBoost,churn_v2,,0.887,14.2,true`;

const SAMPLE_IPYNB = JSON.stringify(
  {
    metadata: { kernelspec: { display_name: "Python 3 (ipykernel)" } },
    cells: [
      {
        cell_type: "markdown",
        source: ["# Quick EDA & Baseline Model\n", "Load dataset, check nulls, and fit a baseline classifier."],
      },
      {
        cell_type: "code",
        execution_count: 1,
        source: ["import pandas as pd\n", "df = pd.read_csv('churn.csv')\n", "df.isna().mean()"],
        outputs: [{ text: ["tenure    0.00\nmonthly   0.02\nchurn     0.00\ndtype: float64"] }],
      },
    ],
  },
  null,
  2,
);

export function DataScienceStudio() {
  const [tab, setTab] = useState<"profiler" | "cleaner" | "eval" | "vectors" | "env" | "onnx" | "notebook" | "interview">("profiler");
  const [datasetText, setDatasetText] = useState(SAMPLE_CSV);
  const [cleanOpts, setCleanOpts] = useState({ trimWhitespace: true, dropNullRows: false, deduplicate: true });
  const [promptTemplate, setPromptTemplate] = useState("Classify sentiment of: {{input}}");
  const [evalCases, setEvalCases] = useState("input,expected\nGreat product!,Great\nFast shipping,Fast");
  const [vectorQuery, setVectorQuery] = useState("gradient boosting tabular data");
  const [vectorCorpus, setVectorCorpus] = useState("XGBoost and LightGBM excel on tabular data\nTransformers use self-attention for NLP\nSQL window functions rank rows");
  const [notebookText, setNotebookText] = useState(SAMPLE_IPYNB);
  const [topicFilter, setTopicFilter] = useState("");
  const [revealed, setRevealed] = useState<Record<number, boolean>>({});

  const profile = useMemo(() => profileDataset(datasetText), [datasetText]);
  const cleaned = useMemo(() => cleanDatasetCsv(datasetText, cleanOpts), [datasetText, cleanOpts]);
  const corr = useMemo(() => computeCorrelationMatrix(datasetText), [datasetText]);
  const evalResults = useMemo(() => runPromptEval(promptTemplate, evalCases), [promptTemplate, evalCases]);
  const vectorMatches = useMemo(
    () => rankTextSimilarity(vectorQuery, vectorCorpus.split(/\r?\n/).filter((l) => l.trim().length > 0)),
    [vectorQuery, vectorCorpus],
  );
  const notebook = useMemo(() => parseNotebook(notebookText), [notebookText]);

  const filteredTopics = useMemo(() => {
    const q = topicFilter.trim().toLowerCase();
    if (!q) return DS_INTERVIEW_TOPICS;
    return DS_INTERVIEW_TOPICS.filter(
      (t) =>
        t.category.toLowerCase().includes(q) ||
        t.question.toLowerCase().includes(q) ||
        t.answer.toLowerCase().includes(q),
    );
  }, [topicFilter]);

  const handleFileUpload = (target: "dataset" | "notebook", file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result ?? "");
      if (target === "dataset") setDatasetText(content);
      else setNotebookText(content);
    };
    reader.readAsText(file);
  };

  return (
    <ToolShell
      toolId="data-science-studio"
      title="Data Science & ML Studio"
      description="Profile CSV/JSONL datasets, inspect .ipynb notebooks, and practice DS/ML interview topics"
      actions={
        <div className="flex items-center gap-1">
          <Button size="sm" variant={tab === "profiler" ? "secondary" : "ghost"} onClick={() => setTab("profiler")}>
            <BarChart3 className="size-3.5" /> Dataset Profiler
          </Button>
          <Button size="sm" variant={tab === "cleaner" ? "secondary" : "ghost"} onClick={() => setTab("cleaner")}>
            <Sparkles className="size-3.5" /> Cleaner &amp; Chart
          </Button>
          <Button size="sm" variant={tab === "eval" ? "secondary" : "ghost"} onClick={() => setTab("eval")}>
            Prompt Eval
          </Button>
          <Button size="sm" variant={tab === "vectors" ? "secondary" : "ghost"} onClick={() => setTab("vectors")}>
            Vectors
          </Button>
          <Button size="sm" variant={tab === "env" ? "secondary" : "ghost"} onClick={() => setTab("env")}>
            Env &amp; GPU
          </Button>
          <Button size="sm" variant={tab === "onnx" ? "secondary" : "ghost"} onClick={() => setTab("onnx")}>
            ONNX
          </Button>
          <Button size="sm" variant={tab === "notebook" ? "secondary" : "ghost"} onClick={() => setTab("notebook")}>
            <FileCode2 className="size-3.5" /> .ipynb Viewer
          </Button>
          <Button size="sm" variant={tab === "interview" ? "secondary" : "ghost"} onClick={() => setTab("interview")}>
            <BookOpen className="size-3.5" /> Interview Prep
          </Button>
        </div>
      }
    >
      {tab === "profiler" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Badge variant="outline">{profile.rowCount} rows</Badge>
              <Badge variant="outline">{profile.columnCount} columns</Badge>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-secondary/50 px-2.5 py-1 text-xs hover:bg-secondary">
              <Upload className="size-3.5" /> Load CSV / JSONL
              <input
                type="file"
                accept=".csv,.jsonl,.json,.txt"
                className="hidden"
                onChange={(e) => handleFileUpload("dataset", e.target.files?.[0])}
              />
            </label>
          </div>

          <Textarea
            value={datasetText}
            onChange={(e) => setDatasetText(e.target.value)}
            rows={6}
            placeholder="Paste CSV, JSON array, or JSONL data…"
            className="font-mono text-xs"
          />

          {profile.columns.length > 0 && (
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-secondary/40 text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2">Column</th>
                    <th className="px-3 py-2">Type</th>
                    <th className="px-3 py-2">Nulls</th>
                    <th className="px-3 py-2">Unique</th>
                    <th className="px-3 py-2">Min / Max</th>
                    <th className="px-3 py-2">Mean ± Std</th>
                    <th className="px-3 py-2">Top Values</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {profile.columns.map((c) => (
                    <tr key={c.name} className="hover:bg-secondary/20">
                      <td className="px-3 py-2 font-mono font-semibold">{c.name}</td>
                      <td className="px-3 py-2"><Badge variant="secondary">{c.inferredType}</Badge></td>
                      <td className="px-3 py-2 font-mono">
                        {c.nullCount} ({c.nullPct}%)
                      </td>
                      <td className="px-3 py-2 font-mono">{c.uniqueCount}</td>
                      <td className="px-3 py-2 font-mono">
                        {c.min !== undefined ? `${c.min} .. ${c.max}` : "—"}
                      </td>
                      <td className="px-3 py-2 font-mono">
                        {c.mean !== undefined ? `${c.mean} ± ${c.stdDev}` : "—"}
                      </td>
                      <td className="px-3 py-2 text-muted-foreground">
                        {c.topValues.map((tv) => `${tv.value} (${tv.count})`).join(", ") || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === "cleaner" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            {(
              [
                ["trimWhitespace", "Trim whitespace"],
                ["dropNullRows", "Drop rows with nulls"],
                ["deduplicate", "Deduplicate rows"],
              ] as const
            ).map(([k, label]) => (
              <label key={k} className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cleanOpts[k]}
                  onChange={(e) => setCleanOpts((prev) => ({ ...prev, [k]: e.target.checked }))}
                />
                {label}
              </label>
            ))}
            <Badge variant="outline" className="ml-auto">{cleaned.removedRows} row(s) removed</Badge>
            <Button size="sm" variant="secondary" onClick={() => setDatasetText(cleaned.csv)}>
              Apply to Dataset
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Cleaned CSV Preview</span>
                <CopyButton value={cleaned.csv} label="Copy CSV" />
              </div>
              <Textarea value={cleaned.csv} readOnly rows={7} className="font-mono text-xs" />
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Reproducible Pandas Code</span>
                <CopyButton value={cleaned.pandasCode} label="Copy Python" />
              </div>
              <Textarea value={cleaned.pandasCode} readOnly rows={7} className="font-mono text-xs" />
            </div>
          </div>

          {profile.columns.filter((c) => c.inferredType === "number").length > 0 && (
            <div className="space-y-2 rounded-lg border border-border p-3">
              <div className="text-xs font-semibold text-muted-foreground">Numeric Column Summary Chart (Mean vs Max)</div>
              <div className="space-y-2">
                {profile.columns
                  .filter((c) => c.inferredType === "number" && c.max !== undefined && c.mean !== undefined)
                  .map((c) => {
                    const maxVal = c.max || 1;
                    const meanPct = Math.max(4, Math.min(100, Math.round(((c.mean ?? 0) / maxVal) * 100)));
                    return (
                      <div key={c.name} className="grid grid-cols-[120px_1fr_90px] items-center gap-3 text-xs">
                        <span className="font-mono truncate">{c.name}</span>
                        <div className="h-2.5 overflow-hidden rounded bg-secondary">
                          <div className="h-full rounded bg-primary transition-all" style={{ width: `${meanPct}%` }} />
                        </div>
                        <span className="text-right font-mono text-muted-foreground">μ={c.mean}</span>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}

          {corr.columns.length >= 2 && (
            <div className="space-y-2 rounded-lg border border-border p-3 overflow-x-auto">
              <div className="text-xs font-semibold text-muted-foreground">Pearson Correlation Heatmap</div>
              <table className="text-xs font-mono">
                <thead>
                  <tr>
                    <th className="pr-3 py-1 text-left text-muted-foreground"></th>
                    {corr.columns.map((c) => (
                      <th key={c} className="px-2 py-1 text-center text-muted-foreground">{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {corr.columns.map((rowCol, ri) => (
                    <tr key={rowCol}>
                      <td className="pr-3 py-1 font-semibold">{rowCol}</td>
                      {corr.matrix[ri].map((val, ci) => {
                        const bg =
                          val >= 0.7
                            ? "bg-emerald-500/30 text-emerald-200"
                            : val <= -0.7
                              ? "bg-rose-500/30 text-rose-200"
                              : "bg-secondary/40 text-muted-foreground";
                        return (
                          <td key={ci} className={cn("px-2.5 py-1 text-center rounded", bg)}>
                            {val.toFixed(2)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === "eval" && (
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <div className="space-y-1">
              <div className="font-medium text-muted-foreground">Prompt Template (use &#123;&#123;input&#125;&#125;)</div>
              <Textarea value={promptTemplate} onChange={(e) => setPromptTemplate(e.target.value)} rows={4} className="font-mono text-xs" />
            </div>
            <div className="space-y-1">
              <div className="font-medium text-muted-foreground">Test Cases CSV (input,expected)</div>
              <Textarea value={evalCases} onChange={(e) => setEvalCases(e.target.value)} rows={4} className="font-mono text-xs" />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="outline">{evalResults.length} cases</Badge>
            <Badge variant="success">{evalResults.filter((r) => r.passed).length} passed</Badge>
          </div>
          <div className="space-y-2">
            {evalResults.map((r, i) => (
              <div key={i} className="flex items-center justify-between gap-2 rounded border border-border bg-card p-2.5">
                <div className="min-w-0">
                  <div className="font-mono text-foreground/90 truncate">{r.output}</div>
                  <div className="text-[11px] text-muted-foreground">Expected: {r.expected || "(any)"} · ~{r.estTokens} tokens</div>
                </div>
                <Badge variant={r.passed ? "success" : "destructive"}>{r.passed ? "PASS" : "FAIL"}</Badge>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "vectors" && (
        <div className="space-y-4 text-xs">
          <div className="space-y-1">
            <div className="font-medium text-muted-foreground">Query Text</div>
            <Input value={vectorQuery} onChange={(e) => setVectorQuery(e.target.value)} className="font-mono text-xs" />
          </div>
          <div className="space-y-1">
            <div className="font-medium text-muted-foreground">Corpus Documents (one per line)</div>
            <Textarea value={vectorCorpus} onChange={(e) => setVectorCorpus(e.target.value)} rows={4} className="font-mono text-xs" />
          </div>
          <div className="space-y-2">
            {vectorMatches.map((m) => (
              <div key={m.index} className="flex items-center justify-between gap-3 rounded border border-border bg-card p-2.5">
                <span className="truncate">{m.text}</span>
                <Badge variant={m.score > 0.2 ? "success" : "secondary"} className="font-mono shrink-0">
                  cos = {m.score.toFixed(3)}
                </Badge>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "env" && (
        <div className="space-y-3 text-xs">
          <div className="text-muted-foreground">Quick diagnostic commands for Python, uv, Conda, and CUDA/GPU environments:</div>
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {[
              { label: "Python & Pip", cmd: "python --version && pip list --outdated" },
              { label: "uv Virtualenv", cmd: "uv --version && uv pip list" },
              { label: "Conda Environments", cmd: "conda env list" },
              { label: "NVIDIA GPU & CUDA", cmd: "nvidia-smi" },
              { label: "PyTorch CUDA Check", cmd: `python -c "import torch; print(torch.__version__, 'CUDA:', torch.cuda.is_available())"` },
              { label: "Jupyter Kernels", cmd: "jupyter kernelspec list" },
            ].map((item) => (
              <div key={item.label} className="flex items-center justify-between gap-2 rounded border border-border bg-card p-2.5">
                <div className="min-w-0">
                  <div className="font-semibold">{item.label}</div>
                  <div className="truncate font-mono text-[11px] text-muted-foreground">{item.cmd}</div>
                </div>
                <CopyButton value={item.cmd} label="Copy" />
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "onnx" && (
        <div className="space-y-3 text-xs">
          <div className="text-muted-foreground">Inspect ONNX model input/output tensors and run a local inference sanity check:</div>
          <Textarea
            readOnly
            rows={9}
            className="font-mono text-xs"
            value={`import onnxruntime as ort\nimport numpy as np\n\nsess = ort.InferenceSession("model.onnx", providers=["CPUExecutionProvider"])\nprint("Inputs:", [(i.name, i.shape, i.type) for i in sess.get_inputs()])\nprint("Outputs:", [(o.name, o.shape, o.type) for o in sess.get_outputs()])\n\n# Sanity check with zeros\ndummy = {i.name: np.zeros([d if isinstance(d, int) else 1 for d in i.shape], dtype=np.float32) for i in sess.get_inputs()}\nprint("Sample output:", [x.shape for x in sess.run(None, dummy)])`}
          />
        </div>
      )}

      {tab === "notebook" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs">
              {notebook.kernelName && <Badge variant="secondary">{notebook.kernelName}</Badge>}
              <Badge variant="outline">{notebook.cells.length} cells</Badge>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-secondary/50 px-2.5 py-1 text-xs hover:bg-secondary">
              <Upload className="size-3.5" /> Load .ipynb
              <input
                type="file"
                accept=".ipynb,.json"
                className="hidden"
                onChange={(e) => handleFileUpload("notebook", e.target.files?.[0])}
              />
            </label>
          </div>

          <Textarea
            value={notebookText}
            onChange={(e) => setNotebookText(e.target.value)}
            rows={5}
            placeholder="Paste .ipynb JSON…"
            className="font-mono text-xs"
          />

          {notebook.error ? (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
              {notebook.error}
            </div>
          ) : (
            <div className="space-y-3">
              {notebook.cells.map((cell) => (
                <div key={cell.index} className="rounded-lg border border-border bg-card p-3">
                  <div className="mb-1.5 flex items-center gap-2 text-[11px] text-muted-foreground">
                    <Badge variant={cell.cellType === "code" ? "default" : "secondary"}>{cell.cellType}</Badge>
                    {cell.cellType === "code" && (
                      <span className="font-mono">In [{cell.executionCount ?? " "}]:</span>
                    )}
                  </div>
                  <pre className={cn("whitespace-pre-wrap text-xs", cell.cellType === "code" && "rounded bg-zinc-950 p-2.5 font-mono text-zinc-100")}>
                    {cell.source}
                  </pre>
                  {cell.outputs.length > 0 && (
                    <div className="mt-2 space-y-1 border-t border-border/60 pt-2">
                      {cell.outputs.map((out, i) => (
                        <pre key={i} className="whitespace-pre-wrap rounded bg-secondary/30 p-2 font-mono text-[11px] text-emerald-400">
                          {out}
                        </pre>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "interview" && (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <Input
              value={topicFilter}
              onChange={(e) => setTopicFilter(e.target.value)}
              placeholder="Filter topics (e.g. SQL, Bias, Transformer, Drift, PR-AUC)…"
              className="max-w-md"
            />
            <Badge variant="outline">{filteredTopics.length} topics</Badge>
          </div>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {filteredTopics.map((t, idx) => {
              const isOpen = !!revealed[idx];
              return (
                <div key={t.question} className="rounded-lg border border-border bg-card p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="secondary">{t.category}</Badge>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 text-xs"
                      onClick={() => setRevealed((prev) => ({ ...prev, [idx]: !prev[idx] }))}
                    >
                      <Sparkles className="size-3" /> {isOpen ? "Hide Answer" : "Reveal Answer"}
                    </Button>
                  </div>
                  <div className="text-sm font-semibold">{t.question}</div>
                  {isOpen && (
                    <div className="space-y-2 border-t border-border/60 pt-2 text-xs leading-relaxed text-muted-foreground">
                      <p className="text-foreground/90">{t.answer}</p>
                      <div className="rounded bg-primary/10 px-2.5 py-1.5 text-primary">
                        <strong>Interview Tip:</strong> {t.keyFormulaOrTip}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </ToolShell>
  );
}
