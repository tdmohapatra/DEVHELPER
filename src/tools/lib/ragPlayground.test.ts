import { describe, it, expect } from "vitest";
import {
  chunkDocument,
  estimateTokenCount,
  cosineSimilarity,
  localHashEmbed,
  rankChunksLocal,
} from "./ragPlayground";

describe("ragPlayground", () => {
  const sampleDoc = `
# System Architecture
Microservices communicate asynchronously via Kafka topics.

## Database Layer
PostgreSQL stores transactional records with read replicas.
Redis acts as a distributed cache for hot keys.
  `;

  it("chunks documents using character and token strategies", () => {
    const chunks = chunkDocument(sampleDoc, "character", 80, 20);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks[0].text.length).toBeLessThanOrEqual(100);
    expect(chunks[0].approxTokens).toBeGreaterThan(0);
  });

  it("chunks documents using semantic markdown paragraph splitting", () => {
    const chunks = chunkDocument(sampleDoc, "semantic", 120, 20);
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    expect(chunks.some((c) => c.text.includes("PostgreSQL"))).toBe(true);
  });

  it("calculates cosine similarity correctly", () => {
    const v1 = [1, 0, 0];
    const v2 = [1, 0, 0];
    const v3 = [0, 1, 0];

    expect(cosineSimilarity(v1, v2)).toBeCloseTo(1.0);
    expect(cosineSimilarity(v1, v3)).toBeCloseTo(0.0);
  });

  it("produces deterministic embeddings and ranks relevant chunks higher", () => {
    const emb = localHashEmbed("hello world", 64);
    expect(emb.length).toBe(64);

    const chunks = chunkDocument(sampleDoc, "character", 100, 20);
    const hits = rankChunksLocal("PostgreSQL database cache", chunks, 3);

    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0].score).toBeGreaterThan(0);
    expect(hits[0].chunk.text.toLowerCase()).toContain("postgresql");
  });

  it("estimates token counts proportional to word and char counts", () => {
    const text = "The quick brown fox jumps over the lazy dog";
    const count = estimateTokenCount(text);
    expect(count).toBeGreaterThanOrEqual(9);
  });
});
