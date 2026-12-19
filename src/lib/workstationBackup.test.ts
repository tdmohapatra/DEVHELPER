import { describe, expect, it } from "vitest";
import { exportWorkstationBackup, importWorkstationBackup } from "./workstationBackup";

function makeMemoryStorage(initial: Record<string, string> = {}): Storage {
  const data = new Map<string, string>(Object.entries(initial));
  return {
    get length() { return data.size; },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => { data.delete(k); },
    setItem: (k, v) => { data.set(k, v); },
  };
}

describe("workstationBackup", () => {
  it("exports stores while stripping AI and API secrets and restores whitelisted keys", () => {
    const src = makeMemoryStorage({
      "devhelper-app": JSON.stringify({ state: { theme: "dark", favorites: ["json-formatter"] } }),
      "devhelper-ai": JSON.stringify({ state: { provider: "openai", openaiKey: "sk-secret1234567890" } }),
      "devhelper-api": JSON.stringify({
        state: {
          requests: { r1: { id: "r1", auth: { type: "bearer", token: "tok-super-secret" } } },
          environments: [{ id: "e1", variables: [{ key: "API_SECRET", value: "sec-val" }, { key: "BASE_URL", value: "http://localhost" }] }],
        },
      }),
      "unrelated-key": "should-not-export",
    });

    const json = exportWorkstationBackup(src);
    expect(json).not.toContain("sk-secret1234567890");
    expect(json).not.toContain("tok-super-secret");
    expect(json).not.toContain("sec-val");
    expect(json).toContain("http://localhost");
    expect(json).not.toContain("unrelated-key");

    const dst = makeMemoryStorage();
    const count = importWorkstationBackup(json, dst);
    expect(count).toBe(3);
    expect(JSON.parse(dst.getItem("devhelper-app")!).state.favorites).toEqual(["json-formatter"]);
  });

  it("rejects malformed or non-DevHelper backups", () => {
    expect(() => importWorkstationBackup("{}")).toThrow();
    expect(() => importWorkstationBackup("not-json")).toThrow();
  });
});
