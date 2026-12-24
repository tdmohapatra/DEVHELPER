import { useMemo, useRef, useState } from "react";
import { Code2, Download, Monitor, Palette, Smartphone, Sparkles, Tablet, Upload } from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { CopyButton } from "@/components/CopyButton";
import MonacoEditor from "@/components/MonacoEditor";
import { ResizableSplitPane } from "@/components/ui/resizable-split";
import { generateTailwindScale, optimizeSvg, wcagContrastRatio } from "@/tools/lib/designToolkit";

const SAMPLE_HTML = `<!doctype html>
<html lang="en">
<head>
  <style>
    body { font-family: system-ui, sans-serif; margin: 0; padding: 24px; background: #0f172a; color: #f8fafc; }
    .card { max-width: 420px; padding: 20px; border-radius: 14px; background: rgba(30,41,59,0.8); border: 1px solid #334155; }
    button { background: #6366f1; color: white; border: 0; padding: 8px 14px; border-radius: 8px; cursor: pointer; }
  </style>
</head>
<body>
  <main class="card">
    <h1>Accessible Card</h1>
    <p>Edit HTML &amp; CSS on the left to see live changes.</p>
    <button type="button" onclick="this.textContent='Clicked!'">Test Action</button>
  </main>
</body>
</html>`;

const HTML_TEMPLATES: { id: string; label: string; code: string }[] = [
  { id: "card", label: "Accessible Card", code: SAMPLE_HTML },
  {
    id: "hero",
    label: "Landing Hero",
    code: `<!doctype html>
<html lang="en">
<head>
  <style>
    body { font-family: system-ui, sans-serif; margin: 0; background: #090d16; color: #f8fafc; display: grid; place-items: center; min-height: 100vh; }
    .hero { max-width: 640px; text-align: center; padding: 32px; }
    .badge { display: inline-block; padding: 4px 12px; border-radius: 999px; background: rgba(99,102,241,0.18); color: #a5b4fc; font-size: 12px; font-weight: 600; }
    h1 { font-size: 2.5rem; margin: 16px 0 12px; background: linear-gradient(135deg, #f8fafc, #38bdf8); -webkit-background-clip: text; -webkit-text-fill-color: transparent; }
    p { color: #94a3b8; line-height: 1.6; }
    .cta { margin-top: 20px; display: inline-flex; gap: 12px; }
    .btn { padding: 10px 20px; border-radius: 8px; border: 0; font-weight: 600; cursor: pointer; background: #6366f1; color: #fff; }
    .btn.sec { background: #1e293b; color: #e2e8f0; border: 1px solid #334155; }
  </style>
</head>
<body>
  <section class="hero">
    <span class="badge">v2.0 Released</span>
    <h1>Ship Developer Tools Faster</h1>
    <p>Build, test, and inspect APIs, databases, and UI components in one unified workspace.</p>
    <div class="cta">
      <button class="btn">Get Started</button>
      <button class="btn sec">View Docs</button>
    </div>
  </section>
</body>
</html>`,
  },
  {
    id: "login",
    label: "Accessible Login Form",
    code: `<!doctype html>
<html lang="en">
<head>
  <style>
    body { font-family: system-ui, sans-serif; margin: 0; background: #0f172a; color: #f8fafc; display: grid; place-items: center; min-height: 100vh; }
    form { width: 320px; padding: 24px; border-radius: 12px; background: #1e293b; border: 1px solid #334155; display: grid; gap: 14px; }
    label { display: grid; gap: 6px; font-size: 13px; color: #cbd5e1; }
    input { padding: 9px 12px; border-radius: 8px; border: 1px solid #475569; background: #0f172a; color: #f8fafc; }
    input:focus { outline: 2px solid #6366f1; border-color: transparent; }
    button { padding: 10px; border-radius: 8px; border: 0; background: #6366f1; color: #fff; font-weight: 600; cursor: pointer; }
  </style>
</head>
<body>
  <form onsubmit="event.preventDefault(); alert('Submitted!');">
    <h2 style="margin:0">Sign In</h2>
    <label>Email <input type="email" required placeholder="dev@example.com" /></label>
    <label>Password <input type="password" required placeholder="••••••••" /></label>
    <button type="submit">Continue</button>
  </form>
</body>
</html>`,
  },
  {
    id: "grid",
    label: "3-Col Feature Grid",
    code: `<!doctype html>
<html lang="en">
<head>
  <style>
    body { font-family: system-ui, sans-serif; margin: 0; padding: 24px; background: #0f172a; color: #f8fafc; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; }
    .tile { padding: 18px; border-radius: 12px; background: #1e293b; border: 1px solid #334155; }
    h3 { margin: 0 0 8px; color: #38bdf8; }
    p { margin: 0; font-size: 13px; color: #94a3b8; }
  </style>
</head>
<body>
  <div class="grid">
    <div class="tile"><h3>Fast</h3><p>Sub-millisecond local tooling.</p></div>
    <div class="tile"><h3>Accessible</h3><p>WCAG AA contrast out of the box.</p></div>
    <div class="tile"><h3>Portable</h3><p>Export clean HTML &amp; CSS anytime.</p></div>
  </div>
</body>
</html>`,
  },
  {
    id: "modern-auth",
    label: "Modern Login + Toggle Password",
    code: `<!doctype html>
<html lang="en">
<head>
  <style>
    * { box-sizing: border-box; }
    body { font-family: system-ui, sans-serif; margin: 0; min-height: 100vh; display: grid; place-items: center; background: radial-gradient(circle at top, #1e1b4b, #090d16); color: #f8fafc; }
    .card { width: 340px; padding: 28px; border-radius: 16px; background: rgba(15, 23, 42, 0.78); backdrop-filter: blur(16px); border: 1px solid rgba(148, 163, 184, 0.2); box-shadow: 0 20px 50px rgba(0,0,0,0.45); }
    .field { position: relative; margin-top: 14px; }
    label { display: block; font-size: 12px; color: #94a3b8; margin-bottom: 6px; }
    input { width: 100%; padding: 10px 38px 10px 12px; border-radius: 10px; border: 1px solid #334155; background: #0f172a; color: #f8fafc; transition: border-color .2s; }
    input:focus { outline: none; border-color: #6366f1; }
    .eye { position: absolute; right: 10px; top: 30px; background: none; border: 0; color: #94a3b8; cursor: pointer; font-size: 12px; }
    .submit { margin-top: 18px; width: 100%; padding: 11px; border-radius: 10px; border: 0; background: linear-gradient(135deg, #6366f1, #06b6d4); color: #fff; font-weight: 600; cursor: pointer; transition: transform .15s, opacity .2s; }
    .submit:hover { transform: translateY(-1px); opacity: 0.95; }
    .msg { margin-top: 12px; font-size: 12px; color: #34d399; min-height: 16px; }
  </style>
</head>
<body>
  <form class="card" id="loginForm">
    <h2 style="margin:0 0 4px">Welcome back</h2>
    <p style="margin:0;font-size:13px;color:#94a3b8">Sign in to your workspace</p>
    <div class="field"><label for="email">Email</label><input id="email" type="email" required placeholder="dev@company.com" /></div>
    <div class="field">
      <label for="pwd">Password</label>
      <input id="pwd" type="password" required minlength="6" placeholder="••••••••" />
      <button type="button" class="eye" id="togglePwd">Show</button>
    </div>
    <button type="submit" class="submit">Sign In</button>
    <div class="msg" id="msg" aria-live="polite"></div>
  </form>
  <script>
    const pwd = document.getElementById('pwd');
    const toggle = document.getElementById('togglePwd');
    toggle.addEventListener('click', () => {
      const show = pwd.type === 'password';
      pwd.type = show ? 'text' : 'password';
      toggle.textContent = show ? 'Hide' : 'Show';
    });
    document.getElementById('loginForm').addEventListener('submit', (e) => {
      e.preventDefault();
      document.getElementById('msg').textContent = 'Authenticated! Redirecting...';
    });
  </script>
</body>
</html>`,
  },
  {
    id: "dropdown-hover",
    label: "Dropdown, Hover & Click Menu",
    code: `<!doctype html>
<html lang="en">
<head>
  <style>
    body { font-family: system-ui, sans-serif; margin: 0; padding: 32px; background: #0f172a; color: #f8fafc; }
    .dropdown { position: relative; display: inline-block; }
    .trigger { padding: 10px 16px; border-radius: 10px; border: 1px solid #334155; background: #1e293b; color: #f8fafc; cursor: pointer; font-weight: 600; transition: border-color .2s, transform .15s; }
    .trigger:hover { border-color: #38bdf8; transform: translateY(-1px); }
    .menu { position: absolute; top: 46px; left: 0; min-width: 200px; padding: 6px; border-radius: 12px; background: #1e293b; border: 1px solid #334155; box-shadow: 0 16px 36px rgba(0,0,0,0.4); opacity: 0; transform: translateY(-6px); pointer-events: none; transition: opacity .18s, transform .18s; }
    .menu.open { opacity: 1; transform: translateY(0); pointer-events: auto; }
    .item { display: block; width: 100%; text-align: left; padding: 8px 12px; border: 0; border-radius: 8px; background: transparent; color: #cbd5e1; cursor: pointer; }
    .item:hover { background: rgba(56, 189, 248, 0.15); color: #38bdf8; }
    #out { margin-top: 16px; font-size: 13px; color: #94a3b8; }
  </style>
</head>
<body>
  <div class="dropdown">
    <button class="trigger" id="btn" aria-expanded="false" aria-controls="menu">Actions ▾</button>
    <div class="menu" id="menu" role="menu">
      <button class="item" role="menuitem">Deploy to Production</button>
      <button class="item" role="menuitem">Run Automated Tests</button>
      <button class="item" role="menuitem">Export Metrics</button>
    </div>
  </div>
  <div id="out">Click an item from the dropdown.</div>
  <script>
    const btn = document.getElementById('btn');
    const menu = document.getElementById('menu');
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = menu.classList.toggle('open');
      btn.setAttribute('aria-expanded', String(open));
    });
    menu.querySelectorAll('.item').forEach((el) => {
      el.addEventListener('click', () => {
        document.getElementById('out').textContent = 'Selected: ' + el.textContent;
        menu.classList.remove('open');
        btn.setAttribute('aria-expanded', 'false');
      });
    });
    document.addEventListener('click', () => menu.classList.remove('open'));
  </script>
</body>
</html>`,
  },
  {
    id: "scroll-reveal",
    label: "Scroll Reveal & Sticky Nav",
    code: `<!doctype html>
<html lang="en">
<head>
  <style>
    html { scroll-behavior: smooth; }
    body { font-family: system-ui, sans-serif; margin: 0; background: #090d16; color: #f8fafc; }
    nav { position: sticky; top: 0; padding: 12px 20px; background: rgba(15, 23, 42, 0.85); backdrop-filter: blur(12px); border-bottom: 1px solid #1e293b; display: flex; gap: 16px; }
    nav a { color: #94a3b8; text-decoration: none; font-size: 13px; font-weight: 600; }
    nav a:hover { color: #38bdf8; }
    .box { margin: 28px 20px; padding: 28px; border-radius: 14px; background: #1e293b; border: 1px solid #334155; opacity: 0; transform: translateY(18px); transition: opacity .45s ease, transform .45s ease; }
    .box.visible { opacity: 1; transform: translateY(0); }
  </style>
</head>
<body>
  <nav><a href="#s1">Section 1</a><a href="#s2">Section 2</a><a href="#s3">Section 3</a></nav>
  <div id="s1" class="box"><h3>1. Smooth Scroll</h3><p>Scroll down to see IntersectionObserver reveal cards.</p></div>
  <div id="s2" class="box"><h3>2. Hover &amp; Focus</h3><p>Clean transitions with zero external dependencies.</p></div>
  <div id="s3" class="box"><h3>3. Modern Standards</h3><p>Accessible semantics + CSS backdrop-filter.</p></div>
  <script>
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) e.target.classList.add('visible'); });
    }, { threshold: 0.15 });
    document.querySelectorAll('.box').forEach((b) => io.observe(b));
  </script>
</body>
</html>`,
  },
];

export function DesignToolkit() {
  const [tab, setTab] = useState<"wcag" | "layout" | "svg" | "html" | "effects">("wcag");

  // HTML Live Editor & a11y lint
  const [htmlCode, setHtmlCode] = useState(SAMPLE_HTML);
  const [viewport, setViewport] = useState<"desktop" | "tablet" | "mobile">("desktop");
  const htmlFileRef = useRef<HTMLInputElement>(null);

  // Gradient & Shadow Studio
  const [gradAngle, setGradAngle] = useState(135);
  const [gradFrom, setGradFrom] = useState("#6366f1");
  const [gradTo, setGradTo] = useState("#06b6d4");
  const [shadowBlur, setShadowBlur] = useState(24);
  const [shadowY, setShadowY] = useState(12);
  const [borderRadius, setBorderRadius] = useState(16);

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
          <Button size="sm" variant={tab === "html" ? "secondary" : "ghost"} onClick={() => setTab("html")}>
            <Code2 className="mr-1 size-3.5" /> HTML Preview
          </Button>
          <Button size="sm" variant={tab === "effects" ? "secondary" : "ghost"} onClick={() => setTab("effects")}>
            <Sparkles className="mr-1 size-3.5" /> Gradient &amp; Shadow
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

      {tab === "html" && (
        <div className="flex h-[560px] flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-xs">
            <span className="font-semibold">Live HTML / CSS / JS Preview</span>
            <select
              value=""
              onChange={(e) => {
                const tpl = HTML_TEMPLATES.find((t) => t.id === e.target.value);
                if (tpl) setHtmlCode(tpl.code);
              }}
              className="h-7 rounded border border-border bg-background px-2 text-xs"
              aria-label="Load developer template"
            >
              <option value="">Templates…</option>
              {HTML_TEMPLATES.map((t) => (
                <option key={t.id} value={t.id}>{t.label}</option>
              ))}
            </select>
            <div className="ml-2 flex items-center gap-1 rounded border border-border p-0.5">
              <Button size="sm" variant={viewport === "desktop" ? "secondary" : "ghost"} className="h-6 px-2 text-[11px]" onClick={() => setViewport("desktop")}>
                <Monitor className="mr-1 size-3" /> Desktop
              </Button>
              <Button size="sm" variant={viewport === "tablet" ? "secondary" : "ghost"} className="h-6 px-2 text-[11px]" onClick={() => setViewport("tablet")}>
                <Tablet className="mr-1 size-3" /> 768px
              </Button>
              <Button size="sm" variant={viewport === "mobile" ? "secondary" : "ghost"} className="h-6 px-2 text-[11px]" onClick={() => setViewport("mobile")}>
                <Smartphone className="mr-1 size-3" /> 375px
              </Button>
            </div>
            <div className="ml-auto flex items-center gap-1.5">
              <input
                ref={htmlFileRef}
                type="file"
                accept=".html,.htm,.txt"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) f.text().then((txt) => setHtmlCode(txt));
                }}
              />
              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => htmlFileRef.current?.click()}>
                <Upload className="mr-1 size-3" /> Import .html
              </Button>
              <CopyButton value={htmlCode} label="Copy HTML" size="sm" variant="ghost" />
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-xs"
                onClick={() => {
                  const blob = new Blob([htmlCode], { type: "text/html;charset=utf-8" });
                  const a = document.createElement("a");
                  a.href = URL.createObjectURL(blob);
                  a.download = "preview.html";
                  a.click();
                }}
              >
                <Download className="mr-1 size-3" /> Download .html
              </Button>
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-hidden rounded-lg border border-border">
            <ResizableSplitPane
              initialLeftPct={48}
              minPct={25}
              maxPct={75}
              left={<MonacoEditor value={htmlCode} onChange={(v) => setHtmlCode(v)} language="html" className="h-[500px]" />}
              right={
                <div className="flex h-full justify-center overflow-auto bg-muted/30 p-3">
                  <iframe
                    title="HTML Live Preview"
                    sandbox="allow-scripts"
                    srcDoc={htmlCode}
                    style={{
                      width: viewport === "mobile" ? "375px" : viewport === "tablet" ? "768px" : "100%",
                      height: "100%",
                    }}
                    className="rounded border border-border bg-white transition-all"
                  />
                </div>
              }
            />
          </div>
        </div>
      )}

      {tab === "effects" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-lg border border-border bg-card p-4 space-y-3 text-xs">
            <h2 className="text-sm font-semibold">Gradient &amp; Shadow Studio</h2>
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="text-muted-foreground">From Color</span>
                <Input value={gradFrom} onChange={(e) => setGradFrom(e.target.value)} className="h-8 font-mono" />
              </label>
              <label className="space-y-1">
                <span className="text-muted-foreground">To Color</span>
                <Input value={gradTo} onChange={(e) => setGradTo(e.target.value)} className="h-8 font-mono" />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="text-muted-foreground">Gradient Angle ({gradAngle}deg)</span>
              <input type="range" min={0} max={360} value={gradAngle} onChange={(e) => setGradAngle(Number(e.target.value))} className="w-full accent-primary" />
            </label>
            <label className="block space-y-1">
              <span className="text-muted-foreground">Shadow Blur ({shadowBlur}px)</span>
              <input type="range" min={0} max={64} value={shadowBlur} onChange={(e) => setShadowBlur(Number(e.target.value))} className="w-full accent-primary" />
            </label>
            <label className="block space-y-1">
              <span className="text-muted-foreground">Shadow Y Offset ({shadowY}px)</span>
              <input type="range" min={-20} max={40} value={shadowY} onChange={(e) => setShadowY(Number(e.target.value))} className="w-full accent-primary" />
            </label>
            <label className="block space-y-1">
              <span className="text-muted-foreground">Border Radius ({borderRadius}px)</span>
              <input type="range" min={0} max={48} value={borderRadius} onChange={(e) => setBorderRadius(Number(e.target.value))} className="w-full accent-primary" />
            </label>
            <div className="pt-2">
              <CopyButton
                value={`background: linear-gradient(${gradAngle}deg, ${gradFrom}, ${gradTo});\nbox-shadow: 0 ${shadowY}px ${shadowBlur}px rgba(0, 0, 0, 0.35);\nborder-radius: ${borderRadius}px;`}
                label="Copy CSS"
              />
            </div>
          </div>
          <div className="flex items-center justify-center rounded-lg border border-border bg-muted/20 p-8">
            <div
              className="flex h-48 w-72 items-center justify-center text-sm font-semibold text-white"
              style={{
                background: `linear-gradient(${gradAngle}deg, ${gradFrom}, ${gradTo})`,
                boxShadow: `0 ${shadowY}px ${shadowBlur}px rgba(0, 0, 0, 0.35)`,
                borderRadius: `${borderRadius}px`,
              }}
            >
              Preview Card
            </div>
          </div>
        </div>
      )}
    </ToolShell>
  );
}
