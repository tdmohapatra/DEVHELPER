import { describe, it, expect } from "vitest";
import { computeLineDiff, generateUnifiedPatch, applyUnifiedPatch, detectThreeWayMerge } from "./codeDiff";

describe("codeDiff", () => {
  it("computes additions, deletions, and unchanged lines correctly", () => {
    const original = "function test() {\n  return 1;\n}";
    const modified = "function test() {\n  return 2;\n  console.log('done');\n}";

    const diff = computeLineDiff(original, modified);
    expect(diff.lines.length).toBeGreaterThan(0);
    expect(diff.lines.some((l) => l.kind === "add")).toBe(true);
    expect(diff.lines.some((l) => l.kind === "del")).toBe(true);
    expect(diff.lines.some((l) => l.kind === "same")).toBe(true);
    expect(diff.stats.added).toBeGreaterThan(0);
    expect(diff.stats.removed).toBeGreaterThan(0);
  });

  it("generates a unified diff patch string", () => {
    const a = "line1\nline2\nline3";
    const b = "line1\nline2 modified\nline3";
    const patch = generateUnifiedPatch("test.txt", "test.txt", a, b);

    expect(patch).toContain("--- a/test.txt");
    expect(patch).toContain("+++ b/test.txt");
    expect(patch).toContain("-line2");
    expect(patch).toContain("+line2 modified");
  });

  it("applies a clean patch successfully", () => {
    const original = "alpha\nbeta\ngamma";
    const patch = "--- a/test.txt\n+++ b/test.txt\n@@ -1,3 +1,3 @@\n alpha\n-beta\n+beta_updated\n gamma";

    const result = applyUnifiedPatch(original, patch);
    expect(result).toContain("beta_updated");
    expect(result).not.toContain("\nbeta\n");
  });

  it("detects 3-way merge conflicts accurately", () => {
    const base = "item = 1";
    const local = "item = 2";
    const remote = "item = 3";

    const merge = detectThreeWayMerge(base, local, remote);
    expect(merge.hasConflict).toBe(true);
    expect(merge.conflicts.length).toBeGreaterThan(0);
  });

  it("resolves clean 3-way merge when only one side modified", () => {
    const base = "line1\nline2";
    const local = "line1\nline2_modified";
    const remote = "line1\nline2";

    const merge = detectThreeWayMerge(base, local, remote);
    expect(merge.hasConflict).toBe(false);
    expect(merge.merged).toContain("line2_modified");
  });
});
