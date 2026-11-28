import { describe, it, expect } from "vitest";
import {
  parseX12Edi,
  X12_TRANSACTION_INFO,
  HEALTHCARE_TERMINOLOGY_CATALOG,
} from "./ediX12";

describe("ediX12", () => {
  it("parses 837P professional claim correctly", () => {
    const raw837 = X12_TRANSACTION_INFO["837P"]?.sample;
    expect(raw837).toBeDefined();

    const parsed = parseX12Edi(raw837);
    expect(parsed.transactionSetId).toBe("837");
    expect(parsed.segments.length).toBeGreaterThan(5);
    expect(parsed.senderId).toBe("CLINICBILLING");
    expect(parsed.receiverId).toBe("CLEARINGHOUSE");
    expect(parsed.segments.some((s) => s.tag === "CLM")).toBe(true);
  });

  it("parses 270 eligibility inquiry and detects loops and segments", () => {
    const raw270 = X12_TRANSACTION_INFO["270"]?.sample;
    expect(raw270).toBeDefined();

    const parsed = parseX12Edi(raw270);
    expect(parsed.transactionSetId).toBe("270");
    expect(parsed.segments.some((s) => s.tag === "NM1")).toBe(true);
    expect(parsed.segments.some((s) => s.tag === "EQ")).toBe(true);
  });

  it("flags missing ISA envelope", () => {
    const broken = "ST*837*0001~CLM*1*100~SE*2*0001~";
    const parsed = parseX12Edi(broken);
    expect(parsed.validationIssues.some((i) => i.message.includes("ISA"))).toBe(true);
  });

  it("checks terminology standards catalog completeness", () => {
    expect(HEALTHCARE_TERMINOLOGY_CATALOG.length).toBeGreaterThanOrEqual(10);
    const systems = new Set(HEALTHCARE_TERMINOLOGY_CATALOG.map((t) => t.system));
    expect(systems.has("ICD-10-CM")).toBe(true);
    expect(systems.has("CPT")).toBe(true);
    expect(systems.has("LOINC")).toBe(true);
    expect(systems.has("SNOMED CT")).toBe(true);
    expect(systems.has("RxNorm")).toBe(true);
  });
});
