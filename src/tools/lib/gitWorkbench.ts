export interface GitFileChange {
  path: string;
  x: string;
  y: string;
  code: string;
  conflicted: boolean;
}

export interface ParsedGitStatus {
  branch: string;
  upstream?: string;
  ahead: number;
  behind: number;
  staged: GitFileChange[];
  unstaged: GitFileChange[];
}

export interface GitCommit {
  hash: string;
  shortHash: string;
  parents: string[];
  author: string;
  relDate: string;
  refs: string;
  subject: string;
}

export interface GraphEdge {
  fromLane: number;
  toLane: number;
  colorIdx: number;
  isMerge: boolean;
}

export interface CommitGraphRow {
  commit: GitCommit;
  lane: number;
  colorIdx: number;
  laneCount: number;
  passThroughLanes: { lane: number; colorIdx: number }[];
  edges: GraphEdge[];
}

export interface GitStash {
  ref: string;
  message: string;
}

export interface GitRemote {
  name: string;
  url: string;
  kind: string;
}

export function parseGitStatus(raw: string): ParsedGitStatus {
  const lines = raw.split(/\r?\n/).filter((l) => l.length > 0);
  let branch = "(detached)";
  let upstream: string | undefined;
  let ahead = 0;
  let behind = 0;
  const staged: GitFileChange[] = [];
  const unstaged: GitFileChange[] = [];

  for (const line of lines) {
    if (line.startsWith("## ")) {
      const rest = line.slice(3);
      const [brPart, trackPart] = rest.split("...");
      branch = brPart.replace(/^No commits yet on /, "").trim() || "(detached)";
      if (trackPart) {
        const up = trackPart.split(" [")[0].trim();
        if (up) upstream = up;
        const aMatch = trackPart.match(/ahead (\d+)/);
        const bMatch = trackPart.match(/behind (\d+)/);
        if (aMatch) ahead = Number(aMatch[1]);
        if (bMatch) behind = Number(bMatch[1]);
      }
      continue;
    }

    if (line.length < 4) continue;
    const x = line[0];
    const y = line[1];
    let path = line.slice(3).trim();
    if (path.includes(" -> ")) {
      path = path.split(" -> ").pop()!.trim();
    }
    if ((path.startsWith('"') && path.endsWith('"')) || (path.startsWith("'") && path.endsWith("'"))) {
      path = path.slice(1, -1);
    }

    const conflicted = x === "U" || y === "U" || (x === "A" && y === "A") || (x === "D" && y === "D");

    if (!conflicted && x !== " " && x !== "?") {
      staged.push({ path, x, y, code: x, conflicted });
    }
    if (conflicted || y !== " " || x === "?") {
      unstaged.push({ path, x, y, code: x === "?" ? "??" : y, conflicted });
    }
  }

  return { branch, upstream, ahead, behind, staged, unstaged };
}

export function parseGitBranches(raw: string): { current: string; local: string[]; remote: string[] } {
  let current = "";
  const local: string[] = [];
  const remote: string[] = [];

  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const isCur = line.startsWith("* ");
    const name = line.replace(/^\*\s+/, "").trim();
    if (name.includes("->")) continue;
    if (name.startsWith("remotes/")) {
      remote.push(name.replace(/^remotes\//, ""));
    } else {
      local.push(name);
      if (isCur) current = name;
    }
  }
  return { current, local, remote };
}

export function parseGitLog(raw: string): GitCommit[] {
  const out: GitCommit[] = [];
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const parts = line.split("\x1f");
    if (parts.length < 7) continue;
    out.push({
      hash: parts[0],
      shortHash: parts[1],
      parents: parts[2].trim() ? parts[2].trim().split(/\s+/) : [],
      author: parts[3],
      relDate: parts[4],
      refs: parts[5],
      subject: parts.slice(6).join(" "),
    });
  }
  return out;
}

/**
 * Assign deterministic visual lanes and parent edges for a topologically ordered git log.
 */
export function buildCommitGraph(commits: GitCommit[]): CommitGraphRow[] {
  // Each slot holds the commit hash expected next on that lane (or null if free)
  const lanes: (string | null)[] = [];
  const laneColors: number[] = [];
  let nextColor = 0;

  const allocLane = (hash: string, preferredColor?: number): number => {
    const emptyIdx = lanes.indexOf(null);
    const color = preferredColor ?? nextColor++;
    if (emptyIdx >= 0) {
      lanes[emptyIdx] = hash;
      laneColors[emptyIdx] = color;
      return emptyIdx;
    }
    lanes.push(hash);
    laneColors.push(color);
    return lanes.length - 1;
  };

  return commits.map((commit) => {
    let lane = lanes.indexOf(commit.hash);
    if (lane < 0) {
      lane = allocLane(commit.hash);
    }
    const colorIdx = laneColors[lane] ?? 0;

    // Clear duplicate expectations pointing to this commit (branch convergence)
    for (let i = 0; i < lanes.length; i++) {
      if (i !== lane && lanes[i] === commit.hash) {
        lanes[i] = null;
      }
    }

    const passThroughLanes: { lane: number; colorIdx: number }[] = [];
    for (let i = 0; i < lanes.length; i++) {
      if (i !== lane && lanes[i] !== null) {
        passThroughLanes.push({ lane: i, colorIdx: laneColors[i] ?? i });
      }
    }

    const edges: GraphEdge[] = [];
    if (commit.parents.length === 0) {
      lanes[lane] = null;
    } else {
      const [firstParent, ...otherParents] = commit.parents;
      const existingFirst = lanes.indexOf(firstParent);
      if (existingFirst >= 0 && existingFirst !== lane) {
        edges.push({ fromLane: lane, toLane: existingFirst, colorIdx, isMerge: false });
        lanes[lane] = null;
      } else {
        lanes[lane] = firstParent;
        edges.push({ fromLane: lane, toLane: lane, colorIdx, isMerge: false });
      }

      for (const p of otherParents) {
        const existing = lanes.indexOf(p);
        if (existing >= 0) {
          edges.push({ fromLane: lane, toLane: existing, colorIdx: laneColors[existing] ?? colorIdx, isMerge: true });
        } else {
          const pLane = allocLane(p);
          edges.push({ fromLane: lane, toLane: pLane, colorIdx: laneColors[pLane] ?? pLane, isMerge: true });
        }
      }
    }

    // Trim trailing null lanes
    while (lanes.length > 0 && lanes[lanes.length - 1] === null) {
      lanes.pop();
      laneColors.pop();
    }

    const maxEdgeLane = edges.reduce((m, e) => Math.max(m, e.fromLane, e.toLane), lane);
    const laneCount = Math.max(lanes.length, maxEdgeLane + 1, 1);

    return {
      commit,
      lane,
      colorIdx,
      laneCount,
      passThroughLanes,
      edges,
    };
  });
}

export function parseGitStashes(raw: string): GitStash[] {
  return raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const idx = line.indexOf(":");
      if (idx < 0) return { ref: line, message: "" };
      return { ref: line.slice(0, idx).trim(), message: line.slice(idx + 1).trim() };
    });
}

export function parseGitRemotes(raw: string): GitRemote[] {
  const seen = new Set<string>();
  const out: GitRemote[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const m = line.trim().match(/^(\S+)\s+(\S+)\s+\((\w+)\)$/);
    if (!m) continue;
    const key = `${m[1]}:${m[3]}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ name: m[1], url: m[2], kind: m[3] });
  }
  return out;
}

export type DiffLineKind = "add" | "del" | "hunk" | "meta" | "ctx";

export function classifyDiffLine(line: string): DiffLineKind {
  if (line.startsWith("+++") || line.startsWith("---") || line.startsWith("diff --git") || line.startsWith("index ")) {
    return "meta";
  }
  if (line.startsWith("@@")) return "hunk";
  if (line.startsWith("+")) return "add";
  if (line.startsWith("-")) return "del";
  return "ctx";
}

export interface GitReflogEntry {
  hash: string;
  selector: string;
  action: string;
  subject: string;
  relDate: string;
}

export function parseGitReflog(raw: string): GitReflogEntry[] {
  const out: GitReflogEntry[] = [];
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const parts = line.split("\x1f");
    if (parts.length >= 4) {
      const [hash, selector, subject, relDate] = parts;
      const actionMatch = subject.match(/^([^:]+):/);
      out.push({
        hash: hash.trim(),
        selector: selector.trim(),
        action: actionMatch ? actionMatch[1].trim() : "reflog",
        subject: subject.trim(),
        relDate: relDate.trim(),
      });
    }
  }
  return out;
}

export interface GitWorktree {
  path: string;
  head: string;
  branch?: string;
  bare?: boolean;
  detached?: boolean;
}

export function parseGitWorktrees(raw: string): GitWorktree[] {
  const out: GitWorktree[] = [];
  let cur: Partial<GitWorktree> = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (cur.path) out.push({ path: cur.path, head: cur.head ?? "", branch: cur.branch, bare: cur.bare, detached: cur.detached });
      cur = {};
      continue;
    }
    if (trimmed.startsWith("worktree ")) cur.path = trimmed.slice(9).trim();
    else if (trimmed.startsWith("HEAD ")) cur.head = trimmed.slice(5).trim();
    else if (trimmed.startsWith("branch ")) cur.branch = trimmed.slice(7).trim().replace(/^refs\/heads\//, "");
    else if (trimmed === "bare") cur.bare = true;
    else if (trimmed === "detached") cur.detached = true;
  }
  if (cur.path) out.push({ path: cur.path, head: cur.head ?? "", branch: cur.branch, bare: cur.bare, detached: cur.detached });
  return out;
}

export interface GitBlameLine {
  lineNumber: number;
  commit: string;
  author: string;
  summary: string;
  code: string;
}

export function parseGitBlame(raw: string): GitBlameLine[] {
  const out: GitBlameLine[] = [];
  const meta = new Map<string, { author: string; summary: string }>();
  let curCommit = "";
  let curLine = 0;

  for (const line of raw.split(/\r?\n/)) {
    const hdr = line.match(/^([0-9a-f]{7,40})\s+\d+\s+(\d+)/);
    if (hdr) {
      curCommit = hdr[1].slice(0, 8);
      curLine = Number(hdr[2]);
      if (!meta.has(curCommit)) meta.set(curCommit, { author: "Unknown", summary: "" });
      continue;
    }
    if (line.startsWith("author ") && curCommit) {
      const m = meta.get(curCommit)!;
      m.author = line.slice(7).trim();
    } else if (line.startsWith("summary ") && curCommit) {
      const m = meta.get(curCommit)!;
      m.summary = line.slice(8).trim();
    } else if (line.startsWith("\t") && curCommit) {
      const m = meta.get(curCommit)!;
      out.push({
        lineNumber: curLine,
        commit: curCommit,
        author: m.author,
        summary: m.summary,
        code: line.slice(1),
      });
    }
  }
  return out;
}

export interface ConflictBlock {
  index: number;
  oursLabel: string;
  theirsLabel: string;
  ours: string;
  theirs: string;
  rawBlock: string;
}

export function parseConflictBlocks(raw: string): ConflictBlock[] {
  const regex = /<<<<<<<([^\r\n]*)\r?\n([\s\S]*?)=======\r?\n([\s\S]*?)>>>>>>>([^\r\n]*)/g;
  const blocks: ConflictBlock[] = [];
  let match: RegExpExecArray | null;
  let idx = 0;
  while ((match = regex.exec(raw)) !== null) {
    blocks.push({
      index: idx++,
      oursLabel: match[1].trim() || "Current",
      theirsLabel: match[4].trim() || "Incoming",
      ours: match[2].replace(/\r?\n$/, ""),
      theirs: match[3].replace(/\r?\n$/, ""),
      rawBlock: match[0],
    });
  }
  return blocks;
}

export function resolveConflictBlock(raw: string, blockIndex: number, choice: "ours" | "theirs" | "both"): string {
  const blocks = parseConflictBlocks(raw);
  const target = blocks[blockIndex];
  if (!target) return raw;
  const replacement =
    choice === "ours"
      ? target.ours
      : choice === "theirs"
        ? target.theirs
        : [target.ours, target.theirs].filter(Boolean).join("\n");
  return raw.replace(target.rawBlock, replacement);
}

export interface DiffHunk {
  index: number;
  header: string;
  lines: string[];
  patchText: string;
}

export function splitDiffHunks(diff: string): DiffHunk[] {
  const lines = diff.split(/\r?\n/);
  const fileHeader: string[] = [];
  const hunks: DiffHunk[] = [];
  let currentLines: string[] | null = null;
  let currentHeader = "";

  for (const line of lines) {
    if (line.startsWith("@@")) {
      if (currentLines) {
        hunks.push({
          index: hunks.length,
          header: currentHeader,
          lines: currentLines,
          patchText: [...fileHeader, ...currentLines].join("\n") + "\n",
        });
      }
      currentHeader = line;
      currentLines = [line];
    } else if (currentLines) {
      currentLines.push(line);
    } else {
      fileHeader.push(line);
    }
  }
  if (currentLines) {
    hunks.push({
      index: hunks.length,
      header: currentHeader,
      lines: currentLines,
      patchText: [...fileHeader, ...currentLines].join("\n") + "\n",
    });
  }
  return hunks;
}

export interface SecretFinding {
  rule: string;
  line: string;
}

const SECRET_PATTERNS: { rule: string; re: RegExp }[] = [
  { rule: "AWS Access Key", re: /\bAKIA[0-9A-Z]{16}\b/ },
  { rule: "GitHub Token", re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{20,}\b/ },
  { rule: "Private Key", re: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { rule: "Stripe Secret Key", re: /\bsk_live_[0-9a-zA-Z]{16,}\b/ },
  { rule: "Hardcoded Secret Assignment", re: /\b(?:api_key|secret_key|password|auth_token)\s*[:=]\s*["'][^"']{8,}["']/i },
];

export function scanDiffForSecrets(diff: string): SecretFinding[] {
  const findings: SecretFinding[] = [];
  for (const rawLine of diff.split(/\r?\n/)) {
    if (!rawLine.startsWith("+") || rawLine.startsWith("+++")) continue;
    const content = rawLine.slice(1);
    for (const p of SECRET_PATTERNS) {
      if (p.re.test(content)) {
        findings.push({ rule: p.rule, line: content.trim().slice(0, 120) });
      }
    }
  }
  return findings;
}
