import { TOOLS } from "@/tools/registry";
import { invokeNative, isTauri } from "@/lib/platform";

export interface ToolKnowledgeChunk {
  id: string;
  name: string;
  category: string;
  route: string;
  description: string;
  keywords: string[];
  naturalPhrases: string[];
}

const NATURAL_PHRASES: Record<string, string[]> = {
  "database-toolkit": ["test sql connection", "run query", "connect database", "mssql", "postgres", "mysql", "sqlite"],
  "api-tester": ["test rest api", "send http request", "call endpoint", "postman", "curl"],
  "browser-automation": ["automate browser", "scrape website", "record clicks", "cdp flow"],
  "custom-browser": ["open web browser", "browse site", "reader mode"],
  "markdown-excel": ["open excel", "edit csv", "read markdown", "md file", "spreadsheet"],
  "tabular-pdf": ["csv viewer", "pdf inspector", "spreadsheet table"],
  "json-formatter": ["format json", "pretty print json", "validate json"],
  "guid-generator": ["create guid", "make uuid", "generate id"],
  "nginx-studio": ["reverse proxy", "expose local port", "nginx config", "tunnel"],
  "design-toolkit": ["html preview", "wcag contrast", "css gradient", "shadow generator"],
  "diagram-studio": ["mermaid diagram", "architecture chart", "flowchart"],
  "cdn-studio": ["search cdn", "cdnjs", "cache control headers"],
  "terminal": ["open shell", "run command", "powershell", "cmd"],
  "git-workbench": ["git status", "commit changes", "diff", "rebase", "github", "repo", "repository", "pull request", "branch"],
  "docker-tool": ["containers", "docker images", "docker compose"],
};

const STOP_WORDS = new Set([
  "tool", "tools", "app", "screen", "window", "tab", "the", "a", "an",
  "for", "which", "what", "who", "where", "how", "we", "use", "can", "i",
  "to", "in", "on", "of", "and", "or", "with", "please", "my", "me", "is",
]);

export function tokenizeQuery(query: string): string[] {
  const raw = query.trim().toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const filtered = raw.filter((tk) => !STOP_WORDS.has(tk));
  return filtered.length > 0 ? filtered : raw;
}

export const ALL_TOOL_CHUNKS: ToolKnowledgeChunk[] = TOOLS.map((t) => ({
  id: t.id,
  name: t.name,
  category: t.category,
  route: t.route,
  description: t.description,
  keywords: t.keywords,
  naturalPhrases: NATURAL_PHRASES[t.id] ?? [],
}));

export function searchToolChunks(query: string, limit = 8): ToolKnowledgeChunk[] {
  const q = query.trim().toLowerCase();
  if (!q) return ALL_TOOL_CHUNKS.slice(0, limit);
  const tokens = tokenizeQuery(q);
  const compactQ = tokens.join("");

  return ALL_TOOL_CHUNKS
    .map((chunk) => {
      const nameLow = chunk.name.toLowerCase();
      const idLow = chunk.id.toLowerCase();
      const hay = `${idLow} ${nameLow} ${chunk.category} ${chunk.description} ${chunk.keywords.join(" ")} ${chunk.naturalPhrases.join(" ")}`.toLowerCase();
      let score = 0;
      if (idLow === q || nameLow === q) score += 25;
      if (compactQ && (nameLow.replace(/[^a-z0-9]/g, "").includes(compactQ) || idLow.replace(/[^a-z0-9]/g, "").includes(compactQ))) {
        score += 12;
      }
      for (const tk of tokens) {
        if (nameLow.includes(tk) || idLow.includes(tk)) score += 5;
        else if (chunk.keywords.some((k) => k.toLowerCase().includes(tk))) score += 4;
        else if (hay.includes(tk)) score += 2;
        // Stemming fallback (e.g. "parsing" -> "parse", "github" -> "git")
        else if (tk.length >= 4 && hay.includes(tk.slice(0, Math.max(3, tk.length - 3)))) score += 2;
      }
      for (const ph of chunk.naturalPhrases) {
        if (q.includes(ph) || ph.includes(q)) score += 6;
      }
      return { chunk, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.chunk);
}

/** Syncs all 98 tool knowledge chunks into the native SQLite RAG index (`star://tools`). */
export async function syncToolChunksToRag(): Promise<number> {
  if (!isTauri()) return ALL_TOOL_CHUNKS.length;
  const payload = ALL_TOOL_CHUNKS.map((c) => ({
    id: c.id,
    content: `Tool: ${c.name} (${c.id})\nCategory: ${c.category}\nRoute: ${c.route}\nDescription: ${c.description}\nKeywords: ${c.keywords.join(", ")}\nNatural Phrases: ${c.naturalPhrases.join(", ")}`,
  }));
  const res = await invokeNative<{ chunkCount: number }>("rag_index_star_chunks", { chunks: payload });
  return res.chunkCount;
}
