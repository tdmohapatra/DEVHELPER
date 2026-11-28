import { useMemo, useState } from "react";
import { Clipboard, Pin, Plus, Search, Shield, Trash2 } from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { CopyButton } from "@/components/CopyButton";
import { Markdown } from "@/components/Markdown";
import { toast } from "@/components/ui/toast";
import { useScratchpadStore, type ScratchNote } from "@/stores/useScratchpadStore";
import { useProjectStore } from "@/stores/useProjectStore";

export function ScratchpadTool() {
  const {
    notes,
    clipboardHistory,
    maskSecretsInClipboard,
    addNote,
    updateNote,
    deleteNote,
    pushClipboard,
    togglePinClipboard,
    deleteClipboardItem,
    clearClipboardHistory,
    setMaskSecretsInClipboard,
  } = useScratchpadStore();
  const projects = useProjectStore((s) => s.profiles);

  const [tab, setTab] = useState<"notes" | "clipboard">("notes");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState(notes[0]?.id ?? "");
  const [previewMd, setPreviewMd] = useState(false);

  const filteredNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...notes]
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt)
      .filter((n) => !q || `${n.title} ${n.content} ${n.category}`.toLowerCase().includes(q));
  }, [notes, search]);

  const activeNote = notes.find((n) => n.id === selectedId) ?? filteredNotes[0] ?? null;

  const captureFromSystemClipboard = async () => {
    try {
      const txt = await navigator.clipboard.readText();
      if (!txt.trim()) return toast.error("System clipboard is empty.");
      pushClipboard(txt);
      toast.success("Captured clipboard entry safely");
    } catch {
      toast.error("Clipboard read permission declined; paste directly into the box below.");
    }
  };

  return (
    <ToolShell
      toolId="scratchpad"
      title="Developer Scratchpad & Clipboard History"
      description="Persistent project-tagged Markdown notes, pinned code snippets & secret-masking clipboard history"
      actions={
        <div className="flex items-center gap-2">
          <Button size="sm" variant={tab === "notes" ? "secondary" : "ghost"} onClick={() => setTab("notes")}>
            Notes & Snippets ({notes.length})
          </Button>
          <Button size="sm" variant={tab === "clipboard" ? "secondary" : "ghost"} onClick={() => setTab("clipboard")}>
            <Clipboard className="mr-1 size-3.5" /> Clipboard History ({clipboardHistory.length})
          </Button>
        </div>
      }
    >
      {tab === "notes" ? (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="lg:col-span-4 space-y-2 rounded-lg border border-border bg-card p-3">
            <div className="flex gap-1.5">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-2 top-2 size-3.5 text-muted-foreground" />
                <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search notes..." className="h-8 pl-7 text-xs" />
              </div>
              <Button
                size="sm"
                onClick={() => {
                  const id = addNote({
                    title: "Untitled Note",
                    projectId: "",
                    category: "note",
                    language: "markdown",
                    content: "# Notes\n",
                    pinned: false,
                  });
                  setSelectedId(id);
                }}
              >
                <Plus className="size-3.5" />
              </Button>
            </div>
            <div className="space-y-1 max-h-[480px] overflow-auto">
              {filteredNotes.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => setSelectedId(n.id)}
                  className={`w-full rounded-md border p-2 text-left text-xs ${activeNote?.id === n.id ? "border-primary bg-primary/10" : "border-transparent hover:bg-muted/60"}`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate font-semibold">{n.title}</span>
                    {n.pinned && <Pin className="size-3 text-amber-400 shrink-0" />}
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-muted-foreground">
                    <Badge variant="outline" className="text-[9px]">{n.category}</Badge>
                    <span>{n.language}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-8 rounded-lg border border-border bg-card p-4 space-y-3">
            {activeNote ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    value={activeNote.title}
                    onChange={(e) => updateNote(activeNote.id, { title: e.target.value })}
                    className="h-8 flex-1 text-xs font-semibold"
                  />
                  <select
                    value={activeNote.projectId}
                    onChange={(e) => updateNote(activeNote.id, { projectId: e.target.value })}
                    className="h-8 rounded border border-border bg-background px-2 text-xs"
                  >
                    <option value="">All Projects</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                  <select
                    value={activeNote.language}
                    onChange={(e) => updateNote(activeNote.id, { language: e.target.value as ScratchNote["language"] })}
                    className="h-8 rounded border border-border bg-background px-2 text-xs"
                  >
                    {["markdown", "csharp", "typescript", "python", "sql", "bash"].map((l) => (
                      <option key={l}>{l}</option>
                    ))}
                  </select>
                  <Button
                    size="sm"
                    variant={activeNote.pinned ? "secondary" : "ghost"}
                    onClick={() => updateNote(activeNote.id, { pinned: !activeNote.pinned })}
                  >
                    <Pin className="size-3.5" />
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setPreviewMd((v) => !v)}>
                    {previewMd ? "Edit" : "Preview"}
                  </Button>
                  <CopyButton value={activeNote.content} />
                  <Button size="icon" variant="ghost" onClick={() => deleteNote(activeNote.id)}>
                    <Trash2 className="size-3.5 text-destructive" />
                  </Button>
                </div>

                {previewMd ? (
                  <div className="min-h-[380px] rounded border border-border bg-background/60 p-4 text-sm overflow-auto">
                    <Markdown content={activeNote.content} />
                  </div>
                ) : (
                  <Textarea
                    mono={activeNote.language !== "markdown"}
                    value={activeNote.content}
                    onChange={(e) => updateNote(activeNote.id, { content: e.target.value })}
                    className="h-[400px] text-xs leading-6"
                  />
                )}
              </>
            ) : (
              <p className="py-12 text-center text-xs text-muted-foreground">Create or select a scratchpad note.</p>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card p-3 text-xs">
            <Button size="sm" onClick={captureFromSystemClipboard}>
              <Clipboard className="mr-1 size-3.5" /> Capture System Clipboard
            </Button>
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={maskSecretsInClipboard}
                onChange={(e) => setMaskSecretsInClipboard(e.target.checked)}
              />
              <Shield className="size-3.5 text-emerald-400" /> Auto-mask API keys, Bearer tokens & passwords
            </label>
            <Button size="sm" variant="outline" className="ml-auto" onClick={clearClipboardHistory}>
              Clear Unpinned
            </Button>
          </div>

          <div className="space-y-2">
            {clipboardHistory.length === 0 ? (
              <p className="py-10 text-center text-xs text-muted-foreground">
                No clipboard history captured yet. Click Capture System Clipboard above.
              </p>
            ) : (
              clipboardHistory.map((item) => (
                <div key={item.id} className="rounded-lg border border-border bg-card p-3 text-xs">
                  <div className="mb-1.5 flex items-center justify-between">
                    <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                      <span>{new Date(item.capturedAt).toLocaleString()}</span>
                      {item.sensitiveMasked && <Badge variant="warning">Secret Masked</Badge>}
                      {item.pinned && <Badge variant="success">Pinned</Badge>}
                    </div>
                    <div className="flex items-center gap-1">
                      <CopyButton value={item.text} />
                      <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => togglePinClipboard(item.id)}>
                        <Pin className="size-3" />
                      </Button>
                      <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => deleteClipboardItem(item.id)}>
                        <Trash2 className="size-3 text-destructive" />
                      </Button>
                    </div>
                  </div>
                  <pre className="max-h-36 overflow-auto rounded bg-muted/40 p-2 font-mono text-[11px] whitespace-pre-wrap">{item.text}</pre>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </ToolShell>
  );
}
