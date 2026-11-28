export interface ParsedHostRow {
  id: string;
  enabled: boolean;
  ip: string;
  hostname: string;
  comment: string;
}

export function parseHostsText(raw: string): ParsedHostRow[] {
  const rows: ParsedHostRow[] = [];
  raw.split(/\r?\n/).forEach((line, idx) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    const isCommentedMapping = /^#\s*(\d{1,3}(?:\.\d{1,3}){3}|::1)\s+\S+/.test(trimmed);
    if (trimmed.startsWith("#") && !isCommentedMapping) return;

    const clean = isCommentedMapping ? trimmed.replace(/^#\s*/, "") : trimmed;
    const [mappingPart, ...commentParts] = clean.split("#");
    const tokens = mappingPart.trim().split(/\s+/);
    if (tokens.length < 2) return;
    rows.push({
      id: `host-${idx}`,
      enabled: !isCommentedMapping,
      ip: tokens[0],
      hostname: tokens[1],
      comment: commentParts.join("#").trim(),
    });
  });
  return rows;
}

export function serializeHostsText(rows: ParsedHostRow[]): string {
  const header = [
    "# Edited via DevHelper Windows Services & Hosts Inspector",
    "127.0.0.1 localhost",
    "::1 localhost",
    "",
  ];
  const body = rows
    .filter((r) => r.ip.trim() && r.hostname.trim())
    .filter((r) => !(r.hostname.trim() === "localhost" && (r.ip.trim() === "127.0.0.1" || r.ip.trim() === "::1")))
    .map((r) => {
      const prefix = r.enabled ? "" : "# ";
      const c = r.comment.trim() ? ` # ${r.comment.trim()}` : "";
      return `${prefix}${r.ip.trim()} ${r.hostname.trim()}${c}`;
    });
  return [...header, ...body, ""].join("\n");
}
