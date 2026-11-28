import { useEffect, useMemo, useState } from "react";
import { Download, GitMerge, Sparkles, Upload } from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { CopyButton } from "@/components/CopyButton";
import { applyUnifiedPatch, computeLineDiff, generateUnifiedPatch, threeWayMerge } from "@/tools/lib/codeDiff";
import { usePlatformStore } from "@/stores/usePlatformStore";

export function CodeDiffViewer() {
  const { consumeHandoff, setToolSnapshot, setContextualAiOpen, setAiDrawerPromptDraft } = usePlatformStore();

  const [tab, setTab] = useState<"diff" | "threeway" | "patch">("diff");
  const [viewMode, setViewMode] = useState<"side" | "unified">("side");
  const [ignoreWhitespace, setIgnoreWhitespace] = useState(false);
  const [ignoreCrlf, setIgnoreCrlf] = useState(true);

  const [leftTitle, setLeftTitle] = useState("Before.cs");
  const [rightTitle, setRightTitle] = useState("After.cs");
  const [left, setLeft] = useState(`public record OrderDto(string Id, decimal Total);\npublic class Service {\n  public bool IsValid(OrderDto o) => o.Total > 0;\n}`);
  const [right, setRight] = useState(`public record OrderDto(string Id, decimal Total, string Currency = "USD");\npublic class Service {\n  public bool IsValid(OrderDto o) => o.Total >= 0 && !string.IsNullOrEmpty(o.Id);\n}`);

  const [baseText, setBaseText] = useState("port=80\nssl=false\ntimeout=30");
  const [patchInput, setPatchInput] = useState("");

  useEffect(() => {
    const incoming = consumeHandoff("code-diff");
    if (incoming && incoming.kind === "code-diff") {
      setLeftTitle(incoming.leftTitle);
      setRightTitle(incoming.rightTitle);
      setLeft(incoming.left);
      setRight(incoming.right);
      setTab("diff");
    }
  }, [consumeHandoff]);

  const diff = useMemo(
    () => computeLineDiff(left, right, { ignoreWhitespace, ignoreCrlf }),
    [left, right, ignoreWhitespace, ignoreCrlf]
  );

  const patch = useMemo(
    () => generateUnifiedPatch(leftTitle, rightTitle, left, right),
    [leftTitle, rightTitle, left, right]
  );

  const merged = useMemo(() => threeWayMerge(baseText, left, right), [baseText, left, right]);

  useEffect(() => {
    setToolSnapshot("code-diff", {
      summary: `Comparing ${leftTitle} vs ${rightTitle} (+${diff.stats.added} / -${diff.stats.removed})`,
      payload: patch.slice(0, 3000),
    });
  }, [leftTitle, rightTitle, diff.stats, patch, setToolSnapshot]);

  const reviewWithAi = () => {
    setAiDrawerPromptDraft(`Review this diff between ${leftTitle} and ${rightTitle} for subtle bugs, security regressions, or missing edge cases.`);
    setContextualAiOpen(true);
  };

  const downloadPatch = () => {
    const blob = new Blob([patch], { type: "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "changes.patch";
    a.click();
  };

  return (
    <ToolShell
      toolId="code-diff"
      title="Advanced Code Diff & Patch Viewer"
      description="Compare code, SQL, JSON, YAML or configs side-by-side / unified, solve 3-way conflicts, and generate or apply .patch files"
      actions={
        <div className="flex items-center gap-2">
          <Badge variant="success">+{diff.stats.added}</Badge>
          <Badge variant="destructive">-{diff.stats.removed}</Badge>
          <Button size="sm" variant="outline" onClick={reviewWithAi}>
            <Sparkles className="mr-1 size-3.5 text-fuchsia-400" /> AI Review
          </Button>
          <Button size="sm" variant="outline" onClick={downloadPatch}>
            <Download className="mr-1 size-3.5" /> .patch
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 border-b border-border pb-2">
          <Button size="sm" variant={tab === "diff" ? "secondary" : "ghost"} onClick={() => setTab("diff")}>
            2-Way Diff
          </Button>
          <Button size="sm" variant={tab === "threeway" ? "secondary" : "ghost"} onClick={() => setTab("threeway")}>
            <GitMerge className="mr-1 size-3.5" /> 3-Way Merge ({merged.conflicts} conflicts)
          </Button>
          <Button size="sm" variant={tab === "patch" ? "secondary" : "ghost"} onClick={() => setTab("patch")}>
            Unified Patch Tools
          </Button>

          {tab === "diff" && (
            <div className="ml-auto flex flex-wrap items-center gap-3 text-xs">
              <label className="flex items-center gap-1">
                <input type="checkbox" checked={ignoreWhitespace} onChange={(e) => setIgnoreWhitespace(e.target.checked)} />
                Ignore Whitespace
              </label>
              <label className="flex items-center gap-1">
                <input type="checkbox" checked={ignoreCrlf} onChange={(e) => setIgnoreCrlf(e.target.checked)} />
                Ignore CRLF
              </label>
              <div className="flex rounded border border-border overflow-hidden">
                <button
                  type="button"
                  onClick={() => setViewMode("side")}
                  className={`px-2 py-1 ${viewMode === "side" ? "bg-primary text-primary-foreground" : "bg-card"}`}
                >
                  Side-by-Side
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("unified")}
                  className={`px-2 py-1 ${viewMode === "unified" ? "bg-primary text-primary-foreground" : "bg-card"}`}
                >
                  Unified
                </button>
              </div>
            </div>
          )}
        </div>

        <div className={`grid gap-3 ${tab === "threeway" ? "lg:grid-cols-3" : "lg:grid-cols-2"}`}>
          {tab === "threeway" && (
            <div className="space-y-1">
              <div className="text-xs font-semibold">Common Base</div>
              <Textarea mono value={baseText} onChange={(e) => setBaseText(e.target.value)} className="h-44 text-xs" />
            </div>
          )}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold">{tab === "threeway" ? "Ours" : leftTitle}</span>
              <label className="cursor-pointer text-[11px] text-primary hover:underline flex items-center gap-1">
                <Upload className="size-3" /> Load File
                <input
                  type="file"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      setLeftTitle(f.name);
                      void f.text().then(setLeft);
                    }
                  }}
                />
              </label>
            </div>
            <Textarea mono value={left} onChange={(e) => setLeft(e.target.value)} className="h-44 text-xs" />
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold">{tab === "threeway" ? "Theirs" : rightTitle}</span>
              <label className="cursor-pointer text-[11px] text-primary hover:underline flex items-center gap-1">
                <Upload className="size-3" /> Load File
                <input
                  type="file"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      setRightTitle(f.name);
                      void f.text().then(setRight);
                    }
                  }}
                />
              </label>
            </div>
            <Textarea mono value={right} onChange={(e) => setRight(e.target.value)} className="h-44 text-xs" />
          </div>
        </div>

        {tab === "diff" && (
          <div className="rounded-lg border border-border bg-card overflow-hidden">
            {viewMode === "unified" ? (
              <div className="max-h-96 overflow-auto font-mono text-xs">
                {diff.lines.map((l, idx) => (
                  <div
                    key={idx}
                    className={`flex px-3 py-0.5 ${l.kind === "add" ? "bg-emerald-500/15 text-emerald-300" : l.kind === "del" ? "bg-destructive/15 text-red-300" : ""}`}
                  >
                    <span className="w-8 shrink-0 text-muted-foreground">{l.leftNum ?? ""}</span>
                    <span className="w-8 shrink-0 text-muted-foreground">{l.rightNum ?? ""}</span>
                    <span className="w-4 shrink-0">{l.kind === "add" ? "+" : l.kind === "del" ? "-" : " "}</span>
                    <span className="whitespace-pre-wrap break-all">{l.text}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-2 divide-x divide-border max-h-96 overflow-auto font-mono text-xs">
                <div>
                  {diff.lines
                    .filter((l) => l.kind !== "add")
                    .map((l, idx) => (
                      <div key={idx} className={`flex px-2 py-0.5 ${l.kind === "del" ? "bg-destructive/15 text-red-300" : ""}`}>
                        <span className="w-8 shrink-0 text-muted-foreground">{l.leftNum}</span>
                        <span className="whitespace-pre-wrap break-all">{l.text}</span>
                      </div>
                    ))}
                </div>
                <div>
                  {diff.lines
                    .filter((l) => l.kind !== "del")
                    .map((l, idx) => (
                      <div key={idx} className={`flex px-2 py-0.5 ${l.kind === "add" ? "bg-emerald-500/15 text-emerald-300" : ""}`}>
                        <span className="w-8 shrink-0 text-muted-foreground">{l.rightNum}</span>
                        <span className="whitespace-pre-wrap break-all">{l.text}</span>
                      </div>
                    ))}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "threeway" && (
          <div className="rounded-lg border border-border bg-card p-3 space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span>Merged Result ({merged.conflicts} conflict marker(s))</span>
              <CopyButton value={merged.merged} />
            </div>
            <pre className="max-h-72 overflow-auto rounded bg-muted/50 p-3 font-mono text-xs">{merged.merged}</pre>
          </div>
        )}

        {tab === "patch" && (
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span>Generated Unified Patch</span>
                <CopyButton value={patch} />
              </div>
              <Textarea mono readOnly value={patch} className="h-56 text-xs" />
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span>Apply Unified Patch onto Right Pane</span>
                <Button size="sm" onClick={() => { setRight(applyUnifiedPatch(left, patchInput || patch)); setTab("diff"); }}>
                  Apply Patch
                </Button>
              </div>
              <Textarea
                mono
                value={patchInput}
                onChange={(e) => setPatchInput(e.target.value)}
                placeholder="Paste unified .patch content (defaults to generated patch if left blank)..."
                className="h-56 text-xs"
              />
            </div>
          </div>
        )}
      </div>
    </ToolShell>
  );
}
