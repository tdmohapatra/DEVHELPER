export interface ImportedApiRequest {
  name: string;
  method: string;
  url: string;
  headers: Record<string, string>;
  body: string;
}

/** Parse Postman Collection v2.1, HAR 1.2, or VS Code .http/.rest files into requests. */
export function parseImportedApiSpec(raw: string): { format: string; requests: ImportedApiRequest[] } {
  const trimmed = raw.trim();
  if (!trimmed) return { format: "empty", requests: [] };

  if (trimmed.startsWith("{")) {
    const json = JSON.parse(trimmed) as Record<string, unknown>;
    // HAR archive
    if (json.log && typeof json.log === "object" && Array.isArray((json.log as { entries?: unknown[] }).entries)) {
      const entries = (json.log as { entries: Array<{ request?: Record<string, unknown> }> }).entries;
      const requests: ImportedApiRequest[] = [];
      for (const entry of entries) {
        const req = entry.request;
        if (!req || typeof req.url !== "string") continue;
        const headers: Record<string, string> = {};
        if (Array.isArray(req.headers)) {
          for (const h of req.headers as Array<{ name?: string; value?: string }>) {
            if (h.name && !h.name.startsWith(":")) headers[h.name] = h.value ?? "";
          }
        }
        const postData = req.postData as { text?: string } | undefined;
        requests.push({
          name: `${String(req.method ?? "GET")} ${req.url.slice(0, 60)}`,
          method: String(req.method ?? "GET").toUpperCase(),
          url: req.url,
          headers,
          body: postData?.text ?? "",
        });
      }
      return { format: "HAR", requests };
    }

    // Postman Collection v2.x
    if (Array.isArray(json.item)) {
      const requests: ImportedApiRequest[] = [];
      const walk = (items: Array<Record<string, unknown>>, prefix = "") => {
        for (const it of items) {
          const itemName = prefix ? `${prefix} / ${String(it.name ?? "Request")}` : String(it.name ?? "Request");
          if (Array.isArray(it.item)) {
            walk(it.item as Array<Record<string, unknown>>, itemName);
            continue;
          }
          const req = it.request as Record<string, unknown> | undefined;
          if (!req) continue;
          const urlVal = req.url;
          const url =
            typeof urlVal === "string"
              ? urlVal
              : typeof urlVal === "object" && urlVal !== null && "raw" in urlVal
                ? String((urlVal as { raw?: string }).raw ?? "")
                : "";
          const headers: Record<string, string> = {};
          if (Array.isArray(req.header)) {
            for (const h of req.header as Array<{ key?: string; value?: string; disabled?: boolean }>) {
              if (h.key && !h.disabled) headers[h.key] = h.value ?? "";
            }
          }
          const bodyObj = req.body as { raw?: string } | undefined;
          requests.push({
            name: itemName,
            method: String(req.method ?? "GET").toUpperCase(),
            url,
            headers,
            body: bodyObj?.raw ?? "",
          });
        }
      };
      walk(json.item as Array<Record<string, unknown>>);
      return { format: "Postman v2", requests };
    }
  }

  // .http / .rest format separated by ###
  const blocks = trimmed.split(/^###.*$/m).map((b) => b.trim()).filter(Boolean);
  const requests: ImportedApiRequest[] = [];
  for (const block of blocks) {
    const lines = block.split(/\r?\n/);
    const reqLineIdx = lines.findIndex((l) => /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+/i.test(l.trim()));
    if (reqLineIdx < 0) continue;
    const [method, url] = lines[reqLineIdx].trim().split(/\s+/);
    const headers: Record<string, string> = {};
    let bodyStart = lines.length;
    for (let i = reqLineIdx + 1; i < lines.length; i++) {
      const line = lines[i];
      if (!line.trim()) {
        bodyStart = i + 1;
        break;
      }
      const colon = line.indexOf(":");
      if (colon > 0) {
        headers[line.slice(0, colon).trim()] = line.slice(colon + 1).trim();
      }
    }
    const body = lines.slice(bodyStart).join("\n").trim();
    requests.push({
      name: `${method.toUpperCase()} ${url}`,
      method: method.toUpperCase(),
      url,
      headers,
      body,
    });
  }
  return { format: ".http", requests };
}
