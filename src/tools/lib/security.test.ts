import { describe, expect, it } from "vitest";
import {
  analyzeSecurityHeaders,
  base64ToUtf8,
  binaryToText,
  buildCspHeader,
  digestHex,
  evaluatePasswordStrength,
  generateSecureToken,
  hexToText,
  hmacHex,
  htmlDecode,
  htmlEncode,
  textToBinary,
  textToHex,
  timingSafeEqualStr,
  unicodeEscape,
  unicodeUnescape,
  utf8ToBase64,
  verifyJwtHs256,
} from "./security";

function toBase64Url(str: string): string {
  return btoa(str).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

describe("security toolkit helpers", () => {
  it("round-trips UTF-8 Base64, HTML, Unicode, Hex, and Binary encodings", () => {
    const sample = 'Hello <DevHelper> & "AI" — 🚀';
    expect(base64ToUtf8(utf8ToBase64(sample))).toBe(sample);
    expect(htmlDecode(htmlEncode('<script>"a" & \'b\'</script>'))).toBe('<script>"a" & \'b\'</script>');
    expect(unicodeUnescape(unicodeEscape("Hi 🚀"))).toBe("Hi 🚀");

    const ascii = "DevHelper";
    expect(hexToText(textToHex(ascii))).toBe(ascii);
    expect(binaryToText(textToBinary(ascii))).toBe(ascii);
  });

  it("computes SHA-256 and SHA-512 digests accurately", async () => {
    const sha256 = await digestHex("SHA-256", "abc");
    expect(sha256).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");

    const sha512 = await digestHex("SHA-512", "abc");
    expect(sha512).toHaveLength(128);
  });

  it("computes HMAC and verifies valid and tampered HS256 JWT tokens", async () => {
    const mac = await hmacHex("SHA-256", "secret-key", "payload");
    expect(mac).toHaveLength(64);
    expect(timingSafeEqualStr(mac, mac)).toBe(true);
    expect(timingSafeEqualStr(mac, `${mac.slice(0, -1)}0`)).toBe(false);

    // Build an HS256 JWT signed with "my-super-secret"
    const header = toBase64Url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
    const payload = toBase64Url(JSON.stringify({ sub: "user-42", role: "admin" }));
    const signingInput = `${header}.${payload}`;
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode("my-super-secret"),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    );
    const sigBytes = new Uint8Array(
      await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(signingInput))
    );
    const sigB64Url = btoa(String.fromCharCode(...sigBytes))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
    const jwt = `${signingInput}.${sigB64Url}`;

    const okRes = await verifyJwtHs256(jwt, "my-super-secret");
    expect(okRes.valid).toBe(true);

    const wrongKeyRes = await verifyJwtHs256(jwt, "wrong-secret");
    expect(wrongKeyRes.valid).toBe(false);

    const malformed = await verifyJwtHs256("not.a.valid.jwt.token", "secret");
    expect(malformed.valid).toBe(false);
  });

  it("evaluates password strength, generates secure tokens, and builds CSP / header reports", () => {
    expect(evaluatePasswordStrength("12345").label).toBe("Very Weak");
    expect(["Strong", "Very Strong"]).toContain(
      evaluatePasswordStrength("X9!vQ#72Lm@4Zp$8Rt!").label
    );

    const tokHex = generateSecureToken(16, "hex");
    expect(tokHex).toHaveLength(32);

    const csp = buildCspHeader({
      defaultSrc: "'self'",
      scriptSrc: "'self'",
      styleSrc: "'self' 'unsafe-inline'",
      imgSrc: "'self' data:",
      connectSrc: "'self' https://api.example.com",
      frameAncestors: "'none'",
      upgradeInsecure: true,
    });
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("https://api.example.com");
    expect(csp).toContain("upgrade-insecure-requests");

    const findings = analyzeSecurityHeaders({
      "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
    });
    expect(findings.find((f) => f.header === "strict-transport-security")?.present).toBe(true);
    expect(findings.find((f) => f.header === "content-security-policy")?.present).toBe(false);
  });
});
