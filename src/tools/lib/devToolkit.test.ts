import { describe, expect, it } from "vitest";
import {
  formatCsharp,
  formatPython,
  generateReactApiService,
  generateReactComponent,
  jsonToPythonPydantic,
  jsonToTypeScript,
  PRODUCTION_SNIPPETS,
  TESTING_SNIPPETS,
} from "./devToolkit";

describe("devToolkit code generators and formatters", () => {
  it("converts JSON payloads to nested TypeScript interfaces and Python Pydantic models", () => {
    const sample = JSON.stringify({
      id: 1,
      title: "Upgrade",
      published: true,
      author: { name: "Grace", verified: false },
      tags: ["ts", "python"],
    });

    const ts = jsonToTypeScript(sample, "ArticleDto");
    expect(ts).toContain("export interface ArticleDto");
    expect(ts).toContain("export interface Author");
    expect(ts).toContain("tags: string[];");

    const py = jsonToPythonPydantic(sample, "ArticleModel");
    expect(py).toContain("from pydantic import BaseModel");
    expect(py).toContain("class ArticleModel(BaseModel):");
    expect(py).toContain("tags: list[str]");
  });

  it("formats C# and Python snippets cleanly", () => {
    const formattedCs = formatCsharp("public class Foo {\npublic int Id {get;set;}\n}");
    expect(formattedCs).toContain("  public int Id");

    const formattedPy = formatPython("def hi():\n\treturn 'ok'   \n");
    expect(formattedPy).toBe("def hi():\n    return 'ok'");
  });

  it("generates React components and typed API services", () => {
    const comp = generateReactComponent("user-profile", true);
    expect(comp).toContain("export interface UserProfileProps");
    expect(comp).toContain("export function UserProfile(");

    const svc = generateReactApiService("invoices");
    expect(svc).toContain("export interface InvoicesDto");
    expect(svc).toContain("export async function listInvoices");
    expect(svc).toContain("export async function createInvoices");

    expect(TESTING_SNIPPETS.length).toBeGreaterThanOrEqual(4);
    expect(PRODUCTION_SNIPPETS.length).toBeGreaterThanOrEqual(4);
  });
});
