import { useEffect, useMemo, useRef, useState } from "react";
import { Download, FileText, Play, Pause, RotateCcw, Sparkles, ZoomIn, ZoomOut } from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import MonacoEditor from "@/components/MonacoEditor";
import { ResizableSplitPane } from "@/components/ui/resizable-split";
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
  const [animateFlow, setAnimateFlow] = useState(true);
  const [selectedNode, setSelectedNode] = useState<string | null>(null);
  const [customPositions, setCustomPositions] = useState<Record<string, { x: number; y: number }>>({});
  const dragRef = useRef<{ node: string; startX: number; startY: number; origX: number; origY: number } | null>(null);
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
    const inDeg = new Map<string, number>();
    const adj = new Map<string, string[]>();
    parsed.nodes.forEach((n) => {
      inDeg.set(n, 0);
      adj.set(n, []);
    });
    parsed.edges.forEach((e) => {
      adj.get(e.from)?.push(e.to);
      inDeg.set(e.to, (inDeg.get(e.to) ?? 0) + 1);
    });

    const layerOf = new Map<string, number>();
    const queue = parsed.nodes.filter((n) => (inDeg.get(n) ?? 0) === 0);
    if (queue.length === 0 && parsed.nodes.length > 0) queue.push(parsed.nodes[0]);
    const visited = new Set<string>(queue);
    queue.forEach((n) => layerOf.set(n, 0));

    while (queue.length > 0) {
      const cur = queue.shift()!;
      const curL = layerOf.get(cur) ?? 0;
      for (const nxt of adj.get(cur) ?? []) {
        layerOf.set(nxt, Math.max(layerOf.get(nxt) ?? 0, curL + 1));
        if (!visited.has(nxt)) {
          visited.add(nxt);
          queue.push(nxt);
        }
      }
    }
    parsed.nodes.forEach((n) => {
      if (!layerOf.has(n)) layerOf.set(n, 0);
    });

    const byLayer = new Map<number, string[]>();
    parsed.nodes.forEach((n) => {
      const l = layerOf.get(n) ?? 0;
      if (!byLayer.has(l)) byLayer.set(l, []);
      byLayer.get(l)!.push(n);
    });

    const positions = new Map<string, { x: number; y: number }>();
    let maxCol = 0;
    let maxRow = 0;
    for (const [col, list] of byLayer.entries()) {
      maxCol = Math.max(maxCol, col);
      maxRow = Math.max(maxRow, list.length);
      list.forEach((n, row) => {
        positions.set(n, customPositions[n] ?? { x: 40 + col * 250, y: 40 + row * 105 });
      });
    }
    return {
      positions,
      width: Math.max(780, (maxCol + 1) * 250 + 60),
      height: Math.max(380, maxRow * 105 + 60),
    };
  }, [parsed.nodes, parsed.edges, customPositions]);

  const nodeStyle = (name: string) => {
    const low = name.toLowerCase();
    if (/db|sql|postgres|mysql|mongo|redis|cache|store/.test(low)) return { stroke: "#10b981", badge: "#065f46", tag: "DATA" };
    if (/kafka|queue|rabbit|nats|bus|event|worker/.test(low)) return { stroke: "#f59e0b", badge: "#78350f", tag: "STREAM" };
    if (/client|web|ui|mobile|browser|user/.test(low)) return { stroke: "#a855f7", badge: "#581c87", tag: "CLIENT" };
    return { stroke: "#38bdf8", badge: "#0c4a6e", tag: "SERVICE" };
  };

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

        <ResizableSplitPane
          initialLeftPct={40}
          minPct={25}
          maxPct={70}
          left={
            <div className="flex h-full min-h-[430px] flex-col gap-2 pr-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold">Mermaid Definition</span>
                <Badge variant="outline">{parsed.nodes.length} nodes · {parsed.edges.length} links</Badge>
              </div>
              <div className="min-h-[400px] flex-1 overflow-hidden rounded-lg border border-border">
                <MonacoEditor value={code} onChange={(v) => setCode(v)} language="markdown" className="h-[420px]" />
              </div>
            </div>
          }
          right={
            <div className="flex h-full min-h-[430px] flex-col overflow-hidden rounded-lg border border-border bg-slate-950/95">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 px-3 py-2 text-xs text-slate-300">
                <span className="truncate font-medium">{title}</span>
                <div className="flex items-center gap-1">
                  <Button
                    size="sm"
                    variant={animateFlow ? "secondary" : "ghost"}
                    className="h-6 px-2 text-[11px]"
                    onClick={() => setAnimateFlow((v) => !v)}
                    title="Toggle animated data flow pulses"
                  >
                    {animateFlow ? <Pause className="mr-1 size-3" /> : <Play className="mr-1 size-3" />}
                    Flow
                  </Button>
                  {Object.keys(customPositions).length > 0 && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 px-2 text-[11px]"
                      onClick={() => setCustomPositions({})}
                      title="Reset dragged node positions"
                    >
                      <RotateCcw className="mr-1 size-3" /> Reset
                    </Button>
                  )}
                  <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => setZoom((z) => Math.max(0.5, z - 0.15))}>
                    <ZoomOut className="size-3.5" />
                  </Button>
                  <span className="w-10 text-center font-mono">{Math.round(zoom * 100)}%</span>
                  <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => setZoom((z) => Math.min(2, z + 0.15))}>
                    <ZoomIn className="size-3.5" />
                  </Button>
                </div>
              </div>
              <div
                className="min-h-[390px] flex-1 overflow-auto p-3"
                onMouseMove={(e) => {
                  const d = dragRef.current;
                  if (!d) return;
                  const dx = (e.clientX - d.startX) / zoom;
                  const dy = (e.clientY - d.startY) / zoom;
                  setCustomPositions((prev) => ({
                    ...prev,
                    [d.node]: { x: Math.max(10, Math.round(d.origX + dx)), y: Math.max(10, Math.round(d.origY + dy)) },
                  }));
                }}
                onMouseUp={() => { dragRef.current = null; }}
                onMouseLeave={() => { dragRef.current = null; }}
                onClick={() => setSelectedNode(null)}
              >
                <svg
                  ref={svgRef}
                  width={layout.width * zoom}
                  height={layout.height * zoom}
                  viewBox={`0 0 ${layout.width} ${layout.height}`}
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <defs>
                    <pattern id="dh-grid" width="24" height="24" patternUnits="userSpaceOnUse">
                      <circle cx="1" cy="1" r="1" fill="#1e293b" />
                    </pattern>
                    <marker id="dh-arrow" markerWidth="10" markerHeight="7" refX="9" refY="3.5" orient="auto">
                      <polygon points="0 0, 10 3.5, 0 7" fill="#38bdf8" />
                    </marker>
                    <filter id="dh-glow">
                      <feGaussianBlur stdDeviation="2.5" result="blur" />
                      <feMerge>
                        <feMergeNode in="blur" />
                        <feMergeNode in="SourceGraphic" />
                      </feMerge>
                    </filter>
                  </defs>
                  <rect width="100%" height="100%" fill="url(#dh-grid)" />
                  {parsed.edges.map((e, i) => {
                    const p1 = layout.positions.get(e.from);
                    const p2 = layout.positions.get(e.to);
                    if (!p1 || !p2) return null;
                    const x1 = p1.x + 170;
                    const y1 = p1.y + 26;
                    const x2 = p2.x;
                    const y2 = p2.y + 26;
                    const dx = Math.max(50, Math.abs(x2 - x1) * 0.45);
                    const pathD = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
                    const isHighlighted = !selectedNode || selectedNode === e.from || selectedNode === e.to;
                    return (
                      <g key={i} opacity={isHighlighted ? 1 : 0.2}>
                        <path
                          id={`dh-edge-${i}`}
                          d={pathD}
                          fill="none"
                          stroke="#38bdf8"
                          strokeWidth={isHighlighted && selectedNode ? "2.5" : "1.75"}
                          strokeDasharray={animateFlow ? "6 4" : undefined}
                          markerEnd="url(#dh-arrow)"
                        />
                        {animateFlow && isHighlighted && (
                          <circle r="3.5" fill="#38bdf8" filter="url(#dh-glow)">
                            <animateMotion dur="2.2s" repeatCount="indefinite" path={pathD} />
                          </circle>
                        )}
                        {e.label && (
                          <g transform={`translate(${(x1 + x2) / 2}, ${(y1 + y2) / 2 - 8})`}>
                            <rect x="-36" y="-10" width="72" height="16" rx="4" fill="#0f172a" stroke="#334155" strokeWidth="0.8" />
                            <text fill="#cbd5e1" fontSize="10" textAnchor="middle" y="2">
                              {e.label.slice(0, 14)}
                            </text>
                          </g>
                        )}
                      </g>
                    );
                  })}
                  {parsed.nodes.map((node) => {
                    const pos = layout.positions.get(node)!;
                    const st = nodeStyle(node);
                    const active = selectedNode === node;
                    return (
                      <g
                        key={node}
                        transform={`translate(${pos.x},${pos.y})`}
                        className="cursor-grab active:cursor-grabbing"
                        onMouseDown={(ev) => {
                          ev.stopPropagation();
                          dragRef.current = { node, startX: ev.clientX, startY: ev.clientY, origX: pos.x, origY: pos.y };
                        }}
                        onClick={(ev) => {
                          ev.stopPropagation();
                          setSelectedNode((prev) => (prev === node ? null : node));
                        }}
                      >
                        <rect
                          width="170"
                          height="52"
                          rx="10"
                          fill="#0f172a"
                          stroke={st.stroke}
                          strokeWidth={active ? "2.5" : "1.5"}
                          filter={active ? "url(#dh-glow)" : undefined}
                        />
                        <rect x="8" y="7" width="46" height="13" rx="3" fill={st.badge} />
                        <text x="31" y="16" fill="#e2e8f0" fontSize="8" fontWeight="700" textAnchor="middle">
                          {st.tag}
                        </text>
                        <text x="85" y="36" fill="#f8fafc" fontSize="11.5" fontWeight="600" textAnchor="middle">
                          {node.slice(0, 22)}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>
          }
        />
      </div>
    </ToolShell>
  );
}
