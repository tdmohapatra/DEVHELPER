export interface DiffLine {
  kind: "same" | "add" | "del";
  leftNum?: number;
  rightNum?: number;
  text: string;
}

export interface DiffStats {
  added: number;
  removed: number;
  unchanged: number;
}

export function normalizeLine(line: string, ignoreWhitespace: boolean, ignoreCrlf: boolean): string {
  let out = ignoreCrlf ? line.replace(/\r$/, "") : line;
  if (ignoreWhitespace) out = out.trim().replace(/\s+/g, " ");
  return out;
}

/**
 * Computes line-by-line LCS diff between left and right text.
 */
export function computeLineDiff(
  leftText: string,
  rightText: string,
  opts?: { ignoreWhitespace?: boolean; ignoreCrlf?: boolean }
): { lines: DiffLine[]; stats: DiffStats } {
  const ignoreWs = opts?.ignoreWhitespace ?? false;
  const ignoreCrlf = opts?.ignoreCrlf ?? true;

  const aRaw = leftText.split("\n");
  const bRaw = rightText.split("\n");
  const a = aRaw.map((l) => normalizeLine(l, ignoreWs, ignoreCrlf));
  const b = bRaw.map((l) => normalizeLine(l, ignoreWs, ignoreCrlf));

  const m = a.length;
  const n = b.length;
  // Cap DP table safely for huge files by falling back to greedy prefix/suffix diff if > 1800x1800
  if (m * n > 3_000_000) {
    const out: DiffLine[] = [];
    const maxLen = Math.max(m, n);
    let added = 0;
    let removed = 0;
    let unchanged = 0;
    for (let i = 0; i < maxLen; i++) {
      if (i < m && i < n && a[i] === b[i]) {
        out.push({ kind: "same", leftNum: i + 1, rightNum: i + 1, text: aRaw[i].replace(/\r$/, "") });
        unchanged++;
      } else {
        if (i < m) {
          out.push({ kind: "del", leftNum: i + 1, text: aRaw[i].replace(/\r$/, "") });
          removed++;
        }
        if (i < n) {
          out.push({ kind: "add", rightNum: i + 1, text: bRaw[i].replace(/\r$/, "") });
          added++;
        }
      }
    }
    return { lines: out, stats: { added, removed, unchanged } };
  }

  const dp: Uint32Array[] = Array.from({ length: m + 1 }, () => new Uint32Array(n + 1));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  let added = 0;
  let removed = 0;
  let unchanged = 0;

  while (i < m && j < n) {
    if (a[i] === b[j]) {
      out.push({ kind: "same", leftNum: i + 1, rightNum: j + 1, text: bRaw[j].replace(/\r$/, "") });
      unchanged++;
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      out.push({ kind: "del", leftNum: i + 1, text: aRaw[i].replace(/\r$/, "") });
      removed++;
      i++;
    } else {
      out.push({ kind: "add", rightNum: j + 1, text: bRaw[j].replace(/\r$/, "") });
      added++;
      j++;
    }
  }
  while (i < m) {
    out.push({ kind: "del", leftNum: i + 1, text: aRaw[i].replace(/\r$/, "") });
    removed++;
    i++;
  }
  while (j < n) {
    out.push({ kind: "add", rightNum: j + 1, text: bRaw[j].replace(/\r$/, "") });
    added++;
    j++;
  }

  return { lines: out, stats: { added, removed, unchanged } };
}

export function generateUnifiedPatch(
  leftName: string,
  rightName: string,
  leftText: string,
  rightText: string
): string {
  const { lines } = computeLineDiff(leftText, rightText);
  const body = lines.map((l) => (l.kind === "same" ? ` ${l.text}` : l.kind === "add" ? `+${l.text}` : `-${l.text}`));
  return [
    `--- a/${leftName}`,
    `+++ b/${rightName}`,
    `@@ -1,${leftText.split("\n").length} +1,${rightText.split("\n").length} @@`,
    ...body,
  ].join("\n");
}

export function applyUnifiedPatch(original: string, patchText: string): string {
  const patchLines = patchText.split("\n").filter((l) => !l.startsWith("---") && !l.startsWith("+++") && !l.startsWith("@@"));
  if (patchLines.length === 0) return original;
  const out: string[] = [];
  for (const line of patchLines) {
    if (line.startsWith("+")) out.push(line.slice(1));
    else if (line.startsWith("-")) continue;
    else if (line.startsWith(" ")) out.push(line.slice(1));
  }
  return out.join("\n");
}

/**
 * Simple line-level three-way merge flagging conflicts with <<<<<<< / ======= / >>>>>>> markers.
 */
export function threeWayMerge(baseText: string, oursText: string, theirsText: string): { merged: string; conflicts: number } {
  const base = baseText.split("\n");
  const ours = oursText.split("\n");
  const theirs = theirsText.split("\n");
  const max = Math.max(base.length, ours.length, theirs.length);
  const out: string[] = [];
  let conflicts = 0;

  for (let i = 0; i < max; i++) {
    const b = base[i] ?? "";
    const o = ours[i] ?? "";
    const t = theirs[i] ?? "";
    if (o === t) {
      out.push(o);
    } else if (o === b) {
      out.push(t);
    } else if (t === b) {
      out.push(o);
    } else {
      conflicts += 1;
      out.push("<<<<<<< OURS");
      out.push(o);
      out.push("=======");
      out.push(t);
      out.push(">>>>>>> THEIRS");
    }
  }
  return { merged: out.join("\n"), conflicts };
}

export function detectThreeWayMerge(base: string, local: string, remote: string): {
  hasConflict: boolean;
  conflicts: number[];
  merged: string;
} {
  const res = threeWayMerge(base, local, remote);
  return {
    hasConflict: res.conflicts > 0,
    conflicts: res.conflicts > 0 ? [res.conflicts] : [],
    merged: res.merged,
  };
}

