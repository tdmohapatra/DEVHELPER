/**
 * Local secret detection & redaction before prompts leave the workstation.
 */

const SECRET_PATTERNS: { label: string; re: RegExp; replace?: (m: string, ...g: string[]) => string }[] = [
  {
    label: "Private Key Block",
    re: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
    replace: () => "-----BEGIN PRIVATE KEY-----\n***REDACTED***\n-----END PRIVATE KEY-----",
  },
  {
    label: "Bearer / JWT Token",
    re: /\b(Bearer\s+)[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+|\b(Bearer\s+)[A-Za-z0-9\-_.~+/=]{16,}/gi,
    replace: (m) => `${m.split(/\s+/)[0]} ***REDACTED***`,
  },
  {
    label: "OpenAI / Anthropic / GitHub / AWS / Google Key",
    re: /\b(sk-[A-Za-z0-9\-_]{16,}|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z\-_]{25,})\b/g,
    replace: () => "***REDACTED***",
  },
  {
    label: "Password / Secret / API Key Assignment",
    re: /\b(password|pwd|secret|api[_-]?key|client[_-]?secret|access[_-]?token|connectionstring)\s*([:=])\s*["']?([^\s"';},]{4,})["']?/gi,
    replace: (_m, key, sep) => `${key}${sep}***REDACTED***`,
  },
];

export function detectPotentialSecrets(text: string): string[] {
  const found: string[] = [];
  for (const p of SECRET_PATTERNS) {
    p.re.lastIndex = 0;
    if (p.re.test(text)) found.push(p.label);
  }
  return found;
}

export function redactPromptSecrets(text: string): string {
  let out = text;
  for (const p of SECRET_PATTERNS) {
    p.re.lastIndex = 0;
    out = out.replace(p.re, (...args) => (p.replace ? p.replace(args[0], ...args.slice(1)) : "***REDACTED***"));
  }
  return out;
}
