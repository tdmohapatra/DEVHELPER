import { useCallback, useEffect, useMemo, useState } from "react";
import {
  GitBranch,
  GitCompare,
  GitCommit,
  RefreshCw,
  Sparkles,
  FolderOpen,
  Plus,
  Minus,
  Undo2,
  Trash2,
  ArrowDownToLine,
  ArrowUpFromLine,
  DownloadCloud,
  Layers,
  Tag,
  TerminalSquare,
  Check,
  History,
  FileDiff,
  Wand2,
  RotateCcw,
  GitMerge,
  AlertTriangle,
} from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { NativeNotice } from "@/components/NativeNotice";
import { CopyButton } from "@/components/CopyButton";
import { AddToDebug } from "@/components/AddToDebug";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { invokeNative, isTauri } from "@/lib/platform";
import { aiChat } from "@/lib/ai";
import { useAiStore } from "@/stores/useAiStore";
import { useAppStore } from "@/stores/useAppStore";
import { usePlatformStore } from "@/stores/usePlatformStore";
import {
  buildCommitGraph,
  classifyDiffLine,
  parseGitBranches,
  parseGitLog,
  parseGitRemotes,
  parseGitStashes,
  parseGitStatus,
  parseGitReflog,
  parseGitWorktrees,
  parseGitBlame,
  parseConflictBlocks,
  resolveConflictBlock,
  scanDiffForSecrets,
  splitDiffHunks,
  type CommitGraphRow,
  type GitCommit as GitCommitRow,
  type GitFileChange,
  type GitRemote,
  type GitStash,
  type GitReflogEntry,
  type GitWorktree,
  type GitBlameLine,
  type ParsedGitStatus,
} from "@/tools/lib/gitWorkbench";

type LeftTab = "changes" | "branches" | "stashes" | "tags";
type RightTab = "diff" | "history" | "blame" | "reflog" | "conflicts" | "console" | "ci";

interface CiRun {
  id: number;
  name: string;
  status: string;
  conclusion: string | null;
  head_branch: string;
  html_url: string;
  created_at: string;
}

interface GitHubPr {
  number: number;
  title: string;
  user?: { login: string };
  html_url: string;
  head?: { ref: string };
  draft?: boolean;
}

interface ConsoleEntry {
  id: string;
  cmd: string;
  ok: boolean;
  output: string;
  at: number;
}

const DIFF_LINE_STYLE = {
  add: "bg-emerald-500/12 text-emerald-300",
  del: "bg-rose-500/12 text-rose-300",
  hunk: "bg-sky-500/10 text-sky-300 font-semibold",
  meta: "text-muted-foreground font-semibold",
  ctx: "text-foreground/85",
} as const;

export function GitWorkbench() {
  const openTool = useAppStore((s) => s.openTool);
  const aiConfigured = useAiStore((s) => s.isConfigured());
  const { dispatchHandoff, setContextualAiOpen, setAiDrawerPromptDraft, setToolSnapshot, activeProfile } =
    usePlatformStore();

  const [repoPath, setRepoPath] = useState(
    () => activeProfile?.path || "D:\\WORK ZONE\\MY PROJ\\DEV HELPER TOOL\\DEVHELPER",
  );
  const [leftTab, setLeftTab] = useState<LeftTab>("changes");
  const [rightTab, setRightTab] = useState<RightTab>("diff");
  const [busy, setBusy] = useState(false);
  const [aiDrafting, setAiDrafting] = useState(false);

  const [status, setStatus] = useState<ParsedGitStatus>({
    branch: "—",
    ahead: 0,
    behind: 0,
    staged: [],
    unstaged: [],
  });
  const [branches, setBranches] = useState<{ current: string; local: string[]; remote: string[] }>({
    current: "",
    local: [],
    remote: [],
  });
  const [commits, setCommits] = useState<GitCommitRow[]>([]);
  const [stashes, setStashes] = useState<GitStash[]>([]);
  const [remotes, setRemotes] = useState<GitRemote[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [reflog, setReflog] = useState<GitReflogEntry[]>([]);
  const [worktrees, setWorktrees] = useState<GitWorktree[]>([]);
  const [blameLines, setBlameLines] = useState<GitBlameLine[]>([]);
  const [blameFile, setBlameFile] = useState<string | null>(null);
  const [conflictFile, setConflictFile] = useState<string | null>(null);
  const [conflictContent, setConflictContent] = useState("");
  const [hunkView, setHunkView] = useState(false);

  const [diffTitle, setDiffTitle] = useState("Working Tree Diff");
  const [diffText, setDiffText] = useState("");
  const [inspectedFilePath, setInspectedFilePath] = useState<string | null>(null);
  const [selectedCommit, setSelectedCommit] = useState<GitCommitRow | null>(null);
  const [commitShowText, setCommitShowText] = useState("");

  const [commitSummary, setCommitSummary] = useState("");
  const [commitBody, setCommitBody] = useState("");
  const [amend, setAmend] = useState(false);
  const [commitFilter, setCommitFilter] = useState("");
  const [logAllBranches, setLogAllBranches] = useState(true);
  const [newBranchName, setNewBranchName] = useState("");
  const [stashMessage, setStashMessage] = useState("");
  const [newTagName, setNewTagName] = useState("");
  const [consoleCmd, setConsoleCmd] = useState("status -sb");
  const [consoleEntries, setConsoleEntries] = useState<ConsoleEntry[]>([]);
  const [ghSlug, setGhSlug] = useState("");
  const [ghToken, setGhToken] = useState("");
  const [ciRuns, setCiRuns] = useState<CiRun[]>([]);
  const [ghPrs, setGhPrs] = useState<GitHubPr[]>([]);
  const [ciLoading, setCiLoading] = useState(false);

  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    desc: string;
    confirmLabel: string;
    destructive?: boolean;
    run: () => Promise<void>;
  } | null>(null);

  const pushConsole = (args: string[], ok: boolean, output: string) => {
    setConsoleEntries((prev) => [
      {
        id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()),
        cmd: `git ${args.join(" ")}`,
        ok,
        output: output.trim() || "(ok)",
        at: Date.now(),
      },
      ...prev.slice(0, 49),
    ]);
  };

  const runGit = useCallback(
    async (args: string[], confirmed = false): Promise<string> => {
      if (!isTauri()) throw new Error("Git Workbench native CLI requires DevHelper Desktop (Tauri).");
      try {
        const out = await invokeNative<string>("git_exec", { repoPath, args, confirmed });
        pushConsole(args, true, out);
        return out;
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        pushConsole(args, false, msg);
        throw e;
      }
    },
    [repoPath],
  );

  const loadFileDiff = async (filePath: string, staged: boolean) => {
    try {
      const args = staged ? ["diff", "--cached", "--", filePath] : ["diff", "--", filePath];
      let out = await runGit(args);
      if (!out.trim() && !staged) {
        // Untracked file preview via read_text_file
        out = await invokeNative<string>("read_text_file", { path: `${repoPath}\\${filePath}`, maxBytes: 120_000 })
          .then((txt) => txt.split(/\r?\n/).map((l) => `+${l}`).join("\n"))
          .catch(() => "(Untracked or binary file)");
      }
      setInspectedFilePath(filePath);
      setDiffTitle(`${staged ? "[Staged] " : ""}${filePath}`);
      setDiffText(out || "(No diff content)");
      setRightTab("diff");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const refreshRepo = useCallback(async () => {
    if (!isTauri()) return;
    setBusy(true);
    try {
      const logArgs = [
        "log",
        ...(logAllBranches ? ["--all", "--topo-order"] : []),
        "-n",
        "60",
        "--format=%H%x1f%h%x1f%P%x1f%an%x1f%ar%x1f%D%x1f%s",
        ...(commitFilter.trim() ? [`--grep=${commitFilter.trim()}`] : []),
      ];
      const [stRaw, brRaw, lgRaw, stashRaw, remRaw, tagRaw, dfRaw, reflogRaw, wtRaw] = await Promise.all([
        runGit(["status", "--porcelain=v1", "-b", "-uall"]),
        runGit(["branch", "-a"]),
        runGit(logArgs).catch(() => ""),
        runGit(["stash", "list"]).catch(() => ""),
        runGit(["remote", "-v"]).catch(() => ""),
        runGit(["tag", "-l", "--sort=-creatordate"]).catch(() => ""),
        runGit(["diff"]).catch(() => ""),
        runGit(["reflog", "-n", "40", "--format=%h%x1f%gd%x1f%gs%x1f%cr"]).catch(() => ""),
        runGit(["worktree", "list", "--porcelain"]).catch(() => ""),
      ]);

      const parsedStatus = parseGitStatus(stRaw);
      const parsedBranches = parseGitBranches(brRaw);
      setStatus(parsedStatus);
      setBranches(parsedBranches);
      setCommits(parseGitLog(lgRaw));
      setStashes(parseGitStashes(stashRaw));
      setRemotes(parseGitRemotes(remRaw));
      setTags(tagRaw.split(/\r?\n/).map((t) => t.trim()).filter(Boolean).slice(0, 60));
      setReflog(parseGitReflog(reflogRaw));
      setWorktrees(parseGitWorktrees(wtRaw));
      const parsedRemotes = parseGitRemotes(remRaw);
      const ghMatch = (parsedRemotes[0]?.url ?? "").match(/github\.com[:/]([\w.-]+\/[\w.-]+?)(?:\.git)?$/i);
      if (ghMatch && !ghSlug) setGhSlug(ghMatch[1]);
      setInspectedFilePath(null);
      setDiffTitle("Unstaged Working Tree Diff");
      setDiffText(dfRaw);

      setToolSnapshot("git-workbench", {
        summary: `Git ${parsedStatus.branch} (${parsedStatus.staged.length} staged, ${parsedStatus.unstaged.length} unstaged) @ ${repoPath}`,
        payload: `${stRaw}\n\n${dfRaw.slice(0, 2800)}`,
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }, [commitFilter, logAllBranches, repoPath, runGit, setToolSnapshot]);

  useEffect(() => {
    void refreshRepo();
  }, [refreshRepo]);

  const browseRepo = async () => {
    if (!isTauri()) return;
    try {
      const picked = await invokeNative<string | null>("pick_folder", { title: "Select Git Repository Folder" });
      if (picked) setRepoPath(picked);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const execAndRefresh = async (args: string[], successMsg: string, confirmed = false) => {
    setBusy(true);
    try {
      await runGit(args, confirmed);
      toast.success(successMsg);
      await refreshRepo();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const createCommit = async () => {
    if (!commitSummary.trim() && !amend) return toast.error("Enter a commit summary");
    const args = ["commit"];
    if (amend) args.push("--amend");
    if (commitSummary.trim()) {
      args.push("-m", commitSummary.trim());
      if (commitBody.trim()) args.push("-m", commitBody.trim());
    } else {
      args.push("--no-edit");
    }

    const executeCommit = async () => {
      await execAndRefresh(args, amend ? "Amended commit" : "Committed staged changes");
      setCommitSummary("");
      setCommitBody("");
      setAmend(false);
    };

    try {
      const stagedDiff = await runGit(["diff", "--cached"]);
      const findings = scanDiffForSecrets(stagedDiff);
      if (findings.length > 0) {
        setConfirmAction({
          title: `Potential Secret Detected (${findings.length})`,
          desc: `Found ${findings.map((f) => f.rule).join(", ")} in staged changes. Are you sure you want to commit?`,
          confirmLabel: "Commit Anyway",
          destructive: true,
          run: executeCommit,
        });
        return;
      }
    } catch {
      // proceed if diff check fails
    }

    await executeCommit();
  };

  const aiDraftCommitMessage = async () => {
    if (!aiConfigured) {
      toast.error("Configure an AI provider in Settings or AI Assistant first.");
      return;
    }
    setAiDrafting(true);
    try {
      let stagedDiff = await runGit(["diff", "--cached"]);
      if (!stagedDiff.trim()) {
        stagedDiff = await runGit(["diff"]);
      }
      if (!stagedDiff.trim()) {
        toast.error("No staged or unstaged diff available to summarize.");
        return;
      }
      const reply = await aiChat([
        {
          role: "system",
          content:
            "Generate a Conventional Commit message (first line <= 72 chars like `feat(scope): summary`, optional blank line + short bullet body). Return ONLY the commit message text without markdown fences.",
        },
        { role: "user", content: stagedDiff.slice(0, 12000) },
      ]);
      const lines = reply.trim().replace(/^```[\w]*\n?|```$/g, "").trim().split(/\r?\n/);
      setCommitSummary(lines[0] ?? "");
      setCommitBody(lines.slice(1).join("\n").trim());
      toast.success("AI drafted commit message");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setAiDrafting(false);
    }
  };

  const aiReviewDiff = () => {
    setAiDrawerPromptDraft(
      "Review the current Git status and diff, highlight bugs, security risks, missing edge cases, and suggest improvements.",
    );
    setContextualAiOpen(true);
  };

  const aiExplainCommit = (c: GitCommitRow) => {
    setAiDrawerPromptDraft(
      `Explain commit ${c.shortHash} ("${c.subject}") by ${c.author}, its impact, and any potential risks:\n\n${commitShowText.slice(0, 5000)}`,
    );
    setContextualAiOpen(true);
  };

  const openDiffInViewer = async () => {
    let staged = "";
    try {
      staged = await runGit(["diff", "--cached"]);
    } catch {
      staged = "";
    }
    dispatchHandoff({
      kind: "code-diff",
      leftTitle: "Unstaged Diff",
      left: diffText || "(no unstaged changes)",
      rightTitle: "Staged Diff",
      right: staged || "(no staged changes)",
    });
    openTool("code-diff");
  };

  const inspectCommit = async (c: GitCommitRow) => {
    setSelectedCommit(c);
    try {
      const out = await runGit(["show", "--stat", "--patch", c.hash]);
      setCommitShowText(out);
      setRightTab("history");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const diffLines = useMemo(() => (diffText ? diffText.split(/\r?\n/) : []), [diffText]);
  const commitLines = useMemo(() => (commitShowText ? commitShowText.split(/\r?\n/) : []), [commitShowText]);
  const graphRows = useMemo(() => buildCommitGraph(commits), [commits]);
  const maxGraphLanes = useMemo(
    () => Math.max(1, ...graphRows.map((r) => r.laneCount)),
    [graphRows],
  );
  const primaryBranch = useMemo(
    () => (branches.local.includes("main") ? "main" : branches.local.includes("master") ? "master" : null),
    [branches.local],
  );
  const conflictedFiles = useMemo(() => {
    const paths = new Set<string>();
    for (const f of status.staged) if (f.conflicted) paths.add(f.path);
    for (const f of status.unstaged) if (f.conflicted) paths.add(f.path);
    return Array.from(paths);
  }, [status.staged, status.unstaged]);
  const hasConflicts = conflictedFiles.length > 0;

  const inspectBlame = async (filePath: string) => {
    try {
      const raw = await runGit(["blame", "--porcelain", "-L", "1,300", "--", filePath]);
      setBlameFile(filePath);
      setBlameLines(parseGitBlame(raw));
      setRightTab("blame");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const openConflictResolver = async (filePath: string) => {
    try {
      const fullPath = `${repoPath.replace(/[\\/]+$/, "")}/${filePath}`;
      const raw = await invokeNative<string>("read_file", { path: fullPath });
      setConflictFile(filePath);
      setConflictContent(raw);
      setRightTab("conflicts");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const saveResolvedConflict = async () => {
    if (!conflictFile) return;
    try {
      const fullPath = `${repoPath.replace(/[\\/]+$/, "")}/${conflictFile}`;
      await invokeNative("write_file", { path: fullPath, content: conflictContent });
      await execAndRefresh(["add", "--", conflictFile], `Resolved & staged ${conflictFile}`);
      setConflictFile(null);
      setConflictContent("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <ToolShell
      toolId="git-workbench"
      title="Git Workbench"
      description="Complete visual Git control: stage/unstage files, line-by-line diffs, commit graph, merge/rebase, stash/tags, and AI code review."
      requiresNative
      fullBleed
      actions={
        <div className="flex flex-wrap items-center gap-1.5">
          <Button size="sm" variant="outline" disabled={!isTauri() || busy} onClick={() => void execAndRefresh(["fetch", "--all", "--prune"], "Fetched all remotes")}>
            <DownloadCloud className="size-3.5" /> Fetch
          </Button>
          <Button size="sm" variant="outline" disabled={!isTauri() || busy} onClick={() => void execAndRefresh(["pull"], "Pulled latest changes")}>
            <ArrowDownToLine className="size-3.5" /> Pull
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!isTauri() || busy}
            onClick={() => void execAndRefresh(["pull", "--rebase"], "Pulled with rebase")}
            title="git pull --rebase"
          >
            <ArrowDownToLine className="size-3.5" /> Pull --rebase
          </Button>
          <Button size="sm" variant="outline" disabled={!isTauri() || busy} onClick={() => void execAndRefresh(["push"], "Pushed commits to remote")}>
            <ArrowUpFromLine className="size-3.5" /> Push
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!isTauri() || busy}
            onClick={() =>
              setConfirmAction({
                title: `Force push ${status.branch}?`,
                desc: "Runs `git push --force-with-lease`. Only use if you rebased/amended an unshared or feature branch.",
                confirmLabel: "Force Push",
                destructive: true,
                run: () => execAndRefresh(["push", "--force-with-lease"], `Force pushed ${status.branch}`, true),
              })
            }
            title="git push --force-with-lease"
          >
            Force Push
          </Button>
          {primaryBranch && status.branch !== primaryBranch && (
            <Button
              size="sm"
              variant="outline"
              disabled={!isTauri() || busy}
              onClick={() =>
                void execAndRefresh(["merge", primaryBranch], `Merged ${primaryBranch} into ${status.branch}`)
              }
              title={`Merge ${primaryBranch} into ${status.branch}`}
            >
              <GitMerge className="size-3.5 text-emerald-400" /> Merge {primaryBranch}
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={openDiffInViewer} title="Open 2-Way Code Diff Viewer">
            <GitCompare className="size-3.5" /> 2-Way Diff
          </Button>
          <Button size="sm" variant="outline" onClick={aiReviewDiff}>
            <Sparkles className="size-3.5 text-fuchsia-400" /> AI Review
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              dispatchHandoff({ kind: "open-terminal", cwd: repoPath });
              openTool("terminal");
            }}
            title="Open repo in Terminal"
          >
            <TerminalSquare className="size-3.5" />
          </Button>
          <Button size="sm" onClick={() => void refreshRepo()} disabled={!isTauri() || busy}>
            <RefreshCw className={cn("size-3.5", busy && "animate-spin")} /> Refresh
          </Button>
        </div>
      }
    >
      <div className="flex h-full min-h-0 flex-col">
        {!isTauri() && (
          <div className="p-3 pb-0">
            <NativeNotice what="Git Workbench CLI operations" />
          </div>
        )}

        {/* Repo Bar */}
        <div className="flex flex-wrap items-center gap-2 border-b border-border bg-card/40 px-3 py-2">
          <Input
            value={repoPath}
            onChange={(e) => setRepoPath(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void refreshRepo()}
            placeholder="Local Git repository path"
            className="h-8 min-w-[260px] flex-1 font-mono text-xs"
          />
          {isTauri() && (
            <Button size="sm" variant="outline" className="h-8" onClick={() => void browseRepo()}>
              <FolderOpen className="size-3.5" /> Browse
            </Button>
          )}
          <Badge variant="outline" className="gap-1 font-mono text-xs">
            <GitBranch className="size-3 text-emerald-400" /> {status.branch}
          </Badge>
          {status.upstream && (
            <Badge variant="secondary" className="font-mono text-[11px]">
              {status.upstream}
              {status.ahead > 0 ? ` ↑${status.ahead}` : ""}
              {status.behind > 0 ? ` ↓${status.behind}` : ""}
            </Badge>
          )}
          <AddToDebug
            label="Debug"
            variant="ghost"
            makeEvent={() => ({
              source: "custom",
              status: status.staged.length + status.unstaged.length > 0 ? "info" : "ok",
              title: `Git ${status.branch} (${status.staged.length} staged, ${status.unstaged.length} unstaged)`,
              payload: diffText.slice(0, 3000),
            })}
          />
        </div>

        {hasConflicts && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-destructive/40 bg-destructive/10 px-3 py-2 text-xs">
            <div className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="size-4 shrink-0" />
              <span className="font-semibold">
                {conflictedFiles.length} merge/rebase conflict{conflictedFiles.length === 1 ? "" : "s"} detected
              </span>
              <span className="hidden text-muted-foreground sm:inline">
                Resolve conflict markers, stage files, then continue/commit or abort.
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-[11px]"
                disabled={!isTauri() || busy}
                onClick={() => void execAndRefresh(["add", "-A"], "Staged resolved conflict files")}
              >
                <Check className="size-3" /> Mark All Resolved
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-[11px]"
                disabled={!isTauri() || busy}
                onClick={() => void execAndRefresh(["rebase", "--continue"], "Continued rebase")}
              >
                Continue Rebase
              </Button>
              <Button
                size="sm"
                variant="destructive"
                className="h-7 text-[11px]"
                disabled={!isTauri() || busy}
                onClick={() =>
                  setConfirmAction({
                    title: "Abort in-progress merge?",
                    desc: "Runs `git merge --abort` to discard conflict state and return to HEAD.",
                    confirmLabel: "Abort Merge",
                    destructive: true,
                    run: () => execAndRefresh(["merge", "--abort"], "Aborted merge", true),
                  })
                }
              >
                Abort Merge
              </Button>
              <Button
                size="sm"
                variant="destructive"
                className="h-7 text-[11px]"
                disabled={!isTauri() || busy}
                onClick={() =>
                  setConfirmAction({
                    title: "Abort in-progress rebase?",
                    desc: "Runs `git rebase --abort` to discard rebase progress and restore original branch.",
                    confirmLabel: "Abort Rebase",
                    destructive: true,
                    run: () => execAndRefresh(["rebase", "--abort"], "Aborted rebase", true),
                  })
                }
              >
                Abort Rebase
              </Button>
            </div>
          </div>
        )}

        {/* Split Workbench */}
        <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* Left Panel: Changes / Branches / Stashes / Tags */}
          <aside className="lg:col-span-5 flex min-h-0 flex-col border-r border-border bg-card/20">
            <div className="flex border-b border-border text-xs">
              {(
                [
                  ["changes", `Changes (${status.staged.length + status.unstaged.length})`],
                  ["branches", `Branches (${branches.local.length})`],
                  ["stashes", `Stashes (${stashes.length})`],
                  ["tags", `Tags & Remotes`],
                ] as [LeftTab, string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setLeftTab(id)}
                  className={cn(
                    "flex-1 px-2 py-2 font-medium transition-colors",
                    leftTab === id ? "border-b-2 border-primary text-primary bg-primary/5" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-3 space-y-4">
              {leftTab === "changes" && (
                <>
                  {/* Commit Composer */}
                  <div className="rounded-lg border border-border bg-card p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold">Commit to {status.branch}</span>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-6 px-2 text-[11px]"
                        disabled={!isTauri() || aiDrafting}
                        onClick={() => void aiDraftCommitMessage()}
                        title="Use AI to draft Conventional Commit message from current diff"
                      >
                        <Wand2 className="size-3 text-fuchsia-400" /> {aiDrafting ? "Drafting…" : "AI Draft Commit"}
                      </Button>
                    </div>
                    <Input
                      value={commitSummary}
                      onChange={(e) => setCommitSummary(e.target.value)}
                      placeholder="feat(scope): summary line"
                      className="h-8 text-xs font-mono"
                    />
                    <Textarea
                      value={commitBody}
                      onChange={(e) => setCommitBody(e.target.value)}
                      placeholder="Optional extended description…"
                      className="min-h-[56px] text-xs font-mono"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
                        <input type="checkbox" checked={amend} onChange={(e) => setAmend(e.target.checked)} />
                        --amend
                      </label>
                      <Button
                        size="sm"
                        className="ml-auto h-7 text-xs"
                        disabled={!isTauri() || busy}
                        onClick={() => void createCommit()}
                      >
                        <GitCommit className="size-3.5" /> Commit ({status.staged.length})
                      </Button>
                    </div>
                  </div>

                  {/* Staged Changes */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-emerald-400">Staged Changes ({status.staged.length})</span>
                      <div className="flex gap-1">
                        {status.staged.length > 0 && (
                          <>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-6 px-2 text-[11px]"
                              onClick={async () => {
                                const d = await runGit(["diff", "--cached"]);
                                setDiffTitle("All Staged Changes");
                                setDiffText(d || "(No staged diff)");
                                setRightTab("diff");
                              }}
                            >
                              View Diff
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-6 px-2 text-[11px]"
                              onClick={() => void execAndRefresh(["restore", "--staged", "."], "Unstaged all changes")}
                            >
                              <Minus className="size-3" /> Unstage All
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                    <FileChangeList
                      files={status.staged}
                      staged
                      onInspect={(f) => void loadFileDiff(f.path, true)}
                      onToggleStage={(f) => void execAndRefresh(["restore", "--staged", "--", f.path], `Unstaged ${f.path}`)}
                    />
                  </div>

                  {/* Unstaged Changes */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-amber-400">Unstaged / Untracked ({status.unstaged.length})</span>
                      <div className="flex gap-1">
                        {status.unstaged.length > 0 && (
                          <>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-6 px-2 text-[11px]"
                              onClick={() => void execAndRefresh(["add", "-A"], "Staged all changes")}
                            >
                              <Plus className="size-3" /> Stage All
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-6 px-2 text-[11px] text-destructive"
                              onClick={() =>
                                setConfirmAction({
                                  title: "Hard Reset Working Tree?",
                                  desc: "Runs `git reset --hard HEAD` and discards all tracked unstaged/staged changes.",
                                  confirmLabel: "Reset --hard HEAD",
                                  destructive: true,
                                  run: () => execAndRefresh(["reset", "--hard", "HEAD"], "Reverted working tree to HEAD", true),
                                })
                              }
                            >
                              <RotateCcw className="size-3" /> Reset --hard
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                    <FileChangeList
                      files={status.unstaged}
                      staged={false}
                      onInspect={(f) => void loadFileDiff(f.path, false)}
                      onToggleStage={(f) => void execAndRefresh(["add", "--", f.path], `Staged ${f.path}`)}
                      onDiscard={(f) =>
                        setConfirmAction({
                          title: `Discard changes in ${f.path}?`,
                          desc:
                            f.code === "??"
                              ? `Permanently delete untracked file "${f.path}" via \`git clean -f\`?`
                              : `Restore "${f.path}" to HEAD? Local edits will be lost.`,
                          confirmLabel: "Discard",
                          destructive: true,
                          run: () =>
                            f.code === "??"
                              ? execAndRefresh(["clean", "-f", "--", f.path], `Removed ${f.path}`, true)
                              : execAndRefresh(["restore", "--", f.path], `Discarded ${f.path}`, true),
                        })
                      }
                    />
                  </div>
                </>
              )}

              {leftTab === "branches" && (
                <div className="space-y-3 text-xs">
                  <div className="flex gap-1.5">
                    <Input
                      value={newBranchName}
                      onChange={(e) => setNewBranchName(e.target.value)}
                      placeholder="feature/new-branch"
                      className="h-8 text-xs font-mono"
                    />
                    <Button
                      size="sm"
                      disabled={!isTauri() || !newBranchName.trim()}
                      onClick={() => {
                        const name = newBranchName.trim();
                        setNewBranchName("");
                        void execAndRefresh(["switch", "-c", name], `Created & switched to ${name}`);
                      }}
                    >
                      <Plus className="size-3.5" /> Create
                    </Button>
                  </div>

                  <div className="space-y-1">
                    <div className="font-semibold text-muted-foreground">Local Branches</div>
                    {branches.local.map((b) => {
                      const isCur = b === branches.current;
                      return (
                        <div key={b} className="flex items-center gap-1.5 rounded border border-border/60 bg-card/50 px-2.5 py-1.5">
                          <GitBranch className={cn("size-3.5", isCur ? "text-emerald-400" : "text-muted-foreground")} />
                          <span className={cn("flex-1 truncate font-mono", isCur && "font-semibold text-foreground")}>{b}</span>
                          {isCur ? (
                            <Badge variant="success" className="text-[10px]">HEAD</Badge>
                          ) : (
                            <>
                              <Button size="sm" variant="ghost" className="h-6 px-2 text-[11px]" onClick={() => void execAndRefresh(["switch", b], `Switched to ${b}`)}>
                                Switch
                              </Button>
                              <Button size="sm" variant="ghost" className="h-6 px-2 text-[11px]" onClick={() => void execAndRefresh(["merge", b], `Merged ${b} into ${branches.current}`)}>
                                Merge
                              </Button>
                              <Button size="sm" variant="ghost" className="h-6 px-2 text-[11px]" onClick={() => void execAndRefresh(["rebase", b], `Rebased ${branches.current} onto ${b}`)}>
                                Rebase
                              </Button>
                              <Button
                                size="icon"
                                variant="ghost"
                                className="size-6 text-destructive"
                                title="Delete branch"
                                onClick={() =>
                                  setConfirmAction({
                                    title: `Delete branch ${b}?`,
                                    desc: `Runs \`git branch -D ${b}\`. Unmerged commits on this branch may become unreachable.`,
                                    confirmLabel: "Delete branch",
                                    destructive: true,
                                    run: () => execAndRefresh(["branch", "-D", b], `Deleted branch ${b}`, true),
                                  })
                                }
                              >
                                <Trash2 className="size-3" />
                              </Button>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {branches.remote.length > 0 && (
                    <div className="space-y-1">
                      <div className="font-semibold text-muted-foreground">Remote Branches</div>
                      {branches.remote.map((rb) => (
                        <div key={rb} className="flex items-center gap-1.5 rounded border border-border/40 px-2.5 py-1 text-muted-foreground">
                          <span className="flex-1 truncate font-mono text-[11px]">{rb}</span>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-6 px-2 text-[11px]"
                            onClick={() => void execAndRefresh(["checkout", "--track", rb], `Checked out ${rb}`)}
                          >
                            Checkout
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}

                  {worktrees.length > 0 && (
                    <div className="space-y-1 pt-2 border-t border-border/60">
                      <div className="font-semibold text-muted-foreground">Worktrees ({worktrees.length})</div>
                      {worktrees.map((wt) => (
                        <div key={wt.path} className="flex items-center justify-between gap-2 rounded px-2 py-1 hover:bg-secondary/60">
                          <div className="min-w-0">
                            <div className="truncate font-mono text-[11px]">{wt.path}</div>
                            <div className="text-[10px] text-muted-foreground">
                              {wt.branch ? `branch: ${wt.branch}` : wt.detached ? "detached HEAD" : "worktree"} · {wt.head.slice(0, 7)}
                            </div>
                          </div>
                          {wt.path !== repoPath && (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-6 px-2 text-[11px]"
                              onClick={() => setRepoPath(wt.path)}
                            >
                              Open
                            </Button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {leftTab === "stashes" && (
                <div className="space-y-3 text-xs">
                  <div className="flex gap-1.5">
                    <Input
                      value={stashMessage}
                      onChange={(e) => setStashMessage(e.target.value)}
                      placeholder="Optional stash message…"
                      className="h-8 text-xs"
                    />
                    <Button
                      size="sm"
                      disabled={!isTauri()}
                      onClick={() => {
                        const msg = stashMessage.trim();
                        setStashMessage("");
                        const args = msg ? ["stash", "push", "-u", "-m", msg] : ["stash", "push", "-u"];
                        void execAndRefresh(args, "Saved changes to stash");
                      }}
                    >
                      <Layers className="size-3.5" /> Stash
                    </Button>
                  </div>

                  <div className="space-y-1.5">
                    {stashes.length === 0 ? (
                      <p className="text-muted-foreground">No stashes saved.</p>
                    ) : (
                      stashes.map((s) => (
                        <div key={s.ref} className="rounded border border-border bg-card p-2 space-y-1.5">
                          <div className="flex items-center justify-between">
                            <Badge variant="outline" className="font-mono text-[10px]">{s.ref}</Badge>
                            <div className="flex gap-1">
                              <Button size="sm" variant="ghost" className="h-6 px-2 text-[11px]" onClick={() => void execAndRefresh(["stash", "apply", s.ref], `Applied ${s.ref}`)}>
                                Apply
                              </Button>
                              <Button size="sm" variant="ghost" className="h-6 px-2 text-[11px]" onClick={() => void execAndRefresh(["stash", "pop", s.ref], `Popped ${s.ref}`)}>
                                Pop
                              </Button>
                              <Button
                                size="icon"
                                variant="ghost"
                                className="size-6 text-destructive"
                                onClick={() =>
                                  setConfirmAction({
                                    title: `Drop ${s.ref}?`,
                                    desc: "Permanently deletes this stash entry.",
                                    confirmLabel: "Drop stash",
                                    destructive: true,
                                    run: () => execAndRefresh(["stash", "drop", s.ref], `Dropped ${s.ref}`, true),
                                  })
                                }
                              >
                                <Trash2 className="size-3" />
                              </Button>
                            </div>
                          </div>
                          <div className="font-mono text-[11px] text-muted-foreground">{s.message}</div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {leftTab === "tags" && (
                <div className="space-y-4 text-xs">
                  <div className="space-y-1.5">
                    <div className="font-semibold text-muted-foreground">Remotes</div>
                    {remotes.length === 0 ? (
                      <p className="text-muted-foreground">No remotes configured.</p>
                    ) : (
                      remotes.map((r, i) => (
                        <div key={i} className="flex items-center gap-2 rounded border border-border/60 bg-card/50 px-2.5 py-1.5 font-mono text-[11px]">
                          <Badge variant="outline">{r.name}</Badge>
                          <span className="flex-1 truncate">{r.url}</span>
                          <span className="text-muted-foreground">({r.kind})</span>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="space-y-2">
                    <div className="font-semibold text-muted-foreground">Tags</div>
                    <div className="flex gap-1.5">
                      <Input
                        value={newTagName}
                        onChange={(e) => setNewTagName(e.target.value)}
                        placeholder="v1.0.0"
                        className="h-8 font-mono text-xs"
                      />
                      <Button
                        size="sm"
                        disabled={!isTauri() || !newTagName.trim()}
                        onClick={() => {
                          const t = newTagName.trim();
                          setNewTagName("");
                          void execAndRefresh(["tag", t], `Created tag ${t}`);
                        }}
                      >
                        <Tag className="size-3.5" /> Create Tag
                      </Button>
                      <Button size="sm" variant="outline" disabled={!isTauri()} onClick={() => void execAndRefresh(["push", "--tags"], "Pushed tags")}>
                        Push Tags
                      </Button>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {tags.map((t) => (
                        <Badge key={t} variant="secondary" className="font-mono text-[11px]">{t}</Badge>
                      ))}
                      {tags.length === 0 && <span className="text-muted-foreground">No tags found.</span>}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </aside>

          {/* Right Panel: Diff Viewer / Commit History / Git Console */}
          <section className="lg:col-span-7 flex min-h-0 flex-col">
            <div className="flex flex-wrap items-center gap-1 border-b border-border px-3">
              <button
                type="button"
                onClick={() => setRightTab("diff")}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-2 text-xs font-medium",
                  rightTab === "diff" ? "border-b-2 border-primary text-primary" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <FileDiff className="size-3.5" /> Diff Viewer
              </button>
              <button
                type="button"
                onClick={() => setRightTab("history")}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-2 text-xs font-medium",
                  rightTab === "history" ? "border-b-2 border-primary text-primary" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <History className="size-3.5" /> Git Graph &amp; History ({commits.length})
              </button>
              <button
                type="button"
                onClick={() => setRightTab("blame")}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-2 text-xs font-medium",
                  rightTab === "blame" ? "border-b-2 border-primary text-primary" : "text-muted-foreground hover:text-foreground",
                )}
              >
                Blame {blameFile ? `(${blameFile.split("/").pop()})` : ""}
              </button>
              <button
                type="button"
                onClick={() => setRightTab("reflog")}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-2 text-xs font-medium",
                  rightTab === "reflog" ? "border-b-2 border-primary text-primary" : "text-muted-foreground hover:text-foreground",
                )}
              >
                Reflog ({reflog.length})
              </button>
              {hasConflicts && (
                <button
                  type="button"
                  onClick={() => {
                    if (!conflictFile && conflictedFiles[0]) void openConflictResolver(conflictedFiles[0]);
                    else setRightTab("conflicts");
                  }}
                  className={cn(
                    "flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-amber-400",
                    rightTab === "conflicts" ? "border-b-2 border-amber-400" : "hover:text-amber-300",
                  )}
                >
                  Conflicts ({conflictedFiles.length})
                </button>
              )}
              <button
                type="button"
                onClick={() => setRightTab("console")}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-2 text-xs font-medium",
                  rightTab === "console" ? "border-b-2 border-primary text-primary" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <TerminalSquare className="size-3.5" /> Git Log Console ({consoleEntries.length})
              </button>
              <button
                type="button"
                onClick={() => setRightTab("ci")}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-2 text-xs font-medium",
                  rightTab === "ci" ? "border-b-2 border-primary text-primary" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <GitMerge className="size-3.5" /> PRs &amp; CI ({ciRuns.length})
              </button>
            </div>

            {rightTab === "diff" && (
              <div className="flex min-h-0 flex-1 flex-col">
                <div className="flex flex-wrap items-center justify-between gap-1 border-b border-border/60 bg-muted/25 px-3 py-1.5 text-xs">
                  <span className="font-mono font-medium truncate">{diffTitle}</span>
                  <div className="flex items-center gap-1">
                    {diffText.includes("@@") && (
                      <Button
                        size="sm"
                        variant={hunkView ? "secondary" : "ghost"}
                        className="h-6 px-2 text-[11px]"
                        onClick={() => setHunkView((v) => !v)}
                      >
                        Hunks ({splitDiffHunks(diffText).length})
                      </Button>
                    )}
                    {inspectedFilePath && isTauri() && (
                      <>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-6 px-2 text-[11px]"
                          onClick={() => void inspectBlame(inspectedFilePath)}
                        >
                          Blame
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-6 px-2 text-[11px]"
                          onClick={async () => {
                            try {
                              const out = await runGit(["log", "-n", "12", "--oneline", "--stat", "--", inspectedFilePath]);
                              setDiffTitle(`[File History] ${inspectedFilePath}`);
                              setDiffText(out || "(No history for file)");
                            } catch (e) {
                              toast.error(e instanceof Error ? e.message : String(e));
                            }
                          }}
                        >
                          File History
                        </Button>
                      </>
                    )}
                    {diffText && <CopyButton value={diffText} size="sm" variant="ghost" />}
                  </div>
                </div>
                <div className="min-h-0 flex-1 overflow-auto bg-zinc-950/80 p-3 font-mono text-[12px]">
                  {diffLines.length === 0 ? (
                    <div className="py-12 text-center text-muted-foreground">
                      Working tree is clean or select a modified file on the left to inspect its diff.
                    </div>
                  ) : hunkView ? (
                    <div className="space-y-3 p-2">
                      {splitDiffHunks(diffText).map((h) => (
                        <div key={h.index} className="rounded border border-border bg-zinc-950/60 overflow-hidden">
                          <div className="flex items-center justify-between border-b border-border/60 bg-sky-500/10 px-2 py-1 text-[11px] text-sky-300">
                            <span className="truncate">{h.header}</span>
                            <div className="flex items-center gap-1">
                              {isTauri() && (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  className="h-6 px-2 text-[11px]"
                                  onClick={async () => {
                                    try {
                                      await invokeNative("git_apply_patch", {
                                        repoPath,
                                        patch: h.patchText,
                                        cached: true,
                                      });
                                      toast.success(`Staged hunk #${h.index + 1}`);
                                      await refreshRepo();
                                    } catch (e) {
                                      toast.error(e instanceof Error ? e.message : String(e));
                                    }
                                  }}
                                >
                                  Stage Hunk
                                </Button>
                              )}
                              <CopyButton value={h.patchText} label="Copy Patch" />
                            </div>
                          </div>
                          {h.lines.slice(1).map((line, li) => (
                            <div key={li} className={cn("whitespace-pre-wrap break-all px-2 leading-5", DIFF_LINE_STYLE[classifyDiffLine(line)])}>
                              {line || " "}
                            </div>
                          ))}
                        </div>
                      ))}
                    </div>
                  ) : (
                    diffLines.map((line, i) => (
                      <div key={i} className={cn("whitespace-pre-wrap break-all px-2 leading-5", DIFF_LINE_STYLE[classifyDiffLine(line)])}>
                        <span className="mr-3 inline-block w-9 select-none text-right text-[10px] text-zinc-600">{i + 1}</span>
                        {line || " "}
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {rightTab === "history" && (
              <div className="flex min-h-0 flex-1 flex-col">
                <div className="flex items-center gap-2 border-b border-border/60 p-2">
                  <Input
                    value={commitFilter}
                    onChange={(e) => setCommitFilter(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && void refreshRepo()}
                    placeholder="Filter commits by message…"
                    className="h-7 text-xs"
                  />
                  <Button
                    size="sm"
                    variant={logAllBranches ? "default" : "outline"}
                    className="h-7 shrink-0 text-xs"
                    onClick={() => setLogAllBranches((v) => !v)}
                    title="Toggle between all branches (--all) and current branch only"
                  >
                    <GitBranch className="size-3" /> {logAllBranches ? "All Branches" : "Current Branch"}
                  </Button>
                  <Button size="sm" variant="outline" className="h-7 shrink-0 text-xs" onClick={() => void refreshRepo()}>
                    Filter
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 shrink-0 text-xs"
                    disabled={commits.length === 0}
                    onClick={() => {
                      const summary = commits
                        .slice(0, 35)
                        .map((c) => `- ${c.shortHash} ${c.subject} (${c.author}, ${c.relDate})${c.refs ? ` [${c.refs}]` : ""}`)
                        .join("\n");
                      setAiDrawerPromptDraft(
                        `Generate concise Markdown Release Notes (Features, Fixes, Refactors/Chore, Breaking Changes) for branch "${status.branch}" from these commits:\n\n${summary}`,
                      );
                      setContextualAiOpen(true);
                    }}
                  >
                    <Sparkles className="size-3 text-fuchsia-400" /> AI Release Notes
                  </Button>
                </div>
                <div className="grid min-h-0 flex-1 grid-rows-2">
                  <div className="overflow-y-auto border-b border-border py-1">
                    {graphRows.map((row, idx) => {
                      const c = row.commit;
                      const active = selectedCommit?.hash === c.hash;
                      const prevRow = idx > 0 ? graphRows[idx - 1] : null;
                      const hasIncoming =
                        prevRow !== null &&
                        (prevRow.passThroughLanes.some((p) => p.lane === row.lane) ||
                          prevRow.edges.some((e) => e.toLane === row.lane));
                      return (
                        <button
                          key={c.hash}
                          type="button"
                          onClick={() => void inspectCommit(c)}
                          className={cn(
                            "flex h-9 w-full items-center gap-2 px-2.5 text-left text-xs transition-colors",
                            active ? "bg-primary/15 text-foreground" : "hover:bg-secondary/60",
                          )}
                        >
                          <CommitGraphCell row={row} maxLanes={maxGraphLanes} hasIncoming={hasIncoming} />
                          <Badge variant="outline" className="font-mono text-[10px] shrink-0">{c.shortHash}</Badge>
                          {c.refs && (
                            <Badge variant="secondary" className="max-w-[180px] truncate text-[10px] shrink-0" title={c.refs}>
                              {c.refs}
                            </Badge>
                          )}
                          <span className="min-w-0 flex-1 truncate font-medium">{c.subject}</span>
                          <span className="hidden shrink-0 text-[11px] text-muted-foreground sm:inline">{c.author}</span>
                          <span className="shrink-0 text-[10px] text-muted-foreground">{c.relDate}</span>
                        </button>
                      );
                    })}
                    {commits.length === 0 && <p className="p-3 text-xs text-muted-foreground">No commits found.</p>}
                  </div>

                  <div className="flex min-h-0 flex-col bg-zinc-950/80">
                    {selectedCommit ? (
                      <>
                        <div className="flex flex-wrap items-center gap-1.5 border-b border-border/60 bg-card/50 px-3 py-1.5 text-xs">
                          <span className="font-mono font-semibold text-primary">{selectedCommit.shortHash}</span>
                          <span className="truncate flex-1">{selectedCommit.subject}</span>
                          <Button size="sm" variant="outline" className="h-6 px-2 text-[11px]" onClick={() => aiExplainCommit(selectedCommit)}>
                            <Sparkles className="size-3 text-fuchsia-400" /> AI Explain
                          </Button>
                          <Button size="sm" variant="ghost" className="h-6 px-2 text-[11px]" onClick={() => void execAndRefresh(["cherry-pick", selectedCommit.hash], `Cherry-picked ${selectedCommit.shortHash}`)}>
                            Cherry-pick
                          </Button>
                          <Button size="sm" variant="ghost" className="h-6 px-2 text-[11px]" onClick={() => void execAndRefresh(["revert", "--no-edit", selectedCommit.hash], `Reverted ${selectedCommit.shortHash}`)}>
                            Revert
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-6 px-2 text-[11px]"
                            title="Soft-reset to parent so you can squash/reword in Changes"
                            onClick={() => void execAndRefresh(["reset", "--soft", `${selectedCommit.hash}~1`], `Soft-reset ${selectedCommit.shortHash} for squash/reword`)}
                          >
                            Squash/Reset
                          </Button>
                        </div>
                        <div className="min-h-0 flex-1 overflow-auto p-2 font-mono text-[11px]">
                          {commitLines.map((line, i) => (
                            <div key={i} className={cn("whitespace-pre-wrap break-all px-1 leading-5", DIFF_LINE_STYLE[classifyDiffLine(line)])}>
                              {line || " "}
                            </div>
                          ))}
                        </div>
                      </>
                    ) : (
                      <div className="flex flex-1 items-center justify-center text-xs text-muted-foreground">
                        Select a commit above to inspect files, diff, cherry-pick, revert, or explain with AI.
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {rightTab === "blame" && (
              <div className="flex min-h-0 flex-1 flex-col overflow-auto p-3">
                {blameLines.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Select any file and click <strong>Blame</strong> in the Diff Viewer to inspect line-by-line authorship.
                  </p>
                ) : (
                  <div className="space-y-1">
                    <div className="mb-2 flex items-center justify-between text-xs">
                      <span className="font-mono font-semibold">{blameFile}</span>
                      <Badge variant="outline">{blameLines.length} lines</Badge>
                    </div>
                    <div className="rounded border border-border bg-zinc-950 font-mono text-[11px]">
                      {blameLines.map((b) => (
                        <div key={b.lineNumber} className="grid grid-cols-[44px_76px_120px_1fr] gap-2 border-b border-border/30 px-2 py-0.5 hover:bg-zinc-900">
                          <span className="text-right text-zinc-500">{b.lineNumber}</span>
                          <span className="text-sky-400">{b.commit}</span>
                          <span className="truncate text-emerald-400" title={b.summary}>{b.author}</span>
                          <span className="whitespace-pre-wrap break-all text-zinc-200">{b.code}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {rightTab === "reflog" && (
              <div className="flex min-h-0 flex-1 flex-col overflow-auto p-3 space-y-2">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Recent HEAD movements (recover dropped commits or undone rebases)</span>
                  <Badge variant="outline">{reflog.length} entries</Badge>
                </div>
                {reflog.map((r) => (
                  <div key={`${r.hash}-${r.selector}`} className="flex items-center justify-between gap-2 rounded border border-border/60 bg-card/50 px-3 py-2 text-xs">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-primary">{r.hash}</span>
                        <Badge variant="secondary" className="font-mono text-[10px]">{r.selector}</Badge>
                        <span className="text-[11px] text-muted-foreground">{r.relDate}</span>
                      </div>
                      <div className="mt-0.5 truncate text-foreground/90">{r.subject}</div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-[11px]"
                        onClick={() => void execAndRefresh(["checkout", r.hash], `Checked out ${r.hash}`)}
                      >
                        Checkout
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        className="h-7 px-2 text-[11px]"
                        onClick={() => void execAndRefresh(["checkout", "-b", `recover-${r.hash}`, r.hash], `Created branch recover-${r.hash}`)}
                      >
                        Branch Here
                      </Button>
                    </div>
                  </div>
                ))}
                {reflog.length === 0 && <p className="text-xs text-muted-foreground">No reflog entries available.</p>}
              </div>
            )}

            {rightTab === "conflicts" && (
              <div className="flex min-h-0 flex-1 flex-col overflow-auto p-3 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {conflictedFiles.map((f) => (
                      <Button
                        key={f}
                        size="sm"
                        variant={conflictFile === f ? "secondary" : "outline"}
                        className="h-7 text-xs font-mono"
                        onClick={() => void openConflictResolver(f)}
                      >
                        {f}
                      </Button>
                    ))}
                  </div>
                  {conflictFile && (
                    <Button size="sm" onClick={() => void saveResolvedConflict()}>
                      Save &amp; Stage {conflictFile.split("/").pop()}
                    </Button>
                  )}
                </div>

                {conflictFile ? (
                  (() => {
                    const blocks = parseConflictBlocks(conflictContent);
                    if (blocks.length === 0) {
                      return (
                        <div className="rounded border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-300">
                          All conflict markers resolved in <strong>{conflictFile}</strong>. Click <strong>Save &amp; Stage</strong> above.
                        </div>
                      );
                    }
                    return blocks.map((blk) => (
                      <div key={blk.index} className="rounded-lg border border-amber-500/40 bg-card p-3 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-amber-400">Conflict #{blk.index + 1}</span>
                          <div className="flex items-center gap-1">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-6 px-2 text-[11px]"
                              onClick={() => setConflictContent((c) => resolveConflictBlock(c, blk.index, "ours"))}
                            >
                              Accept Current ({blk.oursLabel})
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-6 px-2 text-[11px]"
                              onClick={() => setConflictContent((c) => resolveConflictBlock(c, blk.index, "theirs"))}
                            >
                              Accept Incoming ({blk.theirsLabel})
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              className="h-6 px-2 text-[11px]"
                              onClick={() => setConflictContent((c) => resolveConflictBlock(c, blk.index, "both"))}
                            >
                              Accept Both
                            </Button>
                          </div>
                        </div>
                        <div className="grid grid-cols-1 gap-2 lg:grid-cols-2 font-mono text-[11px]">
                          <pre className="overflow-auto rounded border border-emerald-500/30 bg-emerald-500/5 p-2 text-emerald-200">{blk.ours || "(empty)"}</pre>
                          <pre className="overflow-auto rounded border border-sky-500/30 bg-sky-500/5 p-2 text-sky-200">{blk.theirs || "(empty)"}</pre>
                        </div>
                      </div>
                    ));
                  })()
                ) : (
                  <p className="text-xs text-muted-foreground">Select a conflicted file above to resolve conflicts.</p>
                )}
              </div>
            )}

            {rightTab === "console" && (
              <div className="flex min-h-0 flex-1 flex-col p-3 gap-2">
                <div className="flex gap-1.5">
                  <span className="self-center font-mono text-xs text-muted-foreground">git</span>
                  <Input
                    value={consoleCmd}
                    onChange={(e) => setConsoleCmd(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && consoleCmd.trim()) {
                        const parts = consoleCmd.trim().split(/\s+/);
                        void execAndRefresh(parts, `Ran git ${parts[0]}`);
                      }
                    }}
                    placeholder="status -sb | log -n 10 --oneline | diff --stat"
                    className="h-8 font-mono text-xs"
                  />
                  <Button
                    size="sm"
                    disabled={!isTauri() || !consoleCmd.trim()}
                    onClick={() => {
                      const parts = consoleCmd.trim().split(/\s+/);
                      void execAndRefresh(parts, `Ran git ${parts[0]}`);
                    }}
                  >
                    <Check className="size-3.5" /> Run
                  </Button>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto space-y-2 font-mono text-xs">
                  {consoleEntries.map((entry) => (
                    <div key={entry.id} className="rounded border border-border bg-zinc-950 p-2.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className={entry.ok ? "text-emerald-400" : "text-rose-400"}>$ {entry.cmd}</span>
                        <span className="text-zinc-500">{new Date(entry.at).toLocaleTimeString()}</span>
                      </div>
                      <pre className="mt-1 whitespace-pre-wrap text-[11px] text-zinc-200">{entry.output}</pre>
                    </div>
                  ))}
                  {consoleEntries.length === 0 && (
                    <p className="text-xs text-muted-foreground">Git command audit output will appear here.</p>
                  )}
                </div>
              </div>
            )}

            {rightTab === "ci" && (
              <div className="flex min-h-0 flex-1 flex-col p-3 gap-3 text-xs overflow-y-auto">
                <div className="flex flex-wrap items-center gap-2 rounded border border-border bg-card p-2.5">
                  <Input
                    value={ghSlug}
                    onChange={(e) => setGhSlug(e.target.value)}
                    placeholder="owner/repo (auto-detected from origin)"
                    className="h-7 min-w-[180px] flex-1 font-mono text-xs"
                  />
                  <Input
                    type="password"
                    value={ghToken}
                    onChange={(e) => setGhToken(e.target.value)}
                    placeholder="Optional GitHub PAT (or vault token)"
                    className="h-7 w-52 font-mono text-xs"
                  />
                  <Button
                    size="sm"
                    className="h-7"
                    disabled={ciLoading || !ghSlug.trim()}
                    onClick={async () => {
                      setCiLoading(true);
                      try {
                        const headers: Record<string, string> = { Accept: "application/vnd.github+json" };
                        if (ghToken.trim()) headers.Authorization = `Bearer ${ghToken.trim()}`;
                        const [runsRes, prsRes] = await Promise.all([
                          fetch(`https://api.github.com/repos/${ghSlug.trim()}/actions/runs?per_page=10`, { headers }),
                          fetch(`https://api.github.com/repos/${ghSlug.trim()}/pulls?state=open&per_page=10`, { headers }),
                        ]);
                        if (runsRes.ok) {
                          const rj = (await runsRes.json()) as { workflow_runs?: CiRun[] };
                          setCiRuns(rj.workflow_runs ?? []);
                        }
                        if (prsRes.ok) {
                          const pj = (await prsRes.json()) as GitHubPr[];
                          setGhPrs(pj);
                        }
                        toast.success(`Fetched PRs & Actions runs for ${ghSlug.trim()}`);
                      } catch (e) {
                        toast.error(e instanceof Error ? e.message : String(e));
                      } finally {
                        setCiLoading(false);
                      }
                    }}
                  >
                    {ciLoading ? "Loading…" : "Fetch PRs & CI Runs"}
                  </Button>
                </div>

                <div className="grid gap-3 lg:grid-cols-2">
                  <div className="space-y-1.5">
                    <div className="font-semibold text-muted-foreground">Open Pull Requests ({ghPrs.length})</div>
                    {ghPrs.map((pr) => (
                      <a
                        key={pr.number}
                        href={pr.html_url}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center justify-between gap-2 rounded border border-border/60 bg-card/50 p-2 hover:bg-secondary/50"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-medium">#{pr.number} {pr.title}</div>
                          <div className="font-mono text-[10px] text-muted-foreground">
                            {pr.head?.ref} · {pr.user?.login}
                          </div>
                        </div>
                        {pr.draft && <Badge variant="secondary" className="text-[10px]">Draft</Badge>}
                      </a>
                    ))}
                    {ghPrs.length === 0 && <p className="text-muted-foreground">No open PRs loaded.</p>}
                  </div>

                  <div className="space-y-1.5">
                    <div className="font-semibold text-muted-foreground">GitHub Actions Workflows ({ciRuns.length})</div>
                    {ciRuns.map((run) => (
                      <a
                        key={run.id}
                        href={run.html_url}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center justify-between gap-2 rounded border border-border/60 bg-card/50 p-2 hover:bg-secondary/50"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-medium">{run.name}</div>
                          <div className="font-mono text-[10px] text-muted-foreground">
                            {run.head_branch} · {new Date(run.created_at).toLocaleString()}
                          </div>
                        </div>
                        <Badge
                          variant={run.conclusion === "success" ? "success" : run.conclusion === "failure" ? "destructive" : "warning"}
                          className="text-[10px]"
                        >
                          {run.conclusion || run.status}
                        </Badge>
                      </a>
                    ))}
                    {ciRuns.length === 0 && <p className="text-muted-foreground">No workflow runs loaded.</p>}
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(confirmAction)}
        title={confirmAction?.title ?? ""}
        description={confirmAction?.desc ?? ""}
        confirmLabel={confirmAction?.confirmLabel ?? "Confirm"}
        destructive={confirmAction?.destructive}
        onCancel={() => setConfirmAction(null)}
        onConfirm={async () => {
          const act = confirmAction;
          setConfirmAction(null);
          if (act) await act.run();
        }}
      />
    </ToolShell>
  );
}

function FileChangeList({
  files,
  staged,
  onInspect,
  onToggleStage,
  onDiscard,
}: {
  files: GitFileChange[];
  staged: boolean;
  onInspect: (f: GitFileChange) => void;
  onToggleStage: (f: GitFileChange) => void;
  onDiscard?: (f: GitFileChange) => void;
}) {
  if (files.length === 0) {
    return <p className="rounded border border-border/50 px-2.5 py-2 text-xs text-muted-foreground">None</p>;
  }
  return (
    <div className="space-y-1">
      {files.map((f) => (
        <div
          key={`${staged ? "s" : "u"}-${f.path}`}
          className="group flex items-center gap-1.5 rounded border border-border/60 bg-card/50 px-2 py-1 text-xs hover:bg-secondary/50"
        >
          <Badge
            variant={f.conflicted ? "destructive" : f.code === "D" ? "destructive" : f.code === "A" || f.code === "??" ? "success" : "warning"}
            className="w-7 justify-center px-1 py-0 font-mono text-[10px]"
          >
            {f.code}
          </Badge>
          <button
            type="button"
            onClick={() => onInspect(f)}
            className="min-w-0 flex-1 truncate text-left font-mono text-[11px] hover:underline"
            title={`Inspect diff for ${f.path}`}
          >
            {f.path}
          </button>
          <div className="flex shrink-0 items-center gap-0.5">
            <Button
              size="icon"
              variant="ghost"
              className="size-6"
              title={staged ? "Unstage file" : "Stage file"}
              onClick={() => onToggleStage(f)}
            >
              {staged ? <Minus className="size-3" /> : <Plus className="size-3" />}
            </Button>
            {!staged && onDiscard && (
              <Button
                size="icon"
                variant="ghost"
                className="size-6 text-destructive"
                title="Discard changes"
                onClick={() => onDiscard(f)}
              >
                <Undo2 className="size-3" />
              </Button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

const GRAPH_COLORS = [
  "#34d399", // emerald
  "#38bdf8", // sky
  "#fbbf24", // amber
  "#a78bfa", // violet
  "#fb7185", // rose
  "#22d3ee", // cyan
  "#f472b6", // pink
  "#fb923c", // orange
];

const LANE_SPACING = 14;
const ROW_HEIGHT = 36;

function CommitGraphCell({
  row,
  maxLanes,
  hasIncoming,
}: {
  row: CommitGraphRow;
  maxLanes: number;
  hasIncoming: boolean;
}) {
  const lanesVisible = Math.min(Math.max(maxLanes, row.laneCount, 1), 10);
  const width = lanesVisible * LANE_SPACING + 8;
  const cx = (lane: number) => lane * LANE_SPACING + 10;
  const nodeX = cx(row.lane);
  const nodeY = ROW_HEIGHT / 2;
  const nodeColor = GRAPH_COLORS[row.colorIdx % GRAPH_COLORS.length];
  const isMergeCommit = row.commit.parents.length > 1;

  return (
    <svg width={width} height={ROW_HEIGHT} className="shrink-0 overflow-visible" aria-hidden="true">
      {/* Pass-through vertical lines for other active branches */}
      {row.passThroughLanes.map((p) => (
        <line
          key={`pt-${p.lane}`}
          x1={cx(p.lane)}
          y1={0}
          x2={cx(p.lane)}
          y2={ROW_HEIGHT}
          stroke={GRAPH_COLORS[p.colorIdx % GRAPH_COLORS.length]}
          strokeWidth={2}
          strokeOpacity={0.75}
        />
      ))}

      {/* Incoming vertical line from the commit/edge directly above */}
      {hasIncoming && (
        <line
          x1={nodeX}
          y1={0}
          x2={nodeX}
          y2={nodeY}
          stroke={nodeColor}
          strokeWidth={2}
          strokeOpacity={0.85}
        />
      )}

      {/* Edges from this commit node down to parent lanes */}
      {row.edges.map((e, i) => {
        const x1 = cx(e.fromLane);
        const x2 = cx(e.toLane);
        const stroke = GRAPH_COLORS[e.colorIdx % GRAPH_COLORS.length];
        if (x1 === x2) {
          return (
            <line
              key={`edge-${i}`}
              x1={x1}
              y1={nodeY}
              x2={x2}
              y2={ROW_HEIGHT}
              stroke={stroke}
              strokeWidth={2}
              strokeOpacity={0.85}
            />
          );
        }
        return (
          <path
            key={`edge-${i}`}
            d={`M ${x1} ${nodeY} C ${x1} ${nodeY + 10}, ${x2} ${nodeY + 8}, ${x2} ${ROW_HEIGHT}`}
            fill="none"
            stroke={stroke}
            strokeWidth={e.isMerge ? 1.75 : 2}
            strokeDasharray={e.isMerge ? "3 2" : undefined}
            strokeOpacity={0.85}
          />
        );
      })}

      {/* Commit node circle */}
      <circle
        cx={nodeX}
        cy={nodeY}
        r={isMergeCommit ? 4.5 : 3.75}
        fill={isMergeCommit ? "#09090b" : nodeColor}
        stroke={nodeColor}
        strokeWidth={2}
      />
    </svg>
  );
}
