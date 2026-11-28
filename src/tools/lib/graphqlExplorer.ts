export const GRAPHQL_INTROSPECTION_QUERY = `
query IntrospectionQuery {
  __schema {
    queryType { name }
    mutationType { name }
    subscriptionType { name }
    types {
      kind
      name
      description
      fields(includeDeprecated: true) {
        name
        description
        args {
          name
          defaultValue
          type { kind name ofType { kind name ofType { kind name } } }
        }
        type { kind name ofType { kind name ofType { kind name } } }
      }
      inputFields {
        name
        defaultValue
        type { kind name ofType { kind name ofType { kind name } } }
      }
      enumValues(includeDeprecated: true) { name description }
    }
  }
}
`;

export interface GqlFieldSummary {
  name: string;
  description?: string;
  returnType: string;
  args: { name: string; type: string; defaultValue?: string | null }[];
}

export interface GqlTypeSummary {
  name: string;
  kind: string;
  description?: string;
  fields: GqlFieldSummary[];
  enumValues: string[];
}

export interface ParsedGqlSchema {
  queryType: string | null;
  mutationType: string | null;
  subscriptionType: string | null;
  queries: GqlFieldSummary[];
  mutations: GqlFieldSummary[];
  subscriptions: GqlFieldSummary[];
  userTypes: GqlTypeSummary[];
}

interface RawTypeRef {
  kind?: string;
  name?: string | null;
  ofType?: RawTypeRef | null;
}

export function formatGqlTypeRef(t?: RawTypeRef | null): string {
  if (!t) return "Unknown";
  if (t.kind === "NON_NULL") return `${formatGqlTypeRef(t.ofType)}!`;
  if (t.kind === "LIST") return `[${formatGqlTypeRef(t.ofType)}]`;
  return t.name || t.kind || "Unknown";
}

export function parseIntrospectionJson(raw: unknown): ParsedGqlSchema {
  const root = (raw as { data?: { __schema?: unknown }; __schema?: unknown })?.data?.__schema ??
    (raw as { __schema?: unknown })?.__schema;
  if (!root || typeof root !== "object") {
    throw new Error("Missing `__schema` object in GraphQL introspection payload");
  }
  const s = root as {
    queryType?: { name?: string };
    mutationType?: { name?: string };
    subscriptionType?: { name?: string };
    types?: Array<{
      kind: string;
      name: string;
      description?: string;
      fields?: Array<{
        name: string;
        description?: string;
        args?: Array<{ name: string; defaultValue?: string | null; type?: RawTypeRef }>;
        type?: RawTypeRef;
      }>;
      inputFields?: Array<{ name: string; type?: RawTypeRef }>;
      enumValues?: Array<{ name: string }>;
    }>;
  };

  const queryType = s.queryType?.name ?? null;
  const mutationType = s.mutationType?.name ?? null;
  const subscriptionType = s.subscriptionType?.name ?? null;
  const allTypes = s.types ?? [];

  const mapFields = (name: string | null): GqlFieldSummary[] => {
    if (!name) return [];
    const found = allTypes.find((t) => t.name === name);
    return (found?.fields ?? []).map((f) => ({
      name: f.name,
      description: f.description,
      returnType: formatGqlTypeRef(f.type),
      args: (f.args ?? []).map((a) => ({
        name: a.name,
        type: formatGqlTypeRef(a.type),
        defaultValue: a.defaultValue,
      })),
    }));
  };

  const userTypes: GqlTypeSummary[] = allTypes
    .filter((t) => !t.name.startsWith("__") && t.name !== queryType && t.name !== mutationType && t.name !== subscriptionType)
    .map((t) => ({
      name: t.name,
      kind: t.kind,
      description: t.description,
      fields: (t.fields ?? t.inputFields ?? []).map((f) => ({
        name: f.name,
        description: (f as { description?: string }).description,
        returnType: formatGqlTypeRef(f.type),
        args: [],
      })),
      enumValues: (t.enumValues ?? []).map((e) => e.name),
    }));

  return {
    queryType,
    mutationType,
    subscriptionType,
    queries: mapFields(queryType),
    mutations: mapFields(mutationType),
    subscriptions: mapFields(subscriptionType),
    userTypes,
  };
}

export function validateGqlQuerySyntax(query: string): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const trimmed = query.trim();
  if (!trimmed) {
    return { valid: false, errors: ["Query is empty."] };
  }
  let braces = 0;
  let parens = 0;
  for (const ch of trimmed) {
    if (ch === "{") braces++;
    else if (ch === "}") braces--;
    else if (ch === "(") parens++;
    else if (ch === ")") parens--;
    if (braces < 0) errors.push("Unexpected closing brace `}`.");
    if (parens < 0) errors.push("Unexpected closing parenthesis `)`.");
  }
  if (braces !== 0) errors.push(`Unbalanced curly braces (delta: ${braces}).`);
  if (parens !== 0) errors.push(`Unbalanced parentheses (delta: ${parens}).`);
  if (!trimmed.includes("{")) errors.push("GraphQL operation must include a selection set `{ ... }`.");
  return { valid: errors.length === 0, errors };
}
