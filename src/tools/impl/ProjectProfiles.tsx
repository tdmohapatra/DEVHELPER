import { useState } from "react";
import { Plus, Trash2, CheckCircle2, FolderOpen, Link2 } from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { toast } from "@/components/ui/toast";
import { invokeNative, isTauri } from "@/lib/platform";
import { useProjectStore, type ProjectProfile } from "@/stores/useProjectStore";
import { useApiStore } from "@/stores/useApiStore";
import { useDbStore } from "@/stores/useDbStore";
import { usePlatformStore } from "@/stores/usePlatformStore";

export function ProjectProfiles() {
  const { profiles, activeId, upsert, remove, setActive } = useProjectStore();
  const environments = useApiStore((s) => s.environments);
  const setActiveEnv = useApiStore((s) => s.setActiveEnv);
  const dbConnections = useDbStore((s) => s.connections);
  const setActiveDb = useDbStore((s) => s.setActive);
  const setPlatformProfile = usePlatformStore((s) => s.setActiveProfile);

  const [selectedId, setSelectedId] = useState<string | null>(activeId);
  const [techInput, setTechInput] = useState("");

  const selected = profiles.find((p) => p.id === selectedId);

  const activateAndSync = (p: ProjectProfile) => {
    setActive(p.id);
    setPlatformProfile({ name: p.name, path: p.workspacePath });
    const synced: string[] = [];
    if (p.defaultEnvId && environments.some((e) => e.id === p.defaultEnvId)) {
      setActiveEnv(p.defaultEnvId);
      synced.push("API Env");
    }
    if (p.defaultDbConnId && dbConnections.some((c) => c.id === p.defaultDbConnId)) {
      setActiveDb(p.defaultDbConnId);
      synced.push("DB Connection");
    }
    toast.success(synced.length > 0 ? `Active project "${p.name}" synced (${synced.join(", ")})` : `Active project: "${p.name}"`);
  };

  const browseFolder = async (onPick: (path: string) => void) => {
    if (!isTauri()) return;
    try {
      const picked = await invokeNative<string | null>("pick_media_folder");
      if (picked) onPick(picked);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const create = () => {
    const id = upsert({ name: "New Project", technologies: [], notes: "" });
    setSelectedId(id);
    setTechInput("");
  };

  const patch = (p: Partial<ProjectProfile>) => {
    if (!selected) return;
    upsert({ ...selected, ...p });
  };

  return (
    <ToolShell toolId="project-profiles" title="Project Profiles" description="Optional per-project context (tech stack, notes) to tailor your workflow.">
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[260px_1fr]">
        <div className="flex flex-col gap-2">
          <Button size="sm" onClick={create}><Plus /> New profile</Button>
          <div className="flex flex-col gap-1">
            {profiles.map((p) => (
              <button key={p.id} onClick={() => { setSelectedId(p.id); setTechInput(p.technologies.join(", ")); }}
                className={cn("flex items-center gap-2 rounded-md border px-3 py-2 text-left text-sm", selectedId === p.id ? "border-primary bg-primary/10" : "border-border hover:bg-secondary")}>
                <span className="truncate font-medium">{p.name}</span>
                {activeId === p.id && <CheckCircle2 className="ml-auto size-3.5 text-success" />}
              </button>
            ))}
            {profiles.length === 0 && <p className="text-sm text-muted-foreground">No profiles yet.</p>}
          </div>
        </div>

        <div>
          {selected ? (
            <div className="rounded-md border border-border p-4">
              <div className="mb-3 flex items-center gap-2">
                <Input className="h-8 w-56 font-medium" value={selected.name} onChange={(e) => patch({ name: e.target.value })} />
                <div className="ml-auto flex gap-2">
                  <Button size="sm" variant={activeId === selected.id ? "secondary" : "default"} onClick={() => activateAndSync(selected)}>
                    {activeId === selected.id ? "Active (Re-sync)" : "Set active & sync"}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => { remove(selected.id); setSelectedId(null); }}><Trash2 /> Delete</Button>
                </div>
              </div>
              <label className="text-xs font-medium text-muted-foreground">Technologies (comma separated)</label>
              <Input className="mt-1 mb-2" value={techInput} onChange={(e) => setTechInput(e.target.value)} onBlur={() => patch({ technologies: techInput.split(",").map((t) => t.trim()).filter(Boolean) })} placeholder=".NET, PostgreSQL, Redis, Docker" />
              <div className="mb-3 flex flex-wrap gap-1">{selected.technologies.map((t) => <Badge key={t} variant="secondary">{t}</Badge>)}</div>

              <div className="mb-3 rounded-md border border-border/70 bg-secondary/20 p-3 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Link2 className="size-3.5 text-primary" /> Linked Tool Context (auto-applied when activated)
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
                  <label className="flex flex-col gap-1">
                    <span className="text-muted-foreground">Workspace Directory</span>
                    <div className="flex gap-1">
                      <Input
                        className="h-8 font-mono text-xs"
                        value={selected.workspacePath ?? ""}
                        onChange={(e) => patch({ workspacePath: e.target.value || undefined })}
                        placeholder="D:\Projects\my-service"
                      />
                      {isTauri() && (
                        <Button size="icon" variant="outline" className="size-8 shrink-0" onClick={() => void browseFolder((p) => patch({ workspacePath: p }))} title="Browse workspace">
                          <FolderOpen className="size-3.5" />
                        </Button>
                      )}
                    </div>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-muted-foreground">Docker Compose Directory</span>
                    <div className="flex gap-1">
                      <Input
                        className="h-8 font-mono text-xs"
                        value={selected.dockerComposeDir ?? ""}
                        onChange={(e) => patch({ dockerComposeDir: e.target.value || undefined })}
                        placeholder="D:\Projects\my-service\deploy"
                      />
                      {isTauri() && (
                        <Button size="icon" variant="outline" className="size-8 shrink-0" onClick={() => void browseFolder((p) => patch({ dockerComposeDir: p }))} title="Browse compose folder">
                          <FolderOpen className="size-3.5" />
                        </Button>
                      )}
                    </div>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-muted-foreground">Default API Environment</span>
                    <select
                      className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                      value={selected.defaultEnvId ?? ""}
                      onChange={(e) => patch({ defaultEnvId: e.target.value || undefined })}
                    >
                      <option value="">None</option>
                      {environments.map((env) => (
                        <option key={env.id} value={env.id}>{env.name}{env.isProduction ? " (PROD)" : ""}</option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-muted-foreground">Default Database Connection</span>
                    <select
                      className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                      value={selected.defaultDbConnId ?? ""}
                      onChange={(e) => patch({ defaultDbConnId: e.target.value || undefined })}
                    >
                      <option value="">None</option>
                      {dbConnections.map((c) => (
                        <option key={c.id} value={c.id}>{c.name} ({c.engine})</option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>

              <label className="text-xs font-medium text-muted-foreground">Notes</label>
              <Textarea mono className="mt-1 h-56" value={selected.notes} onChange={(e) => patch({ notes: e.target.value })} onBlur={() => toast.success("Saved")} placeholder="Connection strings format, conventions, useful links…" />
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Select or create a profile.</p>
          )}
        </div>
      </div>
    </ToolShell>
  );
}
