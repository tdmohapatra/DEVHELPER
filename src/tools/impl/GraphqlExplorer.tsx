import { useMemo, useState } from "react";
import { Play, RefreshCw, AlertTriangle } from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/components/ui/toast";
import { executeRequest } from "@/lib/http";
import {
  GRAPHQL_INTROSPECTION_QUERY,
  parseIntrospectionJson,
  validateGqlQuerySyntax,
  type ParsedGqlSchema,
} from "@/tools/lib/graphqlExplorer";

export function GraphqlExplorer() {
  const [endpoint, setEndpoint] = useState("https://countries.trevorblades.com/graphql");
  const [authHeader, setAuthHeader] = useState("");
  const [query, setQuery] = useState(`query CountryInfo($code: ID!) {\n  country(code: $code) {\n    name\n    capital\n    currency\n  }\n}`);
  const [variables, setVariables] = useState('{\n  "code": "US"\n}');
  const [response, setResponse] = useState("");
  const [schema, setSchema] = useState<ParsedGqlSchema | null>(null);
  const [history, setHistory] = useState<{ endpoint: string; query: string; status: number }[]>([]);
  const [loading, setLoading] = useState(false);

  const syntaxCheck = useMemo(() => validateGqlQuerySyntax(query), [query]);

  const introspect = async () => {
    setLoading(true);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (authHeader.trim()) headers.Authorization = authHeader.trim();
      const res = await executeRequest({
        method: "POST",
        url: endpoint,
        headers,
        body: JSON.stringify({ query: GRAPHQL_INTROSPECTION_QUERY }),
      });
      const parsed = parseIntrospectionJson(JSON.parse(res.body));
      setSchema(parsed);
      toast.success(`Introspected ${parsed.queries.length} queries, ${parsed.mutations.length} mutations`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  const runQuery = async () => {
    if (!syntaxCheck.valid) return toast.error(syntaxCheck.errors[0]);
    let varsObj: unknown = {};
    try {
      varsObj = variables.trim() ? JSON.parse(variables) : {};
    } catch {
      return toast.error("Variables must be valid JSON");
    }

    setLoading(true);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (authHeader.trim()) headers.Authorization = authHeader.trim();
      const res = await executeRequest({
        method: "POST",
        url: endpoint,
        headers,
        body: JSON.stringify({ query, variables: varsObj }),
      });
      try {
        setResponse(JSON.stringify(JSON.parse(res.body), null, 2));
      } catch {
        setResponse(res.body);
      }
      setHistory((prev) => [{ endpoint, query: query.slice(0, 80), status: res.status }, ...prev.slice(0, 19)]);
    } catch (e) {
      setResponse(`Error: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <ToolShell
      toolId="graphql-explorer"
      title="GraphQL Schema Explorer"
      description="Introspect GraphQL endpoints, browse Queries/Mutations/Subscriptions & types, validate queries, and execute with variables"
      actions={
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" disabled={loading} onClick={introspect}>
            <RefreshCw className="mr-1 size-3.5" /> Introspect Schema
          </Button>
          <Button size="sm" disabled={loading || !syntaxCheck.valid} onClick={runQuery}>
            <Play className="mr-1 size-3.5" /> Execute
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <Input value={endpoint} onChange={(e) => setEndpoint(e.target.value)} placeholder="https://.../graphql" className="flex-1 font-mono text-xs" />
          <Input
            value={authHeader}
            onChange={(e) => setAuthHeader(e.target.value)}
            placeholder="Optional Authorization header (e.g. Bearer ...)"
            className="w-72 text-xs"
          />
        </div>

        <div className="grid gap-4 lg:grid-cols-12">
          <div className="lg:col-span-3 rounded-lg border border-border bg-card p-3 space-y-3 max-h-[520px] overflow-auto text-xs">
            <div className="font-semibold">Schema Explorer</div>
            {!schema ? (
              <p className="text-muted-foreground">Click <strong>Introspect Schema</strong> to browse queries, mutations, subscriptions, and custom types.</p>
            ) : (
              <>
                <div>
                  <div className="mb-1 font-semibold text-primary">Queries ({schema.queries.length})</div>
                  {schema.queries.slice(0, 25).map((q) => (
                    <button
                      key={q.name}
                      type="button"
                      onClick={() => setQuery(`query {\n  ${q.name} {\n    __typename\n  }\n}`)}
                      className="block w-full truncate rounded px-1.5 py-1 text-left font-mono hover:bg-muted"
                    >
                      {q.name}: <span className="text-muted-foreground">{q.returnType}</span>
                    </button>
                  ))}
                </div>
                {schema.mutations.length > 0 && (
                  <div>
                    <div className="mb-1 font-semibold text-amber-400">Mutations ({schema.mutations.length})</div>
                    {schema.mutations.slice(0, 20).map((m) => (
                      <div key={m.name} className="truncate font-mono px-1.5 py-0.5">{m.name} → {m.returnType}</div>
                    ))}
                  </div>
                )}
                <div>
                  <div className="mb-1 font-semibold text-emerald-400">Types ({schema.userTypes.length})</div>
                  {schema.userTypes.slice(0, 25).map((t) => (
                    <div key={t.name} className="truncate font-mono px-1.5 py-0.5 text-muted-foreground">{t.kind} {t.name}</div>
                  ))}
                </div>
              </>
            )}
          </div>

          <div className="lg:col-span-4 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold">GraphQL Operation</span>
              <Badge variant={syntaxCheck.valid ? "success" : "destructive"}>
                {syntaxCheck.valid ? "Syntax OK" : "Syntax Error"}
              </Badge>
            </div>
            {!syntaxCheck.valid && (
              <div className="flex items-center gap-1.5 rounded bg-destructive/10 px-2 py-1 text-[11px] text-destructive">
                <AlertTriangle className="size-3.5" /> {syntaxCheck.errors[0]}
              </div>
            )}
            <Textarea mono value={query} onChange={(e) => setQuery(e.target.value)} className="h-64 text-xs" />
            <div className="text-xs font-semibold">Query Variables (JSON)</div>
            <Textarea mono value={variables} onChange={(e) => setVariables(e.target.value)} className="h-32 text-xs" />
          </div>

          <div className="lg:col-span-5 space-y-2">
            <div className="text-xs font-semibold">Response Payload</div>
            <pre className="h-80 overflow-auto rounded-lg border border-border bg-muted/40 p-3 font-mono text-xs">
              {response || "Run a query to inspect JSON output."}
            </pre>
            {history.length > 0 && (
              <div className="rounded-lg border border-border bg-card p-2 text-[11px]">
                <div className="mb-1 font-semibold text-muted-foreground">Recent Queries</div>
                {history.slice(0, 4).map((h, i) => (
                  <div key={i} className="flex justify-between gap-2 truncate font-mono">
                    <span className="truncate">{h.query}</span>
                    <Badge variant="outline" className="text-[9px]">{h.status}</Badge>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </ToolShell>
  );
}
