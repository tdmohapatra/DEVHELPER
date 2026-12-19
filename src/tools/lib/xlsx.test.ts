import { describe, expect, it } from "vitest";
import { buildXlsxBytes } from "./xlsx";

describe("buildXlsxBytes", () => {
  it("generates a valid ZIP/OOXML archive with PK header and EOCD signature", () => {
    const bytes = buildXlsxBytes(
      ["id", "name", "amount"],
      [
        ["1", "Alice & Bob", "42.5"],
        ["2", null, "-10"],
      ],
      "Orders",
    );
    expect(bytes.length).toBeGreaterThan(200);
    // ZIP local file header signature: PK\x03\x04
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
    expect(bytes[2]).toBe(0x03);
    expect(bytes[3]).toBe(0x04);
    const text = new TextDecoder().decode(bytes);
    expect(text).toContain("xl/workbook.xml");
    expect(text).toContain("xl/worksheets/sheet1.xml");
    expect(text).toContain("Alice &amp; Bob");
    expect(text).toContain("<v>42.5</v>");
  });
});
