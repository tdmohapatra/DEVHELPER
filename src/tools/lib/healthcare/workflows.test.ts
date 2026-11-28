import { describe, it, expect } from "vitest";
import { HEALTHCARE_WORKFLOWS } from "./workflows";

describe("healthcare workflows encyclopedia", () => {
  it("contains all 24 production clinical, administrative, and financial workflows", () => {
    expect(HEALTHCARE_WORKFLOWS.length).toBe(24);
  });

  it("verifies 3-tier deep documentation on each workflow", () => {
    for (const wf of HEALTHCARE_WORKFLOWS) {
      expect(wf.name).toBeTruthy();
      expect(wf.businessObjective).toBeTruthy();
      expect(wf.domain).toBeTruthy();
      expect(wf.actors.length).toBeGreaterThan(0);
      expect(wf.levels.beginner).toBeTruthy();
      expect(wf.levels.developer).toBeTruthy();
      expect(wf.levels.architect).toBeTruthy();
      expect(wf.fhirResources.length).toBeGreaterThan(0);
    }
  });

  it("verifies core domain coverage", () => {
    const domains = new Set(HEALTHCARE_WORKFLOWS.map((w) => w.domain));
    expect(domains.has("Front Office")).toBe(true);
    expect(domains.has("Clinical")).toBe(true);
    expect(domains.has("Diagnostics & Orders")).toBe(true);
    expect(domains.has("RCM & Payer")).toBe(true);
    expect(domains.has("Interoperability & Quality")).toBe(true);
  });

  it("ensures key interoperability protocols are mapped across workflows", () => {
    const allMappings = HEALTHCARE_WORKFLOWS.flatMap((w) => w.hl7X12Mappings);
    expect(allMappings.some((m) => m.includes("ADT"))).toBe(true);
    expect(allMappings.some((m) => m.includes("837"))).toBe(true);
    expect(allMappings.some((m) => m.includes("270") || m.includes("271"))).toBe(true);
    expect(allMappings.some((m) => m.includes("835"))).toBe(true);
  });
});
