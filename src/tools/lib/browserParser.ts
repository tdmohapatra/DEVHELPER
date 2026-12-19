export type BrowserViewMode = "text" | "lite" | "original";

export type BrowserBlock =
  | { kind: "heading"; level: 1 | 2 | 3 | 4 | 5 | 6; text: string }
  | { kind: "paragraph"; text: string; links: { label: string; href: string }[] }
  | { kind: "list"; ordered: boolean; items: string[] }
  | { kind: "quote"; text: string }
  | { kind: "code"; text: string }
  | { kind: "table"; headers: string[]; rows: string[][] }
  | { kind: "image"; src: string; alt: string; width?: number; height?: number }
  | { kind: "link"; label: string; href: string };

export interface ParsedWebPage {
  title: string;
  url: string;
  description: string;
  plainText: string;
  blocks: BrowserBlock[];
  links: { label: string; href: string }[];
  images: { src: string; alt: string }[];
  hasRobotsNoIndex: boolean;
}

const BLOCKED_TAGS = new Set([
  "SCRIPT",
  "STYLE",
  "NOSCRIPT",
  "IFRAME",
  "OBJECT",
  "EMBED",
  "SVG",
  "CANVAS",
  "TEMPLATE",
  "AUDIO",
  "VIDEO",
  "SOURCE",
  "TRACK",
  "FORM",
  "INPUT",
  "BUTTON",
  "SELECT",
  "TEXTAREA",
]);

const AD_CLASS_OR_ID_RE =
  /(^|[-_\s])(ad|ads|advert|advertisement|sponsor|sponsored|promo|banner|cookie-banner|popup|modal|newsletter-popup|tracking|tracker)([-_\s]|$)/i;

/**
 * Resolves a candidate URL against baseUrl and restricts it to http/https schemes.
 */
export function sanitizeBrowserUrl(raw: string | null | undefined, baseUrl: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith("#")) return null;
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith("javascript:") ||
    lower.startsWith("vbscript:") ||
    lower.startsWith("data:") ||
    lower.startsWith("file:") ||
    lower.startsWith("blob:")
  ) {
    return null;
  }
  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") {
      return null;
    }
    return resolved.toString();
  } catch {
    return null;
  }
}

/**
 * Normalizes a user-entered URL into a valid http(s) URL string.
 */
export function normalizeAddressBarUrl(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (lower.startsWith("javascript:") || lower.startsWith("file:") || lower.startsWith("data:")) {
    return null;
  }
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const u = new URL(withScheme);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return u.toString();
  } catch {
    return null;
  }
}

/**
 * Smart address bar resolver: accepts direct URLs, localhost/IPs, or search queries
 * (routing plain-text queries to DuckDuckGo HTML reader-friendly search).
 */
export function resolveAddressBarInput(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith("javascript:") ||
    lower.startsWith("vbscript:") ||
    lower.startsWith("file:") ||
    lower.startsWith("data:")
  ) {
    return null;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return normalizeAddressBarUrl(trimmed);
  }
  if (/^(localhost|127\.0\.0\.1)(:\d+)?(\/.*)?$/i.test(trimmed)) {
    return normalizeAddressBarUrl(`http://${trimmed}`);
  }
  if (!/\s/.test(trimmed) && trimmed.includes(".")) {
    return normalizeAddressBarUrl(trimmed);
  }
  return `https://html.duckduckgo.com/html/?q=${encodeURIComponent(trimmed)}`;
}

function cleanText(text: string | null | undefined): string {
  return (text ?? "").replace(/\s+/g, " ").trim();
}

function shouldSkipElement(el: Element): boolean {
  if (BLOCKED_TAGS.has(el.tagName)) return true;
  if (el.getAttribute("aria-hidden") === "true") return true;
  const hiddenAttr = el.getAttribute("hidden");
  if (hiddenAttr !== null) return true;
  const role = el.getAttribute("role");
  if (role === "banner" || role === "dialog") return true;
  const idClass = `${el.id ?? ""} ${el.getAttribute("class") ?? ""}`;
  if (AD_CLASS_OR_ID_RE.test(idClass)) return true;
  return false;
}

/**
 * Safely parses raw HTML into structured reader blocks using DOMParser, stripping
 * executable content, inline event handlers, and unsafe URI schemes.
 */
export function parseHtmlForBrowser(html: string, baseUrl: string): ParsedWebPage {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html || "", "text/html");

  // Strip dangerous nodes from detached document before walking.
  for (const tag of BLOCKED_TAGS) {
    for (const node of Array.from(doc.querySelectorAll(tag.toLowerCase()))) {
      node.remove();
    }
  }
  for (const el of Array.from(doc.querySelectorAll("*"))) {
    for (const attr of Array.from(el.attributes)) {
      if (attr.name.toLowerCase().startsWith("on") || attr.name.toLowerCase() === "srcdoc") {
        el.removeAttribute(attr.name);
      }
    }
  }

  const title = cleanText(doc.querySelector("title")?.textContent) || baseUrl;
  const description =
    cleanText(doc.querySelector('meta[name="description"]')?.getAttribute("content")) ||
    cleanText(doc.querySelector('meta[property="og:description"]')?.getAttribute("content")) ||
    "";
  const robotsMeta = (doc.querySelector('meta[name="robots"]')?.getAttribute("content") ?? "").toLowerCase();
  const hasRobotsNoIndex = robotsMeta.includes("noindex") || robotsMeta.includes("none");

  const root =
    doc.querySelector("main") ??
    doc.querySelector("article") ??
    doc.body ??
    doc.documentElement;

  const blocks: BrowserBlock[] = [];
  const links: { label: string; href: string }[] = [];
  const images: { src: string; alt: string }[] = [];
  const seenLinks = new Set<string>();
  const seenImages = new Set<string>();
  const seenText = new Set<string>();

  const pushLink = (label: string, href: string | null) => {
    if (!href || !label) return;
    const key = `${label}::${href}`;
    if (!seenLinks.has(key)) {
      seenLinks.add(key);
      links.push({ label, href });
    }
  };

  const extractLinksIn = (el: Element): { label: string; href: string }[] => {
    const found: { label: string; href: string }[] = [];
    for (const a of Array.from(el.querySelectorAll("a[href]"))) {
      const href = sanitizeBrowserUrl(a.getAttribute("href"), baseUrl);
      const label = cleanText(a.textContent);
      if (href && label) {
        found.push({ label, href });
        pushLink(label, href);
      }
    }
    return found;
  };

  const walk = (el: Element) => {
    if (shouldSkipElement(el)) return;
    const tag = el.tagName;

    if (/^H[1-6]$/.test(tag)) {
      const text = cleanText(el.textContent);
      if (text && !seenText.has(`H:${text}`)) {
        seenText.add(`H:${text}`);
        blocks.push({
          kind: "heading",
          level: Number(tag[1]) as 1 | 2 | 3 | 4 | 5 | 6,
          text,
        });
      }
      return;
    }

    if (tag === "P") {
      const text = cleanText(el.textContent);
      const inlineLinks = extractLinksIn(el);
      if (text && !seenText.has(`P:${text}`)) {
        seenText.add(`P:${text}`);
        blocks.push({ kind: "paragraph", text, links: inlineLinks });
      }
      return;
    }

    if (tag === "PRE") {
      const code = (el.textContent ?? "").trim();
      if (code) {
        blocks.push({ kind: "code", text: code });
      }
      return;
    }

    if (tag === "BLOCKQUOTE") {
      const text = cleanText(el.textContent);
      if (text) {
        blocks.push({ kind: "quote", text });
      }
      return;
    }

    if (tag === "UL" || tag === "OL") {
      const items = Array.from(el.children)
        .filter((c) => c.tagName === "LI")
        .map((li) => {
          extractLinksIn(li);
          return cleanText(li.textContent);
        })
        .filter(Boolean);
      if (items.length > 0) {
        blocks.push({ kind: "list", ordered: tag === "OL", items });
      }
      return;
    }

    if (tag === "TABLE") {
      const rowsEls = Array.from(el.querySelectorAll("tr"));
      if (rowsEls.length > 0) {
        const headers = Array.from(rowsEls[0].querySelectorAll("th,td")).map((c) => cleanText(c.textContent));
        const rows = rowsEls.slice(1).map((r) =>
          Array.from(r.querySelectorAll("td,th")).map((c) => cleanText(c.textContent))
        );
        if (headers.some(Boolean) || rows.length > 0) {
          blocks.push({ kind: "table", headers, rows });
        }
      }
      return;
    }

    if (tag === "IMG") {
      const src = sanitizeBrowserUrl(
        el.getAttribute("src") ?? el.getAttribute("data-src"),
        baseUrl
      );
      if (src) {
        const alt = cleanText(el.getAttribute("alt")) || "Image";
        const w = Number(el.getAttribute("width")) || undefined;
        const h = Number(el.getAttribute("height")) || undefined;
        blocks.push({ kind: "image", src, alt, width: w, height: h });
        if (!seenImages.has(src)) {
          seenImages.add(src);
          images.push({ src, alt });
        }
      }
      return;
    }

    if (tag === "A" && el.children.length === 0) {
      const href = sanitizeBrowserUrl(el.getAttribute("href"), baseUrl);
      const label = cleanText(el.textContent);
      if (href && label) {
        pushLink(label, href);
      }
      return;
    }

    for (const child of Array.from(el.children)) {
      walk(child);
    }
  };

  if (root) {
    walk(root);
  }

  const plainLines: string[] = [title];
  if (description) plainLines.push(description);
  for (const b of blocks) {
    if (b.kind === "heading") plainLines.push(`\n## ${b.text}`);
    else if (b.kind === "paragraph") plainLines.push(b.text);
    else if (b.kind === "quote") plainLines.push(`> ${b.text}`);
    else if (b.kind === "code") plainLines.push(b.text);
    else if (b.kind === "list") plainLines.push(b.items.map((i) => `- ${i}`).join("\n"));
    else if (b.kind === "table") {
      plainLines.push(b.headers.join(" | "));
      for (const r of b.rows) plainLines.push(r.join(" | "));
    }
  }

  return {
    title,
    url: baseUrl,
    description,
    plainText: plainLines.join("\n\n").trim(),
    blocks,
    links,
    images,
    hasRobotsNoIndex,
  };
}

/**
 * Converts a parsed page into clean Markdown for notes or documentation.
 */
export function blocksToMarkdown(page: ParsedWebPage): string {
  const out: string[] = [`# ${page.title}`, `> Source: ${page.url}`];
  if (page.description) out.push(page.description);
  for (const b of page.blocks) {
    if (b.kind === "heading") {
      out.push(`${"#".repeat(b.level)} ${b.text}`);
    } else if (b.kind === "paragraph") {
      out.push(b.text);
    } else if (b.kind === "quote") {
      out.push(`> ${b.text}`);
    } else if (b.kind === "code") {
      out.push(`\`\`\`\n${b.text}\n\`\`\``);
    } else if (b.kind === "list") {
      out.push(b.items.map((item, idx) => (b.ordered ? `${idx + 1}. ${item}` : `- ${item}`)).join("\n"));
    } else if (b.kind === "table") {
      const header = `| ${b.headers.join(" | ")} |`;
      const sep = `| ${b.headers.map(() => "---").join(" | ")} |`;
      const rows = b.rows.map((r) => `| ${r.join(" | ")} |`).join("\n");
      out.push([header, sep, rows].filter(Boolean).join("\n"));
    } else if (b.kind === "image") {
      out.push(`![${b.alt}](${b.src})`);
    }
  }
  return out.join("\n\n").trim();
}
