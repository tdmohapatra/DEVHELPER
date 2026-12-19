import { useEffect, useState } from "react";
import {
  RefreshCw,
  Play,
  Square,
  RotateCw,
  FileText,
  Trash2,
  Terminal,
  Pause,
  HardDrive,
  Network,
  Info,
  Hammer,
  Layers,
  AlertTriangle,
  FolderOpen,
  Radio,
} from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { CopyButton } from "@/components/CopyButton";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { NativeNotice } from "@/components/NativeNotice";
import { invokeNative, isTauri } from "@/lib/platform";
import { useProjectStore } from "@/stores/useProjectStore";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

interface Container { id: string; name: string; image: string; status: string; ports: string; }
interface Image { repository: string; tag: string; id: string; size: string; }
interface Volume { driver: string; name: string; mountpoint: string; }
interface DockerNet { id: string; name: string; driver: string; scope: string; }
interface SysInfo { version: string; info: string; }

type Tab = "containers" | "images" | "volumes" | "networks" | "compose" | "system" | "cicd";

const DEVOPS_TEMPLATES: { id: string; title: string; desc: string; code: string }[] = [
  {
    id: "gha-dotnet",
    title: "GitHub Actions (.NET + Docker)",
    desc: "Build, test, and push Docker image on push to main.",
    code: `name: CI-CD
on:
  push:
    branches: [ main ]
jobs:
  build-test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-dotnet@v4
        with:
          dotnet-version: '10.0.x'
      - run: dotnet restore
      - run: dotnet test --configuration Release --no-restore
      - run: docker build -t myapp:\${{ github.sha }} .`,
  },
  {
    id: "gitlab-ci",
    title: "GitLab CI/CD Pipeline",
    desc: "Test, build container image, and deploy stage.",
    code: `stages: [test, build, deploy]

test_job:
  stage: test
  image: mcr.microsoft.com/dotnet/sdk:10.0
  script:
    - dotnet test --configuration Release

docker_build:
  stage: build
  image: docker:27
  script:
    - docker build -t $CI_REGISTRY_IMAGE:$CI_COMMIT_SHORT_SHA .
    - docker push $CI_REGISTRY_IMAGE:$CI_COMMIT_SHORT_SHA`,
  },
  {
    id: "azdo",
    title: "Azure DevOps Pipeline",
    desc: "Build, test, and publish artifacts on Ubuntu agent.",
    code: `trigger:
  - main
pool:
  vmImage: 'ubuntu-latest'
steps:
  - task: UseDotNet@2
    inputs:
      version: '10.0.x'
  - script: dotnet test --configuration Release
    displayName: 'Run Tests'
  - task: Docker@2
    inputs:
      command: 'buildAndPush'
      repository: 'devhelper-api'`,
  },
  {
    id: "jenkins",
    title: "Jenkinsfile (Declarative)",
    desc: "Multi-stage Jenkins build, test, and Docker package.",
    code: `pipeline {
  agent any
  stages {
    stage('Build & Test') {
      steps {
        sh 'npm ci && npm test'
      }
    }
    stage('Package') {
      steps {
        sh 'docker build -t app:$BUILD_NUMBER .'
      }
    }
  }
}`,
  },
];

export function DockerTool() {
  const [tab, setTab] = useState<Tab>("containers");
  const [containers, setContainers] = useState<Container[]>([]);
  const [images, setImages] = useState<Image[]>([]);
  const [volumes, setVolumes] = useState<Volume[]>([]);
  const [networks, setNetworks] = useState<DockerNet[]>([]);
  const [sysInfo, setSysInfo] = useState<SysInfo | null>(null);
  const [logs, setLogs] = useState<{ id: string; name: string; text: string } | null>(null);
  const [logTail, setLogTail] = useState<number>(250);
  const [liveTail, setLiveTail] = useState(false);
  const [execTarget, setExecTarget] = useState<{ id: string; name: string } | null>(null);
  const [execCmd, setExecCmd] = useState("ls -la");
  const [execOut, setExecOut] = useState("");
  const [runImage, setRunImage] = useState("");
  const [runName, setRunName] = useState("");
  const [runPorts, setRunPorts] = useState("");
  const [buildPath, setBuildPath] = useState(".");
  const [buildTag, setBuildTag] = useState("");
  const activeProject = useProjectStore((s) => s.profiles.find((p) => p.id === s.activeId));
  const [composeDir, setComposeDir] = useState(() => activeProject?.dockerComposeDir ?? "");
  const [composeOut, setComposeOut] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [confirmAction, setConfirmAction] = useState<{ title: string; desc: string; run: () => Promise<void> } | null>(null);

  const refresh = async () => {
    if (!isTauri()) return;
    setLoading(true);
    setError("");
    try {
      const [ps, imgs, vols, nets] = await Promise.all([
        invokeNative<Container[]>("docker_ps"),
        invokeNative<Image[]>("docker_images"),
        invokeNative<Volume[]>("docker_volumes").catch(() => []),
        invokeNative<DockerNet[]>("docker_networks").catch(() => []),
      ]);
      setContainers(ps);
      setImages(imgs);
      setVolumes(vols);
      setNetworks(nets);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void refresh(); }, []);

  const loadSysInfo = async () => {
    if (!isTauri()) return;
    try {
      setSysInfo(await invokeNative<SysInfo>("docker_version_info"));
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const action = async (act: string, id: string, name: string) => {
    try {
      await invokeNative("docker_action", { action: act, id });
      toast.success(`${act} ${name}`);
      void refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const showLogs = async (id: string, name: string, tail = logTail) => {
    try {
      const text = await invokeNative<string>("docker_logs", { id, tail });
      setLogs({ id, name, text });
    } catch (e) {
      toast.error((e as Error).message);
      setLiveTail(false);
    }
  };

  useEffect(() => {
    if (!liveTail || !logs || !isTauri()) return;
    const timer = setInterval(() => {
      void invokeNative<string>("docker_logs", { id: logs.id, tail: logTail })
        .then((text) => setLogs((prev) => (prev && prev.id === logs.id ? { ...prev, text } : prev)))
        .catch(() => setLiveTail(false));
    }, 2000);
    return () => clearInterval(timer);
  }, [liveTail, logs?.id, logTail]);

  const browseFolder = async (setter: (path: string) => void) => {
    if (!isTauri()) return;
    try {
      const picked = await invokeNative<string | null>("pick_media_folder");
      if (picked) setter(picked);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const runExec = async () => {
    if (!execTarget || !execCmd.trim()) return;
    try {
      const out = await invokeNative<string>("docker_exec", { id: execTarget.id, command: execCmd });
      setExecOut(out || "(no output)");
    } catch (e) {
      setExecOut(`Error: ${(e as Error).message}`);
    }
  };

  const runNewContainer = async () => {
    if (!runImage.trim()) return toast.error("Enter an image name");
    try {
      const out = await invokeNative<string>("docker_run", { image: runImage, name: runName || null, ports: runPorts || null });
      toast.success(`Started container: ${out.slice(0, 12)}`);
      setRunImage("");
      setRunName("");
      setRunPorts("");
      void refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const buildImage = async () => {
    if (!buildPath.trim() || !buildTag.trim()) return toast.error("Context path and tag are required");
    setLoading(true);
    try {
      const out = await invokeNative<string>("docker_build", { contextPath: buildPath, tag: buildTag });
      setComposeOut(out);
      toast.success(`Built ${buildTag}`);
      void refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const runCompose = async (act: string) => {
    if (!composeDir.trim()) return toast.error("Enter directory containing docker-compose.yml");
    setLoading(true);
    try {
      const out = await invokeNative<string>("docker_compose", { cwd: composeDir, action: act });
      setComposeOut(out || `docker compose ${act} completed.`);
      toast.success(`Compose ${act} done`);
      void refresh();
    } catch (e) {
      setComposeOut(`Error: ${(e as Error).message}`);
      toast.error("Compose command failed");
    } finally {
      setLoading(false);
    }
  };

  const prune = (target: string, label: string) => {
    setConfirmAction({
      title: `Docker ${label}?`,
      desc: `This will permanently remove unused Docker ${target}. This action cannot be undone.`,
      run: async () => {
        const out = await invokeNative<string>("docker_prune", { target });
        toast.success(out.split("\n")[0] || `Pruned ${target}`);
        void refresh();
      },
    });
  };

  const running = (s: string) => s.toLowerCase().startsWith("up");

  return (
    <ToolShell
      toolId="docker"
      title="Docker & DevOps Command Center"
      description="Manage containers, images, volumes, networks, Compose stacks, cleanup, and CI/CD pipelines."
      requiresNative
      actions={
        <Button size="sm" variant="outline" onClick={refresh} disabled={!isTauri() || loading}>
          <RefreshCw className={cn(loading && "animate-spin")} /> Refresh
        </Button>
      }
    >
      {!isTauri() && <NativeNotice what="Docker control" />}
      {error && <div className="mb-3 rounded-md border border-destructive/40 bg-destructive/10 p-2 text-sm text-destructive">{error}</div>}

      <div className="mb-3 flex flex-wrap gap-1 border-b border-border">
        {(
          [
            ["containers", `Containers (${containers.length})`],
            ["images", `Images (${images.length})`],
            ["volumes", `Volumes (${volumes.length})`],
            ["networks", `Networks (${networks.length})`],
            ["compose", "Compose & Build"],
            ["system", "Info & Cleanup"],
            ["cicd", "CI/CD Pipelines"],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => {
              setTab(id);
              if (id === "system" && !sysInfo) void loadSysInfo();
            }}
            className={cn(
              "px-3 py-1.5 text-xs font-medium",
              tab === id ? "border-b-2 border-primary text-primary" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "containers" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end gap-2 rounded-md border border-border bg-card/40 p-3">
            <label className="flex flex-col gap-1 text-xs">
              <span className="text-muted-foreground">Run Image (e.g. redis:7-alpine)</span>
              <Input className="h-8 w-48 text-xs font-mono" value={runImage} onChange={(e) => setRunImage(e.target.value)} placeholder="nginx:alpine" />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="text-muted-foreground">Container Name</span>
              <Input className="h-8 w-36 text-xs" value={runName} onChange={(e) => setRunName(e.target.value)} placeholder="my-web" />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="text-muted-foreground">Ports (comma separated)</span>
              <Input className="h-8 w-36 text-xs font-mono" value={runPorts} onChange={(e) => setRunPorts(e.target.value)} placeholder="8080:80" />
            </label>
            <Button size="sm" onClick={runNewContainer} disabled={!isTauri()}><Play className="size-3.5" /> docker run -d</Button>
          </div>

          <div className="overflow-auto rounded-md border border-border">
            <table className="w-full text-sm">
              <thead className="border-b border-border text-left text-xs text-muted-foreground">
                <tr><th className="px-3 py-2">Name</th><th className="px-3 py-2">Image</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Ports</th><th className="px-3 py-2">Actions</th></tr>
              </thead>
              <tbody className="divide-y divide-border">
                {containers.map((c) => (
                  <tr key={c.id}>
                    <td className="px-3 py-1.5 font-medium">{c.name}</td>
                    <td className="px-3 py-1.5 font-mono text-xs">{c.image}</td>
                    <td className="px-3 py-1.5"><Badge variant={running(c.status) ? "success" : "secondary"}>{c.status}</Badge></td>
                    <td className="px-3 py-1.5 font-mono text-xs">{c.ports}</td>
                    <td className="px-3 py-1.5">
                      <div className="flex gap-1">
                        {running(c.status)
                          ? <Button size="icon" variant="ghost" className="h-7 w-7" title="Stop" onClick={() => action("stop", c.id, c.name)}><Square className="size-3.5" /></Button>
                          : <Button size="icon" variant="ghost" className="h-7 w-7" title="Start" onClick={() => action("start", c.id, c.name)}><Play className="size-3.5" /></Button>}
                        <Button size="icon" variant="ghost" className="h-7 w-7" title="Restart" onClick={() => action("restart", c.id, c.name)}><RotateCw className="size-3.5" /></Button>
                        <Button size="icon" variant="ghost" className="h-7 w-7" title="Pause" onClick={() => action("pause", c.id, c.name)}><Pause className="size-3.5" /></Button>
                        <Button size="icon" variant="ghost" className="h-7 w-7" title="Logs" onClick={() => showLogs(c.id, c.name)}><FileText className="size-3.5" /></Button>
                        <Button size="icon" variant="ghost" className="h-7 w-7" title="Exec command" onClick={() => { setExecTarget({ id: c.id, name: c.name }); setExecOut(""); }}><Terminal className="size-3.5" /></Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 text-destructive"
                          title="Remove container"
                          onClick={() => setConfirmAction({
                            title: `Remove container ${c.name}?`,
                            desc: "Runs `docker rm -f` and permanently destroys the container.",
                            run: () => action("rm", c.id, c.name),
                          })}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
                {containers.length === 0 && <tr><td colSpan={5} className="px-3 py-4 text-center text-muted-foreground">{isTauri() ? "No containers." : "—"}</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "images" && (
        <div className="overflow-auto rounded-md border border-border">
          <table className="w-full text-sm">
            <thead className="border-b border-border text-left text-xs text-muted-foreground">
              <tr><th className="px-3 py-2">Repository</th><th className="px-3 py-2">Tag</th><th className="px-3 py-2">ID</th><th className="px-3 py-2">Size</th><th className="px-3 py-2">Actions</th></tr>
            </thead>
            <tbody className="divide-y divide-border font-mono text-xs">
              {images.map((im, i) => (
                <tr key={`${im.id}-${i}`}>
                  <td className="px-3 py-1.5">{im.repository}</td>
                  <td className="px-3 py-1.5">{im.tag}</td>
                  <td className="px-3 py-1.5">{im.id}</td>
                  <td className="px-3 py-1.5">{im.size}</td>
                  <td className="px-3 py-1.5">
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7 text-destructive"
                      title="Remove image"
                      onClick={() => setConfirmAction({
                        title: `Remove image ${im.repository}:${im.tag}?`,
                        desc: "Runs `docker rmi` on this image ID.",
                        run: () => action("rmi", im.id, `${im.repository}:${im.tag}`),
                      })}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </td>
                </tr>
              ))}
              {images.length === 0 && <tr><td colSpan={5} className="px-3 py-4 text-center text-muted-foreground">{isTauri() ? "No images." : "—"}</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {tab === "volumes" && (
        <div className="overflow-auto rounded-md border border-border">
          <table className="w-full text-sm">
            <thead className="border-b border-border text-left text-xs text-muted-foreground">
              <tr><th className="px-3 py-2">Driver</th><th className="px-3 py-2">Volume Name</th><th className="px-3 py-2">Mountpoint</th><th className="px-3 py-2">Actions</th></tr>
            </thead>
            <tbody className="divide-y divide-border font-mono text-xs">
              {volumes.map((v) => (
                <tr key={v.name}>
                  <td className="px-3 py-1.5"><HardDrive className="inline size-3 mr-1" />{v.driver}</td>
                  <td className="px-3 py-1.5">{v.name}</td>
                  <td className="px-3 py-1.5 truncate max-w-md">{v.mountpoint}</td>
                  <td className="px-3 py-1.5">
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7 text-destructive"
                      title="Remove volume"
                      onClick={() => setConfirmAction({
                        title: `Remove volume ${v.name}?`,
                        desc: "Runs `docker volume rm` and permanently deletes unused volume data.",
                        run: () => action("rm-volume", v.name, v.name),
                      })}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </td>
                </tr>
              ))}
              {volumes.length === 0 && <tr><td colSpan={4} className="px-3 py-4 text-center text-muted-foreground">No volumes.</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {tab === "networks" && (
        <div className="overflow-auto rounded-md border border-border">
          <table className="w-full text-sm">
            <thead className="border-b border-border text-left text-xs text-muted-foreground">
              <tr><th className="px-3 py-2">ID</th><th className="px-3 py-2">Name</th><th className="px-3 py-2">Driver</th><th className="px-3 py-2">Scope</th><th className="px-3 py-2">Actions</th></tr>
            </thead>
            <tbody className="divide-y divide-border font-mono text-xs">
              {networks.map((n) => (
                <tr key={n.id}>
                  <td className="px-3 py-1.5">{n.id}</td>
                  <td className="px-3 py-1.5"><Network className="inline size-3 mr-1" />{n.name}</td>
                  <td className="px-3 py-1.5">{n.driver}</td>
                  <td className="px-3 py-1.5">{n.scope}</td>
                  <td className="px-3 py-1.5">
                    {!["bridge", "host", "none"].includes(n.name) && (
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 text-destructive"
                        title="Remove network"
                        onClick={() => setConfirmAction({
                          title: `Remove network ${n.name}?`,
                          desc: "Runs `docker network rm` on this network.",
                          run: () => action("rm-network", n.id, n.name),
                        })}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
              {networks.length === 0 && <tr><td colSpan={5} className="px-3 py-4 text-center text-muted-foreground">No networks.</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {tab === "compose" && (
        <div className="space-y-4">
          <div className="rounded-md border border-border p-4 space-y-3">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold"><Layers className="size-4" /> Docker Compose Runner</h3>
            <div className="flex flex-wrap items-center gap-2">
              <Input className="max-w-md font-mono text-xs" value={composeDir} onChange={(e) => setComposeDir(e.target.value)} placeholder="D:\Projects\my-stack (folder with docker-compose.yml)" />
              <Button size="sm" variant="outline" disabled={!isTauri()} onClick={() => void browseFolder(setComposeDir)} title="Browse folder">
                <FolderOpen className="size-3.5" /> Browse
              </Button>
              <Button size="sm" variant="outline" disabled={!isTauri()} onClick={() => runCompose("ps")}>compose ps</Button>
              <Button size="sm" disabled={!isTauri()} onClick={() => runCompose("up")}>compose up -d</Button>
              <Button size="sm" variant="outline" disabled={!isTauri()} onClick={() => runCompose("restart")}>restart</Button>
              <Button size="sm" variant="outline" disabled={!isTauri()} onClick={() => runCompose("logs")}>logs</Button>
              <Button
                size="sm"
                variant="destructive"
                disabled={!isTauri()}
                onClick={() => setConfirmAction({ title: "Docker Compose Down?", desc: "Stops and removes containers & networks in this compose stack.", run: () => runCompose("down") })}
              >
                compose down
              </Button>
            </div>
          </div>

          <div className="rounded-md border border-border p-4 space-y-3">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold"><Hammer className="size-4" /> Docker Image Build</h3>
            <div className="flex flex-wrap items-center gap-2">
              <Input className="max-w-sm font-mono text-xs" value={buildPath} onChange={(e) => setBuildPath(e.target.value)} placeholder="Context folder (e.g. D:\Projects\api)" />
              <Button size="sm" variant="outline" disabled={!isTauri()} onClick={() => void browseFolder(setBuildPath)} title="Browse folder">
                <FolderOpen className="size-3.5" />
              </Button>
              <Input className="w-48 font-mono text-xs" value={buildTag} onChange={(e) => setBuildTag(e.target.value)} placeholder="my-app:latest" />
              <Button size="sm" disabled={!isTauri()} onClick={buildImage}>docker build</Button>
            </div>
          </div>

          {composeOut && (
            <Textarea mono readOnly className="h-56 bg-muted/30 text-xs" value={composeOut} />
          )}
        </div>
      )}

      {tab === "system" && (
        <div className="space-y-4">
          <div className="rounded-md border border-destructive/40 bg-destructive/5 p-4 space-y-2">
            <div className="flex items-center gap-1.5 text-sm font-semibold text-destructive">
              <AlertTriangle className="size-4" /> Docker Cleanup (Destructive)
            </div>
            <p className="text-xs text-muted-foreground">All cleanup operations ask for confirmation before pruning unused resources.</p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" disabled={!isTauri()} onClick={() => prune("containers", "Prune Stopped Containers")}>Prune Containers</Button>
              <Button size="sm" variant="outline" disabled={!isTauri()} onClick={() => prune("images", "Prune Dangling Images")}>Prune Images</Button>
              <Button size="sm" variant="outline" disabled={!isTauri()} onClick={() => prune("volumes", "Prune Unused Volumes")}>Prune Volumes</Button>
              <Button size="sm" variant="outline" disabled={!isTauri()} onClick={() => prune("networks", "Prune Unused Networks")}>Prune Networks</Button>
              <Button size="sm" variant="destructive" disabled={!isTauri()} onClick={() => prune("system", "System Prune")}>System Prune</Button>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-sm font-semibold"><Info className="size-4" /> Docker Version &amp; Engine Info</span>
            <Button size="sm" variant="outline" disabled={!isTauri()} onClick={loadSysInfo}>Reload Info</Button>
          </div>
          {sysInfo && (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <Textarea mono readOnly className="h-64 bg-muted/30 text-xs" value={sysInfo.version} />
              <Textarea mono readOnly className="h-64 bg-muted/30 text-xs" value={sysInfo.info} />
            </div>
          )}
        </div>
      )}

      {tab === "cicd" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {DEVOPS_TEMPLATES.map((tpl) => (
            <div key={tpl.id} className="rounded-lg border border-border bg-card/50 p-3">
              <div className="mb-1 flex items-center justify-between">
                <div>
                  <div className="text-sm font-semibold">{tpl.title}</div>
                  <div className="text-xs text-muted-foreground">{tpl.desc}</div>
                </div>
                <CopyButton value={tpl.code} size="sm" variant="outline" />
              </div>
              <pre className="mono mt-2 max-h-60 overflow-auto rounded-md border border-border bg-secondary/40 p-2.5 text-xs">{tpl.code}</pre>
            </div>
          ))}
        </div>
      )}

      {execTarget && (
        <div className="mt-4 rounded-md border border-border p-3 space-y-2">
          <div className="flex items-center gap-2">
            <Terminal className="size-4 text-primary" />
            <span className="text-sm font-medium">Exec in {execTarget.name}</span>
            <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setExecTarget(null)}>Close</Button>
          </div>
          <div className="flex gap-2">
            <Input className="font-mono text-xs" value={execCmd} onChange={(e) => setExecCmd(e.target.value)} onKeyDown={(e) => e.key === "Enter" && runExec()} />
            <Button size="sm" onClick={runExec}>Run</Button>
          </div>
          {execOut && <Textarea mono readOnly className="h-44 bg-muted/30 text-xs" value={execOut} />}
        </div>
      )}

      {logs && (
        <div className="mt-4">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium">Logs — {logs.name}</span>
            <select
              value={logTail}
              onChange={(e) => {
                const next = Number(e.target.value);
                setLogTail(next);
                void showLogs(logs.id, logs.name, next);
              }}
              className="h-7 rounded border border-input bg-transparent px-1.5 text-xs"
            >
              {[100, 250, 500, 1000].map((n) => (
                <option key={n} value={n}>Tail {n}</option>
              ))}
            </select>
            <Button
              size="sm"
              variant={liveTail ? "default" : "outline"}
              className="h-7 px-2 text-xs"
              onClick={() => setLiveTail((v) => !v)}
            >
              <Radio className={cn("size-3", liveTail && "animate-pulse")} /> {liveTail ? "Live Tail On (2s)" : "Live Tail"}
            </Button>
            <CopyButton value={logs.text} size="sm" variant="ghost" />
            <Button size="sm" variant="ghost" className="ml-auto" onClick={() => { setLiveTail(false); setLogs(null); }}>Close</Button>
          </div>
          <Textarea mono readOnly className="h-64 bg-muted/30" value={logs.text} />
        </div>
      )}

      <ConfirmDialog
        open={!!confirmAction}
        title={confirmAction?.title ?? ""}
        description={confirmAction?.desc ?? ""}
        confirmLabel="Confirm"
        onConfirm={async () => {
          const act = confirmAction;
          setConfirmAction(null);
          if (act) await act.run();
        }}
        onCancel={() => setConfirmAction(null)}
      />
    </ToolShell>
  );
}
