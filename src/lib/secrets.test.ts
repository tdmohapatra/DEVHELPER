import { describe, expect, it } from "vitest";
import { detectPotentialSecrets, redactPromptSecrets } from "./secrets";

describe("secrets detection & redaction", () => {
  it("detects Bearer/JWT tokens, API keys, and passwords", () => {
    const sample = [
      "Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.signature123456",
      "OPENAI_API_KEY=sk-proj1234567890abcdef123456",
      "Server=localhost;Password=SuperSecretPassword123;",
    ].join("\n");

    const found = detectPotentialSecrets(sample);
    expect(found.length).toBeGreaterThanOrEqual(3);

    const redacted = redactPromptSecrets(sample);
    expect(redacted).not.toContain("eyJhbGciOiJIUzI1NiJ9");
    expect(redacted).not.toContain("sk-proj1234567890abcdef123456");
    expect(redacted).not.toContain("SuperSecretPassword123");
    expect(redacted).toContain("***REDACTED***");
  });

  it("does not trigger on normal code without secrets", () => {
    const safe = `function add(a: number, b: number) {\n  return a + b;\n}`;
    expect(detectPotentialSecrets(safe)).toEqual([]);
    expect(redactPromptSecrets(safe)).toBe(safe);
  });
});
