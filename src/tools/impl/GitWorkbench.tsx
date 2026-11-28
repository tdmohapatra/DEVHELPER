import { useEffect, useState } from "react";
import { GitBranch, GitCompare, GitCommit, RefreshCw, Sparkles } from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { toast } from "@/components/ui/toast";
import { invokeNative, isTauri } from "@/lib/platform";
import { useAppStore } from "@/stores/useAppStore";
import { usePlatformStore } from "@/stores/usePlatformStore";

export function GitWorkbench() {
  const openTool = useAppStore((s) => s.openTool);
  const { dispatchHandoff, setContextualAiOpen, setAiDrawerPromptDraft, setToolSnapshot } = usePlatformStore();

  const [repoPath, setRepoPath] = useState("D:\\WORK ZONE\\MY PROJ\\DEV HELPER TOOL\\DEVHELPER");
  const [statusOut, setStatusOut] = useState("");
  const [branchesOut, setBranchesOut] = useState("");
  const [logOut, setLogOut] = useState("");
  const [diffOut, setDiffOut] = useState("");
  const [commitMsg, setCommitMsg] = useState("");
  const [commitFilter, setCommitFilter] = useState("");
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);

  const runGit = async (args: string[], confirmed = false) => {
    if (!isTauri()) throw new Error("Git Workbench native CLI requires DevHelper Desktop (Tauri).");
    return invokeNative<string>("git_exec", { repoPath, args, confirmed });
  };

  const refreshRepo = async () => {
    if (!isTauri()) return;
    try {
      const [st, br, lg, df] = await Promise.all([
        runGit(["status", "-sb"]),
        runGit(["branch", "-a"]),
        runGit(["log", "-n", "20", "--oneline", ...(commitFilter.trim() ? [`--grep=${commitFilter.trim()}`] : [])]),
        runGit(["diff"]),
      ]);
      setStatusOut(st);
      setBranchesOut(br);
      setLogOut(lg);
      setDiffOut(df);
      setToolSnapshot("git-workbench", {
        summary: `Git repo: ${repoPath}`,
        payload: `${st}\n\n${df.slice(0, 2500)}`,
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  useEffect(() => {
    void refreshRepo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stageAll = async () => {
    try {
      await runGit(["add", "-A"]);
      toast.success("Staged all workspace changes");
      await refreshRepo();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const createCommit = async () => {
    if (!commitMsg.trim()) return toast.error("Enter a commit message");
    try {
      await runGit(["commit", "-m", commitMsg.trim()]);
      setCommitMsg("");
      toast.success("Committed staged changes");
      await refreshRepo();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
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
      left: diffOut || "(no unstaged changes)",
      rightTitle: "Staged Diff",
      right: staged || "(no staged changes)",
    });
    openTool("code-diff");
  };

  const aiSuggestCommitAndReview = () => {
    setAiDrawerPromptDraft("Review the current Git status and diff, point out potential regressions, and suggest a Conventional Commit message.");
    setContextualAiOpen(true);
  };

  const confirmDiscard = async () => {
    setConfirmDiscardOpen(false);
    try {
      await runGit(["reset", "--hard", "HEAD"], true);
      toast.success("Reverted working tree to HEAD");
      await refreshRepo();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <ToolShell
      toolId="git-workbench"
      title="Git Workbench"
      description="Inspect repo status, branches, commit search, diffs, interactive staging/stash, and AI-assisted code review"
      requiresNative
      actions={
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={openDiffInViewer}>
            <GitCompare className="mr-1 size-3.5" /> Code Diff Viewer
          </Button>
          <Button size="sm" variant="outline" onClick={aiSuggestCommitAndReview}>
            <Sparkles className="mr-1 size-3.5 text-fuchsia-400" /> AI Review & Commit
          </Button>
          <Button size="sm" onClick={refreshRepo}>
            <RefreshCw className="mr-1 size-3.5" /> Refresh
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <Input value={repoPath} onChange={(e) => setRepoPath(e.target.value)} placeholder="Local Git repository path" className="flex-1 font-mono text-xs" />
          <Input value={commitFilter} onChange={(e) => setCommitFilter(e.target.value)} placeholder="Filter commits..." className="w-48 text-xs" />
          <Button size="sm" variant="secondary" onClick={stageAll}>Stage All</Button>
          <Button size="sm" variant="outline" onClick={() => void runGit(["stash", "push"]).then(refreshRepo)}>Stash</Button>
          <Button size="sm" variant="destructive" onClick={() => setConfirmDiscardOpen(true)}>Reset --hard HEAD</Button>
        </div>

        <div className="flex gap-2">
          <Input value={commitMsg} onChange={(e) => setCommitMsg(e.target.value)} placeholder="feat: commit message..." className="flex-1 text-xs" />
          <Button size="sm" onClick={createCommit}><GitCommit className="mr-1 size-3.5" /> Commit</Button>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <div className="rounded-lg border border-border bg-card p-3 space-y-2 text-xs">
            <div className="flex items-center justify-between font-semibold">
              <span>Status & Branches</span>
              <Badge variant="outline"><GitBranch className="mr-1 size-3" /> Repo</Badge>
            </div>
            <pre className="max-h-40 overflow-auto rounded bg-muted/50 p-2 font-mono text-[11px]">{statusOut || "(clean or load repo)"}</pre>
            <div className="font-semibold pt-1">Branches</div>
            <pre className="max-h-44 overflow-auto rounded bg-muted/50 p-2 font-mono text-[11px]">{branchesOut}</pre>
          </div>

          <div className="rounded-lg border border-border bg-card p-3 space-y-2 text-xs">
            <div className="font-semibold">Recent Commits</div>
            <pre className="h-96 overflow-auto rounded bg-muted/50 p-2 font-mono text-[11px] whitespace-pre-wrap">{logOut || "No commits loaded."}</pre>
          </div>

          <div className="rounded-lg border border-border bg-card p-3 space-y-2 text-xs">
            <div className="font-semibold">Working Tree Diff</div>
            <pre className="h-96 overflow-auto rounded bg-muted/50 p-2 font-mono text-[11px] whitespace-pre-wrap">{diffOut || "Working tree has no unstaged diff."}</pre>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDiscardOpen}
        title="Confirm Destructive Git Reset"
        description="Running `git reset --hard HEAD` permanently discards all uncommitted modifications in the tracked repository. Continue?"
        confirmLabel="Discard & Reset"
        destructive
        onCancel={() => setConfirmDiscardOpen(false)}
        onConfirm={confirmDiscard}
      />
    </ToolShell>
  );
}
