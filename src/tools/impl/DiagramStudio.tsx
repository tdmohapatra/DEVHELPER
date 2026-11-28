import { useEffect, useMemo, useRef, useState } from "react";
import { Download, FileText, Sparkles, ZoomIn, ZoomOut } from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/components/ui/toast";
import { aiChat } from "@/lib/ai";
import { useAiStore } from "@/stores/useAiStore";
import { usePlatformStore } from "@/stores/usePlatformStore";
import { DIAGRAM_TEMPLATES, generateArchitectureMarkdown } from "@/tools/lib/diagramStudio";

interface GraphEdge {
  from: string;
  to: string;
  label?: string;
}

function parseDiagramRelations(code: string): { nodes: string[]; edges: GraphEdge[] } {
  const nodesSet = new Set<string>();
  const edges: GraphEdge[] = [];
  for (const raw of code.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || /^(flowchart|graph|sequenceDiagram|classDiagram|erDiagram|stateDiagram|subgraph|end|%%)/i.test(line)) {
      continue;
    }
    const clean = (s: string) =>
      s
        .trim()
        .replace(/^([A-Za-z0-9_.-]+)\[\((.+?)\)\]$/, "$2")
        .replace(/^([A-Za-z0-9_.-]+)\[(.+?)\]$/, "$2")
        .replace(/^([A-Za-z0-9_.-]+)\((.+?)\)$/, "$2")
        .replace(/"/g, "")
        .trim();

    const m = line.match(
      /^(.+?)\s*(?:--+>|==+>|-\.-+>|->|->>|-->>|\|\|--o\{|\|\|--\|\{|\}\|--o\{|<\|--)\s*(?:\|([^|]+)\|)?\s*([^:]+?)(?:\s*:\s*(.+))?$/
    );
    if (m) {
      const from = clean(m[1]);
      const to = clean(m[3]);
      if (from && to) {
        nodesSet.add(from);
        nodesSet.add(to);
        edges.push({ from, to, label: (m[2] ?? m[4])?.trim() });
      }
    }
  }
  return { nodes: [...nodesSet], edges };
}

export function DiagramStudio() {
  const configured = useAiStore((s) => s.isConfigured());
  const { consumeHandoff, setToolSnapshot } = usePlatformStore();

  const [selectedId, setSelectedId] = useState(DIAGRAM_TEMPLATES[0].id);
  const [title, setTitle] = useState(DIAGRAM_TEMPLATES[0].title);
  const [code, setCode] = useState(DIAGRAM_TEMPLATES[0].code);
  const [aiPrompt, setAiPrompt] = useState("");
  const [loadingAi, setLoadingAi] = useState(false);
  const [zoom, setZoom] = useState(1);
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    const h = consumeHandoff("mermaid-diagram");
    if (h && h.kind === "mermaid-diagram") {
      setTitle(h.title);
      setCode(h.code);
    }
  }, [consumeHandoff]);

  const parsed = useMemo(() => parseDiagramRelations(code), [code]);

  useEffect(() => {
    setToolSnapshot("diagram-studio", {
      summary: `Diagram '${title}' (${parsed.nodes.length} nodes, ${parsed.edges.length} edges)`,
      payload: code,
    });
  }, [title, parsed.nodes.length, parsed.edges.length, code, setToolSnapshot]);

  const layout = useMemo(() => {
    const cols = 3;
    const positions = new Map<string, { x: number; y: number }>();
    parsed.nodes.forEach((n, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      positions.set(n, { x: 40 + col * 240, y: 40 + row * 115 });
    });
    const rows = Math.max(1, Math.ceil(parsed.nodes.length / cols));
    return { positions, width: Math.max(760, cols * 240 + 40), height: Math.max(360, rows * 115 + 60) };
  }, [parsed.nodes]);

  const generateWithAi = async () => {
    if (!aiPrompt.trim()) return;
    if (!configured) return toast.error("Configure an AI provider in Settings first.");
    setLoadingAi(true);
    try {
      const res = await aiChat([
        { role: "system", content: "Return ONLY valid Mermaid diagram syntax inside ```mermaid ... ``` fences for the user architecture." },
        { role: "user", content: aiPrompt },
      ]);
      const match = res.match(/```mermaid\s*([\s\S]*?)```/i);
      setCode((match?.[1] ?? res).trim());
      setTitle(aiPrompt.slice(0, 48));
      toast.success("Generated architecture diagram");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setLoadingAi(false);
    }
  };

  const downloadSvg = () => {
    if (!svgRef.current) return;
    const raw = new XMLSerializer().serializeToString(svgRef.current);
    const blob = new Blob([raw], { type: "image/svg+xml" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${title.replace(/\s+/g, "-").toLowerCase()}.svg`;
    a.click();
  };

  const downloadPng = () => {
    if (!svgRef.current) return;
    const raw = new XMLSerializer().serializeToString(svgRef.current);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = layout.width * 2;
      canvas.height = layout.height * 2;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const a = document.createElement("a");
      a.href = canvas.toDataURL("image/png");
      a.download = `${title.replace(/\s+/g, "-").toLowerCase()}.png`;
      a.click();
    };
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(raw)}`;
  };

  const exportMarkdownSpec = () => {
    const md = generateArchitectureMarkdown(title, code, `Auto-exported ${title} architecture document.`);
    const blob = new Blob([md], { type: "text/markdown" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${title.replace(/\s+/g, "-").toLowerCase()}-architecture.md`;
    a.click();
  };

  return (
    <ToolShell
      toolId="diagram-studio"
      title="Mermaid & Architecture Diagram Studio"
      description="Create Flowcharts, Sequence, Class, ERD, State, C4, Deployment, Data Flow & Infrastructure diagrams with AI and SVG/PNG export"
      actions={
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant="outline" onClick={downloadSvg}>
            <Download className="mr-1 size-3.5" /> SVG
          </Button>
          <Button size="sm" variant="outline" onClick={downloadPng}>
            <Download className="mr-1 size-3.5" /> PNG
          </Button>
          <Button size="sm" variant="outline" onClick={exportMarkdownSpec}>
            <FileText className="mr-1 size-3.5" /> Spec .md
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedId}
            onChange={(e) => {
              const tpl = DIAGRAM_TEMPLATES.find((t) => t.id === e.target.value);
              if (tpl) {
                setSelectedId(tpl.id);
                setTitle(tpl.title);
                setCode(tpl.code);
              }
            }}
            className="h-9 rounded-md border border-border bg-background px-2 text-xs"
          >
            {DIAGRAM_TEMPLATES.map((t) => (
              <option key={t.id} value={t.id}>
                [{t.kind}] {t.title}
              </option>
            ))}
          </select>
          <Input
            value={aiPrompt}
            onChange={(e) => setAiPrompt(e.target.value)}
            placeholder="Describe architecture to generate with AI (e.g. .NET API + Outbox + Kafka + Redis)..."
            className="flex-1 text-xs"
          />
          <Button size="sm" disabled={loadingAi || !aiPrompt.trim()} onClick={generateWithAi}>
            <Sparkles className="mr-1 size-3.5" /> {loadingAi ? "Generating..." : "AI Diagram"}
          </Button>
        </div>

        <div className="grid gap-4 lg:grid-cols-12">
          <div className="lg:col-span-5 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold">Mermaid Definition</span>
              <Badge variant="outline">{parsed.nodes.length} nodes · {parsed.edges.length} links</Badge>
            </div>
            <Textarea mono value={code} onChange={(e) => setCode(e.target.value)} className="h-[430px] text-xs" />
          </div>

          <div className="lg:col-span-7 flex flex-col rounded-lg border border-border bg-slate-950/90 overflow-hidden">
            <div className="flex items-center justify-between border-b border-border/60 px-3 py-2 text-xs text-slate-300">
              <span className="font-medium truncate">{title}</span>
              <div className="flex items-center gap-1">
                <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => setZoom((z) => Math.max(0.5, z - 0.15))}>
                  <ZoomOut className="size-3.5" />
                </Button>
                <span className="w-10 text-center font-mono">{Math.round(zoom * 100)}%</span>
                <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => setZoom((z) => Math.min(2, z + 0.15))}>
                  <ZoomIn className="size-3.5" />
                </Button>
              </div>
            </div>
            <div className="min-h-[390px] flex-1 overflow-auto p-3">
              <svg
                ref={svgRef}
                width={layout.width * zoom}
                height={layout.height * zoom}
                viewBox={`0 0 ${layout.width} ${layout.height}`}
                xmlns="http://www.w3.org/2000/svg"
              >
                <defs>
                  <marker id="dh-arrow" markerWidth="10" markerHeight="7" refX="9" refY="3.5" orient="auto">
                    <polygon points="0 0, 10 3.5, 0 7" fill="#38bdf8" />
                  </marker>
                </defs>
                {parsed.edges.map((e, i) => {
                  const p1 = layout.positions.get(e.from);
                  const p2 = layout.positions.get(e.to);
                  if (!p1 || !p2) return null;
                  const x1 = p1.x + 85;
                  const y1 = p1.y + 24;
                  const x2 = p2.x + 85;
                  const y2 = p2.y + 24;
                  return (
                    <g key={i}>
                      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#38bdf8" strokeWidth="2" markerEnd="url(#dh-arrow)" />
                      {e.label && (
                        <text x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 6} fill="#cbd5e1" fontSize="11" textAnchor="middle">
                          {e.label}
                        </text>
                      )}
                    </g>
                  );
                })}
                {parsed.nodes.map((node) => {
                  const pos = layout.positions.get(node)!;
                  return (
                    <g key={node} transform={`translate(${pos.x},${pos.y})`}>
                      <rect width="170" height="48" rx="8" fill="#1e293b" stroke="#6366f1" strokeWidth="1.5" />
                      <text x="85" y="29" fill="#f8fafc" fontSize="12" fontWeight="600" textAnchor="middle">
                        {node.slice(0, 22)}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>
        </div>
      </div>
    </ToolShell>
  );
}
