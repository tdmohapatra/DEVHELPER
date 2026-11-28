import { describe, it, expect } from "vitest";
import { parseSqlSchema, diffSchemas } from "./erMigration";

describe("erMigration", () => {
  const sampleDdl = `
    CREATE TABLE users (
      id INT PRIMARY KEY,
      email VARCHAR(255) NOT NULL,
      tenant_id INT REFERENCES tenants(id)
    );

    CREATE TABLE tenants (
      id INT PRIMARY KEY,
      name VARCHAR(100) NOT NULL
    );
  `;

  it("parses table names, columns, and foreign keys from SQL DDL", () => {
    const schema = parseSqlSchema(sampleDdl);
    expect(schema.tables.length).toBe(2);

    const users = schema.tables.find((t) => t.name === "users");
    expect(users).toBeDefined();
    expect(users?.columns.length).toBe(3);

    const idCol = users?.columns.find((c) => c.name === "id");
    expect(idCol?.isPrimaryKey).toBe(true);

    expect(schema.foreignKeys.length).toBe(1);
    expect(schema.foreignKeys[0].fromTable).toBe("users");
    expect(schema.foreignKeys[0].toTable).toBe("tenants");
  });

  it("warns about missing foreign key indexes", () => {
    const schema = parseSqlSchema(sampleDdl);
    expect(schema.recommendations.some((r) => r.includes("users(tenant_id)"))).toBe(true);
  });

  it("computes migration diff and flags destructive changes", () => {
    const targetDdl = `
      CREATE TABLE users (
        id INT PRIMARY KEY,
        email VARCHAR(255) NOT NULL,
        tenant_id INT,
        phone VARCHAR(50)
      );
    `;

    const diff = diffSchemas(sampleDdl, targetDdl);
    expect(diff.addedColumns.some((c) => c.column.name === "phone")).toBe(true);
    expect(diff.droppedTables).toContain("tenants");
    expect(diff.destructiveWarnings.length).toBeGreaterThan(0);
    expect(diff.upSql).toContain("ALTER TABLE");
    expect(diff.rollbackSql).toContain("ALTER TABLE");
  });
});
