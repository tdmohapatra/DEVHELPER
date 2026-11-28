export interface SchemaValidationError {
  path: string;
  message: string;
}

function getJsonType(val: unknown): string {
  if (val === null) return "null";
  if (Array.isArray(val)) return "array";
  if (typeof val === "number") return Number.isInteger(val) ? "integer" : "number";
  return typeof val;
}

export function validateJsonAgainstSchema(
  data: unknown,
  schema: Record<string, unknown>,
  rootSchema?: Record<string, unknown>,
  path = "$"
): SchemaValidationError[] {
  const errors: SchemaValidationError[] = [];
  const root = rootSchema ?? schema;

  if (typeof schema.$ref === "string" && schema.$ref.startsWith("#/$defs/")) {
    const defName = schema.$ref.slice("#/$defs/".length);
    const defs = (root.$defs ?? root.definitions) as Record<string, Record<string, unknown>> | undefined;
    if (defs?.[defName]) {
      return validateJsonAgainstSchema(data, defs[defName], root, path);
    }
    errors.push({ path, message: `Unresolved schema $ref: ${schema.$ref}` });
    return errors;
  }

  if (schema.type) {
    const allowed = Array.isArray(schema.type) ? schema.type : [schema.type];
    const actual = getJsonType(data);
    const matches =
      allowed.includes(actual) || (allowed.includes("number") && actual === "integer");
    if (!matches) {
      errors.push({ path, message: `Expected type ${allowed.join("|")}, got ${actual}` });
      return errors;
    }
  }

  if (schema.const !== undefined && JSON.stringify(data) !== JSON.stringify(schema.const)) {
    errors.push({ path, message: `Value must equal ${JSON.stringify(schema.const)}` });
  }

  if (Array.isArray(schema.enum) && !schema.enum.some((e) => JSON.stringify(e) === JSON.stringify(data))) {
    errors.push({ path, message: `Value must be one of: ${schema.enum.map((v) => JSON.stringify(v)).join(", ")}` });
  }

  if (typeof data === "string") {
    if (typeof schema.minLength === "number" && data.length < schema.minLength) {
      errors.push({ path, message: `String length ${data.length} < minLength ${schema.minLength}` });
    }
    if (typeof schema.maxLength === "number" && data.length > schema.maxLength) {
      errors.push({ path, message: `String length ${data.length} > maxLength ${schema.maxLength}` });
    }
    if (typeof schema.pattern === "string") {
      try {
        if (!new RegExp(schema.pattern).test(data)) {
          errors.push({ path, message: `String does not match pattern /${schema.pattern}/` });
        }
      } catch {
        errors.push({ path, message: `Invalid regex pattern in schema: ${schema.pattern}` });
      }
    }
    if (schema.format === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data)) {
      errors.push({ path, message: "Invalid email format" });
    }
    if (schema.format === "uri" || schema.format === "url") {
      try {
        new URL(data);
      } catch {
        errors.push({ path, message: "Invalid URI/URL format" });
      }
    }
    if (schema.format === "uuid" && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(data)) {
      errors.push({ path, message: "Invalid UUID format" });
    }
  }

  if (typeof data === "number") {
    if (typeof schema.minimum === "number" && data < schema.minimum) {
      errors.push({ path, message: `Value ${data} < minimum ${schema.minimum}` });
    }
    if (typeof schema.maximum === "number" && data > schema.maximum) {
      errors.push({ path, message: `Value ${data} > maximum ${schema.maximum}` });
    }
  }

  if (Array.isArray(data) && schema.items && typeof schema.items === "object") {
    data.forEach((item, idx) => {
      errors.push(
        ...validateJsonAgainstSchema(item, schema.items as Record<string, unknown>, root, `${path}[${idx}]`)
      );
    });
  }

  if (data && typeof data === "object" && !Array.isArray(data)) {
    const obj = data as Record<string, unknown>;
    if (Array.isArray(schema.required)) {
      for (const reqKey of schema.required) {
        if (!(String(reqKey) in obj)) {
          errors.push({ path: `${path}.${String(reqKey)}`, message: `Missing required property '${String(reqKey)}'` });
        }
      }
    }
    const props = (schema.properties ?? {}) as Record<string, Record<string, unknown>>;
    for (const [k, v] of Object.entries(obj)) {
      if (props[k]) {
        errors.push(...validateJsonAgainstSchema(v, props[k], root, `${path}.${k}`));
      } else if (schema.additionalProperties === false) {
        errors.push({ path: `${path}.${k}`, message: `Additional property '${k}' is not allowed` });
      }
    }
  }

  return errors;
}

export function inferJsonSchemaFromSample(sample: unknown): Record<string, unknown> {
  if (sample === null) return { type: "null" };
  if (Array.isArray(sample)) {
    return {
      type: "array",
      items: sample.length > 0 ? inferJsonSchemaFromSample(sample[0]) : { type: "string" },
    };
  }
  if (typeof sample === "object") {
    const props: Record<string, unknown> = {};
    const required: string[] = [];
    for (const [k, v] of Object.entries(sample as Record<string, unknown>)) {
      props[k] = inferJsonSchemaFromSample(v);
      required.push(k);
    }
    return {
      $schema: "https://json-schema.org/draft/2020-12/schema",
      type: "object",
      required,
      properties: props,
    };
  }
  if (typeof sample === "number") return { type: Number.isInteger(sample) ? "integer" : "number" };
  if (typeof sample === "boolean") return { type: "boolean" };
  return { type: "string" };
}

export function generateMockFromSchema(schema: Record<string, unknown>, rootSchema?: Record<string, unknown>): unknown {
  const root = rootSchema ?? schema;
  if (typeof schema.$ref === "string" && schema.$ref.startsWith("#/$defs/")) {
    const name = schema.$ref.slice("#/$defs/".length);
    const defs = (root.$defs ?? root.definitions) as Record<string, Record<string, unknown>> | undefined;
    if (defs?.[name]) return generateMockFromSchema(defs[name], root);
  }
  if (schema.example !== undefined) return schema.example;
  if (schema.const !== undefined) return schema.const;
  if (Array.isArray(schema.enum) && schema.enum.length > 0) return schema.enum[0];

  const t = Array.isArray(schema.type) ? schema.type[0] : schema.type;
  switch (t) {
    case "object": {
      const res: Record<string, unknown> = {};
      const props = (schema.properties ?? {}) as Record<string, Record<string, unknown>>;
      for (const [k, sub] of Object.entries(props)) {
        res[k] = generateMockFromSchema(sub, root);
      }
      return res;
    }
    case "array":
      return [
        schema.items && typeof schema.items === "object"
          ? generateMockFromSchema(schema.items as Record<string, unknown>, root)
          : "item-1",
      ];
    case "integer":
      return typeof schema.minimum === "number" ? Math.ceil(schema.minimum) : 42;
    case "number":
      return typeof schema.minimum === "number" ? schema.minimum : 99.5;
    case "boolean":
      return true;
    case "null":
      return null;
    default: {
      if (schema.format === "email") return "dev@example.com";
      if (schema.format === "uuid") return "550e8400-e29b-41d4-a716-446655440000";
      if (schema.format === "uri" || schema.format === "url") return "https://api.example.com/v1/resource";
      if (schema.format === "date-time") return "2026-11-28T10:30:00Z";
      return "sample_value";
    }
  }
}

export function lintOpenApiSpec(spec: Record<string, unknown>): string[] {
  const issues: string[] = [];
  if (!spec.openapi && !spec.swagger) issues.push("Missing top-level 'openapi' version field (e.g. 3.1.0).");
  const info = spec.info as Record<string, unknown> | undefined;
  if (!info?.title) issues.push("Missing 'info.title'.");
  if (!info?.version) issues.push("Missing 'info.version'.");
  const paths = spec.paths as Record<string, Record<string, unknown>> | undefined;
  if (!paths || Object.keys(paths).length === 0) {
    issues.push("Specification defines zero endpoints under 'paths'.");
  } else {
    for (const [p, ops] of Object.entries(paths)) {
      for (const [method, op] of Object.entries(ops)) {
        if (!["get", "post", "put", "patch", "delete"].includes(method.toLowerCase())) continue;
        const operation = op as Record<string, unknown>;
        if (!operation.responses) issues.push(`${method.toUpperCase()} ${p}: missing 'responses' block.`);
        if (!operation.operationId) issues.push(`${method.toUpperCase()} ${p}: consider defining 'operationId'.`);
      }
    }
  }
  return issues;
}

export const inferSchemaFromJson = inferJsonSchemaFromSample;

