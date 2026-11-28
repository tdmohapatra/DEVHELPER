import { useEffect, useState, type ReactNode } from "react";
import { Moon, Sun, Trash2, Bot, Volume2, VolumeX, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AboutModal } from "@/components/AboutModal";
import { useAppStore } from "@/stores/useAppStore";
import { useAiStore, type AiProvider } from "@/stores/useAiStore";
import { useSoundStore, playSound } from "@/lib/sound";
import { isTauri } from "@/lib/platform";
import { aiChat } from "@/lib/ai";
import { toast } from "@/components/ui/toast";

export function Settings() {
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const ai = useAiStore();
  const sound = useSoundStore();
  const [testing, setTesting] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);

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
          <CardDescription>Choose how DevHelper looks.</CardDescription>
        </CardHeader>
        <CardContent className="flex gap-2">
          <Button variant={theme === "dark" ? "default" : "outline"} size="sm" onClick={() => setTheme("dark")}>
            <Moon /> Dark
          </Button>
          <Button variant={theme === "light" ? "default" : "outline"} size="sm" onClick={() => setTheme("light")}>
            <Sun /> Light
          </Button>
        </CardContent>
      </Card>

      <Card className="mb-4">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">{sound.enabled ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />} Sound</CardTitle>
          <CardDescription>Subtle audio cues for success, error and other meaningful state changes. Off by default.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3">
          <Button size="sm" variant={sound.enabled ? "default" : "outline"} onClick={() => { const next = !sound.enabled; sound.set({ enabled: next }); if (next) playSound("success"); }}>
            {sound.enabled ? "Enabled" : "Disabled"}
          </Button>
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            Volume
            <input type="range" min={0} max={1} step={0.05} value={sound.volume} disabled={!sound.enabled} onChange={(e) => sound.set({ volume: Number(e.target.value) })} onMouseUp={() => playSound("notification")} className="accent-primary" />
          </label>
        </CardContent>
      </Card>

      <Card className="mb-4">
        <CardHeader>
          <CardTitle>Data</CardTitle>
          <CardDescription>Favorites, recents and theme are stored locally in this browser/app profile.</CardDescription>
        </CardHeader>
        <CardContent>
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
