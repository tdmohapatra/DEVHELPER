import { useMemo, useState } from "react";
import { Play, Search, Upload } from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/components/ui/toast";
import { executeRequest } from "@/lib/http";
import { useAiStore } from "@/stores/useAiStore";
import {
  chunkDocument,
  cosineSimilarity,
  estimateTokenCount,
  rankChunksLocal,
  type ChunkStrategy,
  type RetrievalHit,
} from "@/tools/lib/ragPlayground";

const SAMPLE_DOC = `# DevHelper RAG Architecture Guide

## Document Chunking
Chunking splits long manuals into overlapping segments. Typical production sizes range from 300 to 800 tokens with 10-15% overlap so context across boundaries is preserved.

## Vector Databases
Qdrant, ChromaDB, Pinecone, and pgvector store high-dimensional vectors alongside metadata filters. Combining BM25 keyword scoring with dense vector cosine similarity (hybrid search) improves recall on exact identifiers like error codes or FHIR resource IDs.

## Reranking & Grounding
A cross-encoder reranker re-scores top-20 retrieved candidates down to top-5 before passing grounded chunks into the LLM prompt with strict citation rules.`;

export function RagPlayground() {
  const aiCfg = useAiStore();

  const [docText, setDocText] = useState(SAMPLE_DOC);
  const [strategy, setStrategy] = useState<ChunkStrategy>("recursive");
  const [chunkSize, setChunkSize] = useState(260);
  const [overlap, setOverlap] = useState(40);
  const [query, setQuery] = useState("How does hybrid search improve recall on identifiers?");
  const [topK, setTopK] = useState(3);
  const [embedProvider, setEmbedProvider] = useState<"local" | "ollama" | "openai">("local");
  const [embedModel, setEmbedModel] = useState("nomic-embed-text");
  const [hits, setHits] = useState<RetrievalHit[]>([]);
  const [pipelineTrace, setPipelineTrace] = useState<string[]>([]);
  const [running, setRunning] = useState(false);

  const chunks = useMemo(
    () => chunkDocument(docText, strategy, chunkSize, overlap),
    [docText, strategy, chunkSize, overlap]
  );

  const totalTokens = useMemo(() => estimateTokenCount(docText), [docText]);

  const importDoc = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    void f.text().then((txt) => {
      setDocText(txt);
      toast.success(`Imported ${f.name} (${txt.length} chars)`);
    });
  };

  const runRetrieval = async () => {
    if (chunks.length === 0) return toast.error("Document has no text chunks.");
    setRunning(true);
    const trace: string[] = [
      `1. Extracted ${docText.length} chars (~${totalTokens} tokens).`,
      `2. Produced ${chunks.length} chunks via '${strategy}' (size=${chunkSize}, overlap=${overlap}).`,
    ];

    try {
      if (embedProvider === "local") {
        const res = rankChunksLocal(query, chunks, topK);
        setHits(res);
        trace.push("3. Computed local hashed-token vectors (offline fallback) for fast cosine comparison.");
        trace.push(`4. Retrieved top-${res.length} matches cleanly.`);
      } else if (embedProvider === "ollama") {
        const base = aiCfg.ollamaUrl.replace(/\/$/, "");
        const fetchVec = async (input: string): Promise<number[]> => {
          const r = await executeRequest({
            method: "POST",
            url: `${base}/api/embeddings`,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ model: embedModel || "nomic-embed-text", prompt: input }),
          });
          if (!r.ok) throw new Error(`Ollama embeddings HTTP ${r.status}`);
          return (JSON.parse(r.body).embedding as number[]) ?? [];
        };
        const qVec = await fetchVec(query);
        const scored: RetrievalHit[] = [];
        for (const chunk of chunks.slice(0, 20)) {
          const cVec = await fetchVec(chunk.text);
          scored.push({
            chunk,
            score: Number(cosineSimilarity(qVec, cVec).toFixed(4)),
            source: "live-embedding",
          });
        }
        scored.sort((a, b) => b.score - a.score);
        setHits(scored.slice(0, topK));
        trace.push(`3. Embedded query & chunks live via Ollama (${embedModel}).`);
      } else {
        await aiCfg.hydrateVaultKeys();
        const key = useAiStore.getState().openaiKey;
        if (!key) throw new Error("OpenAI API key missing in Settings.");
        const inputs = [query, ...chunks.slice(0, 25).map((c) => c.text)];
        const r = await executeRequest({
          method: "POST",
          url: `${aiCfg.openaiBaseUrl.replace(/\/$/, "")}/embeddings`,
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
          body: JSON.stringify({ model: embedModel || "text-embedding-3-small", input: inputs }),
        });
        if (!r.ok) throw new Error(`OpenAI embeddings HTTP ${r.status}`);
        const data = JSON.parse(r.body).data as { embedding: number[] }[];
        const qVec = data[0].embedding;
        const scored: RetrievalHit[] = chunks.slice(0, 25).map((chunk, i) => ({
          chunk,
          score: Number(cosineSimilarity(qVec, data[i + 1].embedding).toFixed(4)),
          source: "live-embedding",
        }));
        scored.sort((a, b) => b.score - a.score);
        setHits(scored.slice(0, topK));
        trace.push(`3. Embedded batch live via OpenAI (${embedModel || "text-embedding-3-small"}).`);
      }
      setPipelineTrace(trace);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
      setHits(rankChunksLocal(query, chunks, topK));
      trace.push(`3. Live endpoint unavailable (${(e as Error).message}); fell back to local vector scorer.`);
      setPipelineTrace(trace);
    } finally {
      setRunning(false);
    }
  };

  return (
    <ToolShell
      toolId="rag-playground"
      title="RAG Chunking & Vector Playground"
      description="Test character, token, recursive & semantic chunking strategies, inspect boundaries, embed via Ollama/OpenAI, and rank cosine similarity"
      actions={
        <div className="flex items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-xs hover:bg-muted">
            <Upload className="size-3.5" /> Import TXT/MD/JSON
            <input type="file" accept=".txt,.md,.json,.csv" className="hidden" onChange={importDoc} />
          </label>
          <Button size="sm" disabled={running} onClick={runRetrieval}>
            <Play className="mr-1 size-3.5" /> {running ? "Scoring..." : "Run Retrieval"}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-3 rounded-lg border border-border bg-card p-3 sm:grid-cols-2 lg:grid-cols-6 text-xs">
          <div>
            <label className="text-muted-foreground">Strategy</label>
            <select
              value={strategy}
              onChange={(e) => setStrategy(e.target.value as ChunkStrategy)}
              className="mt-1 h-8 w-full rounded border border-border bg-background px-2"
            >
              <option value="recursive">Recursive</option>
              <option value="semantic">Semantic (Sections)</option>
              <option value="character">Character Window</option>
              <option value="token">Token Window</option>
            </select>
          </div>
          <div>
            <label className="text-muted-foreground">Chunk Size</label>
            <Input type="number" value={chunkSize} onChange={(e) => setChunkSize(Number(e.target.value) || 200)} className="mt-1 h-8 text-xs font-mono" />
          </div>
          <div>
            <label className="text-muted-foreground">Overlap</label>
            <Input type="number" value={overlap} onChange={(e) => setOverlap(Number(e.target.value) || 0)} className="mt-1 h-8 text-xs font-mono" />
          </div>
          <div>
            <label className="text-muted-foreground">Top-K</label>
            <Input type="number" value={topK} onChange={(e) => setTopK(Number(e.target.value) || 3)} className="mt-1 h-8 text-xs font-mono" />
          </div>
          <div>
            <label className="text-muted-foreground">Embedding Engine</label>
            <select
              value={embedProvider}
              onChange={(e) => setEmbedProvider(e.target.value as "local" | "ollama" | "openai")}
              className="mt-1 h-8 w-full rounded border border-border bg-background px-2"
            >
              <option value="local">Local Vector (Offline)</option>
              <option value="ollama">Ollama /api/embeddings</option>
              <option value="openai">OpenAI Embeddings</option>
            </select>
          </div>
          <div>
            <label className="text-muted-foreground">Model</label>
            <Input value={embedModel} onChange={(e) => setEmbedModel(e.target.value)} className="mt-1 h-8 text-xs font-mono" />
          </div>
        </div>

        <div className="flex gap-2">
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Enter retrieval test query..." className="text-xs" />
          <Button size="sm" variant="secondary" disabled={running} onClick={runRetrieval}>
            <Search className="mr-1 size-3.5" /> Query Top-{topK}
          </Button>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span>Source Document</span>
              <Badge variant="outline">~{totalTokens} tokens · {chunks.length} chunks</Badge>
            </div>
            <Textarea value={docText} onChange={(e) => setDocText(e.target.value)} className="h-72 text-xs leading-5" />
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold">Chunk Boundary Visualizer ({chunks.length})</div>
            <div className="h-72 overflow-auto space-y-2 rounded-lg border border-border bg-card p-3">
              {chunks.map((c) => (
                <div key={c.id} className="rounded border border-border/80 bg-background/60 p-2 text-xs">
                  <div className="mb-1 flex items-center justify-between text-[10px] text-muted-foreground">
                    <span className="font-mono font-semibold text-primary">Chunk #{c.index + 1}</span>
                    <span>chars {c.start}-{c.end} · ~{c.approxTokens} tokens</span>
                  </div>
                  <p className="whitespace-pre-wrap text-[11px]">{c.text}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {hits.length > 0 && (
          <div className="rounded-lg border border-border bg-card p-3 space-y-2">
            <div className="text-xs font-semibold">Top-K Similarity Results & Pipeline Execution Trace</div>
            {hits.map((h) => (
              <div key={h.chunk.id} className="rounded border border-primary/30 bg-primary/5 p-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-semibold">Chunk #{h.chunk.index + 1}</span>
                  <div className="flex gap-1.5">
                    <Badge variant="success">Cosine {h.score}</Badge>
                    <Badge variant="outline">{h.source}</Badge>
                  </div>
                </div>
                <p className="mt-1 text-muted-foreground">{h.chunk.text}</p>
              </div>
            ))}
            <div className="pt-2 border-t border-border text-[11px] font-mono text-muted-foreground space-y-0.5">
              {pipelineTrace.map((line, i) => (
                <div key={i}>{line}</div>
              ))}
            </div>
          </div>
        )}
      </div>
    </ToolShell>
  );
}
