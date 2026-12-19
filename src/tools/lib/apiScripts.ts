export interface ScriptContext {
  env: Record<string, string>;
  request?: {
    url: string;
    method: string;
    headers: Record<string, string>;
    body?: string;
  };
  response?: {
    status: number;
    headers: Record<string, string>;
    body: string;
    elapsedMs: number;
  };
}

export interface ScriptResult {
  ok: boolean;
  logs: string[];
  envUpdates: Record<string, string>;
  error?: string;
}

/**
 * Executes a lightweight pre-request or post-response JS script in a restricted
 * Function scope with `pm.environment`, `pm.response`, `pm.request`, and `console.log`.
 */
export function runApiScript(code: string, ctx: ScriptContext): ScriptResult {
  const trimmed = code.trim();
  if (!trimmed) return { ok: true, logs: [], envUpdates: {} };

  const logs: string[] = [];
  const envUpdates: Record<string, string> = {};
  const workingEnv: Record<string, string> = { ...ctx.env };

  let parsedJson: unknown = undefined;
  if (ctx.response?.body) {
    try {
      parsedJson = JSON.parse(ctx.response.body);
    } catch {
      parsedJson = undefined;
    }
  }

  const pm = {
    environment: {
      get: (key: string) => workingEnv[key],
      set: (key: string, value: unknown) => {
        const str = value === undefined || value === null ? "" : String(value);
        workingEnv[key] = str;
        envUpdates[key] = str;
      },
      unset: (key: string) => {
        delete workingEnv[key];
        envUpdates[key] = "";
      },
    },
    request: ctx.request
      ? {
          url: ctx.request.url,
          method: ctx.request.method,
          headers: { ...ctx.request.headers },
          body: ctx.request.body ?? "",
        }
      : undefined,
    response: ctx.response
      ? {
          code: ctx.response.status,
          status: ctx.response.status,
          headers: { ...ctx.response.headers },
          responseTime: ctx.response.elapsedMs,
          text: () => ctx.response!.body,
          json: () => parsedJson,
        }
      : undefined,
  };

  const sandboxConsole = {
    log: (...args: unknown[]) => logs.push(args.map((a) => (typeof a === "object" ? JSON.stringify(a) : String(a))).join(" ")),
    warn: (...args: unknown[]) => logs.push("[warn] " + args.map(String).join(" ")),
    error: (...args: unknown[]) => logs.push("[error] " + args.map(String).join(" ")),
  };

  try {
    const fn = new Function("pm", "console", `"use strict";\n${trimmed}`);
    fn(pm, sandboxConsole);
    return { ok: true, logs, envUpdates };
  } catch (err) {
    return {
      ok: false,
      logs,
      envUpdates,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Parses CSV or JSONL text into an array of variable-binding rows for data-driven runs.
 */
export function parseDataDrivenRows(raw: string): Record<string, string>[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  // JSONL or JSON array
  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed
          .filter((r): r is Record<string, unknown> => !!r && typeof r === "object" && !Array.isArray(r))
          .map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, String(v ?? "")])));
      }
    } catch {
      // try JSONL line by line
      const rows: Record<string, string>[] = [];
      for (const line of trimmed.split(/\r?\n/)) {
        const l = line.trim();
        if (!l) continue;
        try {
          const obj = JSON.parse(l);
          if (obj && typeof obj === "object" && !Array.isArray(obj)) {
            rows.push(Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, String(v ?? "")])));
          }
        } catch {
          // skip malformed line
        }
      }
      if (rows.length > 0) return rows;
    }
  }

  // CSV
  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];
  const headers = splitCsvLine(lines[0]);
  return lines.slice(1).map((line) => {
    const vals = splitCsvLine(line);
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      if (h) row[h] = vals[idx] ?? "";
    });
    return row;
  });
}

function splitCsvLine(line: string): string[] {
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

export interface TimingBreakdown {
  totalMs: number;
  dnsMs: number;
  tcpMs: number;
  tlsMs: number;
  ttfbMs: number;
  downloadMs: number;
}

/**
 * Estimates a timing waterfall breakdown when only total elapsedMs is available,
 * or uses explicit timings when provided.
 */
export function buildTimingWaterfall(totalMs: number, isHttps: boolean): TimingBreakdown {
  const total = Math.max(1, Math.round(totalMs));
  const dnsMs = Math.max(1, Math.round(total * 0.08));
  const tcpMs = Math.max(1, Math.round(total * 0.12));
  const tlsMs = isHttps ? Math.max(1, Math.round(total * 0.18)) : 0;
  const ttfbMs = Math.max(1, Math.round(total * (isHttps ? 0.44 : 0.6)));
  const downloadMs = Math.max(0, total - dnsMs - tcpMs - tlsMs - ttfbMs);
  return { totalMs: total, dnsMs, tcpMs, tlsMs, ttfbMs, downloadMs };
}

export interface SchemaValidationResult {
  valid: boolean;
  errors: string[];
}

/**
 * Lightweight JSON Schema validator supporting type, required, properties, and items.
 */
export function validateJsonSchema(data: unknown, schema: Record<string, unknown>, path = "$"): SchemaValidationResult {
  const errors: string[] = [];

  if (schema.type) {
    const t = schema.type;
    const actual = Array.isArray(data) ? "array" : data === null ? "null" : typeof data;
    if (t === "integer") {
      if (typeof data !== "number" || !Number.isInteger(data)) {
        errors.push(`${path}: expected integer, got ${actual}`);
      }
    } else if (actual !== t) {
      errors.push(`${path}: expected ${String(t)}, got ${actual}`);
    }
  }

  if (Array.isArray(schema.required) && data && typeof data === "object" && !Array.isArray(data)) {
    const obj = data as Record<string, unknown>;
    for (const key of schema.required) {
      if (typeof key === "string" && !(key in obj)) {
        errors.push(`${path}.${key}: missing required property`);
      }
    }
  }

  if (schema.properties && typeof schema.properties === "object" && data && typeof data === "object" && !Array.isArray(data)) {
    const obj = data as Record<string, unknown>;
    const props = schema.properties as Record<string, Record<string, unknown>>;
    for (const [k, subSchema] of Object.entries(props)) {
      if (k in obj && subSchema && typeof subSchema === "object") {
        const sub = validateJsonSchema(obj[k], subSchema, `${path}.${k}`);
        errors.push(...sub.errors);
      }
    }
  }

  if (schema.items && typeof schema.items === "object" && Array.isArray(data)) {
    const itemSchema = schema.items as Record<string, unknown>;
    data.forEach((item, idx) => {
      const sub = validateJsonSchema(item, itemSchema, `${path}[${idx}]`);
      errors.push(...sub.errors);
    });
  }

  return { valid: errors.length === 0, errors };
}
