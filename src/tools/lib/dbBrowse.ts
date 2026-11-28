import type { DbEngine } from "./dbTypes";

/** Qualified object name for SQL (schema-qualified where the engine has schemas). */
export function qualify(schema: string | null, name: string): string {
  return schema ? `${schema}.${name}` : name;
}

/** Paginated SELECT for a table/view, per engine. `offset`/`size` are row counts. */
export function pageQuery(engine: DbEngine, schema: string | null, name: string, offset: number, size: number): string {
  const q = qualify(schema, name);
  switch (engine) {
    case "mssql":
      return `SELECT * FROM ${q} ORDER BY (SELECT NULL) OFFSET ${offset} ROWS FETCH NEXT ${size} ROWS ONLY`;
    case "oracle":
      return `SELECT * FROM ${q} OFFSET ${offset} ROWS FETCH NEXT ${size} ROWS ONLY`;
    case "mysql":
      return `SELECT * FROM ${q} LIMIT ${offset}, ${size}`;
    default: // postgres, sqlite
      return `SELECT * FROM ${q} LIMIT ${size} OFFSET ${offset}`;
  }
}

/** Row-count query for a table/view. (Engine-agnostic; param kept for call-site symmetry.) */
export function countQuery(_engine: DbEngine, schema: string | null, name: string): string {
  return `SELECT COUNT(*) AS n FROM ${qualify(schema, name)}`;
}

export type ObjectKind = "table" | "view" | "procedure" | "function";

/** SQL returning the source/definition of a view/procedure/function (single "definition" cell). */
export function definitionQuery(engine: DbEngine, kind: ObjectKind, schema: string | null, name: string): string | null {
  const q = qualify(schema, name);
  const nameLit = name.replace(/'/g, "''");
  const schemaCond = schema ? ` AND table_schema = '${schema.replace(/'/g, "''")}'` : "";
  switch (engine) {
    case "mssql":
      return `SELECT OBJECT_DEFINITION(OBJECT_ID('${q.replace(/'/g, "''")}')) AS definition`;
    case "sqlite":
      return `SELECT sql AS definition FROM sqlite_master WHERE name = '${nameLit}'`;
    case "mysql":
      if (kind === "view") return `SHOW CREATE VIEW ${q}`;
      if (kind === "procedure") return `SHOW CREATE PROCEDURE ${q}`;
      if (kind === "function") return `SHOW CREATE FUNCTION ${q}`;
      return null;
    case "postgres":
      if (kind === "view") return `SELECT view_definition AS definition FROM information_schema.views WHERE table_name = '${nameLit}'${schemaCond}`;
      return `SELECT routine_definition AS definition FROM information_schema.routines WHERE routine_name = '${nameLit}'${schema ? ` AND routine_schema = '${schema.replace(/'/g, "''")}'` : ""}`;
    default:
      return null;
  }
}

/** SQL listing a table's indexes (returned as a raw grid; shapes differ per engine). */
export function indexQuery(engine: DbEngine, schema: string | null, name: string): string | null {
  const q = qualify(schema, name);
  const nameLit = name.replace(/'/g, "''");
  switch (engine) {
    case "mssql":
      return (
        `SELECT i.name AS index_name, i.type_desc AS type, i.is_unique AS is_unique, ` +
        `COL_NAME(ic.object_id, ic.column_id) AS column_name ` +
        `FROM sys.indexes i JOIN sys.index_columns ic ON i.object_id = ic.object_id AND i.index_id = ic.index_id ` +
        `WHERE i.object_id = OBJECT_ID('${q.replace(/'/g, "''")}') AND i.name IS NOT NULL ` +
        `ORDER BY i.name, ic.key_ordinal`
      );
    case "postgres":
      return `SELECT indexname AS index_name, indexdef AS definition FROM pg_indexes WHERE tablename = '${nameLit}'${schema ? ` AND schemaname = '${schema.replace(/'/g, "''")}'` : ""} ORDER BY indexname`;
    case "mysql":
      return `SHOW INDEX FROM ${q}`;
    case "sqlite":
      return `PRAGMA index_list('${nameLit}')`;
    default:
      return null;
  }
}

/** SQL listing a table's foreign-key relationships (column -> referenced table/column). */
export function foreignKeyQuery(engine: DbEngine, schema: string | null, name: string): string | null {
  const nameLit = name.replace(/'/g, "''");
  const schemaLit = (schema ?? "").replace(/'/g, "''");
  switch (engine) {
    case "mssql":
      return (
        `SELECT fk.name AS constraint_name, COL_NAME(fkc.parent_object_id, fkc.parent_column_id) AS column_name, ` +
        `OBJECT_SCHEMA_NAME(fkc.referenced_object_id) + '.' + OBJECT_NAME(fkc.referenced_object_id) AS referenced_table, ` +
        `COL_NAME(fkc.referenced_object_id, fkc.referenced_column_id) AS referenced_column ` +
        `FROM sys.foreign_keys fk ` +
        `JOIN sys.foreign_key_columns fkc ON fk.object_id = fkc.constraint_object_id ` +
        `WHERE OBJECT_NAME(fk.parent_object_id) = '${nameLit}'` +
        (schemaLit ? ` AND OBJECT_SCHEMA_NAME(fk.parent_object_id) = '${schemaLit}'` : "")
      );
    case "postgres":
      return (
        `SELECT tc.constraint_name, kcu.column_name, ` +
        `ccu.table_schema || '.' || ccu.table_name AS referenced_table, ccu.column_name AS referenced_column ` +
        `FROM information_schema.table_constraints tc ` +
        `JOIN information_schema.key_column_usage kcu ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema ` +
        `JOIN information_schema.constraint_column_usage ccu ON ccu.constraint_name = tc.constraint_name AND ccu.table_schema = tc.table_schema ` +
        `WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_name = '${nameLit}'` +
        (schemaLit ? ` AND tc.table_schema = '${schemaLit}'` : "")
      );
    case "mysql":
      return (
        `SELECT CONSTRAINT_NAME AS constraint_name, COLUMN_NAME AS column_name, ` +
        `CONCAT(REFERENCED_TABLE_SCHEMA, '.', REFERENCED_TABLE_NAME) AS referenced_table, REFERENCED_COLUMN_NAME AS referenced_column ` +
        `FROM information_schema.KEY_COLUMN_USAGE ` +
        `WHERE REFERENCED_TABLE_NAME IS NOT NULL AND TABLE_NAME = '${nameLit}'` +
        (schemaLit ? ` AND TABLE_SCHEMA = '${schemaLit}'` : "")
      );
    case "sqlite":
      return `PRAGMA foreign_key_list('${nameLit}')`;
    default:
      return null;
  }
}
