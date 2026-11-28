export interface ErColumn {
  name: string;
  dataType: string;
  nullable: boolean;
  isPrimaryKey: boolean;
}

export interface ErForeignKey {
  fromTable: string;
  fromColumn: string;
  toTable: string;
  toColumn: string;
}

export interface ErTable {
  name: string;
  columns: ErColumn[];
  indexes: string[];
}

export interface ErSchemaGraph {
  tables: ErTable[];
  foreignKeys: ErForeignKey[];
  recommendations: string[];
}

export interface SchemaDiffResult {
  addedTables: string[];
  droppedTables: string[];
  addedColumns: { table: string; column: ErColumn }[];
  droppedColumns: { table: string; column: ErColumn }[];
  upSql: string;
  rollbackSql: string;
  destructiveWarnings: string[];
}

/**
 * Parses CREATE TABLE SQL DDL into tables, columns, primary keys, and foreign key relationships.
 */
export function parseSqlSchema(ddl: string): ErSchemaGraph {
  const tables: ErTable[] = [];
  const foreignKeys: ErForeignKey[] = [];
  const createRe = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([`"\[\]A-Za-z0-9_.]+)\s*\(([\s\S]*?)\)\s*;/gi;

  let m: RegExpExecArray | null;
  while ((m = createRe.exec(ddl)) !== null) {
    const tableName = m[1].replace(/[`"\[\]]/g, "");
    const body = m[2];
    const parts = body
      .split(/,(?![^()]*\))/)
      .map((p) => p.trim())
      .filter(Boolean);

    const columns: ErColumn[] = [];
    const pkCols = new Set<string>();

    for (const part of parts) {
      const pkMatch = part.match(/(?:CONSTRAINT\s+\S+\s+)?PRIMARY\s+KEY\s*\(([^)]+)\)/i);
      if (pkMatch) {
        for (const c of pkMatch[1].split(",")) {
          pkCols.add(c.trim().replace(/[`"\[\]]/g, ""));
        }
        continue;
      }
      const fkMatch = part.match(
        /(?:CONSTRAINT\s+\S+\s+)?FOREIGN\s+KEY\s*\(([^)]+)\)\s+REFERENCES\s+([`"\[\]A-Za-z0-9_.]+)\s*\(([^)]+)\)/i
      );
      if (fkMatch) {
        foreignKeys.push({
          fromTable: tableName,
          fromColumn: fkMatch[1].trim().replace(/[`"\[\]]/g, ""),
          toTable: fkMatch[2].replace(/[`"\[\]]/g, ""),
          toColumn: fkMatch[3].trim().replace(/[`"\[\]]/g, ""),
        });
        continue;
      }

      if (/^(UNIQUE|CHECK|INDEX|KEY|CONSTRAINT)\b/i.test(part)) continue;

      const colMatch = part.match(/^([`"\[\]A-Za-z0-9_]+)\s+([A-Za-z0-9_]+(?:\([^)]+\))?)/);
      if (!colMatch) continue;
      const colName = colMatch[1].replace(/[`"\[\]]/g, "");
      const dataType = colMatch[2];
      const isPk = /\bPRIMARY\s+KEY\b/i.test(part) || pkCols.has(colName);
      const nullable = !/\bNOT\s+NULL\b/i.test(part) && !isPk;

      const inlineFk = part.match(/REFERENCES\s+([`"\[\]A-Za-z0-9_.]+)\s*\(([^)]+)\)/i);
      if (inlineFk) {
        foreignKeys.push({
          fromTable: tableName,
          fromColumn: colName,
          toTable: inlineFk[1].replace(/[`"\[\]]/g, ""),
          toColumn: inlineFk[2].trim().replace(/[`"\[\]]/g, ""),
        });
      }

      columns.push({ name: colName, dataType, nullable, isPrimaryKey: isPk });
    }

    for (const col of columns) {
      if (pkCols.has(col.name)) col.isPrimaryKey = true;
    }

    tables.push({ name: tableName, columns, indexes: [] });
  }

  // Parse CREATE INDEX statements
  const idxRe = /CREATE\s+(?:UNIQUE\s+)?INDEX\s+\S+\s+ON\s+([`"\[\]A-Za-z0-9_.]+)\s*\(([^)]+)\)/gi;
  let im: RegExpExecArray | null;
  while ((im = idxRe.exec(ddl)) !== null) {
    const tbl = im[1].replace(/[`"\[\]]/g, "");
    const t = tables.find((x) => x.name.toLowerCase() === tbl.toLowerCase());
    if (t) t.indexes.push(im[2].replace(/[`"\[\]]/g, "").trim());
  }

  const recommendations: string[] = [];
  for (const fk of foreignKeys) {
    const tbl = tables.find((t) => t.name === fk.fromTable);
    if (tbl && !tbl.indexes.some((ix) => ix.includes(fk.fromColumn))) {
      recommendations.push(
        `Add index on ${fk.fromTable}(${fk.fromColumn}) to speed up JOIN/DELETE cascades toward ${fk.toTable}(${fk.toColumn}).`
      );
    }
  }
  for (const t of tables) {
    if (!t.columns.some((c) => c.isPrimaryKey)) {
      recommendations.push(`Table ${t.name} has no declared PRIMARY KEY.`);
    }
  }

  return { tables, foreignKeys, recommendations };
}

export function compareSchemasAndGenerateMigration(sourceDdl: string, targetDdl: string): SchemaDiffResult {
  const src = parseSqlSchema(sourceDdl);
  const tgt = parseSqlSchema(targetDdl);

  const srcMap = new Map(src.tables.map((t) => [t.name, t]));
  const tgtMap = new Map(tgt.tables.map((t) => [t.name, t]));

  const addedTables: string[] = [];
  const droppedTables: string[] = [];
  const addedColumns: { table: string; column: ErColumn }[] = [];
  const droppedColumns: { table: string; column: ErColumn }[] = [];
  const upLines: string[] = ["-- Forward Migration (Source -> Target)"];
  const downLines: string[] = ["-- Rollback Script (Target -> Source)"];
  const destructiveWarnings: string[] = [];

  for (const [name, t] of tgtMap) {
    if (!srcMap.has(name)) {
      addedTables.push(name);
      const colDefs = t.columns.map(
        (c) => `  ${c.name} ${c.dataType}${c.isPrimaryKey ? " PRIMARY KEY" : c.nullable ? "" : " NOT NULL"}`
      );
      upLines.push(`CREATE TABLE ${name} (\n${colDefs.join(",\n")}\n);`);
      downLines.push(`DROP TABLE IF EXISTS ${name};`);
    } else {
      const sCols = new Map(srcMap.get(name)!.columns.map((c) => [c.name, c]));
      for (const c of t.columns) {
        if (!sCols.has(c.name)) {
          addedColumns.push({ table: name, column: c });
          upLines.push(
            `ALTER TABLE ${name} ADD COLUMN ${c.name} ${c.dataType}${c.nullable ? "" : " NOT NULL"};`
          );
          downLines.push(`ALTER TABLE ${name} DROP COLUMN ${c.name};`);
        }
      }
      const tCols = new Map(t.columns.map((c) => [c.name, c]));
      for (const c of srcMap.get(name)!.columns) {
        if (!tCols.has(c.name)) {
          droppedColumns.push({ table: name, column: c });
          destructiveWarnings.push(`DESTRUCTIVE: Dropping column ${name}.${c.name} causes permanent data loss.`);
          upLines.push(`-- REVIEW BEFORE RUNNING:\nALTER TABLE ${name} DROP COLUMN ${c.name};`);
          downLines.push(`ALTER TABLE ${name} ADD COLUMN ${c.name} ${c.dataType};`);
        }
      }
    }
  }

  for (const [name, s] of srcMap) {
    if (!tgtMap.has(name)) {
      droppedTables.push(name);
      destructiveWarnings.push(`DESTRUCTIVE: Dropping table ${name} destroys all stored rows.`);
      upLines.push(`-- REVIEW BEFORE RUNNING:\nDROP TABLE ${name};`);
      const colDefs = s.columns.map((c) => `  ${c.name} ${c.dataType}`);
      downLines.push(`CREATE TABLE ${name} (\n${colDefs.join(",\n")}\n);`);
    }
  }

  return {
    addedTables,
    droppedTables,
    addedColumns,
    droppedColumns,
    upSql: upLines.join("\n\n"),
    rollbackSql: downLines.join("\n\n"),
    destructiveWarnings,
  };
}

export function erSchemaToMermaid(graph: ErSchemaGraph): string {
  const lines: string[] = ["erDiagram"];
  for (const t of graph.tables) {
    lines.push(`  ${t.name} {`);
    for (const c of t.columns) {
      lines.push(`    ${c.dataType.replace(/\([^)]*\)/g, "")} ${c.name}${c.isPrimaryKey ? " PK" : ""}`);
    }
    lines.push("  }");
  }
  for (const fk of graph.foreignKeys) {
    lines.push(`  ${fk.toTable} ||--o{ ${fk.fromTable} : "${fk.fromColumn}"`);
  }
  return lines.join("\n");
}

export const diffSchemas = compareSchemasAndGenerateMigration;

