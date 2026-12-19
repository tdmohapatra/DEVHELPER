import { describe, expect, it } from "vitest";
import { computeCorrelationMatrix, cosineSimilarity, parseNotebook, profileDataset, rankTextSimilarity, runPromptEval } from "./dataScience";

describe("dataScience", () => {
  it("profiles CSV numeric, string, and null values accurately", () => {
    const csv = "name,age,active\nAlice,30,true\nBob,40,false\nCharlie,,true";
    const prof = profileDataset(csv);
    expect(prof.rowCount).toBe(3);
    expect(prof.columnCount).toBe(3);
    const age = prof.columns.find((c) => c.name === "age")!;
    expect(age.inferredType).toBe("number");
    expect(age.nullCount).toBe(1);
    expect(age.min).toBe(30);
    expect(age.max).toBe(40);
    expect(age.mean).toBe(35);
  });

  it("parses .ipynb notebook cells and outputs", () => {
    const nb = JSON.stringify({
      metadata: { kernelspec: { display_name: "Python 3" } },
      cells: [
        { cell_type: "markdown", source: ["# Title"] },
        { cell_type: "code", execution_count: 1, source: ["print(42)"], outputs: [{ text: ["42\n"] }] },
      ],
    });
    const parsed = parseNotebook(nb);
    expect(parsed.error).toBeUndefined();
    expect(parsed.kernelName).toBe("Python 3");
    expect(parsed.cells).toHaveLength(2);
    expect(parsed.cells[1].outputs[0]).toBe("42\n");
  });

  it("computes Pearson correlation matrix for numeric columns", () => {
    const csv = "x,y,z\n1,2,10\n2,4,20\n3,6,30";
    const corr = computeCorrelationMatrix(csv);
    expect(corr.columns).toEqual(["x", "y", "z"]);
    expect(corr.matrix[0][1]).toBe(1);

    expect(cosineSimilarity([1, 0], [1, 0])).toBe(1);
    const ranked = rankTextSimilarity("sql window function", ["python pandas dataframe", "sql window rank query"]);
    expect(ranked[0].index).toBe(1);

    const evalRes = runPromptEval("Answer: {{input}}", "input,expected\nhello,hello");
    expect(evalRes[0].passed).toBe(true);
  });
});
