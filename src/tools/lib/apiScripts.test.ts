import { describe, expect, it } from "vitest";
import { buildTimingWaterfall, parseDataDrivenRows, runApiScript, validateJsonSchema } from "./apiScripts";

describe("apiScripts", () => {
  it("runs post-response script and captures env updates and logs", () => {
    const res = runApiScript(
      `
      const data = pm.response.json();
      pm.environment.set("AUTH_TOKEN", data.token);
      console.log("extracted", data.token);
      `,
      {
        env: { BASE_URL: "https://api.example.com" },
        response: {
          status: 200,
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ token: "jwt-123" }),
          elapsedMs: 42,
        },
      },
    );

    expect(res.ok).toBe(true);
    expect(res.envUpdates.AUTH_TOKEN).toBe("jwt-123");
    expect(res.logs).toEqual(["extracted jwt-123"]);
  });

  it("reports script syntax/runtime errors cleanly", () => {
    const res = runApiScript(`throw new Error("boom")`, { env: {} });
    expect(res.ok).toBe(false);
    expect(res.error).toContain("boom");
  });

  it("parses CSV and JSONL data-driven rows", () => {
    const csvRows = parseDataDrivenRows('id,name\n1,"Alice, A."\n2,Bob');
    expect(csvRows).toEqual([
      { id: "1", name: "Alice, A." },
      { id: "2", name: "Bob" },
    ]);

    const jsonlRows = parseDataDrivenRows('{"user":"u1","role":"admin"}\n{"user":"u2","role":"dev"}');
    expect(jsonlRows).toEqual([
      { user: "u1", role: "admin" },
      { user: "u2", role: "dev" },
    ]);
  });

  it("builds a timing waterfall summing to totalMs", () => {
    const w = buildTimingWaterfall(100, true);
    expect(w.dnsMs + w.tcpMs + w.tlsMs + w.ttfbMs + w.downloadMs).toBe(100);
    expect(w.tlsMs).toBeGreaterThan(0);
  });

  it("validates JSON data against a schema", () => {
    const schema = {
      type: "object",
      required: ["id", "name"],
      properties: { id: { type: "integer" }, name: { type: "string" } },
    };
    expect(validateJsonSchema({ id: 1, name: "ok" }, schema).valid).toBe(true);
    const bad = validateJsonSchema({ id: "1" }, schema);
    expect(bad.valid).toBe(false);
    expect(bad.errors.length).toBeGreaterThanOrEqual(2);
  });
});
