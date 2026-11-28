import { describe, it, expect } from "vitest";
import {
  validateJsonAgainstSchema,
  inferSchemaFromJson,
  generateMockFromSchema,
  lintOpenApiSpec,
} from "./schemaValidator";

describe("schemaValidator", () => {
  const userSchema = {
    type: "object",
    required: ["id", "email"],
    properties: {
      id: { type: "integer", minimum: 1 },
      email: { type: "string", format: "email" },
      role: { type: "string", enum: ["admin", "editor", "viewer"] },
    },
  };

  it("validates compliant JSON data against schema", () => {
    const validData = { id: 10, email: "john@example.com", role: "admin" };
    const errors = validateJsonAgainstSchema(validData, userSchema);
    expect(errors).toEqual([]);
  });

  it("reports missing required properties and type mismatches", () => {
    const invalidData = { id: -5, role: "superadmin" };
    const errors = validateJsonAgainstSchema(invalidData, userSchema);
    expect(errors.length).toBeGreaterThanOrEqual(2);
    expect(errors.some((e) => e.message.includes("required"))).toBe(true);
    expect(errors.some((e) => e.message.includes("minimum"))).toBe(true);
  });

  it("infers JSON Schema from sample JSON payload", () => {
    const sample = { name: "Product A", price: 29.99, inStock: true, tags: ["tools", "dev"] };
    const inferred = inferSchemaFromJson(sample);

    expect(inferred.type).toBe("object");
    const props = inferred.properties as Record<string, any>;
    expect(props.name.type).toBe("string");
    expect(props.price.type).toBe("number");
    expect(props.inStock.type).toBe("boolean");
    expect(props.tags.type).toBe("array");
  });

  it("generates synthetic mock payload from schema", () => {
    const mock = generateMockFromSchema(userSchema) as Record<string, any>;
    expect(mock).toBeDefined();
    expect(typeof mock.id).toBe("number");
    expect(mock.email).toContain("@");
    expect(["admin", "editor", "viewer"]).toContain(mock.role);
  });

  it("lints OpenAPI 3.x specifications", () => {
    const invalidSpec = {
      openapi: "3.0.0",
      info: { title: "Test API" }, // missing version
      paths: {
        "/users": {
          get: { summary: "List users" }, // missing responses
        },
      },
    };
    const issues = lintOpenApiSpec(invalidSpec);
    expect(issues.some((i) => i.includes("info.version"))).toBe(true);
    expect(issues.some((i) => i.includes("responses"))).toBe(true);
  });
});
