export type StepKind =
  | "goto"
  | "wait"
  | "wait_for_selector"
  | "click"
  | "hover"
  | "scroll_to"
  | "fill"
  | "select"
  | "press"
  | "handle_dialog"
  | "dismiss_popup"
  | "switch_tab"
  | "extract_text"
  | "extract_attr"
  | "extract_list"
  | "extract_table"
  | "extract_images"
  | "extract_links"
  | "extract_metadata"
  | "eval_js"
  | "capture_network";

export interface AutomationStep {
  id: string;
  kind: StepKind;
  label: string;
  selector: string;
  value: string;
  attribute: string;
  outputKey: string;
  timeoutMs: number;
  enabled: boolean;
  sensitive: boolean;
}

export interface AutomationFlow {
  id: string;
  name: string;
  description: string;
  startUrl: string;
  headless: boolean;
  scheduleMinutes: number;
  notifyOnChangeOnly: boolean;
  scheduleEnabled: boolean;
  steps: AutomationStep[];
  defaultVars: Record<string, string>;
  updatedAt: number;
}

export interface StepLog {
  stepId: string;
  kind: string;
  label: string;
  ok: boolean;
  durationMs: number;
  detail: string;
}

export interface CapturedNetworkCall {
  url: string;
  method: string;
  status: number;
  contentType: string;
  bodyPreview: string;
}

export interface AutomationRunResult {
  id: string;
  flowId: string;
  flowName: string;
  status: "completed" | "failed" | "paused_human_check" | string;
  startedAt: number;
  durationMs: number;
  finalUrl: string;
  pageTitle: string;
  extractedData: Record<string, unknown>;
  networkCalls: CapturedNetworkCall[];
  stepLogs: StepLog[];
  consoleErrors: string[];
  contentHash: string;
  changedFromPrev: boolean;
  diffSummary: string;
  screenshotB64: string;
  error?: string | null;
}

export interface DetectedBrowser {
  id: string;
  name: string;
  path: string;
}

export interface OpenBrowserTab {
  id: string;
  title: string;
  url: string;
  wsUrl: string;
  port: number;
  browserId: string;
  browserName: string;
}

export interface OpenTabsDiscovery {
  tabs: OpenBrowserTab[];
  runningBrowsers: string[];
}

export interface RecorderStatus {
  active: boolean;
  extractMode: boolean;
  targetUrl: string;
  port?: number | null;
}

export interface BackgroundServiceStatus {
  running: boolean;
  port?: number | null;
  detail: string;
}

export interface LiveElementMatch {
  selector: string;
  tag: string;
  text: string;
  inputType: string;
  href: string;
  src: string;
  placeholder: string;
  rect: string;
}

export interface ScannedTable {
  index: number;
  selector: string;
  headers: string[];
  rows: Record<string, string>[];
}

export interface ScannedImage {
  src: string;
  alt: string;
  width: number;
  height: number;
}

export interface ScannedLink {
  label: string;
  href: string;
}

export interface ScannedList {
  index: number;
  selector: string;
  items: string[];
}

export interface ScannedPageData {
  url: string;
  title: string;
  tables: ScannedTable[];
  images: ScannedImage[];
  links: ScannedLink[];
  lists: ScannedList[];
  headings: string[];
  textBlocks: string[];
  metadata: Record<string, unknown>;
}

export const STEP_KINDS: { kind: StepKind; label: string; hint: string; needsSelector: boolean; needsValue: boolean; hasOutput: boolean }[] = [
  { kind: "goto", label: "Navigate URL", hint: "Open a URL inside the active tab", needsSelector: false, needsValue: true, hasOutput: false },
  { kind: "wait", label: "Wait (ms)", hint: "Pause execution for milliseconds", needsSelector: false, needsValue: true, hasOutput: false },
  { kind: "wait_for_selector", label: "Wait for Selector", hint: "Wait until CSS or text= selector appears", needsSelector: true, needsValue: false, hasOutput: false },
  { kind: "click", label: "Click Element", hint: "Click button, link, or tab (CSS / text=)", needsSelector: true, needsValue: false, hasOutput: false },
  { kind: "hover", label: "Hover Element", hint: "Trigger hover menus or tooltips on element", needsSelector: true, needsValue: false, hasOutput: false },
  { kind: "scroll_to", label: "Scroll Page / Element", hint: "Scroll to selector, 'bottom', 'top', or pixel offset", needsSelector: true, needsValue: true, hasOutput: false },
  { kind: "fill", label: "Fill Input", hint: "Type text or {{vault:secret_name}} into input", needsSelector: true, needsValue: true, hasOutput: false },
  { kind: "select", label: "Select Option", hint: "Choose dropdown <select> value", needsSelector: true, needsValue: true, hasOutput: false },
  { kind: "press", label: "Press Key", hint: "Send Enter / Tab / Escape key event", needsSelector: true, needsValue: true, hasOutput: false },
  { kind: "handle_dialog", label: "Handle Popup Dialog", hint: "Accept, dismiss, or reply to alert/confirm/prompt", needsSelector: false, needsValue: true, hasOutput: false },
  { kind: "dismiss_popup", label: "Dismiss Modal / Cookie", hint: "Close cookie banners, overlays, or modals", needsSelector: true, needsValue: false, hasOutput: false },
  { kind: "switch_tab", label: "Switch Tab / Popup", hint: "Switch to popup window or tab matching title/URL", needsSelector: false, needsValue: true, hasOutput: false },
  { kind: "extract_text", label: "Extract Text", hint: "Capture innerText into response JSON", needsSelector: true, needsValue: false, hasOutput: true },
  { kind: "extract_attr", label: "Extract Attribute", hint: "Capture href/src/data-* attribute", needsSelector: true, needsValue: false, hasOutput: true },
  { kind: "extract_list", label: "Extract List", hint: "Collect innerText of all matching elements", needsSelector: true, needsValue: false, hasOutput: true },
  { kind: "extract_table", label: "Extract HTML Table", hint: "Convert <table> rows into structured JSON array", needsSelector: true, needsValue: false, hasOutput: true },
  { kind: "extract_images", label: "Extract Images", hint: "Collect src, alt & dimensions of <img> elements", needsSelector: true, needsValue: false, hasOutput: true },
  { kind: "extract_links", label: "Extract Links", hint: "Collect label & href of <a> links", needsSelector: true, needsValue: false, hasOutput: true },
  { kind: "extract_metadata", label: "Extract Page Metadata", hint: "Collect title, OpenGraph, meta tags & JSON-LD", needsSelector: false, needsValue: false, hasOutput: true },
  { kind: "capture_network", label: "Capture XHR/JSON", hint: "Filter intercepted XHR/fetch JSON responses", needsSelector: false, needsValue: true, hasOutput: true },
  { kind: "eval_js", label: "Evaluate JS", hint: "Run custom JS expression and return JSON", needsSelector: false, needsValue: true, hasOutput: true },
];

export function createEmptyStep(kind: StepKind = "click"): AutomationStep {
  const meta = STEP_KINDS.find((s) => s.kind === kind);
  return {
    id: `step-${Math.random().toString(36).slice(2, 9)}`,
    kind,
    label: meta?.label ?? kind,
    selector: kind === "extract_table" ? "table" : "",
    value: kind === "wait" ? "1000" : kind === "press" ? "Enter" : "",
    attribute: kind === "extract_attr" ? "href" : "",
    outputKey: meta?.hasOutput ? `${kind}_result` : "",
    timeoutMs: 8000,
    enabled: true,
    sensitive: false,
  };
}

export const AUTOMATION_TEMPLATES: AutomationFlow[] = [
  {
    id: "tpl-hn-digest",
    name: "Tech Headlines Collector",
    description: "Collect top titles & links from Hacker News with change detection",
    startUrl: "https://news.ycombinator.com/",
    headless: true,
    scheduleMinutes: 60,
    notifyOnChangeOnly: true,
    scheduleEnabled: false,
    defaultVars: {},
    updatedAt: 0,
    steps: [
      { id: "s1", kind: "wait_for_selector", label: "Wait for stories", selector: ".titleline > a", value: "", attribute: "", outputKey: "", timeoutMs: 8000, enabled: true, sensitive: false },
      { id: "s2", kind: "extract_list", label: "Extract headline titles", selector: ".titleline > a", value: "", attribute: "", outputKey: "headlines", timeoutMs: 8000, enabled: true, sensitive: false },
    ],
  },
  {
    id: "tpl-table-extract",
    name: "HTML Table to Structured JSON",
    description: "Extract any HTML <table> directly into queryable rows & CSV",
    startUrl: "https://example.com/",
    headless: true,
    scheduleMinutes: 0,
    notifyOnChangeOnly: false,
    scheduleEnabled: false,
    defaultVars: {},
    updatedAt: 0,
    steps: [
      { id: "s1", kind: "extract_text", label: "Extract page heading", selector: "h1", value: "", attribute: "", outputKey: "heading", timeoutMs: 6000, enabled: true, sensitive: false },
      { id: "s2", kind: "extract_text", label: "Extract summary paragraph", selector: "p", value: "", attribute: "", outputKey: "summary", timeoutMs: 6000, enabled: true, sensitive: false },
    ],
  },
  {
    id: "tpl-portal-vault-login",
    name: "Portal Login (DPAPI Vault) & API Intercept",
    description: "Sign into a portal using encrypted {{vault:...}} credentials and capture backend JSON",
    startUrl: "https://your-internal-portal.local/login",
    headless: false,
    scheduleMinutes: 0,
    notifyOnChangeOnly: true,
    scheduleEnabled: false,
    defaultVars: { portal_user: "dev@company.com" },
    updatedAt: 0,
    steps: [
      { id: "s1", kind: "wait_for_selector", label: "Wait for email field", selector: "input[type=\"email\"], input[name=\"username\"]", value: "", attribute: "", outputKey: "", timeoutMs: 10000, enabled: true, sensitive: false },
      { id: "s2", kind: "fill", label: "Enter username", selector: "input[type=\"email\"], input[name=\"username\"]", value: "{{portal_user}}", attribute: "", outputKey: "", timeoutMs: 5000, enabled: true, sensitive: false },
      { id: "s3", kind: "fill", label: "Enter DPAPI Vault password", selector: "input[type=\"password\"]", value: "{{vault:portal_password}}", attribute: "", outputKey: "", timeoutMs: 5000, enabled: true, sensitive: true },
      { id: "s4", kind: "click", label: "Click Sign In", selector: "button[type=\"submit\"]", value: "", attribute: "", outputKey: "", timeoutMs: 5000, enabled: true, sensitive: false },
      { id: "s5", kind: "wait", label: "Wait for dashboard API calls", selector: "", value: "2500", attribute: "", outputKey: "", timeoutMs: 5000, enabled: true, sensitive: false },
      { id: "s6", kind: "capture_network", label: "Capture dashboard JSON", selector: "", value: "/api/", attribute: "", outputKey: "api_responses", timeoutMs: 5000, enabled: true, sensitive: false },
    ],
  },
];

/** Export any manual or recorded automation flow into standard Playwright TypeScript test code. */
export function exportFlowToPlaywright(flow: AutomationFlow): string {
  const lines: string[] = [
    `import { test, expect } from '@playwright/test';`,
    ``,
    `test(${JSON.stringify(flow.name || "browser automation")}, async ({ page }) => {`,
    `  const extracted: Record<string, unknown> = {};`,
  ];

  if (flow.startUrl) {
    lines.push(`  await page.goto(${JSON.stringify(flow.startUrl)}, { waitUntil: 'domcontentloaded' });`);
  }

  for (const step of flow.steps) {
    if (!step.enabled) continue;
    const sel = JSON.stringify(step.selector);
    const val = step.sensitive ? `process.env.FLOW_SECRET ?? ''` : JSON.stringify(step.value);
    const outKey = JSON.stringify(step.outputKey || step.id);

    switch (step.kind) {
      case "goto":
        lines.push(`  await page.goto(${val});`);
        break;
      case "wait":
        lines.push(`  await page.waitForTimeout(${Number(step.value) || 1000});`);
        break;
      case "wait_for_selector":
        lines.push(`  await page.locator(${sel}).first().waitFor({ timeout: ${step.timeoutMs || 8000} });`);
        break;
      case "click":
        lines.push(`  await page.locator(${sel}).first().click();`);
        break;
      case "hover":
        lines.push(`  await page.locator(${sel}).first().hover();`);
        break;
      case "scroll_to":
        lines.push(
          step.selector
            ? `  await page.locator(${sel}).first().scrollIntoViewIfNeeded();`
            : `  await page.evaluate(() => window.scrollTo(0, ${step.value === "bottom" ? "document.body.scrollHeight" : Number(step.value) || 0}));`,
        );
        break;
      case "fill":
        lines.push(`  await page.locator(${sel}).first().fill(${val});`);
        break;
      case "select":
        lines.push(`  await page.locator(${sel}).first().selectOption(${val});`);
        break;
      case "press":
        lines.push(`  await page.locator(${sel || "'body'"}).first().press(${val || "'Enter'"});`);
        break;
      case "handle_dialog":
        lines.push(`  page.once('dialog', d => ${step.value === "dismiss" ? "d.dismiss()" : `d.accept(${val})`});`);
        break;
      case "dismiss_popup":
        lines.push(`  await page.keyboard.press('Escape');`);
        break;
      case "switch_tab":
        lines.push(`  // Switch to popup/tab matching ${val}`);
        break;
      case "extract_text":
        lines.push(`  extracted[${outKey}] = (await page.locator(${sel}).first().innerText()).trim();`);
        break;
      case "extract_attr":
        lines.push(`  extracted[${outKey}] = await page.locator(${sel}).first().getAttribute(${JSON.stringify(step.attribute || "href")});`);
        break;
      case "extract_list":
        lines.push(`  extracted[${outKey}] = await page.locator(${sel}).allInnerTexts();`);
        break;
      case "extract_images":
        lines.push(`  extracted[${outKey}] = await page.locator(${sel || "'img'"}).evaluateAll(imgs => imgs.map(i => ({ src: i.src, alt: i.alt })));`);
        break;
      case "extract_links":
        lines.push(`  extracted[${outKey}] = await page.locator(${sel || "'a[href]'"}).evaluateAll(links => links.map(a => ({ label: a.innerText.trim(), href: a.href })));`);
        break;
      case "extract_metadata":
        lines.push(`  extracted[${outKey}] = await page.evaluate(() => ({ title: document.title, url: location.href }));`);
        break;
      case "extract_table":
        lines.push(
          `  extracted[${outKey}] = await page.locator(${sel}).first().evaluate((tbl) => {`,
          `    const rows = Array.from(tbl.querySelectorAll('tr'));`,
          `    if (!rows.length) return [];`,
          `    const hdrs = Array.from(rows[0].querySelectorAll('th,td')).map((c, i) => (c.textContent || '').trim() || \`col_\${i + 1}\`);`,
          `    return rows.slice(1).map((tr) => Object.fromEntries(hdrs.map((h, i) => [h, (tr.querySelectorAll('td,th')[i]?.textContent || '').trim()])));`,
          `  });`,
        );
        break;
      case "eval_js":
        lines.push(`  extracted[${outKey}] = await page.evaluate(() => (${step.value}));`);
        break;
      case "capture_network":
        lines.push(`  // Intercepted network payloads matching ${JSON.stringify(step.value)}`);
        break;
    }
  }

  lines.push(`  console.log(JSON.stringify(extracted, null, 2));`);
  lines.push(`  expect(extracted).toBeDefined();`);
  lines.push(`});`);
  return lines.join("\n");
}

/** Flatten the first extracted array or object map into CSV for Tabular Studio / Excel export. */
export function extractedToCsv(extracted: Record<string, unknown>): string {
  const firstArray = Object.values(extracted).find((v) => Array.isArray(v) && v.length > 0) as unknown[] | undefined;
  if (firstArray) {
    if (typeof firstArray[0] === "object" && firstArray[0] !== null) {
      const cols = Array.from(
        firstArray.reduce<Set<string>>((set, row) => {
          if (row && typeof row === "object") Object.keys(row).forEach((k) => set.add(k));
          return set;
        }, new Set()),
      );
      const esc = (v: unknown) => {
        const s = v === null || v === undefined ? "" : String(v);
        return s.includes(",") || s.includes('"') || s.includes("\n") ? `"${s.replace(/"/g, '""')}"` : s;
      };
      return [
        cols.map(esc).join(","),
        ...firstArray.map((r) => cols.map((c) => esc((r as Record<string, unknown>)[c])).join(",")),
      ].join("\n");
    }
    return ["value", ...firstArray.map((v) => `"${String(v).replace(/"/g, '""')}"`)].join("\n");
  }

  const entries = Object.entries(extracted);
  if (entries.length === 0) return "";
  return [
    "key,value",
    ...entries.map(([k, v]) => `"${k}","${String(typeof v === "string" ? v : JSON.stringify(v)).replace(/"/g, '""')}"`),
  ].join("\n");
}

/** Convert extracted data into Tab-Separated Values (Excel-ready). */
export function extractedToTsv(extracted: Record<string, unknown>): string {
  const csv = extractedToCsv(extracted);
  return csv.replace(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/g, "\t");
}

/** Convert extracted data into clean Markdown tables/sections. */
export function extractedToMarkdown(extracted: Record<string, unknown>): string {
  const sections: string[] = [];
  for (const [key, val] of Object.entries(extracted)) {
    sections.push(`## ${key}`);
    if (Array.isArray(val) && val.length > 0 && typeof val[0] === "object" && val[0] !== null) {
      const cols = Object.keys(val[0] as Record<string, unknown>);
      sections.push(`| ${cols.join(" | ")} |`);
      sections.push(`| ${cols.map(() => "---").join(" | ")} |`);
      for (const row of val as Record<string, unknown>[]) {
        sections.push(`| ${cols.map((c) => String(row[c] ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ")).join(" | ")} |`);
      }
    } else if (Array.isArray(val)) {
      sections.push(val.map((item) => `- ${typeof item === "string" ? item : JSON.stringify(item)}`).join("\n"));
    } else if (typeof val === "object" && val !== null) {
      sections.push(`\`\`\`json\n${JSON.stringify(val, null, 2)}\n\`\`\``);
    } else {
      sections.push(String(val ?? ""));
    }
  }
  return sections.join("\n\n");
}

/** Convert the first extracted object array into SQL INSERT statements. */
export function extractedToSql(extracted: Record<string, unknown>, tableName = "scraped_data"): string {
  const firstArray = Object.values(extracted).find(
    (v) => Array.isArray(v) && v.length > 0 && typeof v[0] === "object" && v[0] !== null,
  ) as Record<string, unknown>[] | undefined;
  if (!firstArray) {
    return `-- No tabular array found; inserting key/value rows\n` +
      Object.entries(extracted)
        .map(([k, v]) => `INSERT INTO ${tableName} (key, value) VALUES ('${k.replace(/'/g, "''")}', '${JSON.stringify(v).replace(/'/g, "''")}');`)
        .join("\n");
  }
  const cols = Object.keys(firstArray[0]);
  const safeCols = cols.map((c) => `"${c.replace(/"/g, '""')}"`).join(", ");
  return firstArray
    .map((row) => {
      const vals = cols
        .map((c) => {
          const v = row[c];
          if (v === null || v === undefined) return "NULL";
          if (typeof v === "number") return String(v);
          return `'${String(v).replace(/'/g, "''")}'`;
        })
        .join(", ");
      return `INSERT INTO ${tableName} (${safeCols}) VALUES (${vals});`;
    })
    .join("\n");
}
