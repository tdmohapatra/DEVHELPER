import { aiChat } from "@/lib/ai";
import { useAppStore } from "@/stores/useAppStore";
import { TOOLS } from "@/tools/registry";

export interface CommandResult {
  handled: boolean;
  mode: "offline" | "ai";
  message: string;
}

function findBestTool(query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return null;
  return (
    TOOLS.find((t) => t.id === q || t.name.toLowerCase() === q) ??
    TOOLS.find((t) => t.name.toLowerCase().includes(q) || t.keywords.some((k) => k.toLowerCase().includes(q))) ??
    null
  );
}

/**
 * Hybrid natural-language command router:
 * 1) Instant offline/no-AI deterministic matching for tools, split-screen, themes & telemetry.
 * 2) AI fallback (Ollama / cloud) when no offline intent matches.
 */
export async function runNaturalCommand(raw: string): Promise<CommandResult> {
  const text = raw.trim();
  if (!text) return { handled: false, mode: "offline", message: "Empty command." };
  const low = text.toLowerCase();
  const store = useAppStore.getState();

  // Offline: Theme & Telemetry
  if (low.includes("apple glass") || low.includes("mac theme") || low.includes("ios theme")) {
    store.setThemePreset("apple-glass");
    return { handled: true, mode: "offline", message: "Switched to macOS / iOS Glass theme." };
  }
  if (low.includes("cyber neon")) {
    store.setThemePreset("cyber-neon");
    return { handled: true, mode: "offline", message: "Switched to Cyber Neon theme." };
  }
  if (low.includes("dark mode") || low.includes("dark theme")) {
    store.setTheme("dark");
    return { handled: true, mode: "offline", message: "Switched to Dark mode." };
  }
  if (low.includes("light mode") || low.includes("light theme")) {
    store.setTheme("light");
    return { handled: true, mode: "offline", message: "Switched to Light mode." };
  }
  if (low.includes("disable telemetry")) {
    if (store.showTopTelemetry) store.toggleTopTelemetry();
    return { handled: true, mode: "offline", message: "Disabled top telemetry." };
  }
  if (low.includes("enable telemetry")) {
    if (!store.showTopTelemetry) store.toggleTopTelemetry();
    return { handled: true, mode: "offline", message: "Enabled top telemetry." };
  }

  // Offline: Split tool
  const splitMatch = low.match(/^(?:split|side by side)\s+(.+)$/);
  if (splitMatch) {
    const tool = findBestTool(splitMatch[1]);
    if (tool) {
      store.setSplitTool(tool.id);
      return { handled: true, mode: "offline", message: `Opened ${tool.name} in Split Screen.` };
    }
  }

  // Offline: Open tool
  const openMatch = low.match(/^(?:open|launch|show|go to|start)\s+(.+)$/);
  const targetQuery = openMatch ? openMatch[1] : low;
  const matchedTool = findBestTool(targetQuery);
  if (matchedTool) {
    store.openTool(matchedTool.id);
    return { handled: true, mode: "offline", message: `Opened ${matchedTool.name}.` };
  }

  // Tier 2: AI Fallback
  try {
    const toolList = TOOLS.slice(0, 40).map((t) => `${t.id} (${t.name})`).join(", ");
    const reply = await aiChat([
      {
        role: "system",
        content: `You are DevHelper's command router. Available tools: ${toolList}. Reply ONLY with JSON: {"action":"open_tool"|"split_tool"|"reply","toolId":"...","message":"..."}`,
      },
      { role: "user", content: text },
    ]);
    const jsonMatch = reply.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]) as { action?: string; toolId?: string; message?: string };
      if (parsed.action === "open_tool" && parsed.toolId && TOOLS.some((t) => t.id === parsed.toolId)) {
        store.openTool(parsed.toolId);
        return { handled: true, mode: "ai", message: parsed.message || `Opened ${parsed.toolId}` };
      }
      if (parsed.action === "split_tool" && parsed.toolId && TOOLS.some((t) => t.id === parsed.toolId)) {
        store.setSplitTool(parsed.toolId);
        return { handled: true, mode: "ai", message: parsed.message || `Split ${parsed.toolId}` };
      }
      if (parsed.message) {
        return { handled: true, mode: "ai", message: parsed.message };
      }
    }
    return { handled: true, mode: "ai", message: reply.slice(0, 180) };
  } catch (err) {
    return {
      handled: false,
      mode: "offline",
      message: err instanceof Error ? err.message : "No offline match and AI is not configured.",
    };
  }
}
