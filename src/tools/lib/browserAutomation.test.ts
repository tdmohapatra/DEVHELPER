import { describe, expect, it } from "vitest";
import {
  AUTOMATION_TEMPLATES,
  createEmptyStep,
  exportFlowToPlaywright,
  extractedToCsv,
} from "./browserAutomation";

describe("browserAutomation helpers", () => {
  it("exports manual/recorded flow to valid Playwright test code with secret env placeholder", () => {
    const flow = AUTOMATION_TEMPLATES[2];
    const code = exportFlowToPlaywright(flow);
    expect(code).toContain("import { test, expect } from '@playwright/test';");
    expect(code).toContain("process.env.FLOW_SECRET");
    expect(code).not.toContain("{{vault:portal_password}}");
    expect(code).toContain(".click()");
  });

  it("serializes extracted table objects or scalar key-values to CSV", () => {
    const csvTable = extractedToCsv({
      rows: [
        { id: "1", title: "Alpha, One" },
        { id: "2", title: "Beta" },
      ],
    });
    expect(csvTable).toBe('id,title\n1,"Alpha, One"\n2,Beta');

    const csvScalar = extractedToCsv({ heading: "Example Domain" });
    expect(csvScalar).toBe('key,value\n"heading","Example Domain"');
  });

  it("creates typed empty step defaults", () => {
    const step = createEmptyStep("extract_table");
    expect(step.selector).toBe("table");
    expect(step.outputKey).toBe("extract_table_result");
    expect(step.enabled).toBe(true);
  });
});
