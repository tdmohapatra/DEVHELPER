import { useMemo, useState } from "react";
import { CheckCircle2, Sparkles, Wand2, XCircle } from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { CopyButton } from "@/components/CopyButton";
import { toast } from "@/components/ui/toast";
import {
  generateMockFromSchema,
  inferJsonSchemaFromSample,
  lintOpenApiSpec,
  validateJsonAgainstSchema,
} from "@/tools/lib/schemaValidator";
import { usePlatformStore } from "@/stores/usePlatformStore";

const SAMPLE_SCHEMA = `{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "required": ["orderId", "email", "amount"],
  "properties": {
    "orderId": { "type": "string", "format": "uuid" },
    "email": { "type": "string", "format": "email" },
    "amount": { "type": "number", "minimum": 1 }
  }
}`;

const SAMPLE_PAYLOAD = `{
  "orderId": "550e8400-e29b-41d4-a716-446655440000",
  "email": "invalid-email",
  "amount": 0
}`;

export function SchemaValidatorTool() {
  const { setContextualAiOpen, setAiDrawerPromptDraft, setToolSnapshot } = usePlatformStore();

  const [mode, setMode] = useState<"json-schema" | "openapi">("json-schema");
  const [schemaText, setSchemaText] = useState(SAMPLE_SCHEMA);
  const [payloadText, setPayloadText] = useState(SAMPLE_PAYLOAD);

  const jsonResult = useMemo(() => {
    if (mode !== "json-schema") return { errors: [], parseError: "" };
    try {
      const schema = JSON.parse(schemaText);
      const data = JSON.parse(payloadText);
      const errors = validateJsonAgainstSchema(data, schema);
      setToolSnapshot("schema-validator", {
        summary: `JSON Schema validation: ${errors.length} error(s)`,
        payload: JSON.stringify(errors, null, 2),
      });
      return { errors, parseError: "" };
    } catch (e) {
      return { errors: [], parseError: (e as Error).message };
    }
  }, [mode, schemaText, payloadText, setToolSnapshot]);

  const openapiIssues = useMemo(() => {
    if (mode !== "openapi") return [];
    try {
      return lintOpenApiSpec(JSON.parse(schemaText));
    } catch (e) {
      return [`Invalid JSON OpenAPI document: ${(e as Error).message}`];
    }
  }, [mode, schemaText]);

  const inferSchema = () => {
    try {
      const sample = JSON.parse(payloadText);
      setSchemaText(JSON.stringify(inferJsonSchemaFromSample(sample), null, 2));
      toast.success("Generated Draft 2020-12 JSON Schema from sample");
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const generateMock = () => {
    try {
      const schema = JSON.parse(schemaText);
      setPayloadText(JSON.stringify(generateMockFromSchema(schema), null, 2));
      toast.success("Generated mock JSON payload");
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const explainWithAi = () => {
    const errs = mode === "json-schema" ? jsonResult.errors.map((e) => `${e.path}: ${e.message}`) : openapiIssues;
    setAiDrawerPromptDraft(`Explain these ${mode} validation issues and provide exact fixes:\n${errs.join("\n")}`);
    setContextualAiOpen(true);
  };

  return (
    <ToolShell
      toolId="schema-validator"
      title="JSON Schema & OpenAPI Mock Validator"
      description="Validate JSON payloads against JSON Schema Draft 2020-12, lint OpenAPI 3.x specs, infer schemas, and generate mocks"
      actions={
        <div className="flex items-center gap-2">
          <Button size="sm" variant={mode === "json-schema" ? "secondary" : "ghost"} onClick={() => setMode("json-schema")}>
            JSON Schema 2020-12
          </Button>
          <Button size="sm" variant={mode === "openapi" ? "secondary" : "ghost"} onClick={() => setMode("openapi")}>
            OpenAPI Linter
          </Button>
          <Button size="sm" variant="outline" onClick={explainWithAi}>
            <Sparkles className="mr-1 size-3.5 text-fuchsia-400" /> AI Explain
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {mode === "json-schema" && (
            <>
              <Button size="sm" variant="secondary" onClick={inferSchema}>
                <Wand2 className="mr-1 size-3.5" /> Infer Schema from Payload
              </Button>
              <Button size="sm" variant="secondary" onClick={generateMock}>
                Generate Mock JSON from Schema
              </Button>
            </>
          )}
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span>{mode === "json-schema" ? "JSON Schema (Draft 2020-12)" : "OpenAPI JSON Spec"}</span>
              <CopyButton value={schemaText} />
            </div>
            <Textarea mono value={schemaText} onChange={(e) => setSchemaText(e.target.value)} className="h-72 text-xs" />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span>{mode === "json-schema" ? "JSON Payload to Validate" : "Linter Findings"}</span>
              {mode === "json-schema" && <CopyButton value={payloadText} />}
            </div>
            {mode === "json-schema" ? (
              <Textarea mono value={payloadText} onChange={(e) => setPayloadText(e.target.value)} className="h-72 text-xs" />
            ) : (
              <div className="h-72 overflow-auto rounded-md border border-border bg-card p-3 space-y-2 text-xs">
                {openapiIssues.length === 0 ? (
                  <div className="flex items-center gap-2 text-emerald-400">
                    <CheckCircle2 className="size-4" /> OpenAPI specification passed core structural checks.
                  </div>
                ) : (
                  openapiIssues.map((iss, i) => (
                    <div key={i} className="flex items-center gap-2 rounded bg-destructive/10 px-2.5 py-1.5 text-destructive">
                      <XCircle className="size-4 shrink-0" /> {iss}
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>

        {mode === "json-schema" && (
          <div className="rounded-lg border border-border bg-card p-3 space-y-2 text-xs">
            <div className="flex items-center justify-between font-semibold">
              <span>Validation Output</span>
              <Badge variant={!jsonResult.parseError && jsonResult.errors.length === 0 ? "success" : "destructive"}>
                {jsonResult.parseError
                  ? "Syntax Error"
                  : jsonResult.errors.length === 0
                    ? "Valid against Schema"
                    : `${jsonResult.errors.length} Violation(s)`}
              </Badge>
            </div>
            {jsonResult.parseError ? (
              <div className="text-destructive">{jsonResult.parseError}</div>
            ) : jsonResult.errors.length === 0 ? (
              <div className="flex items-center gap-2 text-emerald-400">
                <CheckCircle2 className="size-4" /> Payload matches all schema types, formats, bounds, and required keys.
              </div>
            ) : (
              jsonResult.errors.map((e, i) => (
                <div key={i} className="rounded bg-destructive/10 px-2.5 py-1.5 font-mono text-destructive">
                  {e.path}: {e.message}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </ToolShell>
  );
}
