import type { Question } from "./types";

export const EXTRA_DOTNET10_DB_MESSAGING: Question[] = [
  {
    id: "dn10-minimal-apis",
    topic: "dotnet",
    subtopic: ".NET 10 & Minimal APIs",
    level: "intermediate",
    mustKnow: true,
    question: "How do .NET 10 Minimal APIs, Route Groups, TypedResults, and Endpoint Filters work?",
    answer:
      "Minimal APIs eliminate controller boilerplate while keeping full DI, OpenAPI (`Microsoft.AspNetCore.OpenApi`), validation, and **Endpoint Filters** (`AddEndpointFilter`). Returning **`TypedResults`** (`Results<Ok<OrderDto>, NotFound, ValidationProblem>`) provides compile-time response type safety and accurate OpenAPI metadata.",
    language: "csharp",
    code: `var orders = app.MapGroup("/api/orders").RequireAuthorization();

orders.MapGet("/{id:guid}", async Task<Results<Ok<OrderDto>, NotFound>> (
    Guid id, AppDbContext db, CancellationToken ct) =>
{
    var dto = await db.Orders.Where(o => o.Id == id)
        .Select(o => new OrderDto(o.Id, o.Total)).FirstOrDefaultAsync(ct);
    return dto is null ? TypedResults.NotFound() : TypedResults.Ok(dto);
});`,
    useCases: ["High-throughput microservices, Vertical Slice APIs, Native AOT .NET 10 services"],
    commonMistakes: ["Returning untyped `IResult` everywhere without `.Produces<>()` or `TypedResults` (breaks OpenAPI schemas)"],
    prosCons: {
      pros: ["Lower memory/allocation overhead, Native AOT compatible, explicit route groups"],
      cons: ["Large files if endpoints aren't organized into feature modules"],
    },
    bestPractices: ["Group routes with `MapGroup`, return `Results<T1, T2>`, and extract each endpoint into its own feature class."],
    exercises: ["Convert a small `OrdersController` into a `MapOrdersEndpoints()` extension method using `TypedResults`."],
    revisionNotes: ["`MapGroup` + `TypedResults` + `AddEndpointFilter` = clean, AOT-ready Minimal APIs."],
    tags: ["dotnet10", "minimal-api", "typed-results", "openapi"],
  },
  {
    id: "dn10-global-exception",
    topic: "dotnet",
    subtopic: ".NET 10 & Resilience",
    level: "intermediate",
    mustKnow: true,
    question: "How do you implement Global Exception Handling with `IExceptionHandler` and `ProblemDetails` in .NET?",
    answer:
      "Modern ASP.NET Core uses **`IExceptionHandler`** paired with **`AddProblemDetails()`** instead of legacy `try/catch` middleware boilerplate. Exceptions are mapped cleanly to RFC 7807 `ProblemDetails` JSON responses with `traceId` while hiding internal stack traces in Production.",
    language: "csharp",
    code: `public sealed class DomainExceptionHandler(ILogger<DomainExceptionHandler> log) : IExceptionHandler {
    public async ValueTask<bool> TryHandleAsync(HttpContext ctx, Exception ex, CancellationToken ct) {
        if (ex is not DomainException de) return false;
        log.LogWarning(de, "Domain rule failed: {Message}", de.Message);
        ctx.Response.StatusCode = StatusCodes.Status400BadRequest;
        await ctx.Response.WriteAsJsonAsync(new ProblemDetails {
            Title = "Business rule violation",
            Detail = de.Message,
            Status = StatusCodes.Status400BadRequest
        }, ct);
        return true;
    }
}`,
    useCases: ["Consistent RFC 7807 JSON error payloads across all REST endpoints"],
    commonMistakes: ["Returning raw `ex.ToString()` stack traces to external callers in Production"],
    prosCons: {
      pros: ["Chainable multiple `IExceptionHandler` implementations, built-in ProblemDetails"],
      cons: ["Requires calling `app.UseExceptionHandler()` in the pipeline"],
    },
    bestPractices: ["Register specific handlers (validation, domain) before a catch-all 500 handler."],
    exercises: ["Register `AddExceptionHandler<DomainExceptionHandler>()` + `AddProblemDetails()` in `Program.cs`."],
    revisionNotes: ["`IExceptionHandler` + `AddProblemDetails()` = standardized RFC 7807 error handling."],
    tags: ["exception-handling", "problemdetails", "dotnet10", "middleware"],
  },
  {
    id: "dn10-dapper",
    topic: "dotnet",
    subtopic: "Data Access",
    level: "intermediate",
    question: "When should you choose Dapper vs EF Core in .NET?",
    answer:
      "**EF Core** excels at change tracking, rich domain aggregates, migrations, and LINQ composition. **Dapper** is a lightweight micro-ORM mapping raw parameterized SQL directly to C# DTOs/records with near-ADO.NET speed—ideal for complex reporting queries, bulk reads, and CQRS query handlers.",
    language: "csharp",
    code: `public async Task<IReadOnlyList<OrderSummary>> GetRecentAsync(IDbConnection conn, Guid tenantId) =>
    (await conn.QueryAsync<OrderSummary>(
        @"SELECT TOP 50 id AS Id, total AS Total, created_at AS CreatedAt
          FROM orders WHERE tenant_id = @TenantId ORDER BY created_at DESC",
        new { TenantId = tenantId })).AsList();`,
    useCases: ["CQRS read side, complex CTE/window-function SQL reports, high-throughput reads"],
    commonMistakes: ["String-concatenating parameters into Dapper SQL instead of passing `@Param` anonymous objects"],
    prosCons: {
      pros: ["Full SQL control, minimal overhead, easy multi-mapping"],
      cons: ["No schema migrations or unit-of-work change tracking"],
    },
    bestPractices: ["Use EF Core + Dapper together on the same `DbConnection` when you want DDD writes + fast SQL reads."],
    exercises: ["Write a parameterized Dapper query using `CommandDefinition` with a `CancellationToken`."],
    revisionNotes: ["EF Core = rich domain writes & migrations; Dapper = ultra-fast raw SQL reads."],
    tags: ["dapper", "ef-core", "sql", "dotnet"],
  },
  {
    id: "dn10-api-versioning",
    topic: "dotnet",
    subtopic: ".NET 10 & Minimal APIs",
    level: "intermediate",
    question: "How do you implement API Versioning (`Asp.Versioning.Http`) in ASP.NET Core?",
    answer:
      "Use `Asp.Versioning.Http` (`AddApiVersioning`) to evolve breaking contracts safely via URL segment (`/api/v1/orders`, `/api/v2/orders`), header (`X-Api-Version`), or query string, while advertising `api-supported-versions` and `api-deprecated-versions` headers.",
    language: "csharp",
    code: `builder.Services.AddApiVersioning(o => {
    o.DefaultApiVersion = new ApiVersion(1, 0);
    o.AssumeDefaultVersionWhenUnspecified = true;
    o.ReportApiVersions = true;
});

var vSet = app.NewApiVersionSet().HasApiVersion(new ApiVersion(1, 0)).HasApiVersion(new ApiVersion(2, 0)).Build();
app.MapGet("/api/v{version:apiVersion}/orders", () => "v2").WithApiVersionSet(vSet).MapToApiVersion(2, 0);`,
    useCases: ["Public B2B APIs, mobile apps where old app versions remain in the wild for months"],
    commonMistakes: ["Breaking existing JSON field names/types on `/v1` instead of introducing `/v2`"],
    prosCons: {
      pros: ["Backward compatibility for mobile/external consumers"],
      cons: ["Maintaining multiple active versions increases test surface"],
    },
    bestPractices: ["Prefer additive non-breaking JSON changes first; bump major version only for breaking contract changes."],
    exercises: ["Configure URL-segment versioning with `ApiVersionSet` for v1 and v2 endpoints."],
    revisionNotes: ["Additive changes = same version; breaking changes = new major version + deprecation headers."],
    tags: ["api-versioning", "rest", "dotnet10"],
  },
  {
    id: "dn10-otel-logging",
    topic: "dotnet",
    subtopic: "Observability",
    level: "intermediate",
    question: "How do Structured Logging and OpenTelemetry work in .NET 10?",
    answer:
      "Use **compile-time `[LoggerMessage]`** source generators (zero-allocation structured logging) combined with **OpenTelemetry** (`AddOpenTelemetry().WithTracing().WithMetrics().WithLogging()`) to emit correlated logs, distributed `Activity` spans, and Prometheus/OTLP metrics across HTTP, EF Core, and Redis.",
    language: "csharp",
    code: `public static partial class Log {
    [LoggerMessage(Level = LogLevel.Information, Message = "Order {OrderId} processed in {ElapsedMs}ms")]
    public static partial void OrderProcessed(this ILogger logger, Guid orderId, long elapsedMs);
}`,
    useCases: ["Production diagnostics, Grafana/Tempo/Jaeger/Application Insights dashboards"],
    commonMistakes: ["Using string interpolation `logger.LogInformation($\"Order {id}\")` instead of structured message templates (breaks log indexing and allocates!)"],
    prosCons: {
      pros: ["Query logs by `{OrderId}` and correlate traces automatically via `TraceId`"],
      cons: ["High-cardinality labels in metrics (like `userId`) explode Prometheus memory—keep those in logs/traces only!"],
    },
    bestPractices: ["Never put unbounded IDs (`userId`, `orderId`) into Prometheus metric tags; put them in structured logs and trace span attributes."],
    exercises: ["Convert a `logger.LogInformation($\"...\")` call into a `[LoggerMessage]` partial method."],
    revisionNotes: ["`[LoggerMessage]` = zero-alloc structured logs; OpenTelemetry = unified Traces + Metrics + Logs."],
    tags: ["logging", "opentelemetry", "observability", "dotnet10"],
  },
  {
    id: "msg-sqs-websockets",
    topic: "messaging",
    subtopic: "Brokers & Real-Time",
    level: "intermediate",
    question: "Compare Amazon SQS, WebSockets, and SignalR for async messaging vs real-time push.",
    answer:
      "- **Amazon SQS**: managed pull-based distributed queue (`Standard` = at-least-once, best-effort order; `FIFO` = exactly-once processing & strict per-MessageGroupId ordering), with visibility timeouts and DLQ redrive.\n- **WebSockets / SignalR**: persistent full-duplex TCP connections for pushing live updates to browsers/clients. SignalR adds automatic fallback, hubs, groups, and Redis backplane scaling across .NET servers.",
    language: "csharp",
    code: `// SignalR Hub + Redis Backplane for multi-instance push
builder.Services.AddSignalR().AddStackExchangeRedis(redisConn);
app.MapHub<OrderHub>("/hubs/orders");`,
    useCases: ["SQS: decoupled AWS background jobs; SignalR/WebSockets: live dashboards, chat, notifications"],
    commonMistakes: ["Running SignalR across multiple pods without a Redis/Azure SignalR backplane (clients miss broadcasts from other pods)"],
    prosCons: {
      pros: ["SQS: zero broker maintenance; SignalR: effortless .NET real-time RPC"],
      cons: ["WebSockets hold stateful connections requiring sticky sessions or backplanes"],
    },
    bestPractices: ["Always configure SQS Visibility Timeout > max handler duration + DLQ after N receives."],
    exercises: ["Test raw WebSocket frames using DevHelper's WebSocket Tester."],
    revisionNotes: ["SQS = durable async queue; SignalR = real-time client push (needs Redis backplane when scaled out)."],
    tags: ["sqs", "websockets", "signalr", "messaging"],
  },
  {
    id: "msg-idempotency-ordering",
    topic: "messaging",
    subtopic: "Reliability Patterns",
    level: "advanced",
    mustKnow: true,
    question: "How do you guarantee Idempotency and Message Ordering in distributed consumers?",
    answer:
      "Brokers deliver **at-least-once**, so duplicates WILL happen. Make consumers **idempotent** by recording `MessageId` / `IdempotencyKey` in a unique-indexed `InboxMessages` table inside the **same DB transaction** as the business update. For **ordering**, partition by entity key (Kafka partition key, SQS `MessageGroupId`, Service Bus `SessionId`)—never rely on global ordering across partitions.",
    language: "sql",
    code: `-- Idempotent Inbox table check inside consumer transaction
INSERT INTO inbox_messages (message_id, processed_at)
VALUES (@MessageId, NOW())
ON CONFLICT (message_id) DO NOTHING;
-- If affected_rows == 0, message was already processed -> ack and skip!`,
    useCases: ["Payment webhooks, inventory deduction, Kafka/RabbitMQ/Service Bus consumers"],
    commonMistakes: ["Checking Redis `EXISTS` without transactional DB persistence (race condition or cache eviction breaks idempotency)"],
    prosCons: {
      pros: ["Exact-once business effect even under retries and broker redeliveries"],
      cons: ["Inbox table needs periodic retention cleanup (e.g. drop rows > 30 days)"],
    },
    bestPractices: ["Partition by aggregate ID for per-entity ordering, and enforce uniqueness in the database for idempotency."],
    exercises: ["Design an `Inbox` table + handler flow that safely handles receiving the same `OrderPaid` event twice."],
    revisionNotes: ["At-least-once + Idempotent Inbox = effectively-once. Partition key = per-entity order."],
    tags: ["idempotency", "ordering", "inbox-pattern", "kafka"],
  },
  {
    id: "db-oracle-mysql-mongo",
    topic: "database",
    subtopic: "Database Engines",
    level: "intermediate",
    question: "When would you choose SQL Server, PostgreSQL, MySQL, Oracle, or MongoDB?",
    answer:
      "- **PostgreSQL**: versatile open-source RDBMS (JSONB, CTEs, extensions like `pgvector`/PostGIS, MVCC).\n- **SQL Server**: enterprise .NET/Windows staple (deep SSMS/EF Core/T-SQL tooling, columnstore).\n- **MySQL / MariaDB**: high-read web workloads, InnoDB clustered PK.\n- **Oracle**: legacy enterprise banking/telecom (PL/SQL, RAC, fine-grained partitioning).\n- **MongoDB**: document store for polymorphic/hierarchical schemas and horizontal sharding when multi-table joins are rare.",
    language: "sql",
    code: `-- PostgreSQL JSONB indexable query example
CREATE INDEX idx_events_payload ON audit_events USING GIN (payload);
SELECT * FROM audit_events WHERE payload @> '{"status":"failed"}';`,
    useCases: ["Choosing the right engine for relational consistency vs semi-structured documents"],
    commonMistakes: ["Picking MongoDB for heavily relational financial/ERP data requiring complex joins and multi-entity ACID invariants"],
    prosCons: {
      pros: ["Relational DBs excel at integrity & joins; MongoDB excels at nested document agility & horizontal sharding"],
      cons: ["Polyglot persistence increases operational & backup surface"],
    },
    bestPractices: ["Default to PostgreSQL or SQL Server for relational domains unless a clear access pattern justifies NoSQL."],
    exercises: ["Compare how PostgreSQL `JSONB` + GIN index competes with MongoDB for semi-structured metadata."],
    revisionNotes: ["Relational joins & strict ACID → Postgres/SQL Server/Oracle/MySQL; nested variable documents → MongoDB."],
    tags: ["postgresql", "sql-server", "oracle", "mysql", "mongodb"],
  },
  {
    id: "db-partitioning-replication",
    topic: "database",
    subtopic: "Scaling & Security",
    level: "advanced",
    question: "How do Table Partitioning, Replication, Execution Plans, and DB Security work together?",
    answer:
      "- **Partitioning** splits huge tables (e.g., `logs` by month range) so queries prune irrelevant partitions and old months drop instantly (`DROP TABLE` partition vs slow `DELETE`).\n- **Replication** streams WAL/binlog to Read Replicas for read scaling & HA failover (watch **replication lag**!).\n- **Execution Plans** (`EXPLAIN ANALYZE` / SQL Server Actual Plan) expose full Table Scans vs Index Seeks, Sort spills, and bad cardinality estimates.\n- **DB Security**: TLS connections, least-privilege roles, row-level security, encrypted backups.",
    language: "sql",
    code: `-- PostgreSQL declarative range partitioning + execution plan inspection
CREATE TABLE audit_logs (id BIGINT, created_at DATE, msg TEXT) PARTITION BY RANGE (created_at);
EXPLAIN (ANALYZE, BUFFERS) SELECT * FROM audit_logs WHERE created_at >= '2026-01-01';`,
    useCases: ["Multi-terabyte time-series/audit tables, read-heavy scaling, query tuning"],
    commonMistakes: ["Reading a user's newly written record from an async Read Replica immediately (replication lag shows stale missing data!)"],
    prosCons: {
      pros: ["Partition pruning speeds time-range queries; Read Replicas offload analytics"],
      cons: ["Read replicas are eventually consistent"],
    },
    bestPractices: ["Route read-your-own-writes to Primary; run `EXPLAIN (ANALYZE, BUFFERS)` before adding blind indexes."],
    exercises: ["Run `EXPLAIN ANALYZE` on a filtered query in Database Studio and check Seq Scan vs Index Scan."],
    revisionNotes: ["Partitioning = manageability + pruning; Replication = HA + read scaling (watch lag); Always read Execution Plans."],
    tags: ["partitioning", "replication", "execution-plan", "db-security"],
  },
];
