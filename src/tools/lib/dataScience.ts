export interface ColumnProfile {
  name: string;
  inferredType: "number" | "boolean" | "string" | "empty";
  count: number;
  nullCount: number;
  nullPct: number;
  uniqueCount: number;
  min?: number;
  max?: number;
  mean?: number;
  stdDev?: number;
  topValues: { value: string; count: number }[];
}

export interface DatasetProfile {
  rowCount: number;
  columnCount: number;
  columns: ColumnProfile[];
  previewRows: Record<string, string>[];
}

function splitCsvRow(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function profileDataset(raw: string): DatasetProfile {
  const trimmed = raw.trim();
  if (!trimmed) return { rowCount: 0, columnCount: 0, columns: [], previewRows: [] };

  let rows: Record<string, string>[] = [];
  let headers: string[] = [];

  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    const parsedObjects: Record<string, unknown>[] = [];
    if (trimmed.startsWith("[")) {
      try {
        const arr = JSON.parse(trimmed);
        if (Array.isArray(arr)) {
          for (const item of arr) {
            if (item && typeof item === "object" && !Array.isArray(item)) {
              parsedObjects.push(item as Record<string, unknown>);
            }
          }
        }
      } catch {
        // fall through to JSONL
      }
    }
    if (parsedObjects.length === 0) {
      for (const line of trimmed.split(/\r?\n/)) {
        const l = line.trim();
        if (!l) continue;
        try {
          const obj = JSON.parse(l);
          if (obj && typeof obj === "object" && !Array.isArray(obj)) {
            parsedObjects.push(obj as Record<string, unknown>);
          }
        } catch {
          // ignore invalid line
        }
      }
    }
    const keySet = new Set<string>();
    parsedObjects.forEach((o) => Object.keys(o).forEach((k) => keySet.add(k)));
    headers = Array.from(keySet);
    rows = parsedObjects.map((o) => {
      const r: Record<string, string> = {};
      for (const h of headers) {
        const v = o[h];
        r[h] = v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
      }
      return r;
    });
  } else {
    const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length === 0) return { rowCount: 0, columnCount: 0, columns: [], previewRows: [] };
    headers = splitCsvRow(lines[0]).map((h, idx) => h || `col_${idx + 1}`);
    rows = lines.slice(1).map((line) => {
      const vals = splitCsvRow(line);
      const r: Record<string, string> = {};
      headers.forEach((h, idx) => {
        r[h] = vals[idx] ?? "";
      });
      return r;
    });
  }

  const columns: ColumnProfile[] = headers.map((name) => {
    let nullCount = 0;
    const freq = new Map<string, number>();
    const nums: number[] = [];
    let boolCount = 0;
    let nonNull = 0;

    for (const row of rows) {
      const rawVal = (row[name] ?? "").trim();
      if (!rawVal || rawVal.toLowerCase() === "null" || rawVal.toLowerCase() === "na" || rawVal.toLowerCase() === "nan") {
        nullCount++;
        continue;
      }
      nonNull++;
      freq.set(rawVal, (freq.get(rawVal) ?? 0) + 1);
      const lower = rawVal.toLowerCase();
      if (lower === "true" || lower === "false") {
        boolCount++;
      } else {
        const n = Number(rawVal);
        if (!Number.isNaN(n) && Number.isFinite(n)) nums.push(n);
      }
    }

    let inferredType: ColumnProfile["inferredType"] = "string";
    if (nonNull === 0) inferredType = "empty";
    else if (nums.length === nonNull) inferredType = "number";
    else if (boolCount === nonNull) inferredType = "boolean";

    let min: number | undefined;
    let max: number | undefined;
    let mean: number | undefined;
    let stdDev: number | undefined;

    if (inferredType === "number" && nums.length > 0) {
      min = Math.min(...nums);
      max = Math.max(...nums);
      mean = nums.reduce((a, b) => a + b, 0) / nums.length;
      const variance = nums.reduce((acc, v) => acc + (v - mean!) ** 2, 0) / nums.length;
      stdDev = Math.sqrt(variance);
    }

    const topValues = Array.from(freq.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([value, count]) => ({ value, count }));

    return {
      name,
      inferredType,
      count: rows.length,
      nullCount,
      nullPct: rows.length > 0 ? Math.round((nullCount / rows.length) * 1000) / 10 : 0,
      uniqueCount: freq.size,
      min,
      max,
      mean: mean !== undefined ? Math.round(mean * 1000) / 1000 : undefined,
      stdDev: stdDev !== undefined ? Math.round(stdDev * 1000) / 1000 : undefined,
      topValues,
    };
  });

  return {
    rowCount: rows.length,
    columnCount: headers.length,
    columns,
    previewRows: rows.slice(0, 20),
  };
}

export interface NotebookCell {
  index: number;
  cellType: "code" | "markdown" | "raw";
  executionCount: number | null;
  source: string;
  outputs: string[];
}

export function parseNotebook(raw: string): { cells: NotebookCell[]; kernelName?: string; error?: string } {
  try {
    const nb = JSON.parse(raw);
    if (!nb || typeof nb !== "object" || !Array.isArray(nb.cells)) {
      return { cells: [], error: "Invalid .ipynb file: missing 'cells' array." };
    }
    const kernelName = nb.metadata?.kernelspec?.display_name ?? nb.metadata?.kernelspec?.name;
    const cells: NotebookCell[] = nb.cells.map((c: Record<string, unknown>, idx: number) => {
      const source = Array.isArray(c.source) ? c.source.join("") : String(c.source ?? "");
      const rawOutputs = Array.isArray(c.outputs) ? c.outputs : [];
      const outputs: string[] = rawOutputs.map((o: Record<string, unknown>) => {
        if (Array.isArray(o.text)) return o.text.join("");
        if (typeof o.text === "string") return o.text;
        const data = o.data as Record<string, unknown> | undefined;
        if (data?.["text/plain"]) {
          return Array.isArray(data["text/plain"]) ? data["text/plain"].join("") : String(data["text/plain"]);
        }
        if (o.ename || o.evalue) return `${String(o.ename ?? "Error")}: ${String(o.evalue ?? "")}`;
        return JSON.stringify(o);
      });
      return {
        index: idx + 1,
        cellType: c.cell_type === "markdown" ? "markdown" : c.cell_type === "raw" ? "raw" : "code",
        executionCount: typeof c.execution_count === "number" ? c.execution_count : null,
        source,
        outputs,
      };
    });
    return { cells, kernelName };
  } catch (err) {
    return { cells: [], error: err instanceof Error ? err.message : String(err) };
  }
}

export interface DsInterviewTopic {
  category: string;
  question: string;
  answer: string;
  keyFormulaOrTip: string;
}

export const DS_INTERVIEW_TOPICS: DsInterviewTopic[] = [
  {
    category: "Statistics & Probability",
    question: "What is the Bias-Variance Tradeoff?",
    answer: "Bias is error from overly simplistic assumptions (underfitting). Variance is error from sensitivity to small fluctuations in the training set (overfitting). Total expected error = Bias^2 + Variance + Irreducible Noise.",
    keyFormulaOrTip: "Regularization (L1/L2) increases bias slightly to significantly reduce variance.",
  },
  {
    category: "Statistics & Probability",
    question: "Explain p-value and statistical power in A/B testing.",
    answer: "The p-value is the probability of observing a test statistic at least as extreme as the one measured, assuming the null hypothesis is true. Power (1 - beta) is the probability of correctly rejecting a false null hypothesis.",
    keyFormulaOrTip: "Standard thresholds: alpha = 0.05, power = 0.80. Beware of peeking (multiple testing) without alpha correction.",
  },
  {
    category: "Data Wrangling & SQL",
    question: "How do ROW_NUMBER(), RANK(), and DENSE_RANK() differ?",
    answer: "ROW_NUMBER assigns unique sequential integers (1,2,3,4). RANK leaves gaps after ties (1,2,2,4). DENSE_RANK assigns consecutive ranks without gaps (1,2,2,3).",
    keyFormulaOrTip: "Use QUALIFY or a CTE with ROW_NUMBER() OVER (PARTITION BY ... ORDER BY ...) = 1 for deduplication.",
  },
  {
    category: "Supervised & Unsupervised ML",
    question: "L1 (Lasso) vs L2 (Ridge) Regularization — when to use each?",
    answer: "L1 adds lambda * sum(|w|), driving weak feature weights to exactly zero (feature selection / sparse models). L2 adds lambda * sum(w^2), shrinking weights smoothly without zeroing them (handles multicollinearity).",
    keyFormulaOrTip: "ElasticNet combines L1 + L2 when you have correlated features and still want sparsity.",
  },
  {
    category: "Model Evaluation & Metrics",
    question: "When should you prefer PR-AUC over ROC-AUC?",
    answer: "On heavily imbalanced datasets (e.g., 1% fraud), ROC-AUC can look misleadingly optimistic because False Positive Rate is diluted by huge True Negatives. Precision-Recall AUC focuses directly on the minority positive class.",
    keyFormulaOrTip: "F1 = 2 * (Precision * Recall) / (Precision + Recall).",
  },
  {
    category: "Deep Learning & LLMs",
    question: "How does Self-Attention work in Transformers?",
    answer: "Each token projects into Query (Q), Key (K), and Value (V) vectors. Attention weights are computed as softmax((Q * K^T) / sqrt(d_k)) and multiplied by V, allowing every token to attend to all other tokens in parallel.",
    keyFormulaOrTip: "Scaling by sqrt(d_k) prevents dot products from growing too large and saturating softmax gradients.",
  },
  {
    category: "MLOps & System Design",
    question: "What is Data Drift vs Concept Drift?",
    answer: "Data (covariate) drift is when the input distribution P(X) changes over time (e.g., new user demographics). Concept drift is when the relationship P(Y|X) changes (e.g., fraudsters adapt their tactics).",
    keyFormulaOrTip: "Monitor PSI / KL-divergence for data drift and online ground-truth metrics for concept drift.",
  },
  {
    category: "Data Wrangling & SQL",
    question: "How do you write a Cohort Retention query in SQL?",
    answer: "Compute each user's cohort_month = MIN(DATE_TRUNC('month', event_date)) in a CTE, join back to activity events, calculate month_number = DATEDIFF/EXTRACT month offset, and COUNT(DISTINCT user_id) grouped by (cohort_month, month_number).",
    keyFormulaOrTip: "Always divide active users in month N by cohort size at month 0 using a window function FIRST_VALUE().",
  },
  {
    category: "Supervised & Unsupervised ML",
    question: "Random Forest (Bagging) vs XGBoost/LightGBM (Boosting)?",
    answer: "Random Forest trains deep trees in parallel on bootstrap samples to reduce variance. Gradient Boosting (XGBoost/LightGBM) trains shallow trees sequentially, each fitting the residual errors of the previous ensemble to reduce bias.",
    keyFormulaOrTip: "LightGBM uses histogram binning + leaf-wise growth for speed on large tabular datasets.",
  },
  {
    category: "Model Evaluation & Metrics",
    question: "How does Data Leakage happen and how do you prevent it?",
    answer: "Data leakage occurs when information from the test/future set leaks into training (e.g., fitting StandardScaler/imputation before train/test split, or using post-outcome features).",
    keyFormulaOrTip: "Wrap all preprocessing inside a scikit-learn Pipeline so .fit() runs strictly on training folds.",
  },
  {
    category: "Deep Learning & LLMs",
    question: "When should you choose RAG vs Fine-Tuning?",
    answer: "Use RAG when knowledge changes frequently, needs citations, or is private/domain-specific. Use fine-tuning to teach consistent output style, format, or specialized task behavior when static examples aren't enough.",
    keyFormulaOrTip: "In practice: start with prompting -> add RAG for fresh facts -> fine-tune only for style/latency.",
  },
  {
    category: "MLOps & System Design",
    question: "Why use a Feature Store in production ML?",
    answer: "A Feature Store provides a single source of truth for both offline training (batch) and online inference (low-latency key-value store), eliminating training-serving skew.",
    keyFormulaOrTip: "Point-in-time joins prevent future feature leakage when building historical training sets.",
  },
];

export interface CleanDatasetOptions {
  trimWhitespace: boolean;
  dropNullRows: boolean;
  deduplicate: boolean;
}

export function cleanDatasetCsv(raw: string, opts: CleanDatasetOptions): { csv: string; pandasCode: string; removedRows: number } {
  const prof = profileDataset(raw);
  if (prof.columns.length === 0) {
    return { csv: "", pandasCode: "import pandas as pd\ndf = pd.read_csv('data.csv')", removedRows: 0 };
  }
  const headers = prof.columns.map((c) => c.name);
  const lines = raw.trim().split(/\r?\n/).filter((l) => l.trim().length > 0);
  const dataLines = raw.trim().startsWith("[") || raw.trim().startsWith("{")
    ? prof.previewRows.map((r) => headers.map((h) => r[h] ?? "").join(","))
    : lines.slice(1);

  let rows = dataLines.map((l) => splitCsvRow(l));
  const initialCount = rows.length;

  if (opts.trimWhitespace) {
    rows = rows.map((r) => r.map((v) => v.trim()));
  }
  if (opts.dropNullRows) {
    rows = rows.filter((r) => r.every((v) => v !== "" && !["null", "na", "nan"].includes(v.toLowerCase())));
  }
  if (opts.deduplicate) {
    const seen = new Set<string>();
    rows = rows.filter((r) => {
      const k = JSON.stringify(r);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }

  const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const csv = [headers.map(esc).join(","), ...rows.map((r) => r.map(esc).join(","))].join("\n");

  const steps = ["import pandas as pd", "df = pd.read_csv('data.csv')"];
  if (opts.trimWhitespace) steps.push("df = df.apply(lambda s: s.str.strip() if s.dtype == 'object' else s)");
  if (opts.dropNullRows) steps.push("df = df.dropna()");
  if (opts.deduplicate) steps.push("df = df.drop_duplicates()");

  return { csv, pandasCode: steps.join("\n"), removedRows: Math.max(0, initialCount - rows.length) };
}

export interface CorrelationMatrix {
  columns: string[];
  matrix: number[][];
}

export function computeCorrelationMatrix(raw: string): CorrelationMatrix {
  const prof = profileDataset(raw);
  const numCols = prof.columns.filter((c) => c.inferredType === "number").map((c) => c.name);
  if (numCols.length < 2) return { columns: numCols, matrix: [] };

  const lines = raw.trim().split(/\r?\n/).filter((l) => l.trim().length > 0);
  const headers = prof.columns.map((c) => c.name);
  const dataLines = raw.trim().startsWith("[") || raw.trim().startsWith("{")
    ? prof.previewRows.map((r) => headers.map((h) => r[h] ?? "").join(","))
    : lines.slice(1);
  const rows = dataLines.map((l) => splitCsvRow(l));

  const series: Record<string, (number | null)[]> = {};
  for (const col of numCols) {
    const idx = headers.indexOf(col);
    series[col] = rows.map((r) => {
      const v = (r[idx] ?? "").trim();
      const n = Number(v);
      return v !== "" && Number.isFinite(n) ? n : null;
    });
  }

  const pearson = (a: (number | null)[], b: (number | null)[]): number => {
    const pairs: [number, number][] = [];
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== null && b[i] !== null) pairs.push([a[i]!, b[i]!]);
    }
    if (pairs.length < 2) return 0;
    const meanA = pairs.reduce((s, p) => s + p[0], 0) / pairs.length;
    const meanB = pairs.reduce((s, p) => s + p[1], 0) / pairs.length;
    let num = 0;
    let denA = 0;
    let denB = 0;
    for (const [x, y] of pairs) {
      const dx = x - meanA;
      const dy = y - meanB;
      num += dx * dy;
      denA += dx * dx;
      denB += dy * dy;
    }
    const den = Math.sqrt(denA * denB);
    return den === 0 ? 0 : Math.round((num / den) * 1000) / 1000;
  };

  const matrix = numCols.map((c1) => numCols.map((c2) => (c1 === c2 ? 1 : pearson(series[c1], series[c2]))));
  return { columns: numCols, matrix };
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : Math.round((dot / denom) * 10000) / 10000;
}

export function rankTextSimilarity(query: string, corpus: string[]): { index: number; text: string; score: number }[] {
  const tokenize = (s: string) => s.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean);
  const qTokens = tokenize(query);
  const docs = corpus.map(tokenize);
  const vocab = Array.from(new Set([...qTokens, ...docs.flat()]));
  const toVec = (tokens: string[]) => {
    const counts = new Map<string, number>();
    tokens.forEach((t) => counts.set(t, (counts.get(t) ?? 0) + 1));
    return vocab.map((w) => counts.get(w) ?? 0);
  };
  const qVec = toVec(qTokens);
  return corpus
    .map((text, index) => ({ index, text, score: cosineSimilarity(qVec, toVec(docs[index])) }))
    .sort((a, b) => b.score - a.score);
}

export interface EvalCaseResult {
  input: string;
  expected: string;
  output: string;
  passed: boolean;
  estTokens: number;
}

export function runPromptEval(template: string, casesRaw: string): EvalCaseResult[] {
  const rows = casesRaw
    .trim()
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0);
  if (rows.length < 2) return [];
  return rows.slice(1).map((line) => {
    const [input = "", expected = ""] = splitCsvRow(line);
    const rendered = template.replace(/\{\{\s*input\s*\}\}/g, input);
    const passed = expected ? rendered.toLowerCase().includes(expected.toLowerCase()) : rendered.length > 0;
    return {
      input,
      expected,
      output: rendered,
      passed,
      estTokens: Math.max(1, Math.ceil(rendered.length / 4)),
    };
  });
}
