import type { Question } from "./types";

export const ARCHITECTURE_QUESTIONS: Question[] = [
  {
    id: "arch-clean",
    topic: "architecture",
    subtopic: "Architectural Styles",
    level: "intermediate",
    mustKnow: true,
    question: "How does Clean Architecture organize dependencies, and how is it structured in .NET?",
    answer:
      "Clean Architecture places **Domain entities and business rules at the center** with zero external framework dependencies. Application use cases depend only on the Domain, while Infrastructure (EF Core, HTTP, SMTP) and Presentation (ASP.NET Core API) depend inward via interfaces defined in the Application/Domain layers.",
    language: "csharp",
    code: `// Application/Abstractions/IOrderRepository.cs
public interface IOrderRepository {
    Task<Order?> GetByIdAsync(Guid id, CancellationToken ct);
    Task AddAsync(Order order, CancellationToken ct);
}

// Application/Orders/CreateOrderHandler.cs
public sealed class CreateOrderHandler(IOrderRepository repo, IUnitOfWork uow) {
    public async Task<Guid> HandleAsync(CreateOrderCommand cmd, CancellationToken ct) {
        var order = Order.Create(cmd.CustomerId, cmd.Lines);
        await repo.AddAsync(order, ct);
        await uow.SaveChangesAsync(ct);
        return order.Id;
    }
}`,
    diagram: `flowchart LR
  API["Web API (Presentation)"] --> App["Application (Use Cases)"]
  Infra["Infrastructure (EF Core, Redis)"] --> App
  App --> Domain["Domain (Entities, Value Objects)"]`,
    useCases: [
      "Enterprise Line-of-Business backends with complex domain invariants",
      "Long-lived .NET services where ORMs or external brokers may change over time",
    ],
    commonMistakes: [
      "Leaking EF Core `[Table]`/`[Required]` attributes or `DbContext` into Domain entities",
      "Creating anemic services that put all business logic into Controllers instead of Domain/Use Cases",
    ],
    prosCons: {
      pros: ["High testability without a real DB", "Clear separation of business rules from delivery/persistence"],
      cons: ["More boilerplate and mapping for simple CRUD apps", "Can feel over-engineered for small microservices"],
    },
    bestPractices: [
      "Keep Domain constructors private and expose factory methods that enforce invariants",
      "Enforce layer dependency rules automatically with NetArchTest in CI",
    ],
    exercises: [
      "Refactor a Controller that injects `AppDbContext` directly into a `CreateOrderHandler` depending only on `IOrderRepository`.",
    ],
    revisionNotes: [
      "Dependency Rule: Source code dependencies always point INWARD toward Domain.",
      "Outer layers implement interfaces owned by inner layers (Dependency Inversion).",
    ],
    tags: ["clean-architecture", "dotnet", "dependency-inversion", "layers"],
    followUps: [
      {
        question: "When would you choose Vertical Slice Architecture instead of Clean Architecture?",
        answer: "When most endpoints are independent feature flows with minimal shared domain logic; Vertical Slices reduce cross-layer hopping.",
      },
    ],
  },
  {
    id: "arch-onion",
    topic: "architecture",
    subtopic: "Architectural Styles",
    level: "intermediate",
    question: "What is Onion Architecture and how does it compare to N-Layer (Layered) Architecture?",
    answer:
      "In traditional **Layered Architecture**, UI → Business → Data Access creates a transitive dependency on the database. **Onion Architecture** flips that dependency: the Core (Domain Model + Domain Services + Application Interfaces) sits at the center, and Data Access / UI sit on the outer ring implementing Core interfaces.",
    language: "csharp",
    code: `// Core/Domain/Invoice.cs (no NuGet dependencies)
public sealed class Invoice {
    public Guid Id { get; private set; } = Guid.NewGuid();
    public decimal Total { get; private set; }
    public void ApplyDiscount(decimal pct) {
        if (pct is < 0 or > 50) throw new DomainException("Invalid discount");
        Total -= Total * (pct / 100m);
    }
}`,
    diagram: `flowchart LR
  Core["Domain + Domain Services"] --> App["Application Services"]
  Infra["EF Core / SQL"] --> Core
  UI["ASP.NET Core"] --> App`,
    useCases: ["Domain-centric monoliths migrating off tight SQL/EF coupling"],
    commonMistakes: ["Putting DTOs inside the Domain core or sharing EF models directly as API responses"],
    prosCons: {
      pros: ["Domain stays pure and database-agnostic", "Easy unit testing of core rules"],
      cons: ["Requires interface abstractions and DTO mapping between rings"],
    },
    bestPractices: ["Use Layered Architecture only for simple CRUD; switch to Onion/Clean when invariants grow."],
    exercises: ["Draw the dependency arrows between Domain, Application, Infrastructure, and API in Onion vs 3-Tier."],
    revisionNotes: ["Traditional 3-Tier: BLL depends on DAL. Onion: Infrastructure (DAL) depends on Core."],
    tags: ["onion", "layered", "architecture", "dotnet"],
  },
  {
    id: "arch-hexagonal",
    topic: "architecture",
    subtopic: "Architectural Styles",
    level: "intermediate",
    question: "Explain Hexagonal Architecture (Ports & Adapters) with a .NET example.",
    answer:
      "Hexagonal Architecture isolates the application core behind **Ports** (interfaces for driving/input and driven/output interactions) and **Adapters** (concrete implementations like HTTP Controllers, gRPC handlers, Kafka consumers, or SQL repositories). It treats every external system—UI, DB, queue, or test harness—symmetrically as an adapter.",
    language: "csharp",
    code: `// Driving Port (Input)
public interface IPlaceOrderUseCase {
    Task<OrderReceipt> ExecuteAsync(PlaceOrderRequest req, CancellationToken ct);
}

// Driven Port (Output)
public interface IPaymentGatewayPort {
    Task<PaymentResult> ChargeAsync(decimal amount, string token, CancellationToken ct);
}

// Driven Adapter (Stripe HTTP client)
public sealed class StripePaymentAdapter(HttpClient http) : IPaymentGatewayPort {
    public async Task<PaymentResult> ChargeAsync(decimal amount, string token, CancellationToken ct)
        => await http.PostAsJsonAsync("/charges", new { amount, token }, ct)
            .ContinueWith(t => new PaymentResult(t.Result.IsSuccessStatusCode), ct);
}`,
    useCases: ["Services integrated with multiple external gateways, CLI/HTTP/Message triggers, or hardware devices"],
    commonMistakes: ["Creating 1-to-1 boilerplate ports for things that never need swapping without domain value"],
    prosCons: {
      pros: ["Swap real adapters for in-memory fakes in fast integration tests", "Uniform boundary model"],
      cons: ["Extra indirection for trivial endpoints"],
    },
    bestPractices: ["Name driven ports after business capabilities (`IPaymentGatewayPort`), not vendor names (`IStripeClient`)."],
    exercises: ["Implement an in-memory fake `IPaymentGatewayPort` and test `PlaceOrderUseCase` without HTTP."],
    revisionNotes: ["Primary/Driving adapters call into the app (API, CLI); Secondary/Driven adapters are called by the app (DB, Email)."],
    tags: ["hexagonal", "ports-and-adapters", "testing", "dotnet"],
  },
  {
    id: "arch-vertical-slice",
    topic: "architecture",
    subtopic: "Architectural Styles",
    level: "intermediate",
    mustKnow: true,
    question: "What is Vertical Slice Architecture and why do modern .NET teams use it?",
    answer:
      "Vertical Slice Architecture organizes code **by feature/use case** instead of technical layers. Each slice (e.g., `Features/Orders/CreateOrder.cs`) contains its own request model, validator, handler, and data query—minimizing coupling between unrelated features and making changes localized to one folder or file.",
    language: "csharp",
    code: `// Features/Orders/GetOrderById.cs
public static class GetOrderById {
    public sealed record Response(Guid Id, decimal Total, string Status);

    public static void MapEndpoint(IEndpointRouteBuilder app) =>
        app.MapGet("/api/orders/{id:guid}", async (Guid id, AppDbContext db, CancellationToken ct) =>
            await db.Orders
                .Where(o => o.Id == id)
                .Select(o => new Response(o.Id, o.Total, o.Status.ToString()))
                .FirstOrDefaultAsync(ct) is { } res ? Results.Ok(res) : Results.NotFound());
}`,
    useCases: ["ASP.NET Core Minimal APIs", "CQRS APIs where read projections differ completely from write models"],
    commonMistakes: ["Duplicating critical domain invariants across slices instead of sharing rich Domain entities"],
    prosCons: {
      pros: ["High cohesion, low cross-feature coupling", "Fast onboarding and safe refactoring per feature"],
      cons: ["Can lead to duplicated query logic if common helpers aren't extracted thoughtfully"],
    },
    bestPractices: ["Share Domain entities and cross-cutting pipeline behaviors, but keep feature DTOs/handlers independent."],
    exercises: ["Convert a 3-file Controller + Service + Repo endpoint into a single self-contained Minimal API vertical slice."],
    revisionNotes: ["Group by feature (axis of change), not by technical type (Controllers/Services/Repositories)."],
    tags: ["vertical-slice", "minimal-api", "cqrs", "dotnet"],
  },
  {
    id: "arch-ddd",
    topic: "architecture",
    subtopic: "Domain-Driven Design",
    level: "advanced",
    mustKnow: true,
    question: "What are Bounded Contexts, Aggregates, Entities, and Value Objects in DDD?",
    answer:
      "DDD aligns software models with business domain language (**Ubiquitous Language**). A **Bounded Context** defines an explicit boundary where a model has unambiguous meaning. Inside it, **Entities** have identity, **Value Objects** are immutable and compared by value, and an **Aggregate Root** guards consistency invariants across a cluster of objects.",
    language: "csharp",
    code: `public sealed record Money(decimal Amount, string Currency) {
    public static Money Zero(string ccy) => new(0m, ccy);
    public Money Add(Money other) =>
        Currency == other.Currency ? this with { Amount = Amount + other.Amount }
        : throw new InvalidOperationException("Currency mismatch");
}

public sealed class Order { // Aggregate Root
    private readonly List<OrderLine> _lines = [];
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Money Total { get; private set; } = Money.Zero("USD");
    public IReadOnlyList<OrderLine> Lines => _lines;

    public void AddItem(Guid sku, int qty, Money unitPrice) {
        if (qty <= 0) throw new DomainException("Quantity must be positive");
        _lines.Add(new OrderLine(sku, qty, unitPrice));
        Total = Total.Add(unitPrice with { Amount = unitPrice.Amount * qty });
    }
}`,
    useCases: ["Complex financial, healthcare, logistics, or e-commerce domains with strict state transitions"],
    commonMistakes: [
      "Making giant Aggregates that load thousands of child rows in one transaction",
      "Referencing another Aggregate by object navigation instead of by ID",
    ],
    prosCons: {
      pros: ["Prevents invalid states by design", "Shared vocabulary between devs and domain experts"],
      cons: ["High conceptual overhead; overkill for simple reporting/CRUD"],
    },
    bestPractices: ["Keep Aggregates small; modify one Aggregate per transaction and use domain events for eventual consistency across Aggregates."],
    exercises: ["Model an `EmailAddress` Value Object that validates format in its constructor."],
    revisionNotes: ["Entity = identity; Value Object = immutable attributes; Aggregate Root = single transactional boundary."],
    tags: ["ddd", "aggregate", "value-object", "bounded-context"],
  },
  {
    id: "arch-cqrs-mediatr",
    topic: "architecture",
    subtopic: "Patterns",
    level: "intermediate",
    mustKnow: true,
    question: "What is CQRS and how do you implement it with MediatR (or lightweight dispatchers) in .NET?",
    answer:
      "**CQRS (Command Query Responsibility Segregation)** separates state-mutating **Commands** from read-only **Queries**. Reads can use lightweight projections (Dapper / `AsNoTracking()` SQL) while writes enforce domain invariants via EF Core Aggregates. **MediatR** adds in-process dispatch plus pipeline behaviors for validation, logging, and transactions.",
    language: "csharp",
    code: `public sealed record CreateOrderCmd(Guid CustomerId, decimal Amount) : IRequest<Guid>;

public sealed class CreateOrderHandler(AppDbContext db) : IRequestHandler<CreateOrderCmd, Guid> {
    public async Task<Guid> Handle(CreateOrderCmd cmd, CancellationToken ct) {
        var order = new Order(cmd.CustomerId, cmd.Amount);
        db.Orders.Add(order);
        await db.SaveChangesAsync(ct);
        return order.Id;
    }
}

// Pipeline Behavior for cross-cutting validation
public sealed class ValidationBehavior<TReq, TRes>(IEnumerable<IValidator<TReq>> validators)
    : IPipelineBehavior<TReq, TRes> where TReq : notnull {
    public async Task<TRes> Handle(TReq req, RequestHandlerDelegate<TRes> next, CancellationToken ct) {
        // run FluentValidation validators before calling next()
        return await next();
    }
}`,
    useCases: ["Systems with asymmetric read/write workloads", "Decoupling cross-cutting validation/logging/caching via pipeline behaviors"],
    commonMistakes: ["Assuming CQRS always requires two separate databases or Event Sourcing"],
    prosCons: {
      pros: ["Optimized read queries without polluting domain entities", "Clean cross-cutting pipelines"],
      cons: ["Extra classes per operation", "Overkill for simple CRUD"],
    },
    bestPractices: ["Start with single-database CQRS (Dapper for queries, EF Core for commands) before adding separate read replicas."],
    exercises: ["Add a `LoggingBehavior<TReq, TRes>` measuring elapsed milliseconds for every command/query."],
    revisionNotes: ["Commands change state; Queries return data without side effects."],
    tags: ["cqrs", "mediatr", "pipeline-behavior", "dotnet"],
  },
  {
    id: "arch-repo-uow",
    topic: "architecture",
    subtopic: "Patterns",
    level: "basic",
    question: "How do the Repository and Unit of Work patterns work with EF Core?",
    answer:
      "A **Repository** abstracts collection-like access to Aggregate Roots, while **Unit of Work** coordinates committing multiple changes in a single atomic transaction. In EF Core, `DbSet<T>` is already a Repository and `DbContext` is already a Unit of Work—so custom repositories are best kept focused on Aggregate-specific queries rather than generic `IRepository<T>` wrappers.",
    language: "csharp",
    code: `public interface IUnitOfWork {
    Task<int> SaveChangesAsync(CancellationToken ct = default);
}

public sealed class EfOrderRepository(AppDbContext db) : IOrderRepository {
    public Task<Order?> GetByIdAsync(Guid id, CancellationToken ct) =>
        db.Orders.Include(o => o.Lines).FirstOrDefaultAsync(o => o.Id == id, ct);

    public Task AddAsync(Order order, CancellationToken ct) =>
        db.Orders.AddAsync(order, ct).AsTask();
}`,
    useCases: ["Keeping Application handlers decoupled from EF Core APIs", "Enforcing eager-loading rules per Aggregate"],
    commonMistakes: ["Exposing `IQueryable<T>` from repositories, which leaks ORM specifics everywhere"],
    prosCons: {
      pros: ["Mockable persistence boundaries", "Encapsulates aggregate loading graphs"],
      cons: ["Generic `IRepository<T>` hides powerful EF Core projection features"],
    },
    bestPractices: ["Expose explicit query methods (`GetActiveOrdersByCustomerAsync`) rather than generic `Find(Expression<Func<T,bool>>)`."],
    exercises: ["Register `AppDbContext` as both itself and `IUnitOfWork` in ASP.NET Core DI."],
    revisionNotes: ["EF Core `DbContext` = Unit of Work; `DbSet<T>` = Repository."],
    tags: ["repository", "unit-of-work", "ef-core", "dotnet"],
  },
  {
    id: "arch-modular-monolith",
    topic: "architecture",
    subtopic: "Distributed & Modular",
    level: "intermediate",
    mustKnow: true,
    question: "What is a Modular Monolith and when should you prefer it over Microservices?",
    answer:
      "A **Modular Monolith** is a single deployable application divided into strictly isolated business modules (e.g., Billing, Inventory, Shipping), each owning its own data schema and communicating via public module contracts or in-process events. It gives microservice modularity without distributed network latency, partial failures, or DevOps sprawl.",
    language: "csharp",
    code: `// Billing.Contracts/IBillingModuleApi.cs (only public project reference allowed)
public interface IBillingModuleApi {
    Task<InvoiceStatus> GetInvoiceStatusAsync(Guid orderId, CancellationToken ct);
}

// Orders module calls IBillingModuleApi — never queries Billing's DbContext directly.`,
    diagram: `flowchart LR
  Host["ASP.NET Core Host"] --> Orders["Orders Module (schema: orders)"]
  Host --> Billing["Billing Module (schema: billing)"]
  Orders -->|Contract / In-Process Event| Billing`,
    useCases: ["Growing startups and mid-size teams needing clean boundaries without K8s/mesh overhead"],
    commonMistakes: ["Allowing Module A to join tables or import internal entities from Module B"],
    prosCons: {
      pros: ["ACID transactions when needed", "Simple deployment & debugging", "Easy future extraction to microservices"],
      cons: ["Single scaling unit", "Requires discipline/architecture tests to enforce module boundaries"],
    },
    bestPractices: ["Give each module its own DB schema and internal visibility; expose only `*.Contracts`."],
    exercises: ["Split a single solution into `Orders.Module` and `Orders.Contracts` with `internal` implementations."],
    revisionNotes: ["Start with Modular Monolith; extract a microservice only when scaling, team autonomy, or tech stack demands it."],
    tags: ["modular-monolith", "microservices", "architecture"],
  },
  {
    id: "arch-microservices",
    topic: "architecture",
    subtopic: "Distributed & Modular",
    level: "advanced",
    question: "What are the core trade-offs and prerequisites for Microservices architecture?",
    answer:
      "Microservices decompose a system into independently deployable services organized around business capabilities, each with its own database (**Database-per-Service**). They solve independent scaling and team autonomy, but introduce network unreliability, distributed tracing, eventual consistency, and deployment complexity.",
    language: "csharp",
    code: `// Resilient HTTP client in .NET using Microsoft.Extensions.Http.Resilience
builder.Services.AddHttpClient<IInventoryClient, InventoryClient>(c =>
    c.BaseAddress = new Uri("https://inventory.internal"))
    .AddStandardResilienceHandler(); // retries, circuit breaker, timeout`,
    useCases: ["Large organizations with independent release cadences and distinct per-service scaling profiles"],
    commonMistakes: ["Sharing a single database across multiple microservices (Distributed Monolith)"],
    prosCons: {
      pros: ["Independent deployments & fault isolation", "Polyglot tech stacks"],
      cons: ["Network latency, distributed transactions, observability & ops overhead"],
    },
    bestPractices: ["Enforce Database-per-Service, add OpenTelemetry tracing, and configure timeouts/retries/circuit breakers."],
    exercises: ["Configure `AddStandardResilienceHandler()` on a typed `HttpClient` in .NET."],
    revisionNotes: ["Never share tables between services; communicate via versioned APIs or async domain events."],
    tags: ["microservices", "resilience", "distributed-systems"],
  },
  {
    id: "arch-api-gateway",
    topic: "architecture",
    subtopic: "Distributed & Modular",
    level: "intermediate",
    question: "What role does an API Gateway (e.g., YARP in .NET) play in distributed systems?",
    answer:
      "An **API Gateway** is the single external entry point for clients, handling reverse proxying, SSL termination, authentication/JWT validation, rate limiting, request aggregation (BFF), and routing to downstream internal services.",
    language: "csharp",
    code: `// Program.cs using YARP (Yet Another Reverse Proxy)
var builder = WebApplication.CreateBuilder(args);
builder.Services.AddReverseProxy()
    .LoadFromConfig(builder.Configuration.GetSection("ReverseProxy"));
builder.Services.AddRateLimiter(/* fixed window / token bucket */);

var app = builder.Build();
app.UseRateLimiter();
app.MapReverseProxy();
app.Run();`,
    useCases: ["Hiding internal service topology from web/mobile clients", "Centralized auth and rate limiting"],
    commonMistakes: ["Putting heavy business orchestration inside the API Gateway (creating a monolith bottleneck)"],
    prosCons: {
      pros: ["Simplified client integration", "Centralized cross-cutting edge policies"],
      cons: ["Potential single point of failure if not replicated", "Extra network hop"],
    },
    bestPractices: ["Keep gateway logic thin (routing, auth, throttling) and consider BFF gateways per client type."],
    exercises: ["Set up a YARP route forwarding `/api/orders/{**catch-all}` to `http://localhost:5001`."],
    revisionNotes: ["API Gateway = Edge routing + Auth + Rate limiting + Aggregation."],
    tags: ["api-gateway", "yarp", "reverse-proxy", "dotnet"],
  },
  {
    id: "arch-saga",
    topic: "architecture",
    subtopic: "Distributed Consistency",
    level: "advanced",
    mustKnow: true,
    question: "How does the Saga Pattern maintain data consistency across microservices without 2PC?",
    answer:
      "Because distributed two-phase commit (2PC) doesn't scale across independent services/brokers, a **Saga** splits a business workflow into local ACID transactions across services. If step $N$ fails, the saga executes **compensating transactions** in reverse order ($N-1 \dots 1$) to undo prior effects. Sagas can be **Choreography** (event-driven) or **Orchestration** (central state machine).",
    language: "csharp",
    code: `// Orchestrated Saga state machine sketch (e.g., MassTransit Automatonymous)
// 1. OrderSubmitted -> ReserveInventory
// 2. InventoryReserved -> ChargePayment
// 3. PaymentFailed -> Compensate: ReleaseInventory + CancelOrder`,
    diagram: `sequenceDiagram
  OrderSvc->>InventorySvc: ReserveStock
  InventorySvc-->>OrderSvc: StockReserved
  OrderSvc->>PaymentSvc: ChargeCard
  PaymentSvc-->>OrderSvc: PaymentFailed
  OrderSvc->>InventorySvc: Compensate: ReleaseStock`,
    useCases: ["E-commerce checkout across Order, Inventory, and Payment services", "Travel booking pipelines"],
    commonMistakes: ["Forgetting that compensating actions themselves can fail and must be idempotent & retried"],
    prosCons: {
      pros: ["No distributed locks across services", "High availability"],
      cons: ["Eventual consistency; must handle intermediate dirty reads (semantic locks)"],
    },
    bestPractices: ["Prefer Orchestration for workflows with >3 steps; make every step and compensation idempotent."],
    exercises: ["Design compensating actions for: CreateUser → ProvisionTenant → SendWelcomeEmail → ChargePlan."],
    revisionNotes: ["Choreography = decentralized events; Orchestration = central coordinator; Undo = compensating actions."],
    tags: ["saga", "distributed-transactions", "orchestration", "choreography"],
  },
  {
    id: "arch-outbox",
    topic: "architecture",
    subtopic: "Distributed Consistency",
    level: "advanced",
    mustKnow: true,
    question: "What problem does the Transactional Outbox Pattern solve?",
    answer:
      "Updating a database and publishing a message to Kafka/RabbitMQ are two separate systems—if the app crashes between them, you get dual-write inconsistency. The **Outbox Pattern** writes the domain change AND an `OutboxMessages` row in the **same local DB transaction**, then a background worker reliably publishes pending outbox rows to the broker (at-least-once).",
    language: "csharp",
    code: `// Inside single EF Core transaction:
db.Orders.Add(order);
db.OutboxMessages.Add(new OutboxMessage {
    Id = Guid.NewGuid(),
    Type = nameof(OrderCreatedEvent),
    Payload = JsonSerializer.Serialize(new OrderCreatedEvent(order.Id)),
    OccurredOnUtc = DateTime.UtcNow
});
await db.SaveChangesAsync(ct); // Atomic commit!`,
    diagram: `flowchart LR
  App["App Handler"] -->|1. Same DB Tx| DB["Business Table + Outbox Table"]
  Worker["Outbox Relay Worker"] -->|2. Poll / CDC| DB
  Worker -->|3. Publish At-Least-Once| Broker["Kafka / RabbitMQ"]`,
    useCases: ["Guaranteed event publishing on state transitions in microservices & modular monoliths"],
    commonMistakes: ["Publishing to the broker inside the HTTP request before `SaveChangesAsync()` succeeds"],
    prosCons: {
      pros: ["Eliminates dual-write lost events", "Works with any ACID RDBMS"],
      cons: ["Requires consumer idempotency because relay guarantees at-least-once delivery"],
    },
    bestPractices: ["Pair Outbox on the producer with an Idempotent Consumer (`Inbox` table) on the receiver."],
    exercises: ["Write a `BackgroundService` that locks pending outbox rows (`FOR UPDATE SKIP LOCKED`) and marks `ProcessedOnUtc`."],
    revisionNotes: ["Outbox = atomic DB write + async relay = zero dual-write split-brain."],
    tags: ["outbox", "dual-write", "event-driven", "ef-core"],
  },
  {
    id: "arch-eda",
    topic: "architecture",
    subtopic: "Distributed & Modular",
    level: "intermediate",
    question: "What is Event-Driven Architecture (EDA) and what are the types of events?",
    answer:
      "In **Event-Driven Architecture**, producers emit immutable facts (**events**) about things that happened without knowing which consumers react. Common flavors: **Event Notification** (thin ID pointer), **Event-Carried State Transfer** (includes payload snapshot to avoid callback queries), and **Event Sourcing** (events are the source of truth).",
    language: "csharp",
    code: `public sealed record OrderShippedEvent(
    Guid EventId,
    Guid OrderId,
    string TrackingNumber,
    DateTime ShippedAtUtc
);`,
    useCases: ["Async notifications, analytics pipelines, decoupling checkout from invoicing/shipping"],
    commonMistakes: ["Designing commands disguised as events (tight coupling to one expected receiver action)"],
    prosCons: {
      pros: ["Loose temporal and spatial coupling", "Easy to add new downstream consumers"],
      cons: ["Harder end-to-end tracing without correlation IDs", "Eventual consistency"],
    },
    bestPractices: ["Name events in past tense (`OrderPlaced`), version schemas, and propagate `traceparent` / `CorrelationId`."],
    exercises: ["Compare Event Notification vs Event-Carried State Transfer for an `InvoicePaid` event."],
    revisionNotes: ["Events = immutable past facts; Commands = imperative requests targeting a specific owner."],
    tags: ["event-driven", "eda", "messaging", "architecture"],
  },
  {
    id: "arch-solid",
    topic: "architecture",
    subtopic: "Design Principles",
    level: "basic",
    mustKnow: true,
    question: "How do SOLID principles apply practically in modern .NET codebases?",
    answer:
      "**S**ingle Responsibility (one reason to change), **O**pen/Closed (extend via new implementations, not modifying stable switch chains), **L**iskov Substitution (subtypes honor base contracts without throwing `NotSupportedException`), **I**nterface Segregation (focused small interfaces), **D**ependency Inversion (depend on abstractions).",
    language: "csharp",
    code: `// Open/Closed + DI: add a new discount strategy without editing CheckoutService
public interface IDiscountPolicy { decimal Compute(Order o); }
public sealed class VipDiscountPolicy : IDiscountPolicy {
    public decimal Compute(Order o) => o.Total * 0.15m;
}`,
    useCases: ["Plugin architectures, pricing engines, payment provider integrations"],
    commonMistakes: ["Over-splitting every 10-line class into single-method files causing unnecessary indirection"],
    prosCons: {
      pros: ["Easier unit testing and safer extension"],
      cons: ["Over-abstraction can hurt readability if applied dogmatically"],
    },
    bestPractices: ["Apply ISP + DIP at architectural seams (IO, gateways, strategies), not on pure data DTOs."],
    exercises: ["Refactor a 5-branch `if/else` notification sender into `INotificationChannel` strategy implementations."],
    revisionNotes: ["SOLID guards maintainability at change boundaries."],
    tags: ["solid", "ood", "design-principles", "csharp"],
  },
  {
    id: "arch-design-patterns",
    topic: "architecture",
    subtopic: "Design Patterns",
    level: "intermediate",
    question: "Which Gang-of-Four Design Patterns are most valuable in backend .NET engineering?",
    answer:
      "The highest-leverage backend patterns are **Strategy** (swappable algorithms/pricing), **Decorator** (wrapping services with caching/logging/metrics via Scrutor or manual DI), **Factory** (encapsulating complex creation), **Options/Builder** (fluent configuration), and **Observer/Mediator** (decoupled event handling).",
    language: "csharp",
    code: `// Decorator pattern adding caching around IProductCatalog
public sealed class CachedProductCatalog(IProductCatalog inner, IMemoryCache cache) : IProductCatalog {
    public Task<Product?> GetAsync(Guid id, CancellationToken ct) =>
        cache.GetOrCreateAsync($"prod:{id}", e => {
            e.AbsoluteExpirationRelativeToNow = TimeSpan.FromMinutes(5);
            return inner.GetAsync(id, ct);
        });
}`,
    useCases: ["Adding cross-cutting caching/telemetry without modifying business services"],
    commonMistakes: ["Using Singleton mutable global state instead of DI-managed Singleton lifetime"],
    prosCons: {
      pros: ["Composable behavior via Decorator", "Zero modification of inner implementations"],
      cons: ["Stack traces get deeper when layering many decorators"],
    },
    bestPractices: ["Use Decorator for caching/telemetry/retry wrappers around focused interfaces."],
    exercises: ["Write a timing Decorator around `IOrderRepository` that logs queries slower than 200ms."],
    revisionNotes: ["Strategy = swap algorithm; Decorator = layer behavior; Factory = centralize creation."],
    tags: ["design-patterns", "decorator", "strategy", "csharp"],
  },
  {
    id: "arch-di-dotnet",
    topic: "architecture",
    subtopic: "Dependency Injection",
    level: "intermediate",
    mustKnow: true,
    question: "What are the DI service lifetimes in .NET and what is a Captive Dependency bug?",
    answer:
      ".NET DI supports **Transient** (new per resolution), **Scoped** (one per HTTP request / scope), and **Singleton** (one per app lifetime). A **Captive Dependency** happens when a Singleton injects a Scoped service (like `DbContext`): the scoped service is trapped alive forever in the Singleton, causing concurrency crashes and stale data.",
    language: "csharp",
    code: `// Fix when a Singleton/BackgroundService needs a Scoped DbContext:
public sealed class SyncWorker(IServiceScopeFactory scopeFactory) : BackgroundService {
    protected override async Task ExecuteAsync(CancellationToken ct) {
        using var scope = scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await db.SaveChangesAsync(ct);
    }
}`,
    useCases: ["Background workers, hosted services, middleware, ASP.NET Core request pipelines"],
    commonMistakes: ["Injecting `AppDbContext` directly into a `Singleton` or `BackgroundService` constructor"],
    prosCons: {
      pros: ["Built-in scope validation in Development catches captive dependencies immediately"],
      cons: ["Can fail silently in Production if `ValidateScopes` is disabled"],
    },
    bestPractices: ["Always use `IServiceScopeFactory` inside Singletons and `BackgroundService`s when accessing Scoped services."],
    exercises: ["Enable `ValidateOnBuild = true` and `ValidateScopes = true` in your `.NET` host builder."],
    revisionNotes: ["Transient → per resolve; Scoped → per request; Singleton → app lifetime. Never inject Scoped into Singleton."],
    tags: ["dependency-injection", "lifetimes", "captive-dependency", "dotnet"],
  },
];
