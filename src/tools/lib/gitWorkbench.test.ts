import { describe, expect, it } from "vitest";
import {
  buildCommitGraph,
  classifyDiffLine,
  parseGitBranches,
  parseGitLog,
  parseGitRemotes,
  parseGitStashes,
  parseGitStatus,
} from "./gitWorkbench";

describe("gitWorkbench parsers", () => {
  it("parses porcelain status with branch, ahead/behind, staged, unstaged, and untracked files", () => {
    const raw = [
      "## main...origin/main [ahead 2, behind 1]",
      "M  src/App.tsx",
      "MM src/tools/impl/GitWorkbench.tsx",
      "?? src/tools/lib/newFile.ts",
      "UU src/conflict.ts",
    ].join("\n");

    const parsed = parseGitStatus(raw);
    expect(parsed.branch).toBe("main");
    expect(parsed.upstream).toBe("origin/main");
    expect(parsed.ahead).toBe(2);
    expect(parsed.behind).toBe(1);
    expect(parsed.staged.map((f) => f.path)).toEqual(["src/App.tsx", "src/tools/impl/GitWorkbench.tsx"]);
    expect(parsed.unstaged.map((f) => f.path)).toEqual([
      "src/tools/impl/GitWorkbench.tsx",
      "src/tools/lib/newFile.ts",
      "src/conflict.ts",
    ]);
    expect(parsed.unstaged[2].conflicted).toBe(true);
  });

  it("parses branches, log entries, stashes, remotes, and diff lines", () => {
    const br = parseGitBranches("* main\n  feature/ai\n  remotes/origin/HEAD -> origin/main\n  remotes/origin/main");
    expect(br.current).toBe("main");
    expect(br.local).toEqual(["main", "feature/ai"]);
    expect(br.remote).toEqual(["origin/main"]);

    const commits = parseGitLog("abc123456\x1fabc1234\x1fp1 p2\x1fAda\x1f2 hours ago\x1fHEAD -> main\x1ffeat: add workbench");
    expect(commits[0].shortHash).toBe("abc1234");
    expect(commits[0].parents).toEqual(["p1", "p2"]);
    expect(commits[0].subject).toBe("feat: add workbench");

    const graph = buildCommitGraph([
      { hash: "c3", shortHash: "c3", parents: ["c1", "c2"], author: "Ada", relDate: "1m", refs: "HEAD -> main", subject: "Merge branch" },
      { hash: "c2", shortHash: "c2", parents: ["c1"], author: "Ada", relDate: "2m", refs: "feature", subject: "Feature work" },
      { hash: "c1", shortHash: "c1", parents: [], author: "Ada", relDate: "3m", refs: "", subject: "Init" },
    ]);
    expect(graph).toHaveLength(3);
    expect(graph[0].edges.some((e) => e.isMerge)).toBe(true);

    const stashes = parseGitStashes("stash@{0}: WIP on main: test");
    expect(stashes[0]).toEqual({ ref: "stash@{0}", message: "WIP on main: test" });

    const remotes = parseGitRemotes("origin\thttps://github.com/org/repo.git (fetch)\norigin\thttps://github.com/org/repo.git (push)");
    expect(remotes).toHaveLength(2);

    expect(classifyDiffLine("+added")).toBe("add");
    expect(classifyDiffLine("-removed")).toBe("del");
    expect(classifyDiffLine("@@ -1,3 +1,4 @@")).toBe("hunk");
    expect(classifyDiffLine("diff --git a/x b/x")).toBe("meta");
  });
});
