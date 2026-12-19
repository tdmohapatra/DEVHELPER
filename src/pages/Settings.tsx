import { useEffect, useRef, useState, type ReactNode } from "react";
import { Moon, Sun, Trash2, Bot, Volume2, VolumeX, Info, Keyboard, RotateCcw, Download, Upload } from "lucide-react";
import { exportWorkstationBackup, importWorkstationBackup } from "@/lib/workstationBackup";
import { TOOLS } from "@/tools/registry";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AboutModal } from "@/components/AboutModal";
import { useAppStore } from "@/stores/useAppStore";
import { useAiStore, type AiProvider } from "@/stores/useAiStore";
import { useVisualStore } from "@/stores/useVisualStore";
import { useSoundStore, playSound } from "@/lib/sound";
import { isTauri } from "@/lib/platform";
import { aiChat } from "@/lib/ai";
import { toast } from "@/components/ui/toast";

export function Settings() {
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const customShortcuts = useAppStore((s) => s.customShortcuts);
  const setCustomShortcut = useAppStore((s) => s.setCustomShortcut);
  const resetShortcuts = useAppStore((s) => s.resetShortcuts);
  const ai = useAiStore();
  const sound = useSoundStore();
  const visuals = useVisualStore();
  const [testing, setTesting] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const backupFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    ai.hydrateVaultKeys();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const testAi = async () => {
    setTesting(true);
    try {
      await aiChat([{ role: "user", content: "Reply with the single word: ok" }]);
      toast.success("AI connection works");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-2xl p-6">
        <h1 className="mb-6 text-2xl font-semibold">Settings</h1>

      <Card className="mb-4">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Bot className="size-4" /> AI (optional)</CardTitle>
          <CardDescription>
            DevHelper works fully without AI. Configure a provider to enable AI tools.
            {isTauri() ? " API keys are encrypted at rest with Windows DPAPI." : " API keys stay in session memory in browser mode."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {(
              [
                ["ollama", "Ollama (local)"],
                ["groq", "Groq (ultra-fast)"],
                ["deepseek", "DeepSeek"],
                ["openai", "OpenAI / Compatible"],
                ["anthropic", "Anthropic Claude"],
                ["gemini", "Google Gemini"],
                ["openrouter", "OpenRouter"],
                ["mistral", "Mistral AI"],
              ] as [AiProvider, string][]
            ).map(([id, label]) => (
              <Button key={id} size="sm" variant={ai.provider === id ? "default" : "outline"} onClick={() => ai.set({ provider: id })}>
                {label}
              </Button>
            ))}
          </div>
          {ai.provider === "ollama" ? (
            <div className="grid grid-cols-2 gap-2">
              <Labeled label="Ollama URL"><Input value={ai.ollamaUrl} onChange={(e) => ai.set({ ollamaUrl: e.target.value })} /></Labeled>
              <Labeled label="Model"><Input value={ai.ollamaModel} onChange={(e) => ai.set({ ollamaModel: e.target.value })} /></Labeled>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {ai.provider === "openai" && (
                <Labeled label="Base URL"><Input value={ai.openaiBaseUrl} onChange={(e) => ai.set({ openaiBaseUrl: e.target.value })} /></Labeled>
              )}
              <Labeled label="Model" full={ai.provider !== "openai"}>
                <Input
                  value={ai.activeModel()}
                  onChange={(e) => {
                    const m = e.target.value;
                    if (ai.provider === "openai") ai.set({ openaiModel: m });
                    else if (ai.provider === "anthropic") ai.set({ anthropicModel: m });
                    else if (ai.provider === "gemini") ai.set({ geminiModel: m });
                    else if (ai.provider === "groq") ai.set({ groqModel: m });
                    else if (ai.provider === "deepseek") ai.set({ deepseekModel: m });
                    else if (ai.provider === "openrouter") ai.set({ openrouterModel: m });
                    else if (ai.provider === "mistral") ai.set({ mistralModel: m });
                  }}
                />
              </Labeled>
              <Labeled label="API Key" full>
                <Input
                  type="password"
                  placeholder="Paste API key…"
                  value={ai.activeKey()}
                  onChange={(e) => ai.setApiKey(ai.provider as Exclude<AiProvider, "ollama">, e.target.value)}
                />
              </Labeled>
            </div>
          )}
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={testAi} disabled={testing || !ai.isConfigured()}>{testing ? "Testing…" : "Test connection"}</Button>
            <Badge variant={ai.isConfigured() ? "success" : "secondary"}>{ai.isConfigured() ? "configured" : "not configured"}</Badge>
            {ai.provider !== "ollama" && <span className="text-xs text-muted-foreground">⚠ Cloud providers send prompt data to an external API.</span>}
          </div>
        </CardContent>
      </Card>

      <Card className="mb-4">
        <CardHeader>
          <CardTitle>Appearance</CardTitle>
          <CardDescription>Choose theme and domain-specific ambient tool background visuals.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-2">
          <Button variant={theme === "dark" ? "default" : "outline"} size="sm" onClick={() => setTheme("dark")}>
            <Moon /> Dark
          </Button>
          <Button variant={theme === "light" ? "default" : "outline"} size="sm" onClick={() => setTheme("light")}>
            <Sun /> Light
          </Button>
          <div className="mx-1 h-5 w-px bg-border" />
          <Button size="sm" variant={visuals.enabled ? "default" : "outline"} onClick={() => visuals.set({ enabled: !visuals.enabled })}>
            Tool Visuals: {visuals.enabled ? "On" : "Off"}
          </Button>
          {visuals.enabled && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => visuals.set({ intensity: visuals.intensity === "subtle" ? "vivid" : "subtle" })}
            >
              Intensity: {visuals.intensity === "subtle" ? "Subtle" : "Vivid"}
            </Button>
          )}
        </CardContent>
      </Card>

      <Card className="mb-4">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">{sound.enabled || sound.hoverEnabled ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />} Sound</CardTitle>
          <CardDescription>Subtle tactile hover ticks on tools menus plus optional audio cues for success and errors.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3">
          <Button size="sm" variant={sound.hoverEnabled ? "default" : "outline"} onClick={() => { const next = !sound.hoverEnabled; sound.set({ hoverEnabled: next }); if (next) playSound("hover"); }}>
            Menu Hover: {sound.hoverEnabled ? "On" : "Off"}
          </Button>
          <Button size="sm" variant={sound.enabled ? "default" : "outline"} onClick={() => { const next = !sound.enabled; sound.set({ enabled: next }); if (next) playSound("success"); }}>
            Action Cues: {sound.enabled ? "On" : "Off"}
          </Button>
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            Volume
            <input type="range" min={0} max={1} step={0.05} value={sound.volume} disabled={!sound.enabled && !sound.hoverEnabled} onChange={(e) => sound.set({ volume: Number(e.target.value) })} onMouseUp={() => playSound(sound.enabled ? "notification" : "hover")} className="accent-primary" />
          </label>
        </CardContent>
      </Card>

      <Card className="mb-4">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2"><Keyboard className="size-4" /> Keyboard Shortcuts</CardTitle>
              <CardDescription>Customize Ctrl+Shift+&lt;Letter&gt; hotkeys for opening tools.</CardDescription>
            </div>
            <Button size="sm" variant="ghost" onClick={resetShortcuts}>
              <RotateCcw className="size-3.5" /> Reset
            </Button>
          </div>
        </CardHeader>
        <CardContent className="max-h-60 space-y-2 overflow-y-auto text-xs">
          {TOOLS.filter((t) => t.shortcut || customShortcuts[t.id]).map((t) => {
            const current = t.id in customShortcuts ? customShortcuts[t.id] : (t.shortcut ?? "");
            const letter = current.replace(/^Ctrl\+Shift\+/i, "");
            return (
              <div key={t.id} className="flex items-center justify-between gap-2 rounded border border-border/60 px-2.5 py-1.5">
                <span className="font-medium">{t.name}</span>
                <div className="flex items-center gap-1.5">
                  <span className="text-muted-foreground">Ctrl + Shift +</span>
                  <Input
                    className="h-7 w-12 text-center font-mono uppercase"
                    maxLength={1}
                    value={letter}
                    onChange={(e) => {
                      const ch = e.target.value.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
                      setCustomShortcut(t.id, ch ? `Ctrl+Shift+${ch}` : null);
                    }}
                  />
                </div>
              </div>
            );
          })}
          <select
            value=""
            onChange={(e) => {
              if (e.target.value) setCustomShortcut(e.target.value, "Ctrl+Shift+");
            }}
            className="h-8 w-full rounded-md border border-input bg-transparent px-2 text-xs text-muted-foreground"
          >
            <option value="">+ Add shortcut for another tool…</option>
            {TOOLS.filter((t) => !t.shortcut && !customShortcuts[t.id]).map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
        </CardContent>
      </Card>

      <Card className="mb-4">
        <CardHeader>
          <CardTitle>Data &amp; Workstation Backup</CardTitle>
          <CardDescription>Favorites, recents, shortcuts, snippets, project profiles, and non-secret configs are stored locally.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              const json = exportWorkstationBackup();
              const blob = new Blob([json], { type: "application/json" });
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              a.href = url;
              a.download = `devhelper-backup-${new Date().toISOString().slice(0, 10)}.json`;
              a.click();
              URL.revokeObjectURL(url);
              toast.success("Exported non-secret workstation backup");
            }}
          >
            <Download className="size-3.5" /> Export Profile
          </Button>
          <input
            ref={backupFileRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const reader = new FileReader();
              reader.onload = () => {
                try {
                  const n = importWorkstationBackup(String(reader.result));
                  toast.success(`Restored ${n} workstation store(s) — reload app to apply`);
                } catch (err) {
                  toast.error((err as Error).message);
                }
              };
              reader.readAsText(file);
              e.target.value = "";
            }}
          />
          <Button variant="outline" size="sm" onClick={() => backupFileRef.current?.click()}>
            <Upload className="size-3.5" /> Import Profile
          </Button>
          <Button
            variant="destructive"
            size="sm"
            onClick={() => {
              localStorage.removeItem("devhelper-app");
              toast.success("Local data cleared — reload to apply");
            }}
          >
            <Trash2 /> Clear local data
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>About TDM-DEV-HELPER</CardTitle>
              <CardDescription>Advanced AI-Powered Full-Stack Developer Engineering Workstation</CardDescription>
            </div>
            <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setAboutOpen(true)}>
              <Info className="size-3.5" /> View Developer Info
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-muted-foreground">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-foreground">TDM-DEV-HELPER 0.1.0</span>
            <Badge variant={isTauri() ? "success" : "secondary"}>{isTauri() ? "Windows Desktop App" : "Browser Dev Mode"}</Badge>
            <Badge variant="outline">Lead Architect: TARAKANTA DASMOHAPATRA</Badge>
          </div>
          <p className="text-xs">
            Creator &amp; Architect: <span className="font-semibold text-foreground">TARAKANTA DASMOHAPATRA</span> &bull; Contact: <a href="mailto:tmohapatra111@gmail.com" className="text-primary hover:underline">tmohapatra111@gmail.com</a>
          </p>
          <p className="text-xs">
            Local-first zero-raw-PHI architecture. No data leaves your machine unless you configure remote AI providers.
          </p>
        </CardContent>
      </Card>

      <AboutModal open={aboutOpen} onClose={() => setAboutOpen(false)} />
      </div>
    </div>
  );
}

function Labeled({ label, children, full }: { label: string; children: ReactNode; full?: boolean }) {
  return (
    <label className={full ? "col-span-2 flex flex-col gap-1" : "flex flex-col gap-1"}>
      <span className="text-xs text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}
