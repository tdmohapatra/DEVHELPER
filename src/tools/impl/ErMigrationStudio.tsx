import { useMemo, useState } from "react";
import { AlertTriangle, Database, GitCompare, Key, Link2 } from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { CopyButton } from "@/components/CopyButton";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { toast } from "@/components/ui/toast";
import {
  compareSchemasAndGenerateMigration,
  erSchemaToMermaid,
  parseSqlSchema,
} from "@/tools/lib/erMigration";
import { useAppStore } from "@/stores/useAppStore";
import { usePlatformStore } from "@/stores/usePlatformStore";

const SOURCE_SAMPLE = `CREATE TABLE Customers (
  CustomerId INT PRIMARY KEY,
  FullName NVARCHAR(120) NOT NULL,
  Email NVARCHAR(180) NOT NULL
);

CREATE TABLE Orders (
  OrderId INT PRIMARY KEY,
  CustomerId INT NOT NULL REFERENCES Customers(CustomerId),
  TotalAmount DECIMAL(12,2) NOT NULL,
  LegacyNote NVARCHAR(255)
);`;

const TARGET_SAMPLE = `CREATE TABLE Customers (
  CustomerId INT PRIMARY KEY,
  FullName NVARCHAR(120) NOT NULL,
  Email NVARCHAR(180) NOT NULL,
  LoyaltyTier NVARCHAR(32) NOT NULL
);

CREATE TABLE Orders (
  OrderId INT PRIMARY KEY,
  CustomerId INT NOT NULL REFERENCES Customers(CustomerId),
  TotalAmount DECIMAL(12,2) NOT NULL,
  Currency CHAR(3) NOT NULL
);

CREATE TABLE OrderEvents (
  EventId UNIQUEIDENTIFIER PRIMARY KEY,
  OrderId INT NOT NULL REFERENCES Orders(OrderId),
  PayloadJson NVARCHAR(MAX) NOT NULL
);`;

export function ErMigrationStudio() {
  const openTool = useAppStore((s) => s.openTool);
  const { dispatchHandoff, recordAudit, executionMode } = usePlatformStore();

  const [sourceDdl, setSourceDdl] = useState(SOURCE_SAMPLE);
  const [targetDdl, setTargetDdl] = useState(TARGET_SAMPLE);
  const [tab, setTab] = useState<"er" | "compare">("er");
  const [confirmOpen, setConfirmOpen] = useState(false);

  const erGraph = useMemo(() => parseSqlSchema(sourceDdl), [sourceDdl]);
  const migration = useMemo(
    () => compareSchemasAndGenerateMigration(sourceDdl, targetDdl),
    [sourceDdl, targetDdl]
  );

  const sendToDiagramStudio = () => {
    dispatchHandoff({
      kind: "mermaid-diagram",
      title: "Database ER Diagram",
      code: erSchemaToMermaid(erGraph),
    });
    openTool("diagram-studio");
  };

  const approveMigrationDownload = () => {
    setConfirmOpen(false);
    recordAudit({
      actor: "user",
      toolId: "er-migration",
      action: "migration_script_approved",
      detail: `Approved migration (+${migration.addedTables.length} tables, ${migration.destructiveWarnings.length} destructive warnings)`,
      mode: executionMode,
      status: "completed",
    });
    const blob = new Blob([`${migration.upSql}\n\n${migration.rollbackSql}`], { type: "text/sql" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "migration-and-rollback.sql";
    a.click();
    toast.success("Downloaded migration & rollback SQL");
  };

  return (
    <ToolShell
      toolId="er-migration"
      title="Database ER Diagram & Migration Visualizer"
      description="Extract tables/PKs/FKs into interactive ER visuals, detect missing indexes, compare schemas, and generate safe UP + Rollback SQL"
      actions={
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={sendToDiagramStudio}>
            <Link2 className="mr-1 size-3.5" /> Open in Diagram Studio
          </Button>
          <Button size="sm" variant={tab === "er" ? "secondary" : "ghost"} onClick={() => setTab("er")}>
            <Database className="mr-1 size-3.5" /> ER Explorer ({erGraph.tables.length})
          </Button>
          <Button size="sm" variant={tab === "compare" ? "secondary" : "ghost"} onClick={() => setTab("compare")}>
            <GitCompare className="mr-1 size-3.5" /> Schema Diff & Migration
          </Button>
        </div>
      }
    >
      {tab === "er" ? (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="lg:col-span-5 space-y-2">
            <div className="text-xs font-semibold">SQL Schema DDL</div>
            <Textarea mono value={sourceDdl} onChange={(e) => setSourceDdl(e.target.value)} className="h-[460px] text-xs" />
          </div>
          <div className="lg:col-span-7 space-y-4">
            <div className="grid gap-3 md:grid-cols-2">
              {erGraph.tables.map((t) => (
                <div key={t.name} className="rounded-lg border border-border bg-card overflow-hidden">
                  <div className="border-b border-border bg-primary/10 px-3 py-2 text-xs font-semibold flex items-center justify-between">
                    <span>{t.name}</span>
                    <Badge variant="outline">{t.columns.length} cols</Badge>
                  </div>
                  <div className="divide-y divide-border/50 text-xs">
                    {t.columns.map((c) => (
                      <div key={c.name} className="flex items-center justify-between px-3 py-1.5 font-mono">
                        <span className="flex items-center gap-1.5">
                          {c.isPrimaryKey && <Key className="size-3 text-amber-400" />}
                          <span>{c.name}</span>
                        </span>
                        <span className="text-muted-foreground">{c.dataType}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="rounded-lg border border-border bg-card p-3 space-y-2 text-xs">
              <div className="font-semibold">Foreign Keys & Indexing Opportunities</div>
              {erGraph.foreignKeys.map((fk, idx) => (
                <div key={idx} className="font-mono text-sky-400">
                  {fk.fromTable}.{fk.fromColumn} → {fk.toTable}.{fk.toColumn}
                </div>
              ))}
              {erGraph.recommendations.map((rec, idx) => (
                <div key={idx} className="rounded bg-amber-500/10 px-2.5 py-1.5 text-amber-300">
                  {rec}
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {migration.destructiveWarnings.length > 0 && (
            <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs space-y-1">
              <div className="flex items-center gap-2 font-semibold text-destructive">
                <AlertTriangle className="size-4" />
                Potentially Destructive Schema Changes Detected ({migration.destructiveWarnings.length})
              </div>
              {migration.destructiveWarnings.map((w, i) => (
                <div key={i}>{w}</div>
              ))}
            </div>
          )}

          <div className="grid gap-3 lg:grid-cols-2">
            <div className="space-y-1">
              <div className="text-xs font-semibold">Source (Current) DDL</div>
              <Textarea mono value={sourceDdl} onChange={(e) => setSourceDdl(e.target.value)} className="h-52 text-xs" />
            </div>
            <div className="space-y-1">
              <div className="text-xs font-semibold">Target (Desired) DDL</div>
              <Textarea mono value={targetDdl} onChange={(e) => setTargetDdl(e.target.value)} className="h-52 text-xs" />
            </div>
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <div className="rounded-lg border border-border bg-card p-3 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span>Forward Migration SQL</span>
                <div className="flex gap-1.5">
                  <CopyButton value={migration.upSql} />
                  <Button size="sm" onClick={() => setConfirmOpen(true)}>
                    Export Reviewed SQL
                  </Button>
                </div>
              </div>
              <pre className="max-h-64 overflow-auto rounded bg-muted/50 p-2.5 font-mono text-xs">{migration.upSql}</pre>
            </div>

            <div className="rounded-lg border border-border bg-card p-3 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span>Rollback Recommendation SQL</span>
                <CopyButton value={migration.rollbackSql} />
              </div>
              <pre className="max-h-64 overflow-auto rounded bg-muted/50 p-2.5 font-mono text-xs">{migration.rollbackSql}</pre>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmOpen}
        title="Confirm Migration Script Export"
        description={
          migration.destructiveWarnings.length > 0
            ? `This migration contains ${migration.destructiveWarnings.length} destructive operation(s) (DROP TABLE / DROP COLUMN). Verify backups and rollback scripts before applying.`
            : "Export generated forward and rollback migration SQL scripts?"
        }
        confirmLabel="Confirm & Export"
        destructive={migration.destructiveWarnings.length > 0}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={approveMigrationDownload}
      />
    </ToolShell>
  );
}
