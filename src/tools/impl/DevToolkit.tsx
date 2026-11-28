import { useMemo, useState } from "react";
import { Code2, Atom, Terminal, FlaskConical, Activity, Play } from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { CopyButton } from "@/components/CopyButton";
import {
  formatCsharp,
  formatPython,
  generateReactApiService,
  generateReactComponent,
  jsonToPythonPydantic,
  jsonToTypeScript,
  PRODUCTION_SNIPPETS,
  TESTING_SNIPPETS,
} from "@/tools/lib/devToolkit";
import { DEFAULT_CSHARP_OPTIONS, jsonToCSharp } from "@/tools/lib/json";
import { cn } from "@/lib/utils";

type MainTab = "dotnet" | "react" | "python" | "testing" | "production";

const SAMPLE_JSON = `{
  "orderId": "ord_1042",
  "customerName": "Ada Lovelace",
  "totalAmount": 149.50,
  "isPaid": true,
  "items": [{ "sku": "BOOK-1", "qty": 2 }]
}`;

export function DevToolkit() {
  const [tab, setTab] = useState<MainTab>("dotnet");

  // .NET Tools
  const [dotnetSub, setDotnetSub] = useState<"json2cs" | "format" | "linq" | "connstr" | "ef" | "di">("json2cs");
  const [csJson, setCsJson] = useState(SAMPLE_JSON);
  const [csClassName, setCsClassName] = useState("OrderDto");
  const [csAsRecord, setCsAsRecord] = useState(true);
  const [csCode, setCsCode] = useState(`public class Demo {\npublic int Id {get;set;}\npublic void Run(){\nif(Id>0){Console.WriteLine("ok");}\n}\n}`);
  const [linqThreshold, setLinqThreshold] = useState(50);
  const [connEngine, setConnEngine] = useState<"mssql" | "postgres" | "mysql">("mssql");
  const [connHost, setConnHost] = useState("localhost");
  const [connDb, setConnDb] = useState("AppDb");
  const [connUser, setConnUser] = useState("app_user");
  const [efName, setEfName] = useState("AddOrdersIndex");

  // React Tools
  const [reactSub, setReactSub] = useState<"json2ts" | "component" | "service" | "hooks" | "forms">("json2ts");
  const [tsJson, setTsJson] = useState(SAMPLE_JSON);
  const [compName, setCompName] = useState("OrderCard");
  const [compProps, setCompProps] = useState(true);
  const [apiResource, setApiResource] = useState("orders");

  // Python Tools
  const [pySub, setPySub] = useState<"json2py" | "reqs" | "venv" | "df" | "format" | "flask" | "fastapi">("json2py");
  const [pyJson, setPyJson] = useState(SAMPLE_JSON);
  const [pyPkgs, setPyPkgs] = useState("fastapi>=0.115\nuvicorn[standard]>=0.32\npydantic>=2.9\npandas>=2.2\nnumpy>=2.1\nscikit-learn>=1.5");
  const [pyCode, setPyCode] = useState("def greet(name: str):\n\treturn f'Hello {name}'   \n");

  const csharpGenerated = useMemo(() => {
    try {
      return jsonToCSharp(csJson, {
        ...DEFAULT_CSHARP_OPTIONS,
        rootName: csClassName || "Root",
        useRecords: csAsRecord,
      });
    } catch (e) {
      return `// Invalid JSON: ${(e as Error).message}`;
    }
  }, [csJson, csClassName, csAsRecord]);

  const tsGenerated = useMemo(() => {
    try {
      return jsonToTypeScript(tsJson, "OrderDto");
    } catch (e) {
      return `// Invalid JSON: ${(e as Error).message}`;
    }
  }, [tsJson]);

  const pyGenerated = useMemo(() => {
    try {
      return jsonToPythonPydantic(pyJson, "OrderModel");
    } catch (e) {
      return `# Invalid JSON: ${(e as Error).message}`;
    }
  }, [pyJson]);

  const linqSampleData = useMemo(() => [
    { id: 1, name: "API Gateway", cost: 120, active: true },
    { id: 2, name: "Worker Node", cost: 45, active: true },
    { id: 3, name: "Legacy VM", cost: 85, active: false },
    { id: 4, name: "Redis Cache", cost: 65, active: true },
  ], []);

  const linqOutput = useMemo(() => {
    const filtered = linqSampleData
      .filter((x) => x.active && x.cost >= linqThreshold)
      .sort((a, b) => b.cost - a.cost)
      .map((x) => `${x.name} ($${x.cost})`);
    return filtered;
  }, [linqSampleData, linqThreshold]);

  const builtConnStr = useMemo(() => {
    if (connEngine === "mssql") return `Server=tcp:${connHost},1433;Database=${connDb};User Id=${connUser};Password=<PASSWORD>;TrustServerCertificate=True;Encrypt=True;`;
    if (connEngine === "postgres") return `Host=${connHost};Port=5432;Database=${connDb};Username=${connUser};Password=<PASSWORD>;SSL Mode=Require;`;
    return `Server=${connHost};Port=3306;Database=${connDb};Uid=${connUser};Pwd=<PASSWORD>;SslMode=Preferred;`;
  }, [connEngine, connHost, connDb, connUser]);

  return (
    <ToolShell
      toolId="dev-toolkit"
      title="Advanced Development Toolkit"
      description=".NET, React/TypeScript, Python, Testing, and Production engineering generators, playgrounds & runbooks."
    >
      <div className="mb-4 flex flex-wrap gap-1 border-b border-border">
        {(
          [
            ["dotnet", ".NET Tools", Code2],
            ["react", "React & TS Tools", Atom],
            ["python", "Python Tools", Terminal],
            ["testing", "Testing Tools", FlaskConical],
            ["production", "Production Tools", Activity],
          ] as [MainTab, string, typeof Code2][]
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={cn(
              "flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium",
              tab === id ? "border-b-2 border-primary text-primary" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className="size-3.5" /> {label}
          </button>
        ))}
      </div>

      {tab === "dotnet" && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ["json2cs", "JSON → C# / DTO"],
                ["format", "C# Formatter"],
                ["linq", "LINQ Playground"],
                ["connstr", "Connection String Builder"],
                ["ef", "EF Core Migrations"],
                ["di", "DI & API Response"],
              ] as const
            ).map(([id, label]) => (
              <Button key={id} size="sm" variant={dotnetSub === id ? "default" : "outline"} onClick={() => setDotnetSub(id)}>{label}</Button>
            ))}
          </div>

          {dotnetSub === "json2cs" && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <Input className="h-8 w-44 text-xs" value={csClassName} onChange={(e) => setCsClassName(e.target.value)} placeholder="Root class name" />
                <label className="flex items-center gap-1.5 text-xs">
                  <input type="checkbox" checked={csAsRecord} onChange={(e) => setCsAsRecord(e.target.checked)} /> Use C# record
                </label>
              </div>
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                <Textarea mono className="h-64 text-xs" value={csJson} onChange={(e) => setCsJson(e.target.value)} />
                <div className="relative">
                  <CopyButton value={csharpGenerated} className="absolute right-2 top-2" size="sm" variant="ghost" />
                  <Textarea mono readOnly className="h-64 bg-muted/30 text-xs" value={csharpGenerated} />
                </div>
              </div>
            </div>
          )}

          {dotnetSub === "format" && (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <Textarea mono className="h-64 text-xs" value={csCode} onChange={(e) => setCsCode(e.target.value)} />
              <div className="relative">
                <CopyButton value={formatCsharp(csCode)} className="absolute right-2 top-2" size="sm" variant="ghost" />
                <Textarea mono readOnly className="h-64 bg-muted/30 text-xs" value={formatCsharp(csCode)} />
              </div>
            </div>
          )}

          {dotnetSub === "linq" && (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <div className="rounded-md border border-border p-3 space-y-2">
                <div className="flex items-center gap-2 text-xs">
                  <span>Filter active items with cost ≥</span>
                  <Input type="number" className="h-7 w-20 text-xs" value={linqThreshold} onChange={(e) => setLinqThreshold(Number(e.target.value) || 0)} />
                </div>
                <pre className="mono rounded bg-secondary/40 p-2.5 text-xs">{`var result = services\n    .Where(x => x.Active && x.Cost >= ${linqThreshold})\n    .OrderByDescending(x => x.Cost)\n    .Select(x => $"{x.Name} ($\{x.Cost})")\n    .ToList();`}</pre>
              </div>
              <div className="rounded-md border border-border p-3 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold"><Play className="size-3.5 text-success" /> Live Result ({linqOutput.length})</div>
                <ul className="list-disc pl-5 text-xs font-mono">
                  {linqOutput.map((item) => <li key={item}>{item}</li>)}
                </ul>
              </div>
            </div>
          )}

          {dotnetSub === "connstr" && (
            <div className="space-y-3 rounded-md border border-border p-4">
              <div className="flex flex-wrap gap-2">
                <select className="h-8 rounded-md border border-input bg-transparent px-2 text-xs" value={connEngine} onChange={(e) => setConnEngine(e.target.value as "mssql" | "postgres" | "mysql")}>
                  <option value="mssql">SQL Server</option>
                  <option value="postgres">PostgreSQL (Npgsql)</option>
                  <option value="mysql">MySQL</option>
                </select>
                <Input className="h-8 w-44 text-xs" value={connHost} onChange={(e) => setConnHost(e.target.value)} placeholder="Host" />
                <Input className="h-8 w-40 text-xs" value={connDb} onChange={(e) => setConnDb(e.target.value)} placeholder="Database" />
                <Input className="h-8 w-36 text-xs" value={connUser} onChange={(e) => setConnUser(e.target.value)} placeholder="User" />
              </div>
              <div className="flex items-center gap-2 rounded bg-secondary/40 p-2.5 text-xs font-mono">
                <span className="flex-1 break-all">{builtConnStr}</span>
                <CopyButton value={builtConnStr} size="sm" variant="ghost" />
              </div>
            </div>
          )}

          {dotnetSub === "ef" && (
            <div className="space-y-2 rounded-md border border-border p-4">
              <Input className="h-8 max-w-xs text-xs" value={efName} onChange={(e) => setEfName(e.target.value)} placeholder="MigrationName" />
              {[
                `dotnet ef migrations add ${efName || "Init"}`,
                "dotnet ef database update",
                "dotnet ef migrations script --idempotent -o migrate.sql",
                "dotnet ef migrations remove",
              ].map((cmd) => (
                <div key={cmd} className="flex items-center justify-between rounded bg-secondary/30 px-3 py-1.5 text-xs font-mono">
                  <span>{cmd}</span>
                  <CopyButton value={cmd} size="sm" variant="ghost" />
                </div>
              ))}
            </div>
          )}

          {dotnetSub === "di" && (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <CodeCard
                title="DI Lifetimes & Keyed Services (.NET 8/9/10)"
                code={`builder.Services.AddSingleton<ICacheMux, RedisMux>();\nbuilder.Services.AddScoped<IOrderRepository, EfOrderRepository>();\nbuilder.Services.AddTransient<IEmailSender, SmtpSender>();\nbuilder.Services.AddKeyedScoped<IPaymentProvider, StripeProvider>("stripe");`}
              />
              <CodeCard
                title="Standardized API Response Wrapper"
                code={`public sealed record ApiResult<T>(bool Success, T? Data, string? Error = null, string? TraceId = null) {\n    public static ApiResult<T> Ok(T data) => new(true, data);\n    public static ApiResult<T> Fail(string error, string? traceId = null) => new(false, default, error, traceId);\n}`}
              />
            </div>
          )}
        </div>
      )}

      {tab === "react" && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ["json2ts", "JSON → TypeScript"],
                ["component", "Component Generator"],
                ["service", "API Service Generator"],
                ["hooks", "Hook Examples"],
                ["forms", "Zod Form Validation"],
              ] as const
            ).map(([id, label]) => (
              <Button key={id} size="sm" variant={reactSub === id ? "default" : "outline"} onClick={() => setReactSub(id)}>{label}</Button>
            ))}
          </div>

          {reactSub === "json2ts" && (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <Textarea mono className="h-64 text-xs" value={tsJson} onChange={(e) => setTsJson(e.target.value)} />
              <div className="relative">
                <CopyButton value={tsGenerated} className="absolute right-2 top-2" size="sm" variant="ghost" />
                <Textarea mono readOnly className="h-64 bg-muted/30 text-xs" value={tsGenerated} />
              </div>
            </div>
          )}
          {reactSub === "component" && (
            <div className="space-y-2">
              <div className="flex items-center gap-3">
                <Input className="h-8 w-48 text-xs" value={compName} onChange={(e) => setCompName(e.target.value)} placeholder="ComponentName" />
                <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={compProps} onChange={(e) => setCompProps(e.target.checked)} /> Typed Props</label>
              </div>
              <CodeCard title={`${compName || "Component"}.tsx`} code={generateReactComponent(compName, compProps)} />
            </div>
          )}
          {reactSub === "service" && (
            <div className="space-y-2">
              <Input className="h-8 w-48 text-xs" value={apiResource} onChange={(e) => setApiResource(e.target.value)} placeholder="Resource (e.g. orders)" />
              <CodeCard title={`services/${apiResource || "orders"}.ts`} code={generateReactApiService(apiResource)} />
            </div>
          )}
          {reactSub === "hooks" && (
            <CodeCard
              title="useFetchWithAbort.ts"
              code={`export function useFetchJson<T>(url: string) {\n  const [data, setData] = useState<T | null>(null);\n  const [error, setError] = useState<string | null>(null);\n  useEffect(() => {\n    const ac = new AbortController();\n    fetch(url, { signal: ac.signal }).then((r) => r.json()).then(setData).catch((e) => { if (e.name !== "AbortError") setError(e.message); });\n    return () => ac.abort();\n  }, [url]);\n  return { data, error };\n}`}
            />
          )}
          {reactSub === "forms" && (
            <CodeCard
              title="Zod + React Hook Form Example"
              code={`const Schema = z.object({ email: z.string().email(), port: z.coerce.number().int().min(1).max(65535) });\ntype FormValues = z.infer<typeof Schema>;\n// const { register, handleSubmit, formState: { errors } } = useForm<FormValues>({ resolver: zodResolver(Schema) });`}
            />
          )}
        </div>
      )}

      {tab === "python" && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ["json2py", "JSON → Pydantic"],
                ["reqs", "requirements.txt"],
                ["venv", "Virtualenv / uv"],
                ["df", "Pandas DataFrame"],
                ["format", "Python Formatter"],
                ["flask", "Flask Boilerplate"],
                ["fastapi", "FastAPI Boilerplate"],
              ] as const
            ).map(([id, label]) => (
              <Button key={id} size="sm" variant={pySub === id ? "default" : "outline"} onClick={() => setPySub(id)}>{label}</Button>
            ))}
          </div>

          {pySub === "json2py" && (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <Textarea mono className="h-64 text-xs" value={pyJson} onChange={(e) => setPyJson(e.target.value)} />
              <div className="relative">
                <CopyButton value={pyGenerated} className="absolute right-2 top-2" size="sm" variant="ghost" />
                <Textarea mono readOnly className="h-64 bg-muted/30 text-xs" value={pyGenerated} />
              </div>
            </div>
          )}
          {pySub === "reqs" && (
            <div className="space-y-2">
              <div className="flex justify-end"><CopyButton value={pyPkgs} label="Copy requirements.txt" /></div>
              <Textarea mono className="h-56 text-xs" value={pyPkgs} onChange={(e) => setPyPkgs(e.target.value)} />
            </div>
          )}
          {pySub === "venv" && (
            <CodeCard
              title="Python Virtual Environments (venv & uv)"
              code={`# Built-in venv (Windows PowerShell)\npython -m venv .venv\n.venv\\Scripts\\Activate.ps1\npip install -r requirements.txt\n\n# Fast uv workflow\nuv venv\nuv pip install fastapi uvicorn pandas`}
            />
          )}
          {pySub === "df" && (
            <CodeCard
              title="Pandas Cleaning, Aggregation & Parquet Export"
              code={`import pandas as pd\ndf = pd.read_csv("orders.csv", parse_dates=["created_at"])\ndf["amount"] = df["amount"].fillna(0.0)\nsummary = df.groupby("region", as_index=False).agg(revenue=("amount", "sum"), orders=("id", "count"))\nsummary.to_parquet("summary.parquet", index=False)`}
            />
          )}
          {pySub === "format" && (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <Textarea mono className="h-56 text-xs" value={pyCode} onChange={(e) => setPyCode(e.target.value)} />
              <div className="relative">
                <CopyButton value={formatPython(pyCode)} className="absolute right-2 top-2" size="sm" variant="ghost" />
                <Textarea mono readOnly className="h-56 bg-muted/30 text-xs" value={formatPython(pyCode)} />
              </div>
            </div>
          )}
          {pySub === "flask" && (
            <CodeCard
              title="app.py (Flask API)"
              code={`from flask import Flask, jsonify, request\n\napp = Flask(__name__)\n\n@app.get("/healthz")\ndef health():\n    return jsonify({"status": "ok"})\n\n@app.post("/items")\ndef create_item():\n    data = request.get_json(force=True)\n    return jsonify({"created": data}), 201`}
            />
          )}
          {pySub === "fastapi" && (
            <CodeCard
              title="main.py (FastAPI + Pydantic v2)"
              code={`from fastapi import FastAPI\nfrom pydantic import BaseModel\n\napp = FastAPI(title="DevHelper Service")\n\nclass ItemIn(BaseModel):\n    name: str\n    price: float\n\n@app.post("/items")\nasync def create_item(item: ItemIn):\n    return {"ok": True, "item": item}`}
            />
          )}
        </div>
      )}

      {tab === "testing" && (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {TESTING_SNIPPETS.map((s) => (
            <CodeCard key={s.title} title={`${s.category} · ${s.title}`} code={s.code} />
          ))}
        </div>
      )}

      {tab === "production" && (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {PRODUCTION_SNIPPETS.map((s) => (
            <CodeCard key={s.title} title={`${s.category} · ${s.title}`} code={s.code} />
          ))}
        </div>
      )}
    </ToolShell>
  );
}

function CodeCard({ title, code }: { title: string; code: string }) {
  return (
    <div className="rounded-lg border border-border bg-card/50 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold">{title}</span>
        <CopyButton value={code} size="sm" variant="outline" />
      </div>
      <pre className="mono max-h-60 overflow-auto rounded-md border border-border bg-secondary/35 p-2.5 text-xs">{code}</pre>
    </div>
  );
}
