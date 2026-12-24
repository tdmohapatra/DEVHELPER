import { describe, expect, it, beforeEach } from "vitest";
import { executeTaskPlan, planTask, selectCandidateTools, suggestNextActions } from "./agentEngine";
import { usePlatformStore } from "@/stores/usePlatformStore";

describe("agentEngine", () => {
  beforeEach(() => {
    usePlatformStore.setState({ agentMode: "controlled" });
  });

  it("ranks relevant executable and UI tools for developer queries", () => {
    const res = selectCandidateTools("generate guid", 8);
    expect(res.executable[0]?.id).toBe("guid.generate");
    expect(res.uiTools.length).toBeGreaterThan(0);
  });

  it("plans and executes 'Hey Star, Generate 5 GUIDs' offline", async () => {
    const plan = await planTask("Hey Star, Generate 5 GUIDs");
    expect(plan.mode).toBe("offline");
    expect(plan.steps[0]?.tool).toBe("guid.generate");
    const results = await executeTaskPlan(plan);
    expect(results[0]?.ok).toBe(true);
    expect(Array.isArray(results[0]?.output)).toBe(true);
    expect((results[0]?.output as string[]).length).toBe(5);
  });

  it("blocks modify actions in read_only mode", async () => {
    usePlatformStore.setState({ agentMode: "read_only" });
    const plan = await planTask("switch to apple glass");
    const results = await executeTaskPlan(plan);
    expect(results[0]?.ok).toBe(false);
    expect(results[0]?.detail).toMatch(/read_only/i);
  });

  it("plans multi-step natural commands with voice typos", async () => {
    const plan = await planTask("OPEN DATA BASE TOOL KIT AND CLIK ON TETCT");
    expect(plan.mode).toBe("offline");
    expect(plan.steps.length).toBe(2);
    expect(plan.steps[0]).toMatchObject({ tool: "ui.open_tool", args: { toolId: "database-toolkit" } });
    expect(plan.steps[1]).toMatchObject({ tool: "ui.click_element", args: { target: "tetct" }, dependsOn: ["step_1"] });
  });

  it("plans fill, read result, browser flow, and offline workflows without AI", async () => {
    const fillPlan = await planTask("fill hello world in search", "offline");
    expect(fillPlan.steps[0]).toMatchObject({ tool: "ui.fill_element", args: { value: "hello world", target: "search" } });

    const readPlan = await planTask("read result", "offline");
    expect(readPlan.steps[0]?.tool).toBe("ui.read_result");

    const wfPlan = await planTask("run workflow Check Dev Ports", "offline");
    expect(wfPlan.mode).toBe("offline");
    expect(wfPlan.steps.length).toBe(2);
    expect(wfPlan.steps[0]?.tool).toBe("net.port_check");

    await expect(planTask("analyze why my kubernetes cluster is slow", "offline")).rejects.toThrow(/Offline mode/);
  });

  it("plans HTTP GET, WebSocket open, and generates contextual next-step suggestions", async () => {
    const httpPlan = await planTask("fetch https://api.github.com/zen", "offline");
    expect(httpPlan.mode).toBe("offline");
    expect(httpPlan.steps[0]).toMatchObject({ tool: "net.http_get", args: { url: "https://api.github.com/zen" } });

    const wsPlan = await planTask("open websocket wss://echo.websocket.events", "offline");
    expect(wsPlan.mode).toBe("offline");
    expect(wsPlan.steps[0]).toMatchObject({ tool: "ws.open", args: { url: "wss://echo.websocket.events" } });

    const suggestions = suggestNextActions(httpPlan, [
      { stepId: "step_1", toolId: "net.http_get", ok: true, output: {}, detail: "ok", durationMs: 12 },
    ]);
    expect(suggestions.map((s) => s.cmd)).toContain("open api tester");
  });

  it("matches 'open github tool' to git-workbench and answers 'for parsing which tool we use'", async () => {
    const ghPlan = await planTask("OPEN GITHUB TOOL", "offline");
    expect(ghPlan.steps[0]).toMatchObject({ tool: "ui.open_tool", args: { toolId: "git-workbench" } });

    const recPlan = await planTask("FOR PARSING WHICH TOOL WE USE", "offline");
    expect(recPlan.steps[0]?.tool).toBe("tools.recommend");
    const recRes = await executeTaskPlan(recPlan);
    expect(recRes[0]?.ok).toBe(true);
    expect(Array.isArray(recRes[0]?.output)).toBe(true);
    expect((recRes[0]?.output as unknown[]).length).toBeGreaterThan(0);
  });
});
