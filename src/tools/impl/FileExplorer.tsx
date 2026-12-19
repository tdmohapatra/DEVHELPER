import { useState, useEffect, useCallback } from "react";
import { ToolShell } from "@/components/ToolShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { toast } from "@/components/ui/toast";
import { isTauri, invokeNative } from "@/lib/platform";
import { usePlatformStore } from "@/stores/usePlatformStore";
import {
  Folder,
  File,
  FileCode,
  FileText,
  Search,
  RefreshCw,
  Edit3,
  Trash2,
  FolderPlus,
  FilePlus,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Home,
  ChevronRight,
  HardDrive,
  Code2,
  Cpu,
  Sparkles,
  GitBranch,
  Copy,
  Database,
  Eraser,
  PenTool,
  FolderOpen,
  TerminalSquare,
  ScrollText,
} from "lucide-react";
import { useAppStore } from "@/stores/useAppStore";

interface WorkspaceEntry {
  name: string;
  path: string;
  is_dir: boolean;
  size: number;
  modified_ms: number;
  extension?: string;
  is_hidden?: boolean;
  is_sensitive?: boolean;
}

interface ProjectSummary {
  root: string;
  detected_stacks: string[];
  config_files: string[];
  sensitive_files: string[];
  total_files_sampled: number;
}

const SENSITIVE_PATTERNS = [
  /\.env/i,
  /id_rsa/i,
  /\.pem$/i,
  /\.key$/i,
  /secret/i,
  /credentials/i,
  /appsettings.*secrets/i,
  /\.pfx$/i,
];

function isSensitive(name: string): boolean {
  return SENSITIVE_PATTERNS.some((p) => p.test(name));
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

export function FileExplorer() {
  const openTool = useAppStore((s) => s.openTool);
  const dispatchHandoff = usePlatformStore((s) => s.dispatchHandoff);
  const activeProfile = usePlatformStore((s) => s.activeProfile);

  const initialPath = activeProfile?.path || "D:\\WORK ZONE\\MY PROJ\\DEV HELPER TOOL\\DEVHELPER";
  const [currentPath, setCurrentPath] = useState<string>(initialPath);
  const [pathInput, setPathInput] = useState<string>(initialPath);
  const [history, setHistory] = useState<string[]>([initialPath]);
  const [historyIdx, setHistoryIdx] = useState<number>(0);
  const [editPathDirectly, setEditPathDirectly] = useState(false);

  const [entries, setEntries] = useState<WorkspaceEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [stackInfo, setStackInfo] = useState<ProjectSummary | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedFile, setSelectedFile] = useState<WorkspaceEntry | null>(null);
  const [fileContent, setFileContent] = useState<string>("");
  const [isEditing, setIsEditing] = useState(false);
  const [editContent, setEditContent] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<WorkspaceEntry | null>(null);
  const [renameTarget, setRenameTarget] = useState<WorkspaceEntry | null>(null);
  const [renameText, setRenameText] = useState("");
  const [newFileModal, setNewFileModal] = useState(false);
  const [newFileName, setNewFileName] = useState("");
  const [isCreatingDir, setIsCreatingDir] = useState(false);

  // Sync with active profile root path if available
  useEffect(() => {
    if (activeProfile?.path) {
      setCurrentPath(activeProfile.path);
      setPathInput(activeProfile.path);
      setHistory([activeProfile.path]);
      setHistoryIdx(0);
    }
  }, [activeProfile]);

  const loadDirectory = useCallback(async (dirPath: string, pushHistory = true) => {
    setLoading(true);
    setSelectedFile(null);
    setFileContent("");
    setIsEditing(false);
    try {
      if (isTauri()) {
        const items = await invokeNative<WorkspaceEntry[]>("list_dir_entries", { path: dirPath });
        setEntries(items);
        setCurrentPath(dirPath);
        setPathInput(dirPath);

        if (pushHistory) {
          setHistory((prev) => {
            const truncated = prev.slice(0, historyIdx + 1);
            if (truncated[truncated.length - 1] === dirPath) return truncated;
            return [...truncated, dirPath];
          });
          setHistoryIdx((prev) => prev + 1);
        }

        // Detect project stack
        try {
          const stack = await invokeNative<ProjectSummary>("detect_project_meta", { root: dirPath });
          setStackInfo(stack);
        } catch {
          setStackInfo(null);
        }
      } else {
        // Web simulation fallback
        setCurrentPath(dirPath);
        setPathInput(dirPath);
        if (pushHistory) {
          setHistory((prev) => [...prev.slice(0, historyIdx + 1), dirPath]);
          setHistoryIdx((prev) => prev + 1);
        }
        setEntries([
          { name: "src", path: `${dirPath}/src`, is_dir: true, size: 0, modified_ms: Date.now() },
          { name: "src-tauri", path: `${dirPath}/src-tauri`, is_dir: true, size: 0, modified_ms: Date.now() },
          { name: "docs", path: `${dirPath}/docs`, is_dir: true, size: 0, modified_ms: Date.now() },
          { name: "package.json", path: `${dirPath}/package.json`, is_dir: false, size: 2150, modified_ms: Date.now(), extension: "json" },
          { name: "tsconfig.json", path: `${dirPath}/tsconfig.json`, is_dir: false, size: 840, modified_ms: Date.now(), extension: "json" },
          { name: ".env.example", path: `${dirPath}/.env.example`, is_dir: false, size: 512, modified_ms: Date.now(), extension: "example" },
          { name: "README.md", path: `${dirPath}/README.md`, is_dir: false, size: 3410, modified_ms: Date.now(), extension: "md" },
        ]);
        setStackInfo({
          root: dirPath,
          detected_stacks: ["TypeScript", "React", "Rust", "Tauri", "Vite"],
          config_files: ["package.json", "Cargo.toml"],
          sensitive_files: [],
          total_files_sampled: 7,
        });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [historyIdx]);

  useEffect(() => {
    void loadDirectory(currentPath, false);
  }, [loadDirectory]);

  const openFile = async (entry: WorkspaceEntry) => {
    setSelectedFile(entry);
    setIsEditing(false);
    if (isTauri()) {
      try {
        const content = await invokeNative<string>("read_text_file", {
          path: entry.path,
          maxBytes: 250000,
        });
        setFileContent(content);
        setEditContent(content);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : String(err));
        setFileContent("(Binary or unreadable file format)");
        setEditContent("");
      }
    } else {
      const sample = `// Sample file content for ${entry.name}\n{\n  "name": "devhelper",\n  "status": "active"\n}`;
      setFileContent(sample);
      setEditContent(sample);
    }
  };

  const handleSaveFile = async () => {
    if (!selectedFile) return;
    try {
      if (isTauri()) {
        await invokeNative("fs_write_text_file", {
          path: selectedFile.path,
          content: editContent,
        });
      }
      setFileContent(editContent);
      setIsEditing(false);
      toast.success(`${selectedFile.name} saved successfully.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      if (isTauri()) {
        await invokeNative("fs_delete_path", {
          path: deleteTarget.path,
          confirmed: true,
        });
      }
      if (selectedFile?.path === deleteTarget.path) {
        setSelectedFile(null);
        setFileContent("");
      }
      toast.success(`${deleteTarget.name} removed.`);
      setDeleteTarget(null);
      void loadDirectory(currentPath, false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleRename = async () => {
    if (!renameTarget || !renameText.trim()) return;
    const sep = renameTarget.path.includes("\\") ? "\\" : "/";
    const parent = renameTarget.path.split(/[\\/]/).slice(0, -1).join(sep);
    const nextPath = `${parent}${sep}${renameText.trim()}`;
    try {
      if (isTauri()) {
        await invokeNative("fs_rename_path", {
          oldPath: renameTarget.path,
          newPath: nextPath,
        });
      }
      toast.success(`Renamed to ${renameText.trim()}`);
      setRenameTarget(null);
      setRenameText("");
      void loadDirectory(currentPath, false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCreateNew = async () => {
    if (!newFileName.trim()) return;
    const sep = currentPath.includes("\\") ? "\\" : "/";
    const targetPath = `${currentPath}${sep}${newFileName.trim()}`;
    try {
      if (isTauri()) {
        if (isCreatingDir) {
          await invokeNative("fs_create_dir", { path: targetPath });
        } else {
          await invokeNative("fs_write_text_file", {
            path: targetPath,
            content: "",
          });
        }
      }
      toast.success(`${newFileName} created successfully.`);
      setNewFileModal(false);
      setNewFileName("");
      void loadDirectory(currentPath, false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const browseFolder = async () => {
    if (!isTauri()) return;
    try {
      const picked = await invokeNative<string | null>("pick_folder", { title: "Open Workspace Folder" });
      if (picked) void loadDirectory(picked, true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleOpenInGit = () => {
    dispatchHandoff({
      kind: "ai-prompt",
      prompt: `Inspect git repository status and branches at: ${currentPath}`,
      toolId: "git-workbench",
    });
    openTool("git-workbench");
    toast.success("Switched to Git Workbench");
  };

  const handleOpenInDiff = () => {
    if (!selectedFile || !fileContent) return;
    dispatchHandoff({
      kind: "code-diff",
      leftTitle: `${selectedFile.name} (Original)`,
      left: fileContent,
      rightTitle: `${selectedFile.name} (Modified)`,
      right: editContent || fileContent,
      language: selectedFile.extension || "typescript",
    });
    openTool("code-diff");
    toast.success(`Loaded ${selectedFile.name} into Code Diff Viewer`);
  };

  const handleSendToAi = () => {
    if (!selectedFile || !fileContent) return;
    dispatchHandoff({
      kind: "ai-prompt",
      prompt: `Please inspect the following file from workspace (${selectedFile.path}):\n\n\`\`\`${selectedFile.extension || ""}\n${fileContent.slice(0, 8000)}\n\`\`\`\n\nAnalyze this code, identify potential bugs or security issues, and suggest architectural enhancements.`,
      toolId: "ai-assistant",
    });
    openTool("ai-assistant");
    toast.success(`Sent ${selectedFile.name} to AI Assistant`);
  };

  const handleCleanWorkspace = () => {
    openTool("workspace-cleaner");
    toast.info("Navigated to Build Artifact Cleaner");
  };

  const handleOpenInTerminal = () => {
    dispatchHandoff({ kind: "open-terminal", cwd: currentPath });
    openTool("terminal");
  };

  const handleOpenInLogs = (targetPath: string, isDir = false) => {
    dispatchHandoff({ kind: "open-log", path: targetPath, isDir });
    openTool("log-viewer");
  };

  const handleInspectDb = () => {
    if (fileContent) {
      dispatchHandoff({
        kind: "sql-schema",
        ddl: fileContent,
        sourceName: selectedFile?.name || "Schema.sql",
      });
    }
    openTool("database-toolkit");
    toast.success("Opened Database Toolkit");
  };

  const handleCopyPath = (p: string) => {
    navigator.clipboard.writeText(p);
    toast.success("Copied path to clipboard");
  };

  const canGoBack = historyIdx > 0;
  const canGoForward = historyIdx < history.length - 1;

  const goBack = () => {
    if (canGoBack) {
      const prev = history[historyIdx - 1];
      setHistoryIdx((i) => i - 1);
      void loadDirectory(prev, false);
    }
  };

  const goForward = () => {
    if (canGoForward) {
      const next = history[historyIdx + 1];
      setHistoryIdx((i) => i + 1);
      void loadDirectory(next, false);
    }
  };

  const goUp = () => {
    const parts = currentPath.split(/[\\/]/).filter(Boolean);
    if (parts.length > 1) {
      parts.pop();
      let parent = parts.join("\\");
      if (parts.length === 1 && parts[0].includes(":")) parent += "\\";
      void loadDirectory(parent, true);
    }
  };

  const goHome = () => {
    const home = activeProfile?.path || "D:\\WORK ZONE\\MY PROJ\\DEV HELPER TOOL\\DEVHELPER";
    void loadDirectory(home, true);
  };

  const pathSegments = currentPath.split(/[\\/]/).filter(Boolean);
  const navigateToSegment = (idx: number) => {
    let segPath = "";
    if (pathSegments[0].includes(":")) {
      segPath = pathSegments.slice(0, idx + 1).join("\\");
      if (idx === 0) segPath += "\\";
    } else {
      segPath = "/" + pathSegments.slice(0, idx + 1).join("/");
    }
    void loadDirectory(segPath, true);
  };

  const QUICK_JUMPS = ["src", "src/components", "src/tools", "src-tauri", "docs"];
  const onQuickJump = (folder: string) => {
    const root = activeProfile?.path || "D:\\WORK ZONE\\MY PROJ\\DEV HELPER TOOL\\DEVHELPER";
    const target = `${root}\\${folder.replace(/\//g, "\\")}`;
    void loadDirectory(target, true);
  };

  const filteredEntries = entries.filter((e: WorkspaceEntry) =>
    e.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <ToolShell
      toolId="file-explorer"
      title="Intelligent Workspace File Explorer"
      description="Multi-tab project file manager with tech-stack detection, sensitive file guardrails, code preview, and AI integration."
    >
      <div className="flex flex-col gap-3">
        {/* Project Stack Detection & DevHelper Cross-Tool Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-card p-2.5 shadow-sm">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-primary" />
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Stack:
            </span>
            {stackInfo && stackInfo.detected_stacks.length > 0 ? (
              <div className="flex flex-wrap gap-1">
                {stackInfo.detected_stacks.map((s: string) => (
                  <Badge key={s} variant="outline" className="text-[11px] bg-primary/5 text-primary border-primary/20">
                    {s}
                  </Badge>
                ))}
              </div>
            ) : (
              <span className="text-xs text-muted-foreground font-mono">Workspace Loaded</span>
            )}
          </div>

          {/* DevHelper Direct Tool Utilization Actions */}
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              className="h-7 text-xs"
              onClick={handleOpenInTerminal}
              title="Open current directory in Terminal"
            >
              <TerminalSquare className="mr-1 h-3.5 w-3.5 text-sky-400" /> Terminal
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-7 text-xs"
              onClick={() => handleOpenInLogs(currentPath, true)}
              title="Scan logs in current folder"
            >
              <ScrollText className="mr-1 h-3.5 w-3.5 text-orange-400" /> Logs
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-7 text-xs"
              onClick={handleOpenInGit}
              title="Open current workspace directory in Git Workbench"
            >
              <GitBranch className="mr-1 h-3.5 w-3.5 text-emerald-500" /> Git Workbench
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-7 text-xs"
              onClick={handleCleanWorkspace}
              title="Open Build Artifact Cleaner"
            >
              <Eraser className="mr-1 h-3.5 w-3.5 text-amber-500" /> Cleaner
            </Button>
            {selectedFile && (
              <Button
                variant="outline"
                size="sm"
                className="h-7 text-xs"
                onClick={() => handleCopyPath(selectedFile.path)}
                title="Copy selected file absolute path"
              >
                <Copy className="mr-1 h-3.5 w-3.5" /> Copy Path
              </Button>
            )}
          </div>
        </div>

        {/* Browser-Style Navigation & Breadcrumb Bar */}
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border bg-card p-2">
          {/* Back & Forward Buttons */}
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 shrink-0"
            onClick={goBack}
            disabled={!canGoBack || loading}
            title="Go back (Alt+Left)"
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 shrink-0"
            onClick={goForward}
            disabled={!canGoForward || loading}
            title="Go forward (Alt+Right)"
          >
            <ArrowRight className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 shrink-0"
            onClick={goUp}
            disabled={loading}
            title="Go up to parent directory"
          >
            <ArrowUp className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 shrink-0"
            onClick={goHome}
            disabled={loading}
            title="Go to project home root"
          >
            <Home className="h-4 w-4 text-primary" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 shrink-0"
            onClick={() => void loadDirectory(currentPath, false)}
            disabled={loading}
            title="Refresh current folder"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </Button>

          {/* Interactive Breadcrumbs / Editable Path Box */}
          <div className="flex-1 min-w-[280px] flex items-center rounded-md border border-border bg-background px-2.5 py-1">
            <HardDrive className="h-3.5 w-3.5 text-muted-foreground mr-1.5 shrink-0" />
            {editPathDirectly ? (
              <input
                type="text"
                value={pathInput}
                autoFocus
                onChange={(e) => setPathInput(e.target.value)}
                onBlur={() => setEditPathDirectly(false)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    setEditPathDirectly(false);
                    void loadDirectory(pathInput, true);
                  } else if (e.key === "Escape") {
                    setEditPathDirectly(false);
                    setPathInput(currentPath);
                  }
                }}
                className="flex-1 bg-transparent text-xs font-mono outline-none"
                placeholder="Enter absolute directory path..."
              />
            ) : (
              <div className="flex-1 flex items-center gap-1 overflow-x-auto py-0.5 text-xs font-mono text-muted-foreground">
                {pathSegments.map((segment, idx) => (
                  <div key={idx} className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => navigateToSegment(idx)}
                      className="rounded px-1.5 py-0.5 font-medium text-foreground hover:bg-secondary hover:text-primary transition-colors"
                    >
                      {segment}
                    </button>
                    {idx < pathSegments.length - 1 && (
                      <ChevronRight className="h-3 w-3 text-muted-foreground/60 shrink-0" />
                    )}
                  </div>
                ))}
              </div>
            )}
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6 shrink-0 text-muted-foreground hover:text-foreground"
              onClick={() => setEditPathDirectly((v) => !v)}
              title={editPathDirectly ? "Save and browse" : "Edit path directly"}
            >
              <PenTool className="h-3 w-3" />
            </Button>
          </div>

          {/* Create File / Folder / Browse Actions */}
          {isTauri() && (
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs"
              onClick={() => void browseFolder()}
              title="Browse folder using OS picker"
            >
              <FolderOpen className="mr-1 h-3.5 w-3.5" /> Browse
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            className="h-8 text-xs"
            onClick={() => {
              setIsCreatingDir(false);
              setNewFileModal(true);
            }}
          >
            <FilePlus className="mr-1 h-3.5 w-3.5" /> File
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-8 text-xs"
            onClick={() => {
              setIsCreatingDir(true);
              setNewFileModal(true);
            }}
          >
            <FolderPlus className="mr-1 h-3.5 w-3.5" /> Folder
          </Button>
        </div>

        {/* Quick-Jump Folders Bar */}
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <span className="font-semibold text-[11px] uppercase tracking-wider text-muted-foreground">
            Quick Jump:
          </span>
          {QUICK_JUMPS.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => onQuickJump(f)}
              className="rounded-md border border-border/80 bg-background px-2 py-0.5 font-mono text-[11px] text-foreground transition-colors hover:bg-secondary hover:text-primary"
            >
              {f}
            </button>
          ))}
        </div>

        {/* Main Grid: File List & Inspector / Editor */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[500px]">
          {/* File Directory Listing */}
          <div className="lg:col-span-5 flex flex-col rounded-xl border border-border/80 bg-card overflow-hidden">
            <div className="flex items-center justify-between border-b border-border/70 p-2.5 bg-muted/30">
              <div className="relative flex-1 mr-2">
                <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  placeholder="Filter files..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="h-8 pl-8 text-xs"
                />
              </div>
              <div className="flex items-center gap-1 text-xs text-muted-foreground">
                <span>{filteredEntries.length} items</span>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto max-h-[550px] p-2 space-y-1">
              {filteredEntries.length === 0 ? (
                <div className="py-12 text-center text-xs text-muted-foreground">
                  No files found matching criteria
                </div>
              ) : (
                filteredEntries.map((entry: WorkspaceEntry) => {
                  const sensitive = entry.is_sensitive || isSensitive(entry.name);
                  const isSelected = selectedFile?.path === entry.path;
                  return (
                    <div
                      key={entry.path}
                      onClick={() => {
                        if (entry.is_dir) {
                          void loadDirectory(entry.path);
                        } else {
                          void openFile(entry);
                        }
                      }}
                      className={`group flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs transition-colors cursor-pointer select-none ${
                        isSelected
                          ? "bg-primary text-primary-foreground font-medium"
                          : "hover:bg-accent/60 text-foreground"
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {entry.is_dir ? (
                          <Folder className="h-4 w-4 shrink-0 text-amber-500 fill-amber-500/20" />
                        ) : sensitive ? (
                          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
                        ) : entry.extension && ["ts", "tsx", "js", "cs", "rs", "py"].includes(entry.extension) ? (
                          <FileCode className="h-4 w-4 shrink-0 text-blue-500" />
                        ) : (
                          <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                        )}
                        <span className="truncate">{entry.name}</span>
                        {sensitive && (
                          <Badge variant="destructive" className="h-4 px-1 text-[9px] uppercase font-bold tracking-wider">
                            Secret
                          </Badge>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {!entry.is_dir && (
                          <span className={`text-[10px] ${isSelected ? "text-primary-foreground/80" : "text-muted-foreground"}`}>
                            {formatBytes(entry.size)}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setRenameTarget(entry);
                            setRenameText(entry.name);
                          }}
                          className={`opacity-0 group-hover:opacity-100 p-1 hover:text-primary transition-opacity ${
                            isSelected ? "text-primary-foreground" : "text-muted-foreground"
                          }`}
                          title="Rename item"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeleteTarget(entry);
                          }}
                          className={`opacity-0 group-hover:opacity-100 p-1 hover:text-red-500 transition-opacity ${
                            isSelected ? "text-primary-foreground" : "text-muted-foreground"
                          }`}
                          title="Delete item"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* File Viewer & Editor */}
          <div className="lg:col-span-7 flex flex-col rounded-xl border border-border/80 bg-card overflow-hidden">
            {selectedFile ? (
              <>
                <div className="flex flex-wrap items-center justify-between border-b border-border/70 p-3 bg-muted/30">
                  <div className="flex items-center gap-2">
                    <FileCode className="h-4 w-4 text-primary" />
                    <div>
                      <h4 className="text-xs font-semibold leading-none">{selectedFile.name}</h4>
                      <p className="text-[10px] text-muted-foreground font-mono mt-0.5 truncate max-w-[320px]">
                        {selectedFile.path}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {isSensitive(selectedFile.name) && (
                      <Badge variant="destructive" className="text-[10px] gap-1">
                        <AlertTriangle className="h-3 w-3" /> Sensitive Content
                      </Badge>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 text-xs"
                      onClick={handleSendToAi}
                      title="Send file content to AI Assistant"
                    >
                      <Sparkles className="mr-1 h-3.5 w-3.5 text-primary" /> AI Assistant
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 text-xs"
                      onClick={handleOpenInDiff}
                      title="Open in Code Diff Viewer"
                    >
                      <Code2 className="mr-1 h-3.5 w-3.5" /> Diff
                    </Button>
                    {selectedFile.extension && ["log", "txt", "out", "err"].includes(selectedFile.extension.toLowerCase()) && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs"
                        onClick={() => handleOpenInLogs(selectedFile.path, false)}
                        title="Open in Log Viewer"
                      >
                        <ScrollText className="mr-1 h-3.5 w-3.5 text-orange-400" /> Log Viewer
                      </Button>
                    )}
                    {selectedFile.extension && ["sql", "sqlite", "db"].includes(selectedFile.extension.toLowerCase()) && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs"
                        onClick={handleInspectDb}
                        title="Inspect in Database Studio"
                      >
                        <Database className="mr-1 h-3.5 w-3.5 text-indigo-400" /> DB Studio
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 text-xs"
                      onClick={() => handleCopyPath(selectedFile.path)}
                      title="Copy full path"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </Button>
                    {isEditing ? (
                      <Button size="sm" className="h-7 text-xs" onClick={handleSaveFile}>
                        Save
                      </Button>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs"
                        onClick={() => setIsEditing(true)}
                      >
                        <Edit3 className="mr-1 h-3.5 w-3.5" /> Edit
                      </Button>
                    )}
                  </div>
                </div>

                <div className="flex-1 p-3 bg-background/50">
                  {isEditing ? (
                    <textarea
                      value={editContent}
                      onChange={(e) => setEditContent(e.target.value)}
                      className="h-full min-h-[460px] w-full resize-none bg-transparent font-mono text-xs text-foreground outline-none"
                    />
                  ) : (
                    <pre className="h-full min-h-[460px] max-h-[550px] overflow-auto whitespace-pre font-mono text-xs text-foreground select-text">
                      {fileContent || "(Empty file)"}
                    </pre>
                  )}
                </div>
              </>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-muted-foreground">
                <File className="h-12 w-12 stroke-[1.2] mb-3 text-muted-foreground/40" />
                <h4 className="text-sm font-semibold">No File Selected</h4>
                <p className="text-xs text-muted-foreground max-w-sm mt-1">
                  Select a file from the workspace tree to inspect its contents, edit, compare diffs, or send it to the AI Copilot.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Confirm Delete Dialog */}
        {deleteTarget && (
          <ConfirmDialog
            open={Boolean(deleteTarget)}
            title={`Delete ${deleteTarget.is_dir ? "Directory" : "File"}`}
            description={`Are you sure you want to permanently delete "${deleteTarget.name}"? This action cannot be undone.`}
            confirmLabel="Delete Permanently"
            destructive
            onConfirm={handleDelete}
            onCancel={() => setDeleteTarget(null)}
          />
        )}

        {/* Rename Dialog */}
        {renameTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-sm rounded-xl border border-border bg-card p-5 shadow-xl">
              <h3 className="text-sm font-semibold mb-2">Rename {renameTarget.is_dir ? "Folder" : "File"}</h3>
              <p className="text-xs text-muted-foreground mb-4">Rename "{renameTarget.name}"</p>
              <Input
                autoFocus
                value={renameText}
                onChange={(e) => setRenameText(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && void handleRename()}
                className="text-xs mb-4"
              />
              <div className="flex justify-end gap-2">
                <Button variant="ghost" size="sm" onClick={() => setRenameTarget(null)}>Cancel</Button>
                <Button size="sm" onClick={() => void handleRename()}>Rename</Button>
              </div>
            </div>
          </div>
        )}

        {/* Create File / Folder Dialog */}
        {newFileModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-sm rounded-xl border border-border bg-card p-5 shadow-xl">
              <h3 className="text-sm font-semibold mb-2">
                Create New {isCreatingDir ? "Directory" : "File"}
              </h3>
              <p className="text-xs text-muted-foreground mb-4">
                Enter name for the new item in {currentPath}
              </p>
              <Input
                autoFocus
                placeholder={isCreatingDir ? "new_folder" : "filename.ts"}
                value={newFileName}
                onChange={(e) => setNewFileName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && void handleCreateNew()}
                className="text-xs mb-4"
              />
              <div className="flex justify-end gap-2">
                <Button variant="ghost" size="sm" onClick={() => setNewFileModal(false)}>
                  Cancel
                </Button>
                <Button size="sm" onClick={handleCreateNew}>
                  Create
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </ToolShell>
  );
}
