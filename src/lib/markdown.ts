/**
 * Safe, dependency-free Markdown parser for AI output and Learn Hub content.
 *
 * Supports headings, fenced code blocks, tables, callouts (> [!NOTE] / :::info),
 * blockquotes, collapsible <details><summary>...</summary>...</details> sections,
 * horizontal rules, ordered/unordered lists, paragraphs, and inline formatting.
 *
 * Security: Never passes raw HTML to the DOM; links are sanitized against
 * `javascript:` / `data:` / `vbscript:` URIs.
 */

export type CalloutKind = "info" | "tip" | "success" | "warning" | "error";

export type Block =
  | { type: "heading"; level: number; text: string }
  | { type: "code"; lang: string; code: string }
  | { type: "list"; ordered: boolean; items: string[] }
  | { type: "table"; headers: string[]; rows: string[][] }
  | { type: "callout"; kind: CalloutKind; title: string; body: string }
  | { type: "blockquote"; text: string }
  | { type: "details"; summary: string; body: string }
  | { type: "hr" }
  | { type: "para"; text: string };

export type Inline =
  | { type: "text"; value: string }
  | { type: "bold"; value: string }
  | { type: "italic"; value: string }
  | { type: "code"; value: string }
  | { type: "link"; value: string; href: string };

const isListLine = (l: string) => /^\s*[-*+]\s+/.test(l) || /^\s*\d+\.\s+/.test(l);
const isHeading = (l: string) => /^#{1,6}\s+/.test(l);
const isHr = (l: string) => /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(l);
const isTableSeparator = (l: string) => /^\s*\|?(?:\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?\s*$/.test(l);
const isTableRow = (l: string) => l.includes("|") && !/^\s*>/.test(l);

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((c) => c.trim());
}

function calloutMeta(tag: string): { kind: CalloutKind; title: string } {
  const upper = tag.toUpperCase();
  if (upper === "TIP") return { kind: "tip", title: "Tip" };
  if (upper === "SUCCESS" || upper === "OK") return { kind: "success", title: "Success" };
  if (upper === "WARNING" || upper === "IMPORTANT") return { kind: "warning", title: upper === "IMPORTANT" ? "Important" : "Warning" };
  if (upper === "CAUTION" || upper === "ERROR" || upper === "DANGER") return { kind: "error", title: upper === "CAUTION" ? "Caution" : "Error" };
  return { kind: "info", title: "Note" };
}

/** Allow only safe link schemes; block javascript:, data:, vbscript:, etc. */
export function sanitizeUrl(href: string): string {
  const trimmed = href.trim();
  if (!trimmed) return "#";
  if (trimmed.startsWith("#") || trimmed.startsWith("/")) return trimmed;
  try {
    const u = new URL(trimmed);
    if (u.protocol === "http:" || u.protocol === "https:" || u.protocol === "mailto:") {
      return trimmed;
    }
  } catch {
    return "#";
  }
  return "#";
}

export function parseMarkdown(md: string): Block[] {
  const lines = md.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code blocks (```lang ... ```)
    const fence = line.match(/^```([\w-]*)\s*$/);
    if (fence) {
      const lang = fence[1] || "";
      const buf: string[] = [];
      i++;
      while (i < lines.length && !/^```\s*$/.test(lines[i])) {
        buf.push(lines[i]);
        i++;
      }
      i++; // skip closing fence
      blocks.push({ type: "code", lang, code: buf.join("\n") });
      continue;
    }

    // Container callout (:::info / :::warning / :::error / :::success / :::tip)
    const container = line.match(/^:::\s*(info|note|tip|success|warning|error|danger)(?:\s+(.*))?$/i);
    if (container) {
      const meta = calloutMeta(container[1]);
      const title = container[2]?.trim() || meta.title;
      const buf: string[] = [];
      i++;
      while (i < lines.length && !/^:::\s*$/.test(lines[i])) {
        buf.push(lines[i]);
        i++;
      }
      i++;
      blocks.push({ type: "callout", kind: meta.kind, title, body: buf.join("\n").trim() });
      continue;
    }

    // Safe collapsible <details><summary>...</summary>...</details>
    if (/^\s*<details\b[^>]*>/i.test(line)) {
      let summary = "Details";
      const buf: string[] = [];
      const inlineSummary = line.match(/<summary[^>]*>(.*?)<\/summary>/i);
      if (inlineSummary) summary = inlineSummary[1].trim();
      i++;
      while (i < lines.length && !/<\/details>/i.test(lines[i])) {
        const sm = lines[i].match(/<summary[^>]*>(.*?)<\/summary>/i);
        if (sm) {
          summary = sm[1].trim();
        } else if (!/^\s*<\/?summary[^>]*>\s*$/i.test(lines[i])) {
          buf.push(lines[i]);
        }
        i++;
      }
      i++;
      blocks.push({ type: "details", summary, body: buf.join("\n").trim() });
      continue;
    }

    // Headings
    const h = line.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      blocks.push({ type: "heading", level: h[1].length, text: h[2].trim() });
      i++;
      continue;
    }

    // Horizontal rule
    if (isHr(line)) {
      blocks.push({ type: "hr" });
      i++;
      continue;
    }

    // GFM Tables
    if (i + 1 < lines.length && isTableRow(line) && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && isTableRow(lines[i]) && lines[i].trim() !== "") {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      blocks.push({ type: "table", headers, rows });
      continue;
    }

    // Blockquotes & GitHub-style alerts (> [!NOTE] ...)
    if (/^\s*>\s?/.test(line)) {
      const buf: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        buf.push(lines[i].replace(/^\s*>\s?/, ""));
        i++;
      }
      const alertMatch = buf[0]?.match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION|SUCCESS|ERROR)\]\s*(.*)$/i);
      if (alertMatch) {
        const meta = calloutMeta(alertMatch[1]);
        const rest = [alertMatch[2], ...buf.slice(1)].filter((x) => x !== undefined).join("\n").trim();
        blocks.push({ type: "callout", kind: meta.kind, title: meta.title, body: rest });
      } else {
        blocks.push({ type: "blockquote", text: buf.join("\n").trim() });
      }
      continue;
    }

    // Lists
    if (isListLine(line)) {
      const ordered = /^\s*\d+\.\s+/.test(line);
      const items: string[] = [];
      while (i < lines.length && isListLine(lines[i])) {
        items.push(lines[i].replace(/^\s*([-*+]|\d+\.)\s+/, ""));
        i++;
      }
      blocks.push({ type: "list", ordered, items });
      continue;
    }

    if (line.trim() === "") {
      i++;
      continue;
    }

    // Paragraphs
    const buf: string[] = [line];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^```/.test(lines[i]) &&
      !/^:::/.test(lines[i]) &&
      !/^\s*<details\b/i.test(lines[i]) &&
      !/^\s*>\s?/.test(lines[i]) &&
      !isHeading(lines[i]) &&
      !isListLine(lines[i]) &&
      !isHr(lines[i]) &&
      !(i + 1 < lines.length && isTableRow(lines[i]) && isTableSeparator(lines[i + 1]))
    ) {
      buf.push(lines[i]);
      i++;
    }
    blocks.push({ type: "para", text: buf.join(" ") });
  }

  return blocks;
}

export function parseInline(text: string): Inline[] {
  const tokens: Inline[] = [];
  const re = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\*[^*]+\*)|(\[[^\]]+\]\([^)]+\))/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) tokens.push({ type: "text", value: text.slice(last, m.index) });
    const tok = m[0];
    if (tok.startsWith("`")) tokens.push({ type: "code", value: tok.slice(1, -1) });
    else if (tok.startsWith("**")) tokens.push({ type: "bold", value: tok.slice(2, -2) });
    else if (tok.startsWith("*")) tokens.push({ type: "italic", value: tok.slice(1, -1) });
    else {
      const lm = tok.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (lm) tokens.push({ type: "link", value: lm[1], href: sanitizeUrl(lm[2]) });
    }
    last = re.lastIndex;
  }
  if (last < text.length) tokens.push({ type: "text", value: text.slice(last) });
  return tokens;
}
