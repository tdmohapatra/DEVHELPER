/**
 * Security Toolkit pure helpers (Web Crypto + encoding + password analysis + CSP + HTTP security headers).
 */

export function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

export function base64ToUtf8(b64: string): string {
  const bin = atob(b64.trim());
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function htmlEncode(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function htmlDecode(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

export function unicodeEscape(s: string): string {
  return [...s]
    .map((ch) => {
      const cp = ch.codePointAt(0)!;
      if (cp <= 0x7e && cp >= 0x20) return ch;
      if (cp <= 0xffff) return `\\u${cp.toString(16).padStart(4, "0")}`;
      return `\\u{${cp.toString(16)}}`;
    })
    .join("");
}

export function unicodeUnescape(s: string): string {
  return s
    .replace(/\\u\{([0-9a-fA-F]+)\}/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

export function textToHex(s: string): string {
  return [...new TextEncoder().encode(s)].map((b) => b.toString(16).padStart(2, "0")).join(" ");
}

export function hexToText(hex: string): string {
  const clean = hex.replace(/[^0-9a-fA-F]/g, "");
  if (clean.length % 2 !== 0) throw new Error("Hex length must be even");
  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < clean.length; i += 2) {
    bytes[i / 2] = parseInt(clean.slice(i, i + 2), 16);
  }
  return new TextDecoder().decode(bytes);
}

export function textToBinary(s: string): string {
  return [...new TextEncoder().encode(s)].map((b) => b.toString(2).padStart(8, "0")).join(" ");
}

export function binaryToText(bin: string): string {
  const tokens = bin.trim().split(/\s+/).filter(Boolean);
  const bytes = new Uint8Array(tokens.map((t) => {
    if (!/^[01]{1,8}$/.test(t)) throw new Error(`Invalid binary byte: ${t}`);
    return parseInt(t, 2);
  }));
  return new TextDecoder().decode(bytes);
}

export async function digestHex(algo: "SHA-256" | "SHA-512", input: string | Uint8Array): Promise<string> {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  const copy = new Uint8Array(bytes);
  const buf = await crypto.subtle.digest(algo, copy as unknown as BufferSource);
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function hmacHex(algo: "SHA-256" | "SHA-512", secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: algo },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function verifyJwtHs256(token: string, secret: string): Promise<{ valid: boolean; reason: string }> {
  const parts = token.trim().split(".");
  if (parts.length !== 3) return { valid: false, reason: "JWT must have 3 dot-separated parts" };
  try {
    const header = JSON.parse(base64ToUtf8(parts[0].replace(/-/g, "+").replace(/_/g, "/")));
    if (header.alg !== "HS256") {
      return { valid: false, reason: `Algorithm is ${header.alg ?? "unknown"}; only HS256 secret verification is supported locally.` };
    }
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const sigBuf = await crypto.subtle.sign("HMAC", key, enc.encode(`${parts[0]}.${parts[1]}`));
    const b64 = btoa(String.fromCharCode(...new Uint8Array(sigBuf)))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
    const ok = timingSafeEqualStr(b64, parts[2]);
    return ok ? { valid: true, reason: "HS256 signature matches secret" } : { valid: false, reason: "Signature mismatch" };
  } catch (e) {
    return { valid: false, reason: (e as Error).message };
  }
}

export function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function generateSecureToken(length = 32, format: "hex" | "base64url" | "alnum" = "base64url"): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  if (format === "hex") return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  if (format === "base64url") {
    return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  return [...bytes].map((b) => alphabet[b % alphabet.length]).join("");
}

export interface PasswordReport {
  score: 0 | 1 | 2 | 3 | 4;
  label: "Very Weak" | "Weak" | "Fair" | "Strong" | "Very Strong";
  entropyBits: number;
  warnings: string[];
}

export function evaluatePasswordStrength(pw: string): PasswordReport {
  if (!pw) return { score: 0, label: "Very Weak", entropyBits: 0, warnings: ["Enter a password"] };
  let pool = 0;
  if (/[a-z]/.test(pw)) pool += 26;
  if (/[A-Z]/.test(pw)) pool += 26;
  if (/[0-9]/.test(pw)) pool += 10;
  if (/[^A-Za-z0-9]/.test(pw)) pool += 32;
  const entropyBits = Math.round(pw.length * Math.log2(Math.max(pool, 1)));

  const warnings: string[] = [];
  if (pw.length < 12) warnings.push("Use at least 12 characters.");
  if (!/[A-Z]/.test(pw) || !/[a-z]/.test(pw)) warnings.push("Mix uppercase and lowercase letters.");
  if (!/[0-9]/.test(pw)) warnings.push("Include digits.");
  if (!/[^A-Za-z0-9]/.test(pw)) warnings.push("Include symbols.");
  if (/(.)\1{2,}/.test(pw)) warnings.push("Avoid repeated characters (e.g. aaa).");
  if (/1234|password|qwerty|admin/i.test(pw)) warnings.push("Contains a common dictionary/keyboard pattern.");

  let score: 0 | 1 | 2 | 3 | 4 = 0;
  if (entropyBits >= 80 && warnings.length === 0) score = 4;
  else if (entropyBits >= 60) score = 3;
  else if (entropyBits >= 42) score = 2;
  else if (entropyBits >= 24) score = 1;

  const labels: PasswordReport["label"][] = ["Very Weak", "Weak", "Fair", "Strong", "Very Strong"];
  return { score, label: labels[score], entropyBits, warnings };
}

export interface HeaderFinding {
  header: string;
  present: boolean;
  value?: string;
  status: "ok" | "warn" | "missing";
  note: string;
}

export function analyzeSecurityHeaders(headers: Record<string, string>): HeaderFinding[] {
  const lower: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) lower[k.toLowerCase()] = v;

  const checks: { name: string; missingNote: string; validate?: (v: string) => { status: "ok" | "warn"; note: string } }[] = [
    {
      name: "strict-transport-security",
      missingNote: "Missing HSTS — add `max-age=31536000; includeSubDomains` over HTTPS.",
      validate: (v) => (/max-age=\d{6,}/i.test(v) ? { status: "ok", note: "HSTS enabled" } : { status: "warn", note: "HSTS max-age is short" }),
    },
    {
      name: "content-security-policy",
      missingNote: "Missing CSP — define script-src/default-src to mitigate XSS.",
      validate: (v) => (v.includes("unsafe-eval") ? { status: "warn", note: "CSP allows unsafe-eval" } : { status: "ok", note: "CSP configured" }),
    },
    {
      name: "x-content-type-options",
      missingNote: "Missing `nosniff` — browsers may MIME-sniff responses.",
      validate: (v) => (v.toLowerCase() === "nosniff" ? { status: "ok", note: "nosniff active" } : { status: "warn", note: "Expected `nosniff`" }),
    },
    {
      name: "x-frame-options",
      missingNote: "Missing X-Frame-Options (unless using CSP `frame-ancestors`).",
    },
    {
      name: "referrer-policy",
      missingNote: "Missing Referrer-Policy — consider `strict-origin-when-cross-origin`.",
    },
    {
      name: "permissions-policy",
      missingNote: "Consider restricting camera/mic/geolocation via Permissions-Policy.",
    },
  ];

  return checks.map((c) => {
    const val = lower[c.name];
    if (!val) return { header: c.name, present: false, status: "missing", note: c.missingNote };
    const checked = c.validate ? c.validate(val) : { status: "ok" as const, note: "Present" };
    return { header: c.name, present: true, value: val, status: checked.status, note: checked.note };
  });
}

export function buildCspHeader(opts: {
  defaultSrc: string;
  scriptSrc: string;
  styleSrc: string;
  imgSrc: string;
  connectSrc: string;
  frameAncestors: string;
  upgradeInsecure: boolean;
}): string {
  const parts = [
    `default-src ${opts.defaultSrc || "'self'"}`,
    `script-src ${opts.scriptSrc || "'self'"}`,
    `style-src ${opts.styleSrc || "'self'"}`,
    `img-src ${opts.imgSrc || "'self' data:"}`,
    `connect-src ${opts.connectSrc || "'self'"}`,
    `frame-ancestors ${opts.frameAncestors || "'none'"}`,
  ];
  if (opts.upgradeInsecure) parts.push("upgrade-insecure-requests");
  return parts.join("; ");
}
