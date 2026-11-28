import { useAiStore } from "@/stores/useAiStore";
import { executeRequest } from "./http";
import { isTauri } from "./platform";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface StreamOptions {
  signal?: AbortSignal;
  temperature?: number;
  maxTokens?: number;
}

export class AiNotConfiguredError extends Error {
  constructor() {
    super("AI is not configured. Set up a provider in AI Assistant or Settings.");
    this.name = "AiNotConfiguredError";
  }
}

/**
 * Send a chat completion to the configured provider.
 *
 * Privacy: this sends the prompt to an EXTERNAL/local provider. Callers must make it
 * clear to the user that data leaves the tool (local for Ollama, remote for cloud providers).
 */
export async function aiChat(messages: ChatMessage[], opts?: StreamOptions): Promise<string> {
  const cfg = useAiStore.getState();
  await cfg.hydrateVaultKeys();
  const s = useAiStore.getState();
  if (!s.isConfigured()) throw new AiNotConfiguredError();

  const temp = opts?.temperature ?? s.temperature ?? 0.3;
  const maxTokens = opts?.maxTokens ?? s.maxTokens ?? 4096;

  if (s.provider === "ollama") {
    const res = await executeRequest(
      {
        method: "POST",
        url: `${s.ollamaUrl.replace(/\/$/, "")}/api/chat`,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: s.ollamaModel, messages, stream: false, options: { temperature: temp } }),
      },
      opts?.signal,
    );
    if (!res.ok) throw new Error(`Ollama error ${res.status}: ${res.body.slice(0, 300)}`);
    const json = JSON.parse(res.body);
    return json.message?.content ?? "";
  }

  if (s.provider === "anthropic") {
    const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
    const nonSystem = messages.filter((m) => m.role !== "system");
    const res = await executeRequest(
      {
        method: "POST",
        url: "https://api.anthropic.com/v1/messages",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": s.anthropicKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: s.anthropicModel,
          max_tokens: maxTokens,
          temperature: temp,
          ...(system ? { system } : {}),
          messages: nonSystem,
        }),
      },
      opts?.signal,
    );
    if (!res.ok) throw new Error(`Anthropic error ${res.status}: ${res.body.slice(0, 300)}`);
    const json = JSON.parse(res.body);
    return json.content?.map((c: { text?: string }) => c.text ?? "").join("") ?? "";
  }

  if (s.provider === "gemini") {
    const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
    const contents = messages
      .filter((m) => m.role !== "system")
      .map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] }));
    const res = await executeRequest(
      {
        method: "POST",
        url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(s.geminiModel)}:generateContent?key=${encodeURIComponent(s.geminiKey)}`,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
          contents,
          generationConfig: { temperature: temp, maxOutputTokens: maxTokens },
        }),
      },
      opts?.signal,
    );
    if (!res.ok) throw new Error(`Gemini error ${res.status}: ${res.body.slice(0, 300)}`);
    const json = JSON.parse(res.body);
    return json.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
  }

  if (s.provider === "groq") {
    const res = await executeRequest(
      {
        method: "POST",
        url: "https://api.groq.com/openai/v1/chat/completions",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${s.groqKey}` },
        body: JSON.stringify({ model: s.groqModel, messages, temperature: temp, max_tokens: maxTokens }),
      },
      opts?.signal,
    );
    if (!res.ok) throw new Error(`Groq error ${res.status}: ${res.body.slice(0, 300)}`);
    const json = JSON.parse(res.body);
    return json.choices?.[0]?.message?.content ?? "";
  }

  if (s.provider === "deepseek") {
    const res = await executeRequest(
      {
        method: "POST",
        url: "https://api.deepseek.com/chat/completions",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${s.deepseekKey}` },
        body: JSON.stringify({ model: s.deepseekModel, messages, temperature: temp, max_tokens: maxTokens }),
      },
      opts?.signal,
    );
    if (!res.ok) throw new Error(`DeepSeek error ${res.status}: ${res.body.slice(0, 300)}`);
    const json = JSON.parse(res.body);
    return json.choices?.[0]?.message?.content ?? "";
  }

  if (s.provider === "openrouter") {
    const res = await executeRequest(
      {
        method: "POST",
        url: "https://openrouter.ai/api/v1/chat/completions",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${s.openrouterKey}`,
          "HTTP-Referer": "https://devhelper.local",
          "X-Title": "DevHelper Desktop",
        },
        body: JSON.stringify({ model: s.openrouterModel, messages, temperature: temp, max_tokens: maxTokens }),
      },
      opts?.signal,
    );
    if (!res.ok) throw new Error(`OpenRouter error ${res.status}: ${res.body.slice(0, 300)}`);
    const json = JSON.parse(res.body);
    return json.choices?.[0]?.message?.content ?? "";
  }

  if (s.provider === "mistral") {
    const res = await executeRequest(
      {
        method: "POST",
        url: "https://api.mistral.ai/v1/chat/completions",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${s.mistralKey}` },
        body: JSON.stringify({ model: s.mistralModel, messages, temperature: temp, max_tokens: maxTokens }),
      },
      opts?.signal,
    );
    if (!res.ok) throw new Error(`Mistral error ${res.status}: ${res.body.slice(0, 300)}`);
    const json = JSON.parse(res.body);
    return json.choices?.[0]?.message?.content ?? "";
  }

  // OpenAI-compatible default
  const res = await executeRequest(
    {
      method: "POST",
      url: `${s.openaiBaseUrl.replace(/\/$/, "")}/chat/completions`,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${s.openaiKey}` },
      body: JSON.stringify({ model: s.openaiModel, messages, temperature: temp, max_tokens: maxTokens }),
    },
    opts?.signal,
  );
  if (!res.ok) throw new Error(`AI error ${res.status}: ${res.body.slice(0, 300)}`);
  const json = JSON.parse(res.body);
  return json.choices?.[0]?.message?.content ?? "";
}

/**
 * Stream chat completion tokens to `onToken`, returning the full accumulated text.
 * Uses native fetch streaming where supported and gracefully falls back to `aiChat`
 * when Tauri's HTTP plugin or CORS requires buffered execution.
 */
export async function aiStreamChat(
  messages: ChatMessage[],
  onToken: (fullText: string) => void,
  opts?: StreamOptions,
): Promise<string> {
  const cfg = useAiStore.getState();
  await cfg.hydrateVaultKeys();
  const s = useAiStore.getState();
  if (!s.isConfigured()) throw new AiNotConfiguredError();

  const temp = opts?.temperature ?? s.temperature ?? 0.3;
  const maxTokens = opts?.maxTokens ?? s.maxTokens ?? 4096;

  // Attempt native browser/webview streaming first (works directly for localhost Ollama & CORS-enabled APIs).
  // In Tauri, external HTTPS endpoints may require tauri-plugin-http fallback if CORS blocks webview fetch.
  try {
    let url = "";
    let headers: Record<string, string> = { "Content-Type": "application/json" };
    let body = "";

    if (s.provider === "ollama") {
      url = `${s.ollamaUrl.replace(/\/$/, "")}/api/chat`;
      body = JSON.stringify({ model: s.ollamaModel, messages, stream: true, options: { temperature: temp } });
    } else if (s.provider === "groq") {
      url = "https://api.groq.com/openai/v1/chat/completions";
      headers = { ...headers, Authorization: `Bearer ${s.groqKey}` };
      body = JSON.stringify({ model: s.groqModel, messages, stream: true, temperature: temp, max_tokens: maxTokens });
    } else if (s.provider === "deepseek") {
      url = "https://api.deepseek.com/chat/completions";
      headers = { ...headers, Authorization: `Bearer ${s.deepseekKey}` };
      body = JSON.stringify({ model: s.deepseekModel, messages, stream: true, temperature: temp, max_tokens: maxTokens });
    } else if (s.provider === "openrouter") {
      url = "https://openrouter.ai/api/v1/chat/completions";
      headers = {
        ...headers,
        Authorization: `Bearer ${s.openrouterKey}`,
        "HTTP-Referer": "https://devhelper.local",
        "X-Title": "DevHelper Desktop",
      };
      body = JSON.stringify({ model: s.openrouterModel, messages, stream: true, temperature: temp, max_tokens: maxTokens });
    } else if (s.provider === "mistral") {
      url = "https://api.mistral.ai/v1/chat/completions";
      headers = { ...headers, Authorization: `Bearer ${s.mistralKey}` };
      body = JSON.stringify({ model: s.mistralModel, messages, stream: true, temperature: temp, max_tokens: maxTokens });
    } else if (s.provider === "openai") {
      url = `${s.openaiBaseUrl.replace(/\/$/, "")}/chat/completions`;
      headers = { ...headers, Authorization: `Bearer ${s.openaiKey}` };
      body = JSON.stringify({ model: s.openaiModel, messages, stream: true, temperature: temp, max_tokens: maxTokens });
    } else if (s.provider === "gemini") {
      url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(s.geminiModel)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(s.geminiKey)}`;
      const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
      const contents = messages
        .filter((m) => m.role !== "system")
        .map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] }));
      body = JSON.stringify({
        ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
        contents,
        generationConfig: { temperature: temp, maxOutputTokens: maxTokens },
      });
    } else {
      // Anthropic blocks browser CORS unless direct; fall back to executeRequest in Tauri
      if (isTauri()) {
        const text = await aiChat(messages, opts);
        onToken(text);
        return text;
      }
      url = "https://api.anthropic.com/v1/messages";
      headers = {
        ...headers,
        "x-api-key": s.anthropicKey,
        "anthropic-version": "2023-06-01",
      };
      const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
      const nonSystem = messages.filter((m) => m.role !== "system");
      body = JSON.stringify({
        model: s.anthropicModel,
        max_tokens: maxTokens,
        temperature: temp,
        stream: true,
        ...(system ? { system } : {}),
        messages: nonSystem,
      });
    }

    const res = await fetch(url, { method: "POST", headers, body, signal: opts?.signal });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`AI error ${res.status}: ${errText.slice(0, 300)}`);
    }
    if (!res.body) {
      const full = await aiChat(messages, opts);
      onToken(full);
      return full;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let acc = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const raw of lines) {
        const line = raw.trim();
        if (!line) continue;
        if (s.provider === "ollama") {
          try {
            const j = JSON.parse(line);
            const delta = j.message?.content ?? "";
            if (delta) {
              acc += delta;
              onToken(acc);
            }
          } catch { /* ignore partial */ }
        } else if (line.startsWith("data:")) {
          const payload = line.slice(5).trim();
          if (payload === "[DONE]") continue;
          try {
            const j = JSON.parse(payload);
            let delta = "";
            if (s.provider === "gemini") {
              delta = j.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
            } else if (s.provider === "anthropic") {
              delta = j.delta?.text ?? "";
            } else {
              // OpenAI-compatible format (OpenAI, Groq, DeepSeek, OpenRouter, Mistral)
              delta = j.choices?.[0]?.delta?.content ?? "";
            }
            if (delta) {
              acc += delta;
              onToken(acc);
            }
          } catch { /* ignore partial */ }
        }
      }
    }
    return acc;
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
    // Fallback to Tauri HTTP plugin buffered request if webview fetch hit CORS
    if (isTauri()) {
      const full = await aiChat(messages, opts);
      onToken(full);
      return full;
    }
    throw err;
  }
}

/** Where does data go for the current provider? For privacy notices. */
export function aiDestinationLabel(): string {
  const cfg = useAiStore.getState();
  if (cfg.provider === "ollama") return `local Ollama (${cfg.ollamaUrl})`;
  if (cfg.provider === "anthropic") return "Anthropic API (api.anthropic.com)";
  if (cfg.provider === "gemini") return "Google Gemini API (generativelanguage.googleapis.com)";
  if (cfg.provider === "groq") return "Groq Cloud (api.groq.com)";
  if (cfg.provider === "deepseek") return "DeepSeek API (api.deepseek.com)";
  if (cfg.provider === "openrouter") return "OpenRouter API (openrouter.ai)";
  if (cfg.provider === "mistral") return "Mistral AI (api.mistral.ai)";
  return `external API (${cfg.openaiBaseUrl})`;
}
