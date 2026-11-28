/**
 * Pure code generation & formatting helpers for Advanced Development Toolkit
 * (.NET, React/TypeScript, Python, Testing, Production).
 */

function toPascal(s: string): string {
  return s
    .replace(/[^a-zA-Z0-9]+(.)/g, (_, c: string) => c.toUpperCase())
    .replace(/^[a-z]/, (c) => c.toUpperCase()) || "Root";
}

function toSnake(s: string): string {
  return s
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toLowerCase() || "field";
}

function tsTypeOf(v: unknown, name: string, nested: Map<string, string>): string {
  if (v === null || v === undefined) return "unknown | null";
  if (typeof v === "string") return "string";
  if (typeof v === "number") return "number";
  if (typeof v === "boolean") return "boolean";
  if (Array.isArray(v)) {
    if (v.length === 0) return "unknown[]";
    return `${tsTypeOf(v[0], name, nested)}[]`;
  }
  if (typeof v === "object") {
    const iface = toPascal(name);
    generateTsNested(v as Record<string, unknown>, iface, nested);
    return iface;
  }
  return "unknown";
}

function generateTsNested(obj: Record<string, unknown>, name: string, nested: Map<string, string>) {
  const lines = [`export interface ${name} {`];
  for (const [k, v] of Object.entries(obj)) {
    const safeKey = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(k) ? k : JSON.stringify(k);
    lines.push(`  ${safeKey}: ${tsTypeOf(v, k, nested)};`);
  }
  lines.push("}");
  nested.set(name, lines.join("\n"));
}

export function jsonToTypeScript(jsonText: string, rootName = "RootDto"): string {
  const parsed = JSON.parse(jsonText);
  const sample = Array.isArray(parsed) ? parsed[0] : parsed;
  if (!sample || typeof sample !== "object") {
    return `export type ${rootName} = ${typeof sample};`;
  }
  const nested = new Map<string, string>();
  generateTsNested(sample as Record<string, unknown>, toPascal(rootName), nested);
  return [...nested.values()].join("\n\n");
}

function pyTypeOf(v: unknown, name: string, nested: Map<string, string>): string {
  if (v === null || v === undefined) return "Any | None = None";
  if (typeof v === "string") return "str";
  if (typeof v === "number") return Number.isInteger(v) ? "int" : "float";
  if (typeof v === "boolean") return "bool";
  if (Array.isArray(v)) {
    if (v.length === 0) return "list[Any]";
    return `list[${pyTypeOf(v[0], name, nested).replace(/ = None$/, "")}]`;
  }
  if (typeof v === "object") {
    const cls = toPascal(name);
    generatePyNested(v as Record<string, unknown>, cls, nested);
    return cls;
  }
  return "Any";
}

function generatePyNested(obj: Record<string, unknown>, name: string, nested: Map<string, string>) {
  const lines = [`class ${name}(BaseModel):`];
  const entries = Object.entries(obj);
  if (entries.length === 0) lines.push("    pass");
  for (const [k, v] of entries) {
    const pyKey = toSnake(k);
    const t = pyTypeOf(v, k, nested);
    if (pyKey !== k) {
      lines.push(`    ${pyKey}: ${t} = Field(alias="${k}")`);
    } else {
      lines.push(`    ${pyKey}: ${t}`);
    }
  }
  nested.set(name, lines.join("\n"));
}

export function jsonToPythonPydantic(jsonText: string, rootName = "RootModel"): string {
  const parsed = JSON.parse(jsonText);
  const sample = Array.isArray(parsed) ? parsed[0] : parsed;
  if (!sample || typeof sample !== "object") {
    return `from typing import Any\n${rootName} = Any`;
  }
  const nested = new Map<string, string>();
  generatePyNested(sample as Record<string, unknown>, toPascal(rootName), nested);
  return ["from typing import Any", "from pydantic import BaseModel, Field", "", ...nested.values()].join("\n\n");
}

/** Lightweight brace-based C# formatter for snippets & DTOs. */
export function formatCsharp(code: string): string {
  const lines = code.replace(/\r\n/g, "\n").split("\n");
  let indent = 0;
  const out: string[] = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      if (out.length > 0 && out[out.length - 1] !== "") out.push("");
      continue;
    }
    if (line.startsWith("}")) indent = Math.max(0, indent - 1);
    out.push(`${"    ".repeat(indent)}${line}`);
    if (line.endsWith("{") && !line.startsWith("//")) indent++;
  }
  return out.join("\n").trim();
}

/** Clean Python whitespace & 4-space block formatting helper. */
export function formatPython(code: string): string {
  return code
    .replace(/\r\n/g, "\n")
    .replace(/\t/g, "    ")
    .split("\n")
    .map((l) => l.replace(/[ \t]+$/, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function generateReactComponent(name: string, withProps: boolean): string {
  const comp = toPascal(name || "UserCard");
  if (!withProps) {
    return `import { useState } from "react";

export function ${comp}() {
  const [open, setOpen] = useState(false);
  return (
    <section className="rounded-lg border p-4">
      <h2 className="text-sm font-semibold">${comp}</h2>
      <button type="button" onClick={() => setOpen((v) => !v)}>
        {open ? "Hide" : "Show"}
      </button>
    </section>
  );
}`;
  }
  return `import type { ReactNode } from "react";

export interface ${comp}Props {
  title: string;
  subtitle?: string;
  children?: ReactNode;
}

export function ${comp}({ title, subtitle, children }: ${comp}Props) {
  return (
    <section className="rounded-lg border p-4">
      <h2 className="text-sm font-semibold">{title}</h2>
      {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
      {children}
    </section>
  );
}`;
}

export function generateReactApiService(resource: string): string {
  const clean = resource.replace(/^\/+/, "") || "orders";
  const pascal = toPascal(clean);
  return `export interface ${pascal}Dto {
  id: string;
  name: string;
}

export async function list${pascal}(signal?: AbortSignal): Promise<${pascal}Dto[]> {
  const res = await fetch(\`/api/${clean}\`, { signal, credentials: "include" });
  if (!res.ok) throw new Error(\`HTTP \${res.status}\`);
  return res.json();
}

export async function create${pascal}(payload: Omit<${pascal}Dto, "id">): Promise<${pascal}Dto> {
  const res = await fetch(\`/api/${clean}\`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(\`HTTP \${res.status}\`);
  return res.json();
}`;
}

export const TESTING_SNIPPETS: { title: string; category: string; lang: string; code: string }[] = [
  {
    title: "xUnit + Moq Unit Test (.NET)",
    category: "Unit Testing",
    lang: "csharp",
    code: `public class OrderServiceTests {
    [Fact]
    public async Task CreateAsync_ValidOrder_SavesAndReturnsId() {
        var repo = new Mock<IOrderRepository>();
        var sut = new OrderService(repo.Object);
        var id = await sut.CreateAsync(new CreateOrderCmd(Guid.NewGuid(), 42m), CancellationToken.None);
        Assert.NotEqual(Guid.Empty, id);
        repo.Verify(r => r.AddAsync(It.IsAny<Order>(), It.IsAny<CancellationToken>()), Times.Once);
    }
}`,
  },
  {
    title: "NUnit Parameterized Test (.NET)",
    category: "Unit Testing",
    lang: "csharp",
    code: `[TestFixture]
public class DiscountTests {
    [TestCase(100, 10, 90)]
    [TestCase(200, 25, 150)]
    public void ApplyDiscount_ComputesExpectedTotal(decimal price, decimal pct, decimal expected) {
        Assert.That(Pricing.ApplyDiscount(price, pct), Is.EqualTo(expected));
    }
}`,
  },
  {
    title: "ASP.NET Core Integration Test (WebApplicationFactory)",
    category: "Integration Testing",
    lang: "csharp",
    code: `public class OrdersApiTests(WebApplicationFactory<Program> factory) : IClassFixture<WebApplicationFactory<Program>> {
    [Fact]
    public async Task GetHealth_ReturnsOk() {
        var client = factory.CreateClient();
        var res = await client.GetAsync("/healthz");
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
    }
}`,
  },
  {
    title: "BenchmarkDotNet Microbenchmark",
    category: "Performance Testing",
    lang: "csharp",
    code: `[MemoryDiagnoser]
public class JsonBenchmarks {
    private readonly OrderDto _dto = new(Guid.NewGuid(), 99.95m);
    [Benchmark]
    public string SystemTextJson() => JsonSerializer.Serialize(_dto);
}`,
  },
  {
    title: "Playwright E2E Test (TypeScript)",
    category: "E2E / UI Testing",
    lang: "typescript",
    code: `import { test, expect } from "@playwright/test";

test("login and load dashboard", async ({ page }) => {
  await page.goto("https://localhost:5173");
  await page.getByLabel("Email").fill("dev@example.com");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: /dashboard/i })).toBeVisible();
});`,
  },
  {
    title: "Selenium WebDriver (C#)",
    category: "E2E / UI Testing",
    lang: "csharp",
    code: `using var driver = new ChromeDriver();
driver.Navigate().GoToUrl("http://localhost:5173");
var heading = driver.FindElement(By.TagName("h1")).Text;
Assert.Contains("DevHelper", heading);`,
  },
  {
    title: "k6 Load Test Script",
    category: "Load Testing",
    lang: "javascript",
    code: `import http from "k6/http";
import { check, sleep } from "k6";

export const options = { vus: 50, duration: "30s" };
export default function () {
  const res = http.get("http://localhost:5000/api/orders");
  check(res, { "status is 200": (r) => r.status === 200, "p95 < 200ms": (r) => r.timings.duration < 200 });
  sleep(1);
}`,
  },
  {
    title: "Postman Test Script (pm.test)",
    category: "API Testing",
    lang: "javascript",
    code: `pm.test("Status is 200 and response < 300ms", function () {
  pm.response.to.have.status(200);
  pm.expect(pm.response.responseTime).to.be.below(300);
  const body = pm.response.json();
  pm.expect(body).to.have.property("id");
});`,
  },
];

export const PRODUCTION_SNIPPETS: { title: string; category: string; lang: string; code: string }[] = [
  {
    title: "OpenTelemetry Tracing + Prometheus Metrics (.NET)",
    category: "Monitoring & OpenTelemetry",
    lang: "csharp",
    code: `builder.Services.AddOpenTelemetry()
    .ConfigureResource(r => r.AddService("Orders.Api"))
    .WithTracing(t => t.AddAspNetCoreInstrumentation().AddHttpClientInstrumentation().AddOtlpExporter())
    .WithMetrics(m => m.AddAspNetCoreInstrumentation().AddPrometheusExporter());
app.MapPrometheusScrapingEndpoint("/metrics");`,
  },
  {
    title: "Liveness & Readiness Health Checks (.NET)",
    category: "Health Checks",
    lang: "csharp",
    code: `builder.Services.AddHealthChecks()
    .AddNpgSql(builder.Configuration.GetConnectionString("Default")!, name: "postgres")
    .AddRedis(builder.Configuration.GetConnectionString("Redis")!, name: "redis");
app.MapHealthChecks("/healthz");
app.MapHealthChecks("/readyz", new HealthCheckOptions { Predicate = r => r.Tags.Contains("ready") });`,
  },
  {
    title: "Serilog Structured Logging to Console + Elasticsearch",
    category: "Application Logging (ELK)",
    lang: "csharp",
    code: `Log.Logger = new LoggerConfiguration()
    .Enrich.FromLogContext()
    .Enrich.WithProperty("Service", "Orders.Api")
    .WriteTo.Console(new CompactJsonFormatter())
    .WriteTo.Elasticsearch(new ElasticsearchSinkOptions(new Uri("http://elasticsearch:9200")) {
        AutoRegisterTemplate = true,
        IndexFormat = "orders-logs-{0:yyyy.MM.dd}"
    })
    .CreateLogger();`,
  },
  {
    title: "Prometheus Scrape & Grafana Alert Rule (YAML)",
    category: "Grafana & Prometheus",
    lang: "yaml",
    code: `scrape_configs:
  - job_name: 'orders-api'
    metrics_path: '/metrics'
    static_configs:
      - targets: ['orders-api:8080']
# PromQL high 5xx rate alert:
# sum(rate(http_server_request_duration_seconds_count{http_response_status_code=~"5.."}[5m])) / sum(rate(http_server_request_duration_seconds_count[5m])) > 0.02`,
  },
  {
    title: "Azure Application Insights + Performance Diagnostics",
    category: "Diagnostics & Runbooks",
    lang: "bash",
    code: `# Live .NET counters & memory dump diagnostics
dotnet-counters monitor --process-id <PID> --counters System.Runtime,Microsoft.AspNetCore.Hosting
dotnet-gcdump collect --process-id <PID>
dotnet-trace collect --process-id <PID> --duration 00:00:30`,
  },
  {
    title: "Production Deployment & Troubleshooting Checklist",
    category: "Deployment Checklist",
    lang: "markdown",
    code: `- [ ] TLS valid (>14 days remaining) & HTTPS redirect active
- [ ] Secrets loaded via Key Vault / DPAPI / Env (never appsettings.json)
- [ ] /healthz and /readyz passing in orchestrator
- [ ] DB migrations tested backward-compatible; indexes verified with EXPLAIN
- [ ] Structured logs include TraceId/CorrelationId; PII masked
- [ ] Rate limiting, CORS allowlist, and security headers verified`,
  },
];
