import type { CodeExample } from "./devchoiceData";

export interface ProductBlueprint {
  id: string;
  name: string;
  badge: string;
  targetAudience: string;
  recommendedStack: { layer: string; pick: string; techId?: string }[];
  whyThisArchitecture: string[];
  criticalPitfalls: string[];
  mvpVsScale: { stage: string; guidance: string }[];
  codeExamples: CodeExample[];
}

export interface ProductFeatureBlock {
  id: string;
  name: string;
  category: string;
  problem: string;
  architectChoice: string;
  why: string[];
  howToBuild: string[];
  codeExample: CodeExample;
}

export const PRODUCT_BLUEPRINTS: ProductBlueprint[] = [
  {
    id: "b2b-saas",
    name: "Multi-Tenant B2B SaaS",
    badge: "CRM · Analytics · Workflow Platform",
    targetAudience: "Teams, workspaces, seats, SSO, roles, tiered plans & audit compliance",
    recommendedStack: [
      { layer: "Backend Core", pick: ".NET 8+ or Python FastAPI", techId: "dotnet" },
      { layer: "Primary DB", pick: "PostgreSQL (Row-Level Security + JSONB)", techId: "postgresql" },
      { layer: "Cache / Quotas", pick: "Redis (tenant rate limits + session/perms)", techId: "redis" },
      { layer: "Async Jobs", pick: "AWS SQS or Postgres SKIP LOCKED", techId: "sqs" },
      { layer: "Search / Audit", pick: "Postgres FTS early → ClickHouse / Elastic at scale", techId: "clickhouse" },
    ],
    whyThisArchitecture: [
      "Shared PostgreSQL database with `tenant_id` + Row-Level Security (RLS) isolates customer data in the DB engine while keeping migrations O(1) across 10,000+ tenants.",
      "Redis caches permission matrices, feature entitlements, and per-tenant API rate limits so noisy neighbors cannot degrade other customers.",
      "Event-driven webhooks & email digests go through SQS + Outbox so SaaS UI actions stay under 150ms.",
    ],
    criticalPitfalls: [
      "Forgetting `tenant_id` in even ONE SQL WHERE clause causes catastrophic cross-tenant data leaks — enforce RLS at the Postgres policy layer!",
      "Database-per-tenant looks clean at 5 clients, then turns CI/CD schema migrations and connection pooling into an operational nightmare at 500+ tenants.",
      "Never store billing plan permissions solely in long-lived JWT claims — revoked plans stay active until expiry!",
    ],
    mvpVsScale: [
      { stage: "0 → 1 MVP (0–100 tenants)", guidance: "Single Postgres DB + `tenant_id` + RLS, OIDC auth, Stripe Checkout webhooks, in-DB job queue." },
      { stage: "Growth (100–5k tenants)", guidance: "Add PgBouncer, Redis cache + per-tier rate limits, SQS/RabbitMQ workers, OpenTelemetry tracing." },
      { stage: "Enterprise (SOC2 / Fortune 500)", guidance: "Dedicated isolated DB shards for VIP whales, SAML 2.0 / SCIM provisioning, immutable append-only audit stream to ClickHouse/S3." },
    ],
    codeExamples: [
      {
        label: "PostgreSQL Tenant RLS Guard",
        lang: "sql",
        snippet: `ALTER TABLE projects ENABLE ROW LEVEL SECURITY;

-- Enforce tenant isolation inside Postgres itself
CREATE POLICY tenant_isolation ON projects
  USING (tenant_id = current_setting('app.current_tenant_id', true)::uuid);

-- On each pooled request connection inside transaction:
SET LOCAL app.current_tenant_id = '8d4c1c2a-...';`,
      },
    ],
  },
  {
    id: "ecommerce-marketplace",
    name: "E-Commerce & Marketplace",
    badge: "Catalog · Cart · Inventory · Checkout",
    targetAudience: "Flash sales, multi-seller catalogs, stock accuracy, payments & order tracking",
    recommendedStack: [
      { layer: "Checkout / Orders", pick: "PostgreSQL or MSSQL (strict ACID + ledger)", techId: "postgresql" },
      { layer: "Catalog Search", pick: "Elasticsearch / OpenSearch (typos + facets)", techId: "elasticsearch" },
      { layer: "Cart & Flash Hold", pick: "Redis (TTL carts + atomic DECR inventory locks)", techId: "redis" },
      { layer: "Order Pipeline", pick: "AWS SQS / RabbitMQ + Transactional Outbox", techId: "sqs" },
      { layer: "BI / Conversion", pick: "ClickHouse (funnels, cart abandonment, SKU stats)", techId: "clickhouse" },
    ],
    whyThisArchitecture: [
      "Elasticsearch powers sub-30ms typo-tolerant catalog search with instant brand/price/size facets without hammering the transactional DB.",
      "Strict ACID SQL protects inventory counts (`UPDATE skus SET stock = stock - qty WHERE id = $1 AND stock >= qty`) so flash sales never oversell.",
      "Checkout synchronously charges + commits the order, then asynchronously fans out confirmation email, warehouse fulfillment, and seller notifications via Outbox.",
    ],
    criticalPitfalls: [
      "Never store money as binary `float`/`double` (`0.1 + 0.2 = 0.30000000000000004`) — always use integer minor units (`cents`) or `DECIMAL(18,4)`.",
      "Never trust item prices sent from the browser cart payload — always re-price SKU totals authoritatively on the server during checkout.",
      "Dual-writing catalog updates directly to Postgres AND Elasticsearch leads to drifted prices/out-of-stock ghost items.",
    ],
    mvpVsScale: [
      { stage: "0 → 1 MVP", guidance: "Postgres + Stripe PaymentIntents + Postgres FTS (`pg_trgm`) + Redis cart sessions." },
      { stage: "Growth", guidance: "Offload search/facets to Elasticsearch/OpenSearch, Outbox -> SQS/RabbitMQ for fulfillment & seller payouts." },
      { stage: "Flash-Sale Scale", guidance: "Redis Lua atomic reservation tokens ahead of SQL checkout + read replicas for product detail pages." },
    ],
    codeExamples: [
      {
        label: "Zero-Oversell Atomic Stock Decrement (SQL)",
        lang: "sql",
        snippet: `-- Single atomic SQL check prevents race-condition overselling under concurrency
UPDATE inventory
SET available_qty = available_qty - @Qty,
    reserved_qty  = reserved_qty + @Qty
WHERE sku_id = @SkuId AND available_qty >= @Qty
RETURNING available_qty;
-- 0 rows returned => fail checkout immediately with 409 Out of Stock`,
      },
    ],
  },
  {
    id: "ai-rag-product",
    name: "AI Copilot / Enterprise RAG Product",
    badge: "LLM · Knowledge Retrieval · Streaming UX",
    targetAudience: "Document Q&A, AI assistants, agent workflows, grounded citations & cost control",
    recommendedStack: [
      { layer: "AI Orchestrator", pick: "Python FastAPI (AsyncIO + LLM/NLP ecosystem)", techId: "python" },
      { layer: "Vector + Hybrid", pick: "pgvector (<5M chunks) or Qdrant + BM25", techId: "qdrant" },
      { layer: "Semantic Cache & Quotas", pick: "Redis (token budget limits + repeated prompt cache)", techId: "redis" },
      { layer: "Ingestion Workers", pick: "SQS / Celery / RabbitMQ (PDF parse, chunk, embed)", techId: "rabbitmq" },
      { layer: "Auth & Billing", pick: ".NET or Postgres system-of-record", techId: "postgresql" },
    ],
    whyThisArchitecture: [
      "Streaming LLM tokens via Server-Sent Events (SSE) reduces perceived latency from 12s blank wait to <600ms first token.",
      "Hybrid Search (BM25 exact keywords + Vector cosine similarity via Reciprocal Rank Fusion) retrieves both exact SKU/error codes and paraphrased concepts.",
      "Async document ingestion queue decouples slow PDF OCR & batch embedding APIs from web request timeouts.",
    ],
    criticalPitfalls: [
      "Ignoring document-level ACLs inside vector queries lets users retrieve confidential snippets they aren't allowed to read!",
      "Unbounded user prompts + un-capped agent tool loops can burn thousands of dollars in LLM tokens overnight — enforce Redis per-tenant token budgets.",
      "Evaluating RAG quality purely by vibes instead of an automated golden retrieval benchmark (Recall@K / faithfulness).",
    ],
    mvpVsScale: [
      { stage: "0 → 1 MVP", guidance: "FastAPI + Postgres + `pgvector` + SSE token streaming + Redis rate limiting." },
      { stage: "Growth", guidance: "Migrate vectors to Qdrant with quantized HNSW + hybrid BM25 reranker + semantic prompt caching." },
      { stage: "Enterprise", guidance: "Zero-data-retention model routing / local vLLM/Ollama option, strict PII redaction before LLM calls, OTel trace cost per user." },
    ],
    codeExamples: [
      {
        label: "Python RRF Hybrid Merge + Per-Tenant Token Quota",
        lang: "python",
        snippet: `def reciprocal_rank_fusion(bm25_ids: list[str], vec_ids: list[str], k: int = 60) -> list[str]:
    scores: dict[str, float] = {}
    for rank, doc_id in enumerate(bm25_ids):
        scores[doc_id] = scores.get(doc_id, 0.0) + 1.0 / (k + rank + 1)
    for rank, doc_id in enumerate(vec_ids):
        scores[doc_id] = scores.get(doc_id, 0.0) + 1.0 / (k + rank + 1)
    return [doc for doc, _ in sorted(scores.items(), key=lambda x: x[1], reverse=True)]`,
      },
    ],
  },
  {
    id: "fintech-ledger",
    name: "FinTech / Wallet / Payment Product",
    badge: "Double-Entry Ledger · Zero Data Loss",
    targetAudience: "Wallets, payouts, invoicing, subscriptions, escrow & financial compliance",
    recommendedStack: [
      { layer: "Core Services", pick: ".NET 8+ (C# strong types, decimal exactness)", techId: "dotnet" },
      { layer: "Financial Ledger", pick: "PostgreSQL or MSSQL (Serializable ACID + Check constraints)", techId: "mssql" },
      { layer: "Idempotency & Locks", pick: "SQL Unique Key + Redis coordination", techId: "redis" },
      { layer: "Async Reconciliation", pick: "Transactional Outbox -> Kafka / SQS", techId: "kafka" },
    ],
    whyThisArchitecture: [
      "Immutable double-entry ledger tables (`debits` MUST equal `credits` per transaction ID) guarantee every cent is mathematically auditable — never mutate a bare `balance` column alone without journal entries.",
      "Ordered lock acquisition (`ORDER BY account_id` before `SELECT ... FOR UPDATE`) eliminates two-way transfer deadlocks.",
      "Idempotency keys guarantee mobile network retries never execute duplicate transfers.",
    ],
    criticalPitfalls: [
      "Updating `balance = balance + 100` without recording immutable journal rows makes reconciliation and dispute audits impossible.",
      "Deadlocking transfers when User A pays User B at the exact instant User B pays User A -> always lock accounts in deterministic sorted ID order!",
    ],
    mvpVsScale: [
      { stage: "0 → 1 MVP", guidance: "Postgres/MSSQL ACID transactions + immutable journal lines + Stripe Connect/webhooks w/ signature verification." },
      { stage: "Scale & Audit", guidance: "Nightly automated reconciliation jobs comparing ledger sums vs bank statements + Kafka immutable audit archive + HSM/KMS signing." },
    ],
    codeExamples: [
      {
        label: "Deadlock-Free Double-Entry Transfer (SQL)",
        lang: "sql",
        snippet: `BEGIN;
-- Lock BOTH accounts in ascending ID order so concurrent A->B & B->A never deadlock!
SELECT id, balance FROM accounts
WHERE id IN (@FromId, @ToId) ORDER BY id FOR UPDATE;

INSERT INTO ledger_entries (tx_id, account_id, amount_cents) VALUES
  (@TxId, @FromId, -@Amount),
  (@TxId, @ToId,    @Amount);

UPDATE accounts SET balance = balance - @Amount WHERE id = @FromId AND balance >= @Amount;
UPDATE accounts SET balance = balance + @Amount WHERE id = @ToId;
COMMIT;`,
      },
    ],
  },
  {
    id: "healthcare-clinical",
    name: "Healthcare / EHR / Interop Product",
    badge: "HIPAA · HL7 v2 · FHIR R4 · Audit",
    targetAudience: "Hospitals, lab feeds, telehealth, clinical billing & regulated PHI systems",
    recommendedStack: [
      { layer: "Clinical Core", pick: ".NET 8+ + MS SQL Server / PostgreSQL", techId: "mssql" },
      { layer: "Wire Protocols", pick: "HL7 MLLP TCP + FHIR R4 REST + ASTM", techId: "postgresql" },
      { layer: "Event Bus", pick: "RabbitMQ Quorum / Kafka / Azure Service Bus", techId: "rabbitmq" },
      { layer: "Secrets & PHI", pick: "KMS Envelope Encryption + Local De-Identification", techId: "redis" },
    ],
    whyThisArchitecture: [
      "Dedicated ingress parser stores raw immutable HL7/FHIR wire payloads first before normalization so interface mapping bugs can always be replayed without losing patient messages.",
      "Strict HIPAA audit table records `actor`, `patient_id`, `action`, `source_ip`, and `reason` for every PHI read/export.",
    ],
    criticalPitfalls: [
      "Sending unmasked PHI names/MRNs/DOBs in exception stack traces, browser analytics, APM spans, or external LLM APIs.",
      "Blocking MLLP hospital interface feeds during slow DB lookups — ACK cleanly after durable local queue/raw persist!",
    ],
    mvpVsScale: [
      { stage: "Clinic Launch", guidance: ".NET API + MSSQL/Postgres TDE encrypted at rest + raw HL7 archive + audit log + OIDC/SAML." },
      { stage: "Hospital Network Scale", guidance: "Partitioned MLLP listeners -> Kafka/RabbitMQ canonical FHIR store -> automated PHI redaction before BI/ClickHouse." },
    ],
    codeExamples: [
      {
        label: "Immutable PHI Access Audit Schema",
        lang: "sql",
        snippet: `CREATE TABLE phi_audit_log (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  occurred_utc TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  actor_id UUID NOT NULL,
  patient_id UUID NOT NULL,
  resource_type VARCHAR(32) NOT NULL, -- Patient | Observation | DiagnosticReport
  action VARCHAR(16) NOT NULL,        -- READ | EXPORT | UPDATE
  trace_id VARCHAR(64) NOT NULL
);`,
      },
    ],
  },
  {
    id: "analytics-observability",
    name: "Product Analytics / IoT / Telemetry SaaS",
    badge: "High-Ingest Events · Live Dashboards",
    targetAudience: "Usage funnels, IoT sensor fleets, log/APM SaaS & real-time customer reporting",
    recommendedStack: [
      { layer: "Ingest Edge", pick: "Go or .NET Minimal API + Kafka / NATS buffer", techId: "golang" },
      { layer: "OLAP Store", pick: "ClickHouse (MergeTree + Materialized Views)", techId: "clickhouse" },
      { layer: "Control Plane", pick: "PostgreSQL (orgs, alerts, saved dashboards)", techId: "postgresql" },
      { layer: "Alert Cache", pick: "Redis (dedup alert storms + sliding state)", techId: "redis" },
    ],
    whyThisArchitecture: [
      "Splitting Control Plane (Postgres CRUD for users/dashboards) from Data Plane (ClickHouse for billions of events) keeps dashboard clicks instant under heavy ingest.",
      "Putting Kafka/NATS ahead of ClickHouse lets you batch 50k events per insert while absorbing traffic spikes.",
    ],
    criticalPitfalls: [
      "Running `SELECT COUNT(DISTINCT user_id)` over 500M rows directly on Postgres/MySQL turns every customer login into a 25-second outage.",
      "Writing 1 ClickHouse INSERT per incoming webhook triggers 'too many parts' rejections.",
    ],
    mvpVsScale: [
      { stage: "Launch", guidance: "Batch API writes in memory/Redis every 2–5s -> single ClickHouse table with TTL + Postgres metadata." },
      { stage: "High Volume", guidance: "Go ingest gateway -> Kafka partitions -> ClickHouse Kafka Engine + hourly Materialized View rollups." },
    ],
    codeExamples: [
      {
        label: "ClickHouse Auto-Rollup Materialized View",
        lang: "sql",
        snippet: `CREATE MATERIALIZED VIEW mv_daily_active
ENGINE = SummingMergeTree()
ORDER BY (project_id, day, event_name) AS
SELECT
  project_id,
  toDate(ts) AS day,
  event_name,
  count() AS events,
  uniqState(user_id) AS unique_users
FROM raw_events
GROUP BY project_id, day, event_name;`,
      },
    ],
  },
];

export const PRODUCT_BUILDING_BLOCKS: ProductFeatureBlock[] = [
  {
    id: "prod-billing",
    name: "Subscriptions, Usage Metering & Entitlements",
    category: "Monetization",
    problem: "Plan checks scattered in `if (plan === 'pro')` rot quickly, and trusting frontend checkout redirects creates free-account exploits.",
    architectChoice: "Capability-based Entitlements Matrix + Idempotent Webhook Processor + Redis Usage Counters",
    why: [
      "Checking `can('export_pdf')` or `quota('seats')` instead of plan names lets Sales create custom Enterprise deals without code deploys.",
      "Stripe/LemonSqueezy webhooks can arrive out of order or duplicate — process via verified signature + DB event ID deduplication.",
    ],
    howToBuild: [
      "Verify webhook cryptographic signature first; store `provider_event_id` in a UNIQUE column.",
      "Map plan tiers -> capability flags & numeric quotas cached in Redis (`TTL 5m`) and invalidated immediately on webhook change.",
      "Track high-frequency metered units (AI tokens, API calls) in Redis `INCRBY`, flushing periodically to SQL/ClickHouse.",
    ],
    codeExample: {
      label: "Capability Check Pattern (.NET / TS style)",
      lang: "csharp",
      snippet: `// BAD:  if (tenant.Plan == "Pro" || tenant.Plan == "Enterprise") ...
// GOOD: check capability + quota from cached entitlement snapshot
var ent = await entitlements.GetForTenantAsync(tenantId);
if (!ent.HasFeature("custom_sso")) return Results.Forbid();
if (ent.MonthlyApiCallsUsed >= ent.MonthlyApiCallsLimit) return Results.StatusCode(429);`,
    },
  },
  {
    id: "prod-feature-flags",
    name: "Feature Flags, Kill Switches & Canary Rollouts",
    category: "Safe Delivery",
    problem: "Deploying big features all-at-once to 100% of customers causes blast-radius outages requiring slow rollback builds.",
    architectChoice: "Deterministic Hash Bucketing (`hash(flag + tenant_id) % 100`) backed by Redis / OpenFeature",
    why: [
      "Decouples code deployment from feature release — dark-launch safely on Friday, flip 5% -> 25% -> 100% on Monday.",
      "Instant kill switch disables a misbehaving integration in <1 second without redeploying containers.",
    ],
    howToBuild: [
      "Evaluate flags deterministically per user/tenant ID so page refreshes don't flicker UI states.",
      "Clean up stale flags within 30 days of 100% rollout so dead branches don't accumulate.",
    ],
    codeExample: {
      label: "Deterministic Percentage Rollout (Python)",
      lang: "python",
      snippet: `import hashlib

def is_enabled(flag_key: str, tenant_id: str, rollout_pct: int) -> bool:
    bucket = int(hashlib.sha256(f"{flag_key}:{tenant_id}".encode()).hexdigest()[:8], 16) % 100
    return bucket < rollout_pct`,
    },
  },
  {
    id: "prod-notifications",
    name: "Transactional Notification Pipeline (OTP, Email, Webhook)",
    category: "User Engagement",
    problem: "Marketing blasts or slow third-party SMTP providers clog the queue behind 2FA login OTP codes, breaking logins.",
    architectChoice: "Separate Priority Queues (`critical-otp` vs `bulk-digest`) + Provider Fallback + Opt-out Preferences",
    why: [
      "OTP/password reset emails must deliver in <3 seconds even while 500,000 weekly newsletter emails are draining.",
      "Tracking idempotency per `(notification_id)` stops embarrassing duplicate email storms on retry.",
    ],
    howToBuild: [
      "Partition SQS/RabbitMQ into dedicated `notifications.critical` and `notifications.bulk` queues with independent worker autoscaling.",
      "Test templates locally with DevHelper SMTP Catcher before wiring Resend/SES/Postmark.",
    ],
    codeExample: {
      label: "Priority Routing Concept",
      lang: "json",
      snippet: `{
  "queue_critical": "otp, password_reset, payment_failed (timeout: 2s, dedicated workers)",
  "queue_standard": "invoice_pdf, comment_mention (retries: 5 w/ backoff)",
  "queue_bulk":     "weekly_digest, product_changelog (rate-limited to respect SES quota)"
}`,
    },
  },
  {
    id: "prod-rate-limit",
    name: "Tenant Fair-Use Quotas & API Key Auth",
    category: "API Product & Security",
    problem: "One customer loops a script at 2,000 RPS and starves shared backend pods, or API keys are stored raw in DB.",
    architectChoice: "Prefix + SHA-256 Hashed API Keys + Redis Sliding Window / Token Bucket per Tenant",
    why: [
      "Storing `sk_live_abc1...` prefix plaintext + `SHA-256(full_key)` hashed lets you inspect keys in logs/UI (`sk_live_abc1***`) while protecting DB dumps.",
      "Returning standard `Retry-After` and `X-RateLimit-Remaining` headers builds trust with developer integrators.",
    ],
    howToBuild: [
      "Hash API keys cleanly using SHA-256 + constant-time verify (never store raw secret keys in Postgres).",
      "Enforce tiered limits in Redis at the API gateway/middleware edge before hitting heavy business services.",
    ],
    codeExample: {
      label: "Redis Atomic Token/Window Rate Limiter",
      lang: "csharp",
      snippet: `// Atomic Redis INCR + EXPIRE window per tenant + minute
var bucket = $"rl:{tenantId}:{DateTimeOffset.UtcNow.ToUnixTimeSeconds() / 60}";
var count = await redis.StringIncrementAsync(bucket);
if (count == 1) await redis.KeyExpireAsync(bucket, TimeSpan.FromMinutes(2));
if (count > tenant.RequestsPerMinute) return Results.StatusCode(429);`,
    },
  },
];
