import { useAiStore, type AiProvider } from "@/stores/useAiStore";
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
  provider?: AiProvider;
  model?: string;
}

export class AiNotConfiguredError extends Error {
  constructor(provider?: string) {
    super(
      provider
        ? `AI provider "${provider}" is not configured. Set its API key or URL in Models & Keys or Settings.`
        : "AI is not configured. Set up a provider in AI Assistant or Settings.",
    );
    this.name = "AiNotConfiguredError";
  }
}

class AiHttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "AiHttpError";
    this.status = status;
  }
}

function formatAiError(provider: string, status: number, body: string): string {
  const snippet = body.slice(0, 240).trim();
  if (status === 401 || status === 403) {
    return `${provider} authentication failed (HTTP ${status}). Verify your API key in Models & Keys or Settings.${snippet ? `\n${snippet}` : ""}`;
  }
  if (status === 404) {
    return `${provider} endpoint or model not found (HTTP 404). Check the model name or base URL.${snippet ? `\n${snippet}` : ""}`;
  }
  if (status === 429) {
    return `${provider} rate limit or quota exceeded (HTTP 429). Wait briefly or switch provider/model.${snippet ? `\n${snippet}` : ""}`;
  }
  if (status >= 500) {
    return `${provider} server error (HTTP ${status}). The provider may be experiencing an outage.${snippet ? `\n${snippet}` : ""}`;
  }
  return `${provider} error ${status}: ${snippet || "Request failed"}`;
}

function resolveProviderConfig(opts?: StreamOptions) {
  const s = useAiStore.getState();
  const provider = opts?.provider ?? s.provider;
  const map: Record<AiProvider, { model: string; key: string; configured: boolean }> = {
    ollama: { model: opts?.model || s.ollamaModel, key: "", configured: !!s.ollamaUrl && !!(opts?.model || s.ollamaModel) },
    openai: { model: opts?.model || s.openaiModel, key: s.openaiKey, configured: !!s.openaiKey && !!(opts?.model || s.openaiModel) },
    anthropic: { model: opts?.model || s.anthropicModel, key: s.anthropicKey, configured: !!s.anthropicKey && !!(opts?.model || s.anthropicModel) },
    gemini: { model: opts?.model || s.geminiModel, key: s.geminiKey, configured: !!s.geminiKey && !!(opts?.model || s.geminiModel) },
    groq: { model: opts?.model || s.groqModel, key: s.groqKey, configured: !!s.groqKey && !!(opts?.model || s.groqModel) },
    deepseek: { model: opts?.model || s.deepseekModel, key: s.deepseekKey, configured: !!s.deepseekKey && !!(opts?.model || s.deepseekModel) },
    openrouter: { model: opts?.model || s.openrouterModel, key: s.openrouterKey, configured: !!s.openrouterKey && !!(opts?.model || s.openrouterModel) },
    mistral: { model: opts?.model || s.mistralModel, key: s.mistralKey, configured: !!s.mistralKey && !!(opts?.model || s.mistralModel) },
    custom: { model: opts?.model || s.customModel, key: s.customKey, configured: !!s.customBaseUrl.trim() && !!(opts?.model || s.customModel) },
  };
  return { s, provider, ...map[provider] };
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
  const { s, provider, model, key, configured } = resolveProviderConfig(opts);
  if (!configured) throw new AiNotConfiguredError(provider);

  const temp = opts?.temperature ?? s.temperature ?? 0.3;
  const maxTokens = opts?.maxTokens ?? s.maxTokens ?? 4096;

  if (provider === "ollama") {
    const res = await executeRequest(
      {
        method: "POST",
        url: `${s.ollamaUrl.replace(/\/$/, "")}/api/chat`,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model, messages, stream: false, options: { temperature: temp } }),
      },
      opts?.signal,
    ).catch((e) => {
      throw new Error(`Could not reach Ollama at ${s.ollamaUrl}. Ensure Ollama is running (${(e as Error).message}).`);
    });
    if (!res.ok) throw new AiHttpError(res.status, formatAiError("Ollama", res.status, res.body));
    const json = JSON.parse(res.body);
    return json.message?.content ?? "";
  }

  if (provider === "anthropic") {
    const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
    const nonSystem = messages.filter((m) => m.role !== "system");
    const res = await executeRequest(
      {
        method: "POST",
        url: "https://api.anthropic.com/v1/messages",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": key,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model,
          max_tokens: maxTokens,
          temperature: temp,
          ...(system ? { system } : {}),
          messages: nonSystem,
        }),
      },
      opts?.signal,
    );
    if (!res.ok) throw new AiHttpError(res.status, formatAiError("Anthropic", res.status, res.body));
    const json = JSON.parse(res.body);
    return json.content?.map((c: { text?: string }) => c.text ?? "").join("") ?? "";
  }

  if (provider === "gemini") {
    const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
    const contents = messages
      .filter((m) => m.role !== "system")
      .map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] }));
    const res = await executeRequest(
      {
        method: "POST",
        url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
          contents,
          generationConfig: { temperature: temp, maxOutputTokens: maxTokens },
        }),
      },
      opts?.signal,
    );
    if (!res.ok) throw new AiHttpError(res.status, formatAiError("Gemini", res.status, res.body));
    const json = JSON.parse(res.body);
    return json.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
  }

  if (provider === "groq") {
    const res = await executeRequest(
      {
        method: "POST",
        url: "https://api.groq.com/openai/v1/chat/completions",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify({ model, messages, temperature: temp, max_tokens: maxTokens }),
      },
      opts?.signal,
    );
    if (!res.ok) throw new AiHttpError(res.status, formatAiError("Groq", res.status, res.body));
    const json = JSON.parse(res.body);
    return json.choices?.[0]?.message?.content ?? "";
  }

  if (provider === "deepseek") {
    const res = await executeRequest(
      {
        method: "POST",
        url: "https://api.deepseek.com/chat/completions",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify({ model, messages, temperature: temp, max_tokens: maxTokens }),
      },
      opts?.signal,
    );
    if (!res.ok) throw new AiHttpError(res.status, formatAiError("DeepSeek", res.status, res.body));
    const json = JSON.parse(res.body);
    return json.choices?.[0]?.message?.content ?? "";
  }

  if (provider === "openrouter") {
    const res = await executeRequest(
      {
        method: "POST",
        url: "https://openrouter.ai/api/v1/chat/completions",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${key}`,
          "HTTP-Referer": "https://devhelper.local",
          "X-Title": "DevHelper Desktop",
        },
        body: JSON.stringify({ model, messages, temperature: temp, max_tokens: maxTokens }),
      },
      opts?.signal,
    );
    if (!res.ok) throw new AiHttpError(res.status, formatAiError("OpenRouter", res.status, res.body));
    const json = JSON.parse(res.body);
    return json.choices?.[0]?.message?.content ?? "";
  }

  if (provider === "mistral") {
    const res = await executeRequest(
      {
        method: "POST",
        url: "https://api.mistral.ai/v1/chat/completions",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify({ model, messages, temperature: temp, max_tokens: maxTokens }),
      },
      opts?.signal,
    );
    if (!res.ok) throw new AiHttpError(res.status, formatAiError("Mistral", res.status, res.body));
    const json = JSON.parse(res.body);
    return json.choices?.[0]?.message?.content ?? "";
  }

  // OpenAI-compatible default (openai & custom)
  const isCustom = provider === "custom";
  const baseUrl = (isCustom ? s.customBaseUrl : s.openaiBaseUrl).replace(/\/$/, "");
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (key) headers.Authorization = `Bearer ${key}`;
  if (isCustom && s.customHeaders.trim()) {
    try {
      Object.assign(headers, JSON.parse(s.customHeaders) as Record<string, string>);
    } catch {
      // ignore invalid JSON custom headers
    }
  }
  const res = await executeRequest(
    {
      method: "POST",
      url: `${baseUrl}/chat/completions`,
      headers,
      body: JSON.stringify({ model, messages, temperature: temp, max_tokens: maxTokens }),
    },
    opts?.signal,
  );
  if (!res.ok) throw new AiHttpError(res.status, formatAiError(isCustom ? "Custom AI" : "OpenAI", res.status, res.body));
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
  const { s, provider, model, key, configured } = resolveProviderConfig(opts);
  if (!configured) throw new AiNotConfiguredError(provider);

  const temp = opts?.temperature ?? s.temperature ?? 0.3;
  const maxTokens = opts?.maxTokens ?? s.maxTokens ?? 4096;

  // Attempt native browser/webview streaming first (works directly for localhost Ollama & CORS-enabled APIs).
  // In Tauri, external HTTPS endpoints may require tauri-plugin-http fallback if CORS blocks webview fetch.
  try {
    let url = "";
    let headers: Record<string, string> = { "Content-Type": "application/json" };
    let body = "";

    if (provider === "ollama") {
      url = `${s.ollamaUrl.replace(/\/$/, "")}/api/chat`;
      body = JSON.stringify({ model, messages, stream: true, options: { temperature: temp } });
    } else if (provider === "groq") {
      url = "https://api.groq.com/openai/v1/chat/completions";
      headers = { ...headers, Authorization: `Bearer ${key}` };
      body = JSON.stringify({ model, messages, stream: true, temperature: temp, max_tokens: maxTokens });
    } else if (provider === "deepseek") {
      url = "https://api.deepseek.com/chat/completions";
      headers = { ...headers, Authorization: `Bearer ${key}` };
      body = JSON.stringify({ model, messages, stream: true, temperature: temp, max_tokens: maxTokens });
    } else if (provider === "openrouter") {
      url = "https://openrouter.ai/api/v1/chat/completions";
      headers = {
        ...headers,
        Authorization: `Bearer ${key}`,
        "HTTP-Referer": "https://devhelper.local",
        "X-Title": "DevHelper Desktop",
      };
      body = JSON.stringify({ model, messages, stream: true, temperature: temp, max_tokens: maxTokens });
    } else if (provider === "mistral") {
      url = "https://api.mistral.ai/v1/chat/completions";
      headers = { ...headers, Authorization: `Bearer ${key}` };
      body = JSON.stringify({ model, messages, stream: true, temperature: temp, max_tokens: maxTokens });
    } else if (provider === "openai" || provider === "custom") {
      const isCustom = provider === "custom";
      url = `${(isCustom ? s.customBaseUrl : s.openaiBaseUrl).replace(/\/$/, "")}/chat/completions`;
      if (key) headers = { ...headers, Authorization: `Bearer ${key}` };
      if (isCustom && s.customHeaders.trim()) {
        try {
          headers = { ...headers, ...(JSON.parse(s.customHeaders) as Record<string, string>) };
        } catch {
          // ignore invalid JSON headers
        }
      }
      body = JSON.stringify({ model, messages, stream: true, temperature: temp, max_tokens: maxTokens });
    } else if (provider === "gemini") {
      url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(key)}`;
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
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
      };
      const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
      const nonSystem = messages.filter((m) => m.role !== "system");
      body = JSON.stringify({
        model,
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
      throw new AiHttpError(res.status, formatAiError(provider, res.status, errText));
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
        if (provider === "ollama") {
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
            if (provider === "gemini") {
              delta = j.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
            } else if (provider === "anthropic") {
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
    if ((err as Error).name === "AbortError" || err instanceof AiHttpError || err instanceof AiNotConfiguredError) {
      throw err;
    }
    // Fallback to Tauri HTTP plugin buffered request if webview fetch hit CORS
    if (isTauri()) {
      const full = await aiChat(messages, opts);
      onToken(full);
      return full;
    }
    if (provider === "ollama") {
      throw new Error(`Could not reach Ollama at ${s.ollamaUrl}. Ensure Ollama is running.`);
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
  if (cfg.provider === "custom") return `Custom AI (${cfg.customBaseUrl})`;
  return `external API (${cfg.openaiBaseUrl})`;
}
