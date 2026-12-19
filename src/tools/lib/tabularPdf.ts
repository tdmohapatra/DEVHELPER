export interface TabularData {
  headers: string[];
  rows: string[][];
  delimiter: string;
}

/** Detect comma, tab, semicolon, or pipe delimiter from sample lines. */
export function detectDelimiter(text: string): string {
  const line = text.split(/\r?\n/).find((l) => l.trim().length > 0) ?? "";
  const counts: [string, number][] = [
    [",", (line.match(/,/g) ?? []).length],
    ["\t", (line.match(/\t/g) ?? []).length],
    [";", (line.match(/;/g) ?? []).length],
    ["|", (line.match(/\|/g) ?? []).length],
  ];
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 0 ? counts[0][0] : ",";
}

/** RFC 4180 aware CSV/TSV parser supporting quoted newlines & escaped quotes. */
export function parseDelimited(text: string, forcedDelimiter?: string): TabularData {
  const delimiter = forcedDelimiter || detectDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field.replace(/\r$/, ""));
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
      field = "";
    } else if (ch !== "\r") {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((c) => c !== "")) rows.push(row);
  }

  if (rows.length === 0) return { headers: [], rows: [], delimiter };
  const headers = rows[0].map((h, idx) => h.trim() || `col_${idx + 1}`);
  const width = headers.length;
  const body = rows.slice(1).map((r) => {
    const padded = r.slice(0, width);
    while (padded.length < width) padded.push("");
    return padded;
  });
  return { headers, rows: body, delimiter };
}

export function tabularToJson(data: TabularData): Record<string, string>[] {
  return data.rows.map((r) => {
    const obj: Record<string, string> = {};
    data.headers.forEach((h, i) => {
      obj[h] = r[i] ?? "";
    });
    return obj;
  });
}

export function tabularToSqlInserts(data: TabularData, tableName = "imported_rows"): string {
  if (data.headers.length === 0 || data.rows.length === 0) return "";
  const cols = data.headers.map((h) => h.replace(/[^a-zA-Z0-9_]/g, "_")).join(", ");
  return data.rows
    .map((r) => {
      const vals = r
        .map((v) => {
          if (v === "" || v.toUpperCase() === "NULL") return "NULL";
          if (/^-?\d+(\.\d+)?$/.test(v)) return v;
          return `'${v.replace(/'/g, "''")}'`;
        })
        .join(", ");
      return `INSERT INTO ${tableName} (${cols}) VALUES (${vals});`;
    })
    .join("\n");
}

export function jsonArrayToCsv(rawJson: string): string {
  const arr = JSON.parse(rawJson);
  if (!Array.isArray(arr) || arr.length === 0) return "";
  const headers = Array.from(
    arr.reduce<Set<string>>((s, item) => {
      if (item && typeof item === "object") {
        Object.keys(item).forEach((k) => s.add(k));
      }
      return s;
    }, new Set()),
  );
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? "" : String(v);
    return s.includes(",") || s.includes('"') || s.includes("\n") ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [
    headers.map(esc).join(","),
    ...arr.map((row) => headers.map((h) => esc((row as Record<string, unknown>)?.[h])).join(",")),
  ];
  return lines.join("\n");
}

export interface PdfInspectionResult {
  headerVersion: string;
  sizeBytes: number;
  estimatedPages: number;
  metadata: Record<string, string>;
  extractedText: string;
  note: string;
}

/** Local lightweight PDF metadata and uncompressed text-operator inspector (no cloud upload). */
export function inspectPdfBytes(bytes: Uint8Array): PdfInspectionResult {
  const latin1 = new TextDecoder("latin1").decode(bytes);
  const versionMatch = latin1.match(/^%PDF-(\d+\.\d+)/);
  const pageMatches = latin1.match(/\/Type\s*\/Page\b(?!s)/g);

  const metadata: Record<string, string> = {};
  for (const key of ["Title", "Author", "Subject", "Creator", "Producer", "CreationDate"]) {
    const m = latin1.match(new RegExp(`\\/${key}\\s*\\(([^)]{1,200})\\)`));
    if (m) metadata[key] = m[1];
  }

  // Extract literal strings used in PDF text operators Tj / TJ
  const textChunks: string[] = [];
  const tjRe = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj/g;
  let m: RegExpExecArray | null;
  while ((m = tjRe.exec(latin1)) !== null && textChunks.length < 4000) {
    textChunks.push(unescapePdfLiteral(m[1]));
  }
  const tjArrRe = /\[(.*?)\]\s*TJ/gs;
  while ((m = tjArrRe.exec(latin1)) !== null && textChunks.length < 4000) {
    const parts = m[1].match(/\(([^()\\]*(?:\\.[^()\\]*)*)\)/g);
    if (parts) {
      textChunks.push(parts.map((p) => unescapePdfLiteral(p.slice(1, -1))).join(""));
    }
  }

  const extractedText = textChunks.join(" ").replace(/\s+/g, " ").trim();
  return {
    headerVersion: versionMatch ? `PDF ${versionMatch[1]}` : "Unknown PDF header",
    sizeBytes: bytes.byteLength,
    estimatedPages: pageMatches?.length ?? 0,
    metadata,
    extractedText,
    note: extractedText
      ? "Extracted uncompressed literal PDF text operators locally."
      : "No plain text operators found (text streams may be FlateDecode compressed or scanned images).",
  };
}

function unescapePdfLiteral(s: string): string {
  return s
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "\r")
    .replace(/\\t/g, "\t")
    .replace(/\\\(/g, "(")
    .replace(/\\\)/g, ")")
    .replace(/\\\\/g, "\\");
}
