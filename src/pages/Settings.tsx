import { useEffect, useRef, useState, type ReactNode } from "react";
import { Moon, Sun, Trash2, Bot, Volume2, VolumeX, Info, Keyboard, RotateCcw, Download, Upload, ChevronDown, Sliders } from "lucide-react";
import { exportWorkstationBackup, importWorkstationBackup } from "@/lib/workstationBackup";
import { TOOLS, toolsByCategory } from "@/tools/registry";
import { CATEGORIES } from "@/tools/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AboutModal } from "@/components/AboutModal";
import { useAppStore, type AccentColor, type CodeFontSize, type DensityMode, type ThemePreset } from "@/stores/useAppStore";
import { useAiStore, type AiProvider, type SttProvider } from "@/stores/useAiStore";
import { useVisualStore } from "@/stores/useVisualStore";
import { useSoundStore, playSound } from "@/lib/sound";
import { isTauri } from "@/lib/platform";
import { aiChat } from "@/lib/ai";
import { toast } from "@/components/ui/toast";

export function Settings() {
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const density = useAppStore((s) => s.density);
  const setDensity = useAppStore((s) => s.setDensity);
  const themePreset = useAppStore((s) => s.themePreset);
  const setThemePreset = useAppStore((s) => s.setThemePreset);
  const accentColor = useAppStore((s) => s.accentColor);
  const setAccentColor = useAppStore((s) => s.setAccentColor);
  const codeFontSize = useAppStore((s) => s.codeFontSize);
  const setCodeFontSize = useAppStore((s) => s.setCodeFontSize);
  const reduceMotion = useAppStore((s) => s.reduceMotion);
  const setReduceMotion = useAppStore((s) => s.setReduceMotion);
  const showTopTelemetry = useAppStore((s) => s.showTopTelemetry);
  const toggleTopTelemetry = useAppStore((s) => s.toggleTopTelemetry);
  const hiddenCategories = useAppStore((s) => s.hiddenCategories);
  const toggleCategoryVisibility = useAppStore((s) => s.toggleCategoryVisibility);
  const hiddenTools = useAppStore((s) => s.hiddenTools);
  const toggleToolVisibility = useAppStore((s) => s.toggleToolVisibility);
  const showAllTools = useAppStore((s) => s.showAllTools);
  const [expandedMenuCat, setExpandedMenuCat] = useState<string | null>(null);
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    appearance: true,
    menus: true,
    ai: false,
    sound: false,
    shortcuts: false,
    backup: false,
    about: false,
  });
  const toggleSection = (key: string) => setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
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
        <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Settings</h1>
        <div className="flex items-center gap-1.5">
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              setOpenSections({
                appearance: true,
                menus: true,
                ai: true,
                sound: true,
                shortcuts: true,
                backup: true,
                about: true,
              })
            }
          >
            Expand All
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              setOpenSections({
                appearance: false,
                menus: false,
                ai: false,
                sound: false,
                shortcuts: false,
                backup: false,
                about: false,
              })
            }
          >
            Collapse All
          </Button>
        </div>
      </div>

      <Card className="mb-4">
        <CardHeader>
          <button type="button" onClick={() => toggleSection("appearance")} className="flex w-full items-center justify-between text-left">
            <CardTitle className="flex items-center gap-2"><Moon className="size-4 text-primary" /> Appearance, Theme &amp; UI</CardTitle>
            <ChevronDown className={`size-4 text-muted-foreground transition-transform duration-200 ${openSections.appearance ? "rotate-180" : ""}`} />
          </button>
          <CardDescription>Full control over theme mode, color preset, accent, density, code font size, and ambient visuals.</CardDescription>
        </CardHeader>
        {openSections.appearance && (
        <CardContent className="space-y-3 animate-tool-enter">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground mr-1">Mode:</span>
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
            <Button size="sm" variant={reduceMotion ? "default" : "outline"} onClick={() => setReduceMotion(!reduceMotion)}>
              Reduce Motion: {reduceMotion ? "On" : "Off"}
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground mr-1">Theme Preset:</span>
            {(
              [
                ["default", "Default"],
                ["midnight", "Midnight"],
                ["tokyo-night", "Tokyo Night"],
                ["nord", "Nord"],
                ["high-contrast", "High Contrast"],
                ["cyber-neon", "Cyber Neon"],
                ["apple-glass", "macOS / iOS Glass"],
              ] as [ThemePreset, string][]
            ).map(([id, label]) => (
              <Button key={id} size="sm" variant={themePreset === id ? "default" : "outline"} onClick={() => setThemePreset(id)}>
                {label}
              </Button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground mr-1">Accent:</span>
            {(
              [
                ["default", "Default"],
                ["blue", "Blue"],
                ["emerald", "Emerald"],
                ["violet", "Violet"],
                ["amber", "Amber"],
                ["rose", "Rose"],
              ] as [AccentColor, string][]
            ).map(([id, label]) => (
              <Button key={id} size="sm" variant={accentColor === id ? "default" : "outline"} onClick={() => setAccentColor(id)}>
                {label}
              </Button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground mr-1">Top Telemetry &amp; Edge:</span>
            <Button size="sm" variant={showTopTelemetry ? "default" : "outline"} onClick={toggleTopTelemetry}>
              {showTopTelemetry ? "Enabled" : "Disabled"}
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground mr-1">Density:</span>
            {(["comfortable", "compact"] as DensityMode[]).map((d) => (
              <Button key={d} size="sm" variant={density === d ? "default" : "outline"} onClick={() => setDensity(d)}>
                {d === "comfortable" ? "Comfortable" : "Compact"}
              </Button>
            ))}
            <div className="mx-1 h-5 w-px bg-border" />
            <span className="text-xs text-muted-foreground mr-1">Code Font:</span>
            {([12, 13, 14, 16] as CodeFontSize[]).map((sz) => (
              <Button key={sz} size="sm" variant={codeFontSize === sz ? "default" : "outline"} onClick={() => setCodeFontSize(sz)}>
                {sz}px
              </Button>
            ))}
          </div>
        </CardContent>
        )}
      </Card>

      <Card className="mb-4">
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => toggleSection("menus")}
              className="flex items-center gap-2 text-left"
            >
              <Sliders className="size-4 text-primary" />
              <CardTitle>Menus, Categories &amp; Submenus</CardTitle>
              <ChevronDown className={`size-4 text-muted-foreground transition-transform duration-200 ${openSections.menus ? "rotate-180" : ""}`} />
            </button>
            {(hiddenCategories.length > 0 || hiddenTools.length > 0) && (
              <Button size="sm" variant="ghost" onClick={showAllTools}>
                Show All ({TOOLS.length} tools)
              </Button>
            )}
          </div>
          <CardDescription>
            Toggle main sidebar categories or expand a category to configure individual tool submenus. Hidden tools remain searchable via Ctrl+K.
          </CardDescription>
        </CardHeader>
        {openSections.menus && (
          <CardContent className="space-y-2 animate-tool-enter">
            {CATEGORIES.map((cat) => {
              const catTools = toolsByCategory(cat.id);
              if (catTools.length === 0) return null;
              const catVisible = !hiddenCategories.includes(cat.id);
              const isExpanded = expandedMenuCat === cat.id;
              const visibleToolCount = catTools.filter((t) => !hiddenTools.includes(t.id)).length;
              return (
                <div key={cat.id} className="rounded-lg border border-border bg-card/50">
                  <div className="flex items-center justify-between gap-2 px-3 py-2">
                    <button
                      type="button"
                      onClick={() => setExpandedMenuCat(isExpanded ? null : cat.id)}
                      className="flex flex-1 items-center gap-2 text-left text-xs font-medium"
                    >
                      <ChevronDown className={`size-3.5 text-muted-foreground transition-transform duration-200 ${isExpanded ? "rotate-180" : ""}`} />
                      <span>{cat.label}</span>
                      <Badge variant="outline" className="text-[10px]">
                        {visibleToolCount}/{catTools.length}
                      </Badge>
                    </button>
                    <Button
                      size="sm"
                      variant={catVisible ? "default" : "outline"}
                      className="h-7 px-2.5 text-xs"
                      onClick={() => toggleCategoryVisibility(cat.id)}
                    >
                      {catVisible ? "Visible" : "Hidden"}
                    </Button>
                  </div>
                  {isExpanded && (
                    <div className="flex flex-wrap gap-1.5 border-t border-border/60 bg-secondary/20 p-2.5 animate-tool-enter">
                      {catTools.map((tool) => {
                        const tVisible = !hiddenTools.includes(tool.id);
                        return (
                          <Button
                            key={tool.id}
                            size="sm"
                            variant={tVisible ? "secondary" : "outline"}
                            className={`h-7 px-2 text-[11px] ${!tVisible ? "opacity-50" : ""}`}
                            onClick={() => toggleToolVisibility(tool.id)}
                          >
                            {tool.name}
                          </Button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </CardContent>
        )}
      </Card>

      <Card className="mb-4">
        <CardHeader>
          <button type="button" onClick={() => toggleSection("ai")} className="flex w-full items-center justify-between text-left">
            <CardTitle className="flex items-center gap-2"><Bot className="size-4 text-primary" /> AI (optional)</CardTitle>
            <ChevronDown className={`size-4 text-muted-foreground transition-transform duration-200 ${openSections.ai ? "rotate-180" : ""}`} />
          </button>
          <CardDescription>
            DevHelper works fully without AI. Configure a provider to enable AI tools.
            {isTauri() ? " API keys are encrypted at rest with Windows DPAPI." : " API keys stay in session memory in browser mode."}
          </CardDescription>
        </CardHeader>
        {openSections.ai && (
        <CardContent className="space-y-3 animate-tool-enter">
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
                ["custom", "Custom Endpoint"],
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
              {ai.provider === "custom" && (
                <Labeled label="Custom Base URL (OpenAI-compat)">
                  <Input
                    value={ai.customBaseUrl}
                    placeholder="http://localhost:1234/v1"
                    onChange={(e) => ai.set({ customBaseUrl: e.target.value })}
                  />
                </Labeled>
              )}
              <Labeled label="Model" full={ai.provider !== "openai" && ai.provider !== "custom"}>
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
                    else if (ai.provider === "custom") ai.set({ customModel: m });
                  }}
                />
              </Labeled>
              <Labeled label={ai.provider === "custom" ? "API Key (optional)" : "API Key"} full>
                <Input
                  type="password"
                  placeholder={ai.provider === "custom" ? "Optional Bearer token…" : "Paste API key…"}
                  value={ai.activeKey()}
                  onChange={(e) => ai.setApiKey(ai.provider as Exclude<AiProvider, "ollama">, e.target.value)}
                />
              </Labeled>
              {ai.provider === "custom" && (
                <Labeled label="Custom Headers (JSON, optional)" full>
                  <Input
                    value={ai.customHeaders}
                    placeholder='{"api-key": "your-azure-key"}'
                    onChange={(e) => ai.set({ customHeaders: e.target.value })}
                  />
                </Labeled>
              )}
            </div>
          )}
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={testAi} disabled={testing || !ai.isConfigured()}>{testing ? "Testing…" : "Test connection"}</Button>
            <Badge variant={ai.isConfigured() ? "success" : "secondary"}>{ai.isConfigured() ? "configured" : "not configured"}</Badge>
            {ai.provider !== "ollama" && <span className="text-xs text-muted-foreground">⚠ Cloud providers send prompt data to an external API.</span>}
          </div>

          <div className="mt-3 space-y-2.5 border-t border-border/60 pt-3">
            <div className="text-xs font-semibold text-foreground">Speech-to-Text (STT) API for STAR</div>
            <p className="text-[11px] text-muted-foreground">
              Use built-in offline Windows/Browser speech recognition by default, or configure a Whisper-compatible STT API.
            </p>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ["native", "Native / Offline"],
                  ["openai_whisper", "OpenAI Whisper"],
                  ["groq_whisper", "Groq Whisper"],
                  ["custom_stt", "Custom STT API"],
                ] as [SttProvider, string][]
              ).map(([id, label]) => (
                <Button
                  key={id}
                  size="sm"
                  variant={ai.sttProvider === id ? "default" : "outline"}
                  onClick={() => {
                    if (id === "openai_whisper") {
                      ai.set({ sttProvider: id, sttBaseUrl: "https://api.openai.com/v1/audio/transcriptions", sttModel: "whisper-1" });
                    } else if (id === "groq_whisper") {
                      ai.set({ sttProvider: id, sttBaseUrl: "https://api.groq.com/openai/v1/audio/transcriptions", sttModel: "whisper-large-v3-turbo" });
                    } else {
                      ai.set({ sttProvider: id });
                    }
                  }}
                >
                  {label}
                </Button>
              ))}
            </div>
            {ai.sttProvider !== "native" && (
              <div className="grid grid-cols-2 gap-2">
                <Labeled label="STT Endpoint URL" full>
                  <Input
                    value={ai.sttBaseUrl}
                    placeholder="https://api.openai.com/v1/audio/transcriptions"
                    onChange={(e) => ai.set({ sttBaseUrl: e.target.value })}
                  />
                </Labeled>
                <Labeled label="STT Model">
                  <Input
                    value={ai.sttModel}
                    placeholder="whisper-1"
                    onChange={(e) => ai.set({ sttModel: e.target.value })}
                  />
                </Labeled>
                <Labeled label="STT API Key">
                  <Input
                    type="password"
                    value={ai.sttKey}
                    placeholder="sk-..."
                    onChange={(e) => void ai.setSttKey(e.target.value)}
                  />
                </Labeled>
              </div>
            )}
          </div>
        </CardContent>
        )}
      </Card>

      <Card className="mb-4">
        <CardHeader>
          <button type="button" onClick={() => toggleSection("sound")} className="flex w-full items-center justify-between text-left">
            <CardTitle className="flex items-center gap-2">{sound.enabled || sound.hoverEnabled ? <Volume2 className="size-4 text-primary" /> : <VolumeX className="size-4" />} Sound</CardTitle>
            <ChevronDown className={`size-4 text-muted-foreground transition-transform duration-200 ${openSections.sound ? "rotate-180" : ""}`} />
          </button>
          <CardDescription>Subtle tactile hover ticks on tools menus plus optional audio cues for success and errors.</CardDescription>
        </CardHeader>
        {openSections.sound && (
        <CardContent className="flex flex-wrap items-center gap-3 animate-tool-enter">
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
        )}
      </Card>

      <Card className="mb-4">
        <CardHeader>
          <div className="flex items-center justify-between">
            <button type="button" onClick={() => toggleSection("shortcuts")} className="flex flex-1 items-center justify-between pr-2 text-left">
              <div>
                <CardTitle className="flex items-center gap-2"><Keyboard className="size-4 text-primary" /> Keyboard Shortcuts</CardTitle>
                <CardDescription>Customize Ctrl+Shift+&lt;Letter&gt; hotkeys for opening tools.</CardDescription>
              </div>
              <ChevronDown className={`size-4 text-muted-foreground transition-transform duration-200 ${openSections.shortcuts ? "rotate-180" : ""}`} />
            </button>
            <Button size="sm" variant="ghost" onClick={resetShortcuts}>
              <RotateCcw className="size-3.5" /> Reset
            </Button>
          </div>
        </CardHeader>
        {openSections.shortcuts && (
        <CardContent className="max-h-60 space-y-2 overflow-y-auto text-xs animate-tool-enter">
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
        )}
      </Card>

      <Card className="mb-4">
        <CardHeader>
          <button type="button" onClick={() => toggleSection("backup")} className="flex w-full items-center justify-between text-left">
            <CardTitle>Data &amp; Workstation Backup</CardTitle>
            <ChevronDown className={`size-4 text-muted-foreground transition-transform duration-200 ${openSections.backup ? "rotate-180" : ""}`} />
          </button>
          <CardDescription>Favorites, recents, shortcuts, snippets, project profiles, and non-secret configs are stored locally.</CardDescription>
        </CardHeader>
        {openSections.backup && (
        <CardContent className="flex flex-wrap items-center gap-2 animate-tool-enter">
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
        )}
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <button type="button" onClick={() => toggleSection("about")} className="flex flex-1 items-center justify-between pr-2 text-left">
              <div>
                <CardTitle>About TDM-DEV-HELPER</CardTitle>
                <CardDescription>Advanced AI-Powered Full-Stack Developer Engineering Workstation</CardDescription>
              </div>
              <ChevronDown className={`size-4 text-muted-foreground transition-transform duration-200 ${openSections.about ? "rotate-180" : ""}`} />
            </button>
            <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setAboutOpen(true)}>
              <Info className="size-3.5" /> View Developer Info
            </Button>
          </div>
        </CardHeader>
        {openSections.about && (
        <CardContent className="space-y-2 text-sm text-muted-foreground animate-tool-enter">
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
        )}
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
