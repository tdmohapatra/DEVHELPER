import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Eye,
  EyeOff,
  FilePlus2,
  FolderOpen,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { NativeNotice } from "@/components/NativeNotice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { CopyButton } from "@/components/CopyButton";
import { toast } from "@/components/ui/toast";
import { invokeNative, isTauri } from "@/lib/platform";
import { usePlatformStore } from "@/stores/usePlatformStore";

interface EnvEntry {
  key: string;
  value: string;
  line: number;
  sensitive: boolean;
}

interface EnvFileInfo {
  path: string;
  name: string;
  entries: EnvEntry[];
}

export function EnvVaultTool() {
  const { activeProfile, setToolSnapshot } = usePlatformStore();

  const [rootPath, setRootPath] = useState(
    () => activeProfile?.path || "D:\\WORK ZONE\\MY PROJ\\DEV HELPER TOOL\\DEVHELPER",
  );
  const [envFiles, setEnvFiles] = useState<EnvFileInfo[]>([]);
  const [vaultKeys, setVaultKeys] = useState<string[]>([]);
  const [revealed, setRevealed] = useState(false);
  const [vaultKeyName, setVaultKeyName] = useState("");
  const [vaultSecretVal, setVaultSecretVal] = useState("");
  const [loadedSecret, setLoadedSecret] = useState<{ key: string; value: string } | null>(null);
  const [filter, setFilter] = useState("");

  const refreshAll = useCallback(async () => {
    if (!isTauri()) return;
    try {
      const [envs, vKeys] = await Promise.all([
        invokeNative<EnvFileInfo[]>("scan_env_files", { root: rootPath }).catch(() => []),
        invokeNative<string[]>("vault_list_keys").catch(() => []),
      ]);
      setEnvFiles(envs);
      setVaultKeys(vKeys);
      setToolSnapshot("env-vault", {
        summary: `${envs.length} .env files & ${vKeys.length} DPAPI vault secrets`,
        payload: envs.map((f) => `${f.name}: ${f.entries.map((e) => e.key).join(", ")}`).join("\n"),
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  }, [rootPath, setToolSnapshot]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const allMatrixKeys = useMemo(() => {
    const set = new Set<string>();
    for (const f of envFiles) {
      for (const e of f.entries) set.add(e.key);
    }
    const q = filter.trim().toLowerCase();
    return Array.from(set)
      .filter((k) => !q || k.toLowerCase().includes(q))
      .sort();
  }, [envFiles, filter]);

  const generateEnvExample = async (srcFile: EnvFileInfo) => {
    if (!isTauri()) return;
    const content = srcFile.entries
      .map((e) => `${e.key}=${e.sensitive ? "" : e.value}`)
      .join("\n")
      .concat("\n");
    const targetPath = srcFile.path.replace(/\.env.*$/, ".env.example");
    try {
      await invokeNative("fs_write_text_file", { path: targetPath, content });
      toast.success(`Wrote sanitized ${targetPath}`);
      await refreshAll();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const saveVaultSecret = async () => {
    if (!vaultKeyName.trim()) return toast.error("Enter a secret key name");
    try {
      await invokeNative("vault_set_secret", { key: vaultKeyName.trim(), value: vaultSecretVal });
      toast.success(`Saved "${vaultKeyName.trim()}" to Windows DPAPI Vault`);
      setVaultKeyName("");
      setVaultSecretVal("");
      await refreshAll();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const readVaultSecret = async (key: string) => {
    try {
      const value = await invokeNative<string | null>("vault_get_secret", { key });
      setLoadedSecret({ key, value: value ?? "" });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const deleteVaultSecret = async (key: string) => {
    try {
      await invokeNative("vault_delete_secret", { key });
      if (loadedSecret?.key === key) setLoadedSecret(null);
      toast.success(`Deleted "${key}" from Vault`);
      await refreshAll();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <ToolShell
      toolId="env-vault"
      title=".env Diff & Windows DPAPI Secrets Vault"
      description="Compare .env files across environments, spot missing keys, generate sanitized .env.example files, and store encrypted local secrets via Windows DPAPI."
      requiresNative
      fullBleed
      actions={
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant="outline" onClick={() => setRevealed((v) => !v)}>
            {revealed ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
            {revealed ? "Mask Secrets" : "Reveal Values"}
          </Button>
          <Button size="sm" variant="outline" onClick={() => void refreshAll()}>
            <RefreshCw className="size-3.5" /> Refresh
          </Button>
        </div>
      }
    >
      <div className="flex h-full min-h-0 flex-col">
        {!isTauri() && (
          <div className="p-3 pb-0">
            <NativeNotice what=".env scanner and DPAPI encrypted secrets vault" />
          </div>
        )}

        <div className="flex flex-wrap gap-2 border-b border-border bg-card/40 p-3">
          <Input
            value={rootPath}
            onChange={(e) => setRootPath(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void refreshAll()}
            placeholder="Workspace root folder"
            className="h-8 min-w-[260px] flex-1 font-mono text-xs"
          />
          {isTauri() && (
            <Button
              size="sm"
              variant="outline"
              className="h-8"
              onClick={async () => {
                const picked = await invokeNative<string | null>("pick_folder", { title: "Select Workspace Root" });
                if (picked) setRootPath(picked);
              }}
            >
              <FolderOpen className="size-3.5" /> Browse
            </Button>
          )}
          <Input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter keys…"
            className="h-8 w-52 text-xs"
          />
        </div>

        <div className="grid min-h-0 flex-1 lg:grid-cols-[1fr_380px]">
          {/* Env Comparison Matrix */}
          <div className="flex min-h-0 flex-col border-r border-border p-3 gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold">Discovered .env Files ({envFiles.length})</span>
              {envFiles.map((f) => (
                <Button key={f.path} size="sm" variant="outline" className="h-6 px-2 text-[11px]" onClick={() => void generateEnvExample(f)}>
                  <FilePlus2 className="size-3" /> Export .env.example from {f.name}
                </Button>
              ))}
            </div>

            <div className="min-h-0 flex-1 overflow-auto rounded-md border border-border">
              {envFiles.length === 0 ? (
                <div className="py-12 text-center text-xs text-muted-foreground">
                  No `.env` files found under `{rootPath}`.
                </div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-muted/60 text-[11px] text-muted-foreground">
                    <tr>
                      <th className="px-2.5 py-2 font-mono">Key</th>
                      {envFiles.map((f) => (
                        <th key={f.path} className="px-2.5 py-2 font-mono">
                          {f.name} ({f.entries.length})
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {allMatrixKeys.map((k) => (
                      <tr key={k} className="hover:bg-secondary/40">
                        <td className="px-2.5 py-1.5 font-mono font-medium">{k}</td>
                        {envFiles.map((f) => {
                          const entry = f.entries.find((e) => e.key === k);
                          if (!entry) {
                            return (
                              <td key={f.path} className="px-2.5 py-1.5">
                                <Badge variant="destructive" className="text-[10px]">missing</Badge>
                              </td>
                            );
                          }
                          const masked = entry.sensitive && !revealed;
                          return (
                            <td key={f.path} className="max-w-[240px] truncate px-2.5 py-1.5 font-mono text-[11px]">
                              {masked ? "••••••••••••" : entry.value || <span className="text-amber-400">(empty)</span>}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {/* Windows DPAPI Vault */}
          <div className="flex min-h-0 flex-col bg-card/30 p-3 gap-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="size-4 text-emerald-400" />
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Encrypted DPAPI Vault ({vaultKeys.length})
              </h3>
            </div>

            <div className="space-y-1.5 rounded-md border border-border bg-card p-2.5">
              <Input
                value={vaultKeyName}
                onChange={(e) => setVaultKeyName(e.target.value)}
                placeholder="Secret name (e.g. prod-db-password)"
                className="h-8 font-mono text-xs"
              />
              <Input
                type="password"
                value={vaultSecretVal}
                onChange={(e) => setVaultSecretVal(e.target.value)}
                placeholder="Secret value"
                className="h-8 font-mono text-xs"
              />
              <Button size="sm" className="w-full" onClick={() => void saveVaultSecret()}>
                <Lock className="size-3.5" /> Encrypt &amp; Store Secret
              </Button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto space-y-1">
              {vaultKeys.map((k) => (
                <div key={k} className="flex items-center gap-1.5 rounded border border-border/60 bg-card/60 px-2.5 py-1.5 text-xs">
                  <KeyRound className="size-3.5 text-amber-400 shrink-0" />
                  <span className="flex-1 truncate font-mono">{k}</span>
                  <Button size="sm" variant="ghost" className="h-6 px-2 text-[11px]" onClick={() => void readVaultSecret(k)}>
                    Read
                  </Button>
                  <Button size="icon" variant="ghost" className="size-6 text-destructive" onClick={() => void deleteVaultSecret(k)}>
                    <Trash2 className="size-3" />
                  </Button>
                </div>
              ))}
              {vaultKeys.length === 0 && (
                <p className="py-6 text-center text-xs text-muted-foreground">No secrets stored yet in encrypted DPAPI vault.</p>
              )}
            </div>

            {loadedSecret && (
              <div className="rounded-md border border-emerald-500/40 bg-emerald-500/10 p-2.5 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-semibold">{loadedSecret.key}</span>
                  <CopyButton value={loadedSecret.value} size="sm" variant="ghost" />
                </div>
                <div className="break-all font-mono text-[11px]">{loadedSecret.value}</div>
              </div>
            )}
          </div>
        </div>
      </div>
    </ToolShell>
  );
}
