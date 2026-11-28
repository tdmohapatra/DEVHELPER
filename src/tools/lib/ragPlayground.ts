export type ChunkStrategy = "character" | "token" | "recursive" | "semantic";

export interface DocumentChunk {
  id: string;
  index: number;
  start: number;
  end: number;
  text: string;
  approxTokens: number;
}

export interface RetrievalHit {
  chunk: DocumentChunk;
  score: number;
  source: "live-embedding" | "local-tfidf";
}

export function estimateTokenCount(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(words, Math.ceil(text.length / 4));
}

export function chunkDocument(
  text: string,
  strategy: ChunkStrategy,
  chunkSize: number,
  overlap: number
): DocumentChunk[] {
  const clean = text.replace(/\r\n/g, "\n");
  if (!clean.trim()) return [];
  const size = Math.max(40, chunkSize);
  const stepOverlap = Math.min(Math.max(0, overlap), Math.floor(size * 0.6));
  const out: DocumentChunk[] = [];

  if (strategy === "character" || strategy === "token") {
    const charWindow = strategy === "token" ? size * 4 : size;
    const charOverlap = strategy === "token" ? stepOverlap * 4 : stepOverlap;
    let pos = 0;
    let idx = 0;
    while (pos < clean.length) {
      const end = Math.min(clean.length, pos + charWindow);
      const slice = clean.slice(pos, end).trim();
      if (slice) {
        out.push({
          id: `chk-${idx}`,
          index: idx++,
          start: pos,
          end,
          text: slice,
          approxTokens: estimateTokenCount(slice),
        });
      }
      if (end >= clean.length) break;
      pos = Math.max(pos + 1, end - charOverlap);
    }
    return out;
  }

  // Recursive or semantic splitting by markdown headings/paragraphs then bounded size
  const separators = strategy === "semantic" ? /\n(?=#{1,4}\s)|\n{2,}|(?<=[.!?])\s+/ : /\n{2,}|\n/;
  const units = clean.split(separators).map((u) => u.trim()).filter(Boolean);
  let buf = "";
  let cursor = 0;
  let idx = 0;

  const flush = () => {
    const s = buf.trim();
    if (!s) return;
    out.push({
      id: `chk-${idx}`,
      index: idx++,
      start: cursor,
      end: cursor + s.length,
      text: s,
      approxTokens: estimateTokenCount(s),
    });
    cursor += Math.max(1, s.length - stepOverlap);
    buf = stepOverlap > 0 ? s.slice(-stepOverlap) : "";
  };

  for (const unit of units) {
    if ((buf ? buf.length + 1 : 0) + unit.length > size && buf.trim()) {
      flush();
    }
    buf = buf ? `${buf}\n${unit}` : unit;
    if (buf.length > size * 1.4) {
      flush();
    }
  }
  if (buf.trim()) flush();
  return out;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  if (n === 0) return 0;
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < n; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  return denom === 0 ? 0 : dot / denom;
}

/**
 * Computes deterministic hashed-ngram local vector embeddings for offline similarity testing
 * when live Ollama/OpenAI embedding endpoints are offline or omitted.
 */
export function localHashEmbed(text: string, dims = 128): number[] {
  const vec = new Array<number>(dims).fill(0);
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  for (const tok of tokens) {
    let h = 2166136261;
    for (let i = 0; i < tok.length; i++) {
      h ^= tok.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    const bucket = Math.abs(h) % dims;
    vec[bucket] += 1;
  }
  return vec;
}

export function rankChunksLocal(query: string, chunks: DocumentChunk[], topK = 5): RetrievalHit[] {
  const qVec = localHashEmbed(query);
  return chunks
    .map((chunk) => ({
      chunk,
      score: Number(cosineSimilarity(qVec, localHashEmbed(chunk.text)).toFixed(4)),
      source: "local-tfidf" as const,
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(1, topK));
}
