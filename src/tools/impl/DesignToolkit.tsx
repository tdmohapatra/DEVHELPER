import { useMemo, useState } from "react";
import { Download, Palette } from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { CopyButton } from "@/components/CopyButton";
import { generateTailwindScale, optimizeSvg, wcagContrastRatio } from "@/tools/lib/designToolkit";

export function DesignToolkit() {
  const [tab, setTab] = useState<"wcag" | "layout" | "svg">("wcag");

  // WCAG + Tailwind Palette
  const [fgHex, setFgHex] = useState("#F8FAFC");
  const [bgHex, setBgHex] = useState("#0F172A");
  const [brandHex, setBrandHex] = useState("#6366F1");

  // Flexbox / Grid Visual Builder
  const [layoutMode, setLayoutMode] = useState<"grid" | "flex">("grid");
  const [cols, setCols] = useState(3);
  const [gapPx, setGapPx] = useState(12);
  const [justify, setJustify] = useState("space-between");

  // SVG Optimizer & Favicon
  const [svgInput, setSvgInput] = useState(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><!-- icon --><rect width="64" height="64" rx="14" fill="#6366f1"/><text x="32" y="40" font-size="28" fill="#fff" text-anchor="middle" font-family="sans-serif">D</text></svg>`
  );

  const contrast = useMemo(() => wcagContrastRatio(fgHex, bgHex), [fgHex, bgHex]);
  const scale = useMemo(() => generateTailwindScale(brandHex), [brandHex]);
  const svgOpt = useMemo(() => optimizeSvg(svgInput), [svgInput]);

  const layoutCss = useMemo(() => {
    if (layoutMode === "grid") {
      return `.container {\n  display: grid;\n  grid-template-columns: repeat(${cols}, minmax(0, 1fr));\n  gap: ${gapPx}px;\n}`;
    }
    return `.container {\n  display: flex;\n  flex-wrap: wrap;\n  justify-content: ${justify};\n  gap: ${gapPx}px;\n}`;
  }, [layoutMode, cols, gapPx, justify]);

  const exportFaviconPng = (size: number) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = size;
      c.height = size;
      const ctx = c.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, size, size);
      const a = document.createElement("a");
      a.href = c.toDataURL("image/png");
      a.download = `favicon-${size}x${size}.png`;
      a.click();
    };
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgOpt.optimized)}`;
  };

  return (
    <ToolShell
      toolId="design-toolkit"
      title="Design & Accessibility Toolkit"
      description="WCAG 2.1 AA/AAA contrast checker, Tailwind color scale generator, CSS Grid/Flexbox builder, SVG optimizer & Favicon PNG exporter"
      actions={
        <div className="flex items-center gap-2">
          <Button size="sm" variant={tab === "wcag" ? "secondary" : "ghost"} onClick={() => setTab("wcag")}>
            <Palette className="mr-1 size-3.5" /> Contrast & Palette
          </Button>
          <Button size="sm" variant={tab === "layout" ? "secondary" : "ghost"} onClick={() => setTab("layout")}>
            Grid / Flex Builder
          </Button>
          <Button size="sm" variant={tab === "svg" ? "secondary" : "ghost"} onClick={() => setTab("svg")}>
            SVG & Favicon
          </Button>
        </div>
      }
    >
      {tab === "wcag" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-lg border border-border bg-card p-4 space-y-4">
            <h2 className="text-sm font-semibold">WCAG 2.1 Contrast Checker</h2>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="text-muted-foreground">Foreground Hex</label>
                <div className="mt-1 flex gap-2">
                  <input type="color" value={fgHex} onChange={(e) => setFgHex(e.target.value)} className="h-8 w-10 rounded" />
                  <Input value={fgHex} onChange={(e) => setFgHex(e.target.value)} className="h-8 font-mono text-xs" />
                </div>
              </div>
              <div>
                <label className="text-muted-foreground">Background Hex</label>
                <div className="mt-1 flex gap-2">
                  <input type="color" value={bgHex} onChange={(e) => setBgHex(e.target.value)} className="h-8 w-10 rounded" />
                  <Input value={bgHex} onChange={(e) => setBgHex(e.target.value)} className="h-8 font-mono text-xs" />
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-border p-4" style={{ backgroundColor: bgHex, color: fgHex }}>
              <div className="text-lg font-bold">Sample Heading Text (24px Bold)</div>
              <p className="mt-1 text-sm">Body copy legibility check against accessibility luminance thresholds.</p>
            </div>

            {contrast && (
              <div className="flex flex-wrap gap-2 text-xs">
                <Badge variant="outline">Ratio {contrast.ratio}:1</Badge>
                <Badge variant={contrast.aaNormal ? "success" : "destructive"}>AA Normal {contrast.aaNormal ? "PASS" : "FAIL"}</Badge>
                <Badge variant={contrast.aaaNormal ? "success" : "warning"}>AAA Normal {contrast.aaaNormal ? "PASS" : "FAIL"}</Badge>
                <Badge variant={contrast.aaLarge ? "success" : "destructive"}>AA Large {contrast.aaLarge ? "PASS" : "FAIL"}</Badge>
              </div>
            )}
          </div>

          <div className="rounded-lg border border-border bg-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Tailwind Palette Scale (50-950)</h2>
              <div className="flex items-center gap-2">
                <input type="color" value={brandHex} onChange={(e) => setBrandHex(e.target.value)} className="h-7 w-9 rounded" />
                <Input value={brandHex} onChange={(e) => setBrandHex(e.target.value)} className="h-7 w-24 font-mono text-xs" />
              </div>
            </div>
            <div className="grid grid-cols-11 gap-1">
              {scale.map((s) => (
                <div key={s.shade} className="text-center text-[10px]">
                  <div className="h-12 rounded border border-border/50" style={{ backgroundColor: s.hex }} title={s.hex} />
                  <div className="mt-1 font-semibold">{s.shade}</div>
                  <div className="font-mono text-[9px] text-muted-foreground">{s.hex}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === "layout" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card p-3 text-xs">
            <select value={layoutMode} onChange={(e) => setLayoutMode(e.target.value as "grid" | "flex")} className="h-8 rounded border border-border bg-background px-2">
              <option value="grid">CSS Grid</option>
              <option value="flex">Flexbox</option>
            </select>
            {layoutMode === "grid" ? (
              <label className="flex items-center gap-1.5">
                Columns:
                <Input type="number" value={cols} onChange={(e) => setCols(Math.max(1, Math.min(8, Number(e.target.value) || 3)))} className="h-8 w-16 font-mono" />
              </label>
            ) : (
              <select value={justify} onChange={(e) => setJustify(e.target.value)} className="h-8 rounded border border-border bg-background px-2">
                <option value="flex-start">flex-start</option>
                <option value="center">center</option>
                <option value="space-between">space-between</option>
                <option value="space-around">space-around</option>
              </select>
            )}
            <label className="flex items-center gap-1.5">
              Gap (px):
              <Input type="number" value={gapPx} onChange={(e) => setGapPx(Number(e.target.value) || 0)} className="h-8 w-20 font-mono" />
            </label>
            <CopyButton value={layoutCss} />
          </div>

          <div
            className="rounded-lg border border-border bg-card p-4"
            style={
              layoutMode === "grid"
                ? { display: "grid", gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: `${gapPx}px` }
                : { display: "flex", flexWrap: "wrap", justifyContent: justify, gap: `${gapPx}px` }
            }
          >
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div key={n} className="rounded border border-primary/40 bg-primary/15 px-4 py-3 text-center text-xs font-semibold">
                Item {n}
              </div>
            ))}
          </div>
          <pre className="rounded-lg border border-border bg-muted/50 p-3 font-mono text-xs">{layoutCss}</pre>
        </div>
      )}

      {tab === "svg" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span>Raw SVG Input</span>
              <Badge variant="success">Saved {svgOpt.savedBytes} bytes</Badge>
            </div>
            <Textarea mono value={svgInput} onChange={(e) => setSvgInput(e.target.value)} className="h-44 text-xs" />
            <div className="flex items-center justify-between text-xs font-semibold">
              <span>Optimized SVG</span>
              <CopyButton value={svgOpt.optimized} />
            </div>
            <Textarea mono readOnly value={svgOpt.optimized} className="h-28 text-xs" />
          </div>
          <div className="rounded-lg border border-border bg-card p-4 space-y-4 text-xs">
            <div className="font-semibold">SVG Preview & Favicon Generator</div>
            <div className="flex h-36 items-center justify-center rounded border border-border bg-muted/30">
              <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgOpt.optimized)}`} alt="SVG preview" className="h-20 w-20 object-contain" />
            </div>
            <div className="flex flex-wrap gap-2">
              {[16, 32, 64, 180, 512].map((sz) => (
                <Button key={sz} size="sm" variant="outline" onClick={() => exportFaviconPng(sz)}>
                  <Download className="mr-1 size-3" /> {sz}x{sz} PNG
                </Button>
              ))}
            </div>
          </div>
        </div>
      )}
    </ToolShell>
  );
}
