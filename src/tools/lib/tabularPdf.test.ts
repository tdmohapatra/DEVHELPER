import { describe, expect, it } from "vitest";
import {
  inspectPdfBytes,
  jsonArrayToCsv,
  parseDelimited,
  tabularToJson,
  tabularToSqlInserts,
} from "./tabularPdf";

describe("tabularPdf", () => {
  it("parses CSV with quoted values and converts to JSON and SQL", () => {
    const csv = 'id,name,note\n1,"Alice, Bob","say ""hi"""\n2,Carol,ok';
    const parsed = parseDelimited(csv);
    expect(parsed.headers).toEqual(["id", "name", "note"]);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0]).toEqual(["1", "Alice, Bob", 'say "hi"']);

    const json = tabularToJson(parsed);
    expect(json[0].name).toBe("Alice, Bob");

    const sql = tabularToSqlInserts(parsed, "users");
    expect(sql).toContain("INSERT INTO users (id, name, note) VALUES (1, 'Alice, Bob', 'say \"hi\"');");
  });

  it("round-trips JSON array back to CSV", () => {
    const csv = jsonArrayToCsv(JSON.stringify([{ a: 1, b: "x,y" }]));
    expect(csv).toBe('a,b\n1,"x,y"');
  });

  it("extracts PDF header, page count, metadata and literal text", () => {
    const fakePdf = "%PDF-1.7\n1 0 obj << /Title (Invoice 42) /Type /Page >> (Hello World) Tj %%EOF";
    const res = inspectPdfBytes(new TextEncoder().encode(fakePdf));
    expect(res.headerVersion).toBe("PDF 1.7");
    expect(res.estimatedPages).toBe(1);
    expect(res.metadata.Title).toBe("Invoice 42");
    expect(res.extractedText).toContain("Hello World");
  });
});
