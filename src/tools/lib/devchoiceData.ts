export type DevChoiceCategory =
  | "cache"
  | "sql"
  | "nosql"
  | "search"
  | "queue"
  | "runtime";

export interface CodeExample {
  label: string;
  lang: string;
  snippet: string;
}

export interface TechMetrics {
  latency: string;
  throughput: string;
  consistency: string;
  scaling: string;
  opsCost: string;
}

export interface TechChoice {
  id: string;
  name: string;
  badge: string;
  category: DevChoiceCategory;
  tagline: string;
  verdict: string;
  whyUse: string[];
  whenNotToUse: string[];
  idealSituations: string[];
  howToSteps: string[];
  codeExamples: CodeExample[];
  metrics: TechMetrics;
  alternatives: { id: string; note: string }[];
}

export interface SituationScenario {
  id: string;
  title: string;
  need: string;
  primaryId: string;
  runnerUpId?: string;
  avoidId?: string;
  reasoning: string;
  tags: string[];
}

export interface ReliabilityPattern {
  id: string;
  name: string;
  category: string;
  situation: string;
  naiveFailure: string;
  solutionSummary: string;
  steps: string[];
  checklist: string[];
  codeExamples: CodeExample[];
}

export interface ComparisonPreset {
  id: string;
  label: string;
  ids: string[];
  takeaway: string;
}

export const DEVCHOICE_CATEGORIES: { id: DevChoiceCategory | "all"; label: string }[] = [
  { id: "all", label: "All Stack" },
  { id: "cache", label: "Caching & State" },
  { id: "sql", label: "SQL & Analytics" },
  { id: "queue", label: "Queues & Streams" },
  { id: "search", label: "Search & Vector" },
  { id: "runtime", label: "Runtimes (.NET / Py / Go)" },
  { id: "nosql", label: "NoSQL" },
];

export const TECH_CHOICES: TechChoice[] = [
  {
    id: "redis",
    name: "Redis (or Valkey)",
    badge: "In-Memory KV · Data Structures",
    category: "cache",
    tagline: "Sub-millisecond cache, distributed locks, rate limiters & lightweight streams.",
    verdict: "Default L2 distributed cache and ephemeral coordination store when Postgres/SQL reads become a bottleneck or multiple API instances need shared fast state.",
    whyUse: [
      "Single-threaded event loop delivers predictable sub-millisecond reads/writes without lock contention.",
      "Rich atomic data structures (Hashes, Sorted Sets, HyperLogLog, Bitmaps, Streams) solve leaderboards, sliding-window rate limits, and session stores cleanly.",
      "Native key TTL expiry + eviction policies (allkeys-lru / allkeys-lfu) keep memory bounded automatically.",
      "Lua scripts & MULTI/EXEC enable atomic compare-and-set operations like distributed locks or token buckets.",
    ],
    whenNotToUse: [
      "Do NOT use as your sole primary system of record for financial/audit data where strict ACID joins or un-evictable durability are required.",
      "Avoid storing huge multi-megabyte blobs per key; network serialization stalls the single-threaded event loop.",
      "Skip a network hop altogether if single-node in-process memory (IMemoryCache / LRU dict) suffices with low stale tolerance.",
    ],
    idealSituations: [
      "Repeated expensive DB queries or computed API responses with clear TTL",
      "Rate limiting & sliding-window throttling across multiple containers",
      "User sessions, OTP tokens, feature flags & short-lived idempotency keys",
      "Real-time leaderboards (ZSET) and lightweight Pub/Sub fanout",
    ],
    howToSteps: [
      "Use Cache-Aside pattern: read Redis -> on miss query DB -> write Redis with TTL + 10–15% random jitter to stop synchronized expiry storms.",
      "Configure maxmemory and set eviction policy to allkeys-lru for pure caches (use noeviction ONLY if holding durable queues/locks).",
      "Prefix every key cleanly: app:env:entity:id (e.g. prod:user:profile:4812) so scans and flushes stay scoped.",
      "Reuse a single multiplexed client connection (ConnectionMultiplexer in .NET, async connection pool in Python) — never connect per request.",
    ],
    codeExamples: [
      {
        label: ".NET (StackExchange.Redis)",
        lang: "csharp",
        snippet: `// Register ConnectionMultiplexer as Singleton
var db = redis.GetDatabase();
var key = $"prod:user:{userId}";

var cached = await db.StringGetAsync(key);
if (cached.HasValue) return JsonSerializer.Deserialize<UserDto>(cached!);

var user = await sqlRepo.GetUserAsync(userId);
var ttl = TimeSpan.FromMinutes(10) + TimeSpan.FromSeconds(Random.Shared.Next(0, 60));
await db.StringSetAsync(key, JsonSerializer.Serialize(user), ttl);`,
      },
      {
        label: "Python (redis.asyncio)",
        lang: "python",
        snippet: `import json, random
import redis.asyncio as redis

r = redis.from_url("redis://localhost:6379", decode_responses=True)

async def get_user_cached(user_id: int):
    key = f"prod:user:{user_id}"
    if raw := await r.get(key):
        return json.loads(raw)
    user = await fetch_from_db(user_id)
    await r.set(key, json.dumps(user), ex=600 + random.randint(0, 60))
    return user`,
      },
      {
        label: "CLI / Production Config",
        lang: "bash",
        snippet: `# Local Docker Redis with bounded memory & LFU eviction
docker run -d --name redis -p 6379:6379 redis:7-alpine \\
  redis-server --maxmemory 512mb --maxmemory-policy allkeys-lfu

# Sliding-window rate limit check (Redis CLI)
INCR ratelimit:ip:10.0.0.5:17333814
EXPIRE ratelimit:ip:10.0.0.5:17333814 60 NX`,
      },
    ],
    metrics: {
      latency: "< 1 ms (p99 ~1–2 ms)",
      throughput: "100k–500k+ ops/sec per node",
      consistency: "Single-node atomic / Async replica eventual",
      scaling: "Vertical + Redis Cluster hash-slot sharding",
      opsCost: "Low–Medium (managed Elasticache/Azure Cache is trivial)",
    },
    alternatives: [
      { id: "memcached", note: "Simpler multithreaded pure KV cache without Lua/data structures" },
      { id: "postgresql", note: "Use UNLOGGED tables / Postgres if team forbids extra infra" },
    ],
  },
  {
    id: "memcached",
    name: "Memcached",
    badge: "Pure In-Memory Cache",
    category: "cache",
    tagline: "Multi-threaded slab-allocated ephemeral string cache at huge scale.",
    verdict: "Choose Memcached only when you need a pure, dead-simple, multithreaded volatile KV cache without persistence, data structures, or Pub/Sub.",
    whyUse: [
      "Multithreaded architecture scales across many CPU cores easily for massive simple GET/SET workloads.",
      "Predictable slab memory allocation avoids fragmentation for uniform cache items.",
    ],
    whenNotToUse: [
      "Need persistence, Sorted Sets, Hashes, Lua atomicity, Streams, or Pub/Sub -> pick Redis.",
      "Need values larger than 1 MB default slab limit.",
    ],
    idealSituations: [
      "Pure HTML fragment or DB row caching on large multi-core cache nodes",
      "Simple horizontal client-side consistent hashing without cluster state",
    ],
    howToSteps: [
      "Run consistent hashing across Memcached endpoints from the client library.",
      "Keep serialized cache entries compact (< 256 KB) for optimal slab utilization.",
    ],
    codeExamples: [
      {
        label: "Python (pymemcache)",
        lang: "python",
        snippet: `from pymemcache.client.hash import HashClient
client = HashClient([("127.0.0.1", 11211)])
client.set("item:42", b'{"price":99}', expire=300)
val = client.get("item:42")`,
      },
    ],
    metrics: {
      latency: "< 1 ms",
      throughput: "High multi-core KV",
      consistency: "Volatile cache only",
      scaling: "Client-side consistent hashing",
      opsCost: "Low",
    },
    alternatives: [{ id: "redis", note: "Preferred 95% of the time for richer features & Streams/Locks" }],
  },
  {
    id: "postgresql",
    name: "PostgreSQL (PgSQL)",
    badge: "Primary OLTP · Extensible RDBMS",
    category: "sql",
    tagline: "The default general-purpose ACID database: relational + JSONB + vectors + job queues.",
    verdict: "Senior architects pick Postgres as the default starting database for almost every new backend — eliminating 3 extra services early on.",
    whyUse: [
      "True MVCC concurrency: readers never block writers and writers never block readers.",
      "JSONB with GIN indexes combines relational integrity and flexible semi-structured documents.",
      "FOR UPDATE SKIP LOCKED lets Postgres double as a rock-solid reliable transactional job queue at moderate scale.",
      "World-class extension ecosystem: pgvector (AI embeddings), PostGIS (geospatial), pg_trgm (fuzzy search), TimescaleDB.",
    ],
    whenNotToUse: [
      "Massive analytical OLAP scans across 10B+ event rows -> offload aggregates to ClickHouse or DuckDB.",
      "Extremely write-heavy ephemeral telemetry where vacuuming / WAL overhead causes bloat without partitioning.",
    ],
    idealSituations: [
      "Core SaaS / ERP / fintech / microservice system of record",
      "Mixed relational tables + flexible JSONB metadata + vector embeddings (pgvector)",
      "Zero-external-broker transactional Outbox & Skip-Locked worker queues",
    ],
    howToSteps: [
      "Always place PgBouncer (transaction pooling) in front of Postgres once app replicas exceed ~20–30 connections.",
      "Create concurrent indexes (CREATE INDEX CONCURRENTLY) in production to avoid blocking writes.",
      "Partition high-volume audit/event tables by month early so VACUUM and retention drops remain instant.",
      "Use EXPLAIN (ANALYZE, BUFFERS) during PR reviews to catch sequential scans before traffic hits.",
    ],
    codeExamples: [
      {
        label: ".NET (Npgsql / EF Core / Outbox)",
        lang: "sql",
        snippet: `-- Reliable zero-broker worker dequeue using SKIP LOCKED
WITH next_job AS (
  SELECT id FROM job_queue
  WHERE status = 'pending' AND run_at <= NOW()
  ORDER BY run_at
  FOR UPDATE SKIP LOCKED
  LIMIT 10
)
UPDATE job_queue q
SET status = 'processing', locked_at = NOW()
FROM next_job n WHERE q.id = n.id
RETURNING q.*;`,
      },
      {
        label: "Python (asyncpg Pool)",
        lang: "python",
        snippet: `import asyncpg
pool = await asyncpg.create_pool(dsn="postgresql://user:pass@localhost/app", min_size=5, max_size=20)
async with pool.acquire() as conn:
    rows = await conn.fetch(
        "SELECT id, payload->>'status' AS status FROM orders WHERE customer_id = $1 LIMIT 50",
        customer_id,
    )`,
      },
    ],
    metrics: {
      latency: "1–10 ms indexed OLTP",
      throughput: "10k–50k TPS per tuned primary",
      consistency: "Strict ACID (Serializable / Read Committed)",
      scaling: "Vertical + Read Replicas + Partitioning / Citus",
      opsCost: "Low–Medium (universal cloud support)",
    },
    alternatives: [
      { id: "mssql", note: "Top pick in .NET Enterprise / Windows / SSIS / Stored-Proc ecosystems" },
      { id: "clickhouse", note: "Offload multi-billion row analytical dashboards" },
      { id: "sqlite", note: "Zero-network embedded store for local apps & edge nodes" },
    ],
  },
  {
    id: "mssql",
    name: "MS SQL Server (MSSQL)",
    badge: "Enterprise ACID · T-SQL · .NET",
    category: "sql",
    tagline: "Battle-tested enterprise RDBMS with rich T-SQL, Columnstore hybrid BI & deep .NET tooling.",
    verdict: "The natural relational workhorse for .NET / Azure enterprises, complex T-SQL stored procedures, Healthcare HL7/ERP systems, and strict audit compliance.",
    whyUse: [
      "First-class integration with C#, EF Core, Dapper, System.Transactions, SSIS, and SSRS.",
      "Built-in clustered/non-clustered Columnstore indexes enable hybrid OLTP + analytics inside one engine.",
      "Query Store automatically tracks plan regressions and lets DBAs force stable execution plans in 1 click.",
      "Always On Availability Groups + Transparent Data Encryption (TDE) meet strict enterprise SLAs & HIPAA/PCI.",
    ],
    whenNotToUse: [
      "High fan-out read-replica workloads where per-core commercial Enterprise licensing costs explode.",
      "OSS Linux-first microservices stacks preferring free extensions (PostGIS, pgvector) -> use PostgreSQL.",
    ],
    idealSituations: [
      ".NET / C# enterprise backends, healthcare EHRs, banking & ERP ledgers",
      "Complex reporting + transactional workflows leveraging T-SQL & Query Store",
      "Windows/Azure environments requiring AD / Entra ID integrated auth",
    ],
    howToSteps: [
      "Enable Read Committed Snapshot Isolation (RCSI) on new databases so readers don't acquire shared locks that block writers.",
      "Watch out for implicit conversions (varchar vs nvarchar) in SqlParameter/EF Core — mismatched types kill index seeks!",
      "Keep Query Store enabled in production and use INCLUDE columns in covering indexes to avoid key lookups.",
    ],
    codeExamples: [
      {
        label: ".NET (Dapper + Microsoft.Data.SqlClient)",
        lang: "csharp",
        snippet: `using var conn = new SqlConnection(connString);
// Param types match column types (NVARCHAR) to prevent index scan
var orders = await conn.QueryAsync<OrderRow>(
  """
  SELECT TOP (@Limit) Id, OrderNo, TotalAmount
  FROM dbo.Orders WITH (NOLOCK) -- or use RCSI DB setting instead!
  WHERE TenantId = @TenantId AND CreatedUtc >= @Since
  ORDER BY CreatedUtc DESC
  """,
  new { Limit = 50, TenantId = tenantId, Since = since }
);`,
      },
      {
        label: "T-SQL (RCSI + Covering Index)",
        lang: "sql",
        snippet: `-- Enable non-blocking reads under MVCC row versioning
ALTER DATABASE MyAppDb SET READ_COMMITTED_SNAPSHOT ON;

-- Covering index eliminating expensive bookmark lookups
CREATE NONCLUSTERED INDEX IX_Orders_Tenant_Created
ON dbo.Orders (TenantId, CreatedUtc DESC)
INCLUDE (OrderNo, TotalAmount);`,
      },
    ],
    metrics: {
      latency: "1–10 ms OLTP",
      throughput: "20k–80k+ batch/OLTP ops",
      consistency: "Strict ACID + RCSI",
      scaling: "Strong Vertical + Always On Read Replicas",
      opsCost: "Medium–High (Enterprise licensing)",
    },
    alternatives: [
      { id: "postgresql", note: "Zero license cost, open extensions (pgvector, JSONB)" },
      { id: "clickhouse", note: "10–100x faster for raw event log aggregation" },
    ],
  },
  {
    id: "clickhouse",
    name: "ClickHouse",
    badge: "Columnar Real-Time OLAP",
    category: "sql",
    tagline: "Sub-second GROUP BY aggregations over billions of analytical, log & telemetry rows.",
    verdict: "Unmatched when Postgres/MSSQL analytical dashboards start timing out at 50M–50B+ rows of logs, metrics, or user events.",
    whyUse: [
      "Column-oriented storage compresses similar column values 10x–40x (ZSTD/LZ4), slashing disk I/O.",
      "Vectorized SIMD query execution scans billions of rows per second across CPU cores.",
      "Materialized Views pre-aggregate incoming streaming inserts incrementally in real time.",
      "Engineered for append-heavy telemetry, APM traces, clickstreams & financial tick histories.",
    ],
    whenNotToUse: [
      "NEVER use ClickHouse as a CRUD transactional store expecting thousands of single-row UPDATE/DELETE per second or joins with foreign keys!",
      "Single small inserts (< 1,000 rows) cause MergeTree 'too many parts' errors — always batch inserts or use async inserts.",
    ],
    idealSituations: [
      "Observability & APM dashboards (OpenTelemetry traces, server logs, metrics)",
      "Customer-facing multi-tenant analytics ('last 90 days funnel & revenue')",
      "Fraud feature history & high-volume time-series aggregation",
    ],
    howToSteps: [
      "Design your ORDER BY (sorting key) around your most selective low-cardinality-first filter columns (e.g. (tenant_id, toDate(ts), event_type)).",
      "Batch writes cleanly (10k–100k rows/batch or enable async_insert=1) rather than 1 row per HTTP call.",
      "Use TTL expressions directly on MergeTree tables to expire raw events after 90 days while keeping Materialized View rollups forever.",
    ],
    codeExamples: [
      {
        label: "ClickHouse SQL (MergeTree + Rollup)",
        lang: "sql",
        snippet: `CREATE TABLE http_events (
  tenant_id UInt32,
  ts DateTime,
  route LowCardinality(String),
  status UInt16,
  duration_ms UInt32
) ENGINE = MergeTree()
PARTITION BY toYYYYMM(ts)
ORDER BY (tenant_id, route, ts)
TTL ts + INTERVAL 90 DAY;

-- Sub-second percentile breakdown across millions of rows
SELECT route, count(), quantile(0.95)(duration_ms) AS p95
FROM http_events WHERE tenant_id = 12 AND ts >= now() - INTERVAL 1 HOUR
GROUP BY route ORDER BY p95 DESC;`,
      },
      {
        label: "Python (clickhouse-connect)",
        lang: "python",
        snippet: `import clickhouse_connect
client = clickhouse_connect.get_client(host="localhost", port=8123)
# Batch insert columns cleanly
client.insert("http_events", rows, column_names=["tenant_id", "ts", "route", "status", "duration_ms"])`,
      },
    ],
    metrics: {
      latency: "5–100 ms analytical scans (Billions of rows)",
      throughput: "1M+ rows/sec batched ingest",
      consistency: "Eventual merge parts (ReplacingMergeTree dedup)",
      scaling: "Horizontal Sharding + Keeper Replicas",
      opsCost: "Medium",
    },
    alternatives: [
      { id: "postgresql", note: "Keep small/medium analytics (<50M rows) inside Postgres" },
      { id: "elasticsearch", note: "Better for unstructured arbitrary full-text search logs" },
    ],
  },
  {
    id: "sqlite",
    name: "SQLite (WAL Mode)",
    badge: "Embedded Single-File SQL",
    category: "sql",
    tagline: "Zero-daemon, microsecond in-process relational SQL ideal for desktop, edge & read-heavy tools.",
    verdict: "Dramatically underrated: in WAL mode on NVMe, SQLite handles tens of thousands of reads/sec in-process with zero network latency.",
    whyUse: [
      "Zero server infrastructure, zero network hop, trivial backup (single file snapshot via sqlite3 .backup / VACUUM INTO).",
      "WAL mode allows concurrent readers alongside one serialized writer.",
      "Battle-tested for desktop apps (DevHelper local history/RAG index), edge workers, read-mostly catalogs & integration tests.",
    ],
    whenNotToUse: [
      "Multi-instance horizontally scaled write APIs behind a load balancer without replication (Turso/LiteFS).",
      "Sustained multi-writer concurrency (>1,000 concurrent write TPS from separate processes).",
    ],
    idealSituations: [
      "Desktop / Tauri apps, CLI utilities, local AI RAG indexes",
      "Single-VPS SaaS MVPs & read-heavy catalog microservices",
    ],
    howToSteps: [
      "Immediately execute PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA busy_timeout=5000; on connect.",
      "Wrap multi-row inserts in explicit BEGIN IMMEDIATE ... COMMIT transactions for 50x–100x faster writes.",
    ],
    codeExamples: [
      {
        label: "SQLite Production PRAGMAs",
        lang: "sql",
        snippet: `PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;
PRAGMA cache_size = -64000; -- 64 MB page cache`,
      },
    ],
    metrics: {
      latency: "0.05–0.5 ms (no network hop)",
      throughput: "50k+ reads/sec, ~5k–20k batched writes/sec",
      consistency: "Full ACID",
      scaling: "Single node (or Turso/LiteFS edge replicas)",
      opsCost: "Zero",
    },
    alternatives: [{ id: "postgresql", note: "Upgrade once multiple containers need concurrent writes" }],
  },
  {
    id: "elasticsearch",
    name: "Elasticsearch / OpenSearch",
    badge: "Full-Text · BM25 · Facets",
    category: "search",
    tagline: "Inverted-index search engine for typo-tolerant search, faceted filters, highlighting & log analytics.",
    verdict: "Use when SQL LIKE '%term%' collapses — gives relevance scoring, synonyms, fuzzy matching, facets, and vector hybrid search out of the box.",
    whyUse: [
      "Inverted index + BM25 scoring ranks relevant results across millions of documents in milliseconds.",
      "Nested aggregations compute instant sidebar facet counts (brand, price buckets, tags) alongside hits.",
      "Supports analyzers (stemming, edge n-grams for autocomplete, synonyms) + kNN dense_vector hybrid ranking.",
    ],
    whenNotToUse: [
      "Never treat Elasticsearch as your sole system of record — updates aren't relational ACID transactions and splits/OOMs happen.",
      "Overkill for <100k rows where PostgreSQL GIN + pg_trgm handles search without syncing another cluster.",
    ],
    idealSituations: [
      "E-commerce / catalog search with facets, synonyms, typos & instant autocomplete",
      "Enterprise log & security search across unstructured text payloads",
      "Hybrid RAG combining BM25 keyword precision + vector similarity",
    ],
    howToSteps: [
      "Sync Postgres/MSSQL changes into Elasticsearch asynchronously via Outbox + worker or CDC (Debezium), never dual-write blindly in an HTTP handler.",
      "Always index behind an Alias (products_v1 -> products_live) so mapping changes support zero-downtime reindexing.",
      "Disable dynamic mapping on noisy user fields and set keyword subfields for exact filters/sorts.",
    ],
    codeExamples: [
      {
        label: "Query DSL (Hybrid Fuzzy + Facet)",
        lang: "json",
        snippet: `{
  "query": {
    "bool": {
      "must": {
        "multi_match": {
          "query": "wireles hedphone",
          "fields": ["title^3", "description"],
          "fuzziness": "AUTO"
        }
      },
      "filter": [{ "term": { "in_stock": true } }]
    }
  },
  "aggs": {
    "brands": { "terms": { "field": "brand.keyword", "size": 10 } }
  }
}`,
      },
      {
        label: ".NET (Elastic.Clients.Elasticsearch)",
        lang: "csharp",
        snippet: `var resp = await esClient.SearchAsync<ProductDoc>(s => s
  .Index("products_live")
  .Query(q => q.Bool(b => b
    .Must(m => m.MultiMatch(mm => mm.Query(query).Fields(Fields.FromStrings(["title^3", "description"])).Fuzziness(new Fuzziness("AUTO"))))
    .Filter(f => f.Term(t => t.Field(p => p.InStock).Value(true)))
  ))
);`,
      },
    ],
    metrics: {
      latency: "5–35 ms full-text + aggs",
      throughput: "10k+ search QPS",
      consistency: "Near-real-time (1s refresh interval)",
      scaling: "Horizontal Shards + Replicas",
      opsCost: "Medium–High (JVM heap tuning, shard count hygiene)",
    },
    alternatives: [
      { id: "qdrant", note: "Lighter & faster when search is purely vector/RAG metadata filtering" },
      { id: "postgresql", note: "Postgres tsvector + pg_trgm avoids sync complexity at smaller scale" },
    ],
  },
  {
    id: "qdrant",
    name: "Qdrant / pgvector",
    badge: "Vector Search · AI RAG",
    category: "search",
    tagline: "High-recall HNSW approximate nearest-neighbor search with strict metadata payload filters.",
    verdict: "Use pgvector if you already run Postgres and have <5M embeddings; switch to dedicated Qdrant when vectors exceed millions or you want filtered quantized HNSW speed.",
    whyUse: [
      "HNSW graph indexing finds semantic nearest neighbors in <15ms across millions of 1536-dim embeddings.",
      "Single-stage filtered search (payload ACLs, tenant_id, date filters) avoids empty top-K misses.",
      "Scalar/binary quantization shrinks RAM footprint up to 4x–32x.",
    ],
    whenNotToUse: [
      "Do NOT rely on pure vector similarity for exact SKU codes, error IDs, or names — pair with BM25 lexical search (Hybrid RAG).",
    ],
    idealSituations: [
      "Enterprise document RAG, codebase semantic search & support ticket matching",
      "Multimodal product/image recommendation engines",
    ],
    howToSteps: [
      "Always include tenant_id / acl_roles inside payload metadata and filter at vector query time so tenants never leak data.",
      "Combine BM25 keyword scores + Cosine dense scores via Reciprocal Rank Fusion (RRF) for huge relevance gains.",
    ],
    codeExamples: [
      {
        label: "Python (qdrant-client Filtered Search)",
        lang: "python",
        snippet: `from qdrant_client import QdrantClient, models
q = QdrantClient(url="http://localhost:6333")
hits = q.search(
  collection_name="codebase_chunks",
  query_vector=embed("jwt refresh token"),
  query_filter=models.Filter(
    must=[models.FieldCondition(key="repo", match=models.MatchValue(value="auth-api"))]
  ),
  limit=8,
)`,
      },
    ],
    metrics: {
      latency: "3–20 ms HNSW",
      throughput: "1k–10k+ QPS",
      consistency: "Near-real-time segment indexing",
      scaling: "Sharded collections + quantization",
      opsCost: "Low (single Rust binary or pgvector extension)",
    },
    alternatives: [{ id: "elasticsearch", note: "Best when enterprise already manages Elastic for BM25+kNN" }],
  },
  {
    id: "sqs",
    name: "AWS SQS (+ SNS)",
    badge: "Serverless Managed Queue",
    category: "queue",
    tagline: "Zero-broker-maintenance durable task queue with visibility timeout & automatic Dead-Letter Queues.",
    verdict: "Senior AWS architects default to SNS -> SQS for async background jobs because nobody gets paged at 3 AM for a full RabbitMQ disk.",
    whyUse: [
      "Virtually infinite elasticity without provisioning clusters, patching brokers, or managing quorum disks.",
      "SNS topic -> multiple SQS queues cleanly implements fan-out microservices decoupling.",
      "Built-in Visibility Timeout + maxReceiveCount -> Dead-Letter Queue (DLQ) handles retries & poison messages reliably.",
      "Standard queues offer near-unlimited throughput; FIFO queues preserve strict per-MessageGroupId ordering + deduplication.",
    ],
    whenNotToUse: [
      "Sub-5ms latency RPC or millions of transient IoT topics -> use NATS.",
      "Multi-consumer historical event log replay (rewind offset by 7 days) -> use Kafka.",
      "Cloud-agnostic / strictly on-prem air-gapped datacenter -> use RabbitMQ or NATS.",
    ],
    idealSituations: [
      "Order processing, webhook dispatch, invoice PDF rendering, email/SMS async workers",
      "Burst traffic shock-absorber protecting downstream Postgres/third-party APIs",
    ],
    howToSteps: [
      "Always enable Long Polling (WaitTimeSeconds = 20) to eliminate empty-receive billing & reduce latency.",
      "Configure a Redrive Policy on EVERY queue sending failures after 3–5 attempts to a DLQ with a CloudWatch alarm.",
      "Because Standard SQS guarantees At-Least-Once delivery, design every consumer handler to be idempotent.",
    ],
    codeExamples: [
      {
        label: ".NET (AWSSDK.SQS Worker)",
        lang: "csharp",
        snippet: `var resp = await sqs.ReceiveMessageAsync(new ReceiveMessageRequest {
  QueueUrl = queueUrl,
  MaxNumberOfMessages = 10,
  WaitTimeSeconds = 20, // Long polling!
  VisibilityTimeout = 60
}, ct);

foreach (var msg in resp.Messages) {
  await processor.HandleIdempotentAsync(msg.MessageId, msg.Body, ct);
  await sqs.DeleteMessageAsync(queueUrl, msg.ReceiptHandle, ct);
}`,
      },
      {
        label: "Python (boto3 + DLQ pattern)",
        lang: "python",
        snippet: `import boto3, json
sqs = boto3.client("sqs")
msgs = sqs.receive_message(QueueUrl=URL, MaxNumberOfMessages=10, WaitTimeSeconds=20).get("Messages", [])
for m in msgs:
    handle_order(json.loads(m["Body"])) # idempotent by order_id
    sqs.delete_message(QueueUrl=URL, ReceiptHandle=m["ReceiptHandle"])`,
      },
    ],
    metrics: {
      latency: "15–80 ms delivery",
      throughput: "Unlimited (Standard) / 3k–70k msg/s (FIFO high-throughput)",
      consistency: "At-least-once (Standard) / Exactly-once processing window (FIFO)",
      scaling: "Serverless fully managed",
      opsCost: "Near Zero (pay per million requests)",
    },
    alternatives: [
      { id: "rabbitmq", note: "On-prem / Docker flexible AMQP routing & priority queues" },
      { id: "kafka", note: "Event streaming replay & partition state logs" },
    ],
  },
  {
    id: "rabbitmq",
    name: "RabbitMQ",
    badge: "Smart Broker · AMQP Routing",
    category: "queue",
    tagline: "Rich exchange routing (topic/direct/headers), per-message acks, priority & delayed queues.",
    verdict: "Top choice for on-prem/Docker task routing where consumers need fine-grained prefetch control, complex topic routing, and immediate retry/DLX.",
    whyUse: [
      "Powerful exchange -> binding -> queue topology routes one message conditionally to different teams by routing key.",
      "Per-message ACK/NACK with Dead Letter Exchanges (x-dead-letter-exchange) handles poison jobs cleanly.",
      "Quorum queues replicate data safely via Raft consensus without classic mirrored queue split-brain bugs.",
    ],
    whenNotToUse: [
      "Do NOT retain millions of historical messages on disk in RabbitMQ — memory/disk alarms trigger flow-control throttling.",
      "When multiple independent teams need to replay the last 30 days of domain events -> pick Kafka.",
    ],
    idealSituations: [
      "Self-hosted / Kubernetes worker queues, Celery/MassTransit task buses",
      "Dynamic topic routing (orders.us.#, billing.invoice.created)",
    ],
    howToSteps: [
      "Always declare Quorum Queues (x-queue-type: quorum) in modern production rather than deprecated classic queues.",
      "Set channel basicQos (prefetchCount, e.g. 10–50) so one slow worker never hoards thousands of unacked jobs in RAM.",
    ],
    codeExamples: [
      {
        label: ".NET (MassTransit / RabbitMQ)",
        lang: "csharp",
        snippet: `await channel.BasicQosAsync(prefetchSize: 0, prefetchCount: 20, global: false);
// Quorum queue with DLX routing
var args = new Dictionary<string, object?> {
  ["x-queue-type"] = "quorum",
  ["x-dead-letter-exchange"] = "orders.dlx"
};
await channel.QueueDeclareAsync("orders.process", durable: true, exclusive: false, autoDelete: false, arguments: args);`,
      },
    ],
    metrics: {
      latency: "1–5 ms",
      throughput: "20k–80k msg/sec",
      consistency: "At-least-once / Quorum Raft durability",
      scaling: "Cluster nodes + Quorum queues",
      opsCost: "Medium (watch memory watermarks & unacked depths)",
    },
    alternatives: [
      { id: "sqs", note: "Eliminates broker ops completely on AWS" },
      { id: "kafka", note: "Better for high-throughput replayable event logs" },
    ],
  },
  {
    id: "kafka",
    name: "Apache Kafka",
    badge: "Distributed Commit Log",
    category: "queue",
    tagline: "High-throughput partitioned append-only event stream with consumer offset replay.",
    verdict: "The backbone of high-volume Event-Driven Architecture, CDC pipelines, and durable audit streams where multiple independent consumers read the same history.",
    whyUse: [
      "Zero-copy sequential disk I/O sustains gigabytes/sec across partitioned brokers.",
      "Multiple independent Consumer Groups read the exact same topic at their own pace without deleting messages.",
      "Replay any historical offset to rebuild a bug-fixed read model or seed a brand-new microservice.",
      "Pairs naturally with Debezium CDC + ClickHouse/Elasticsearch ingest sinks.",
    ],
    whenNotToUse: [
      "Simple background work queue needing arbitrary per-job delays or priorities -> use SQS or RabbitMQ.",
      "Small startups with <5 microservices; ZooKeeper/KRaft partition rebalancing adds real cognitive overhead.",
    ],
    idealSituations: [
      "Change Data Capture (CDC), payment/order event sourcing & audit spines",
      "Real-time clickstream, telemetry & analytics ingestion into ClickHouse",
    ],
    howToSteps: [
      "Always key messages by aggregate ID (e.g. customer_id / order_id) so events for one entity land on the same partition in strict order.",
      "Remember parallelism is capped by partition count — pick a realistic initial partition count (e.g. 6, 12, 24).",
      "Enable acks=all + enable.idempotence=true on producers so network retries never duplicate or drop committed writes.",
    ],
    codeExamples: [
      {
        label: ".NET (Confluent.Kafka Producer)",
        lang: "csharp",
        snippet: `var config = new ProducerConfig {
  BootstrapServers = "localhost:9092",
  Acks = Acks.All,
  EnableIdempotence = true,
  CompressionType = CompressionType.Zstd
};
using var producer = new ProducerBuilder<string, string>(config).Build();
await producer.ProduceAsync("orders.events", new Message<string, string> {
  Key = order.OrderId, // ensures per-order ordering in one partition!
  Value = JsonSerializer.Serialize(order)
});`,
      },
    ],
    metrics: {
      latency: "5–20 ms p99",
      throughput: "1M+ msgs/sec",
      consistency: "Ordered per-partition + acks=all durability",
      scaling: "Horizontal partitions across brokers",
      opsCost: "High self-hosted / Low–Med managed (MSK / Confluent)",
    },
    alternatives: [
      { id: "nats", note: "Dramatically lighter footprint with JetStream streams" },
      { id: "sqs", note: "Simpler for fire-and-forget job queues" },
    ],
  },
  {
    id: "nats",
    name: "NATS + JetStream",
    badge: "Cloud-Native Edge Pub/Sub",
    category: "queue",
    tagline: "Tiny ~20MB Go binary combining ultra-low-latency pub/sub, RPC request/reply, KV & streams.",
    verdict: "Modern architect secret weapon: replaces Redis Pub/Sub + RabbitMQ + parts of Kafka in microservice/edge fleets with tiny RAM overhead.",
    whyUse: [
      "Microsecond subject-based wildcard routing (sensors.us.*.temp) + native request-reply RPC.",
      "Single binary cluster with JetStream adds Raft-replicated persistent streams + built-in Key/Value buckets.",
    ],
    whenNotToUse: [
      "Massive petabyte multi-week cold retention pipelines where Kafka ecosystem connectors (Debezium/Flink) dominate.",
    ],
    idealSituations: [
      "Microservice RPC mesh, real-time notifications, IoT/edge gateways",
      "Lean Kubernetes stacks wanting minimal broker memory footprint",
    ],
    howToSteps: [
      "Enable JetStream on at least 3 nodes with R=3 replication for durable work-queue or stream consumers.",
    ],
    codeExamples: [
      {
        label: "Python (nats-py)",
        lang: "python",
        snippet: `import nats
nc = await nats.connect("nats://localhost:4222")
js = nc.jetstream()
await js.publish("orders.created", b'{"orderId":101}')`,
      },
    ],
    metrics: {
      latency: "< 0.5 ms core / 1–5 ms JetStream",
      throughput: "1M+ msgs/sec",
      consistency: "At-most-once core / Raft JetStream",
      scaling: "Leaf nodes, superclusters & gateways",
      opsCost: "Very Low",
    },
    alternatives: [{ id: "kafka", note: "Better when enterprise Kafka tooling/CDC ecosystem is standard" }],
  },
  {
    id: "dotnet",
    name: ".NET 8+ (C# / ASP.NET Core)",
    badge: "High-Performance Enterprise Runtime",
    category: "runtime",
    tagline: "Strongly typed, blazing fast Kestrel HTTP/gRPC backend with mature DI, EF Core & BackgroundService.",
    verdict: "Top architectural pick for high-throughput enterprise APIs, fintech/healthcare backends, strict compile-time contracts & long-lived maintainable teams.",
    whyUse: [
      "Kestrel + Span<T> / System.Text.Json source generators deliver near-Go/Rust HTTP & JSON throughput with ergonomic productivity.",
      "Built-in DI container, IHttpClientFactory (Polly resilience), HybridCache, Minimal APIs, SignalR & gRPC without cobbling 15 third-party frameworks.",
      "Strict C# nullability, records, pattern matching & LINQ catch integration bugs at compile time.",
    ],
    whenNotToUse: [
      "Interactive exploratory data science, PyTorch training, or rapid ML model wrapping -> Python owns that world.",
      "Ultra-tiny <15 MB lambda cold-start CLIs where Go single static binary shines (unless NativeAOT).",
    ],
    idealSituations: [
      "High-load core APIs, banking/healthcare systems, SaaS multi-tenant backends",
      "Real-time SignalR hubs, gRPC internal services & long-running worker daemons",
    ],
    howToSteps: [
      "Propagate CancellationToken down from controller endpoints all the way into EF Core / HttpClient / Dapper calls so aborted requests free DB slots fast.",
      "Never block async code with .Result / .Wait() (thread-pool starvation!) and always inject IHttpClientFactory rather than new HttpClient().",
      "Use AddStandardResilienceHandler() (Polly) for automatic timeouts, retries with jitter, and circuit breaking.",
    ],
    codeExamples: [
      {
        label: "ASP.NET Core Resilient Minimal API",
        lang: "csharp",
        snippet: `builder.Services.AddHttpClient<PaymentsClient>(c => c.BaseAddress = new Uri(cfg["PaymentsUrl"]!))
  .AddStandardResilienceHandler(); // timeout + retry w/ jitter + circuit breaker

app.MapGet("/api/orders/{id}", async (string id, OrderService svc, CancellationToken ct) =>
  await svc.GetAsync(id, ct) is { } order ? Results.Ok(order) : Results.NotFound()
);`,
      },
    ],
    metrics: {
      latency: "< 1–5 ms framework overhead",
      throughput: "Very High (top-tier TechEmpower HTTP/JSON)",
      consistency: "Compile-time strong static typing",
      scaling: "Stateless containers + NativeAOT fast startup",
      opsCost: "Low (single Alpine/Chiseled container image)",
    },
    alternatives: [
      { id: "python", note: "Pair via REST/gRPC/Queue for AI/ML/LLM inference services" },
      { id: "golang", note: "Great for tiny networking proxies & infrastructure tooling" },
    ],
  },
  {
    id: "python",
    name: "Python (FastAPI / AsyncIO)",
    badge: "AI / Data / Rapid API Runtime",
    category: "runtime",
    tagline: "Unmatched AI/LLM/Data ecosystem with Pydantic schema validation & clean async APIs.",
    verdict: "Default pick for AI/RAG orchestration, ML inference APIs, ETL automation scripts, and rapid prototyping — pair with .NET or Go for ultra-heavy CPU/core traffic.",
    whyUse: [
      "Total dominance in AI, LLM SDKs, PyTorch, Polars/Pandas, embeddings, and browser/data automation.",
      "FastAPI + Pydantic v2 validates request/response schemas and emits clean OpenAPI specs automatically.",
      "uv package manager makes virtualenvs, lockfiles & Docker builds fast and deterministic.",
    ],
    whenNotToUse: [
      "Do NOT run heavy CPU-bound loops inside async FastAPI handlers — blocks the single asyncio event loop (offload to Celery/ProcessPool/Rust).",
      "Very large >50-engineer core monorepos without strict mypy/ruff governance can drift structurally compared to C#/Go.",
    ],
    idealSituations: [
      "LLM agents, RAG pipelines, document/PDF extraction & ML model serving",
      "Internal developer automation, ETL workflows & rapid APIs",
    ],
    howToSteps: [
      "Always use async libraries (httpx, asyncpg, redis.asyncio) inside async def routes — a blocking requests.get() stalls every concurrent user on that worker.",
      "Run Uvicorn behind Gunicorn (or multiple container replicas) matching CPU cores, and enforce Pydantic + ruff + mypy in CI.",
    ],
    codeExamples: [
      {
        label: "FastAPI Non-Blocking Async Pattern",
        lang: "python",
        snippet: `from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
import httpx

app = FastAPI()

class SummarizeReq(BaseModel):
    doc_id: str
    top_k: int = 5

@app.post("/rag/query")
async def query_rag(req: SummarizeReq):
    async with httpx.AsyncClient(timeout=10.0) as client:
        res = await client.post("http://qdrant:6333/search", json=req.model_dump())
    if res.status_code != 200:
        raise HTTPException(502, "Vector store unavailable")
    return res.json()`,
      },
    ],
    metrics: {
      latency: "5–25 ms framework/Pydantic overhead",
      throughput: "Moderate-High I/O bound (uvicorn workers)",
      consistency: "Dynamic + runtime Pydantic / mypy static check",
      scaling: "Multi-worker replicas + Celery/SQS CPU offload",
      opsCost: "Low (use uv + slim Docker images)",
    },
    alternatives: [
      { id: "dotnet", note: "Faster & stricter for high-RPS core enterprise APIs" },
      { id: "golang", note: "Better for concurrency-heavy infra proxies & CLIs" },
    ],
  },
  {
    id: "golang",
    name: "Go (Golang)",
    badge: "Concurrent Cloud Infra Runtime",
    category: "runtime",
    tagline: "Tiny static binaries, goroutine concurrency & fast cold starts for proxies, CLIs & services.",
    verdict: "Pick Go for high-concurrency API gateways, Kubernetes operators, DevOps CLIs, and lean microservices where memory footprint & simplicity rule.",
    whyUse: [
      "Compiles in seconds to a single ~15 MB static binary with near-instant container cold starts.",
      "Goroutines + channels handle hundreds of thousands of simultaneous sockets with tiny RAM overhead.",
      "Boring, explicit error handling & fast tooling keep ops teams happy.",
    ],
    whenNotToUse: [
      "Data science / AI / complex domain-driven business rules where C# generics/LINQ or Python ML ecosystem saves weeks.",
    ],
    idealSituations: [
      "Custom reverse proxies, telemetry collectors, webhook relays & rate-limit services",
      "Platform/DevOps CLI binaries & Kubernetes controllers",
    ],
    howToSteps: [
      "Always pass context.Context with deadlines into outbound HTTP/DB calls to prevent leaked goroutines.",
      "Use errgroup and bounded worker pools instead of spawning unbounded go func() per item.",
    ],
    codeExamples: [
      {
        label: "Go Graceful Server + Timeout Context",
        lang: "go",
        snippet: `ctx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
defer cancel()
row, err := db.QueryContext(ctx, "SELECT id FROM items WHERE key=$1", key)`,
      },
    ],
    metrics: {
      latency: "< 1 ms",
      throughput: "Very High network concurrency",
      consistency: "Static structural typing",
      scaling: "Minimal RAM containers + instant scale-out",
      opsCost: "Very Low (zero runtime dependencies)",
    },
    alternatives: [
      { id: "dotnet", note: "Richer enterprise ORMs/frameworks for business domains" },
      { id: "python", note: "Vast AI/ML library ecosystem" },
    ],
  },
  {
    id: "mongodb",
    name: "MongoDB",
    badge: "Document NoSQL",
    category: "nosql",
    tagline: "Flexible polymorphic JSON/BSON document store with nested arrays & horizontal sharding.",
    verdict: "Use only when entities are genuinely polymorphic trees (CMS blocks, dynamic forms, catalog attributes) with minimal cross-entity joins — otherwise Postgres JSONB usually wins.",
    whyUse: [
      "Nested documents match aggregate-root OOP models without complex ORM join tables.",
      "Built-in Change Streams + TTL indexes + Atlas Search simplify rapid schema iteration.",
    ],
    whenNotToUse: [
      "Heavy many-to-many relational joins, financial ledgers needing multi-table foreign keys -> use Postgres or MSSQL.",
      "Unbounded array growth inside a document (e.g. comments[]) eventually breaches the 16 MB doc limit.",
    ],
    idealSituations: [
      "CMS content blocks, dynamic survey/form schemas & heterogeneous IoT device profiles",
    ],
    howToSteps: [
      "Model for your access patterns (embed bounded child items accessed together; reference unbounded streams).",
      "Always index compound filter+sort fields following the ESR rule (Equality -> Sort -> Range).",
    ],
    codeExamples: [
      {
        label: "Compound ESR Index & TTL",
        lang: "javascript",
        snippet: `db.sessions.createIndex({ tenantId: 1, lastSeen: -1 });
db.sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });`,
      },
    ],
    metrics: {
      latency: "1–8 ms indexed reads",
      throughput: "High write/read sharded clusters",
      consistency: "Replica set majority write concern",
      scaling: "Native shard-key horizontal partitioning",
      opsCost: "Medium (careful shard key selection needed)",
    },
    alternatives: [{ id: "postgresql", note: "Postgres JSONB handles 80% of doc use cases plus SQL joins" }],
  },
];

export const SITUATION_SCENARIOS: SituationScenario[] = [
  {
    id: "sit-hot-cache",
    title: "API is slow under repeated read traffic / DB CPU at 90%",
    need: "Need sub-millisecond reads, TTL expiration & shared rate-limit/session state across API pods.",
    primaryId: "redis",
    runnerUpId: "memcached",
    avoidId: "clickhouse",
    reasoning: "Cache-aside in Redis absorbs 80–95% of repeated reads in <1ms while protecting Postgres/MSSQL connection pools.",
    tags: ["caching", "latency", "rate-limit", "sessions"],
  },
  {
    id: "sit-oltp-enterprise",
    title: "Building core transactional business system (orders, billing, EHR)",
    need: "Need strict ACID transactions, foreign keys, complex reporting joins & rock-solid reliability.",
    primaryId: "postgresql",
    runnerUpId: "mssql",
    avoidId: "mongodb",
    reasoning: "Postgres (with JSONB + pgvector) covers relational integrity cleanly; choose MSSQL when deep .NET/T-SQL/Always-On enterprise compliance drives the org.",
    tags: ["acid", "sql", "oltp", "enterprise"],
  },
  {
    id: "sit-analytics-billions",
    title: "Analytics dashboards timing out on 50M–10B+ logs or event rows",
    need: "Fast GROUP BY, funnels, percentiles & telemetry rollups over huge append-only datasets.",
    primaryId: "clickhouse",
    runnerUpId: "elasticsearch",
    avoidId: "mssql",
    reasoning: "Columnar compressed storage + vectorized SIMD in ClickHouse aggregates billions of rows in milliseconds without hurting primary OLTP DBs.",
    tags: ["olap", "analytics", "logs", "dashboards"],
  },
  {
    id: "sit-async-jobs",
    title: "Offload slow emails, webhooks, PDFs & retries outside HTTP lifecycle",
    need: "Decoupled async background jobs with automatic retries, visibility timeout & Dead-Letter Queue.",
    primaryId: "sqs",
    runnerUpId: "rabbitmq",
    avoidId: "redis",
    reasoning: "AWS SQS gives durable retries + DLQ with zero broker servers to maintain; pick RabbitMQ Quorum queues for self-hosted / AMQP topic routing.",
    tags: ["async", "queue", "dlq", "background-jobs"],
  },
  {
    id: "sit-event-replay",
    title: "Multiple microservices need ordered event streams & historical replay",
    need: "High-throughput event bus where new services can consume past days of events independently.",
    primaryId: "kafka",
    runnerUpId: "nats",
    avoidId: "sqs",
    reasoning: "Kafka's partitioned append-only log retains events by offset so billing, search, and analytics teams consume at their own speed.",
    tags: ["cdc", "streaming", "event-sourcing", "replay"],
  },
  {
    id: "sit-search-facets",
    title: "Users need typo-tolerant product search, autocomplete & sidebar facets",
    need: "Ranked full-text relevance (BM25), fuzziness, synonyms & instant category aggregations.",
    primaryId: "elasticsearch",
    runnerUpId: "qdrant",
    avoidId: "postgresql",
    reasoning: "SQL LIKE '%x%' forces table scans; Elasticsearch solves fuzzy relevance, stemmers, synonyms & facet buckets cleanly.",
    tags: ["search", "bm25", "autocomplete", "facets"],
  },
  {
    id: "sit-ai-rag",
    title: "Building AI Copilot / RAG over private codebase & PDF docs",
    need: "Semantic similarity embeddings + tenant ACL metadata filtering + hybrid keyword precision.",
    primaryId: "qdrant",
    runnerUpId: "postgresql",
    avoidId: "redis",
    reasoning: "Use pgvector inside Postgres to launch quickly; graduate to Qdrant when vector count, HNSW RAM & filtered hybrid speed matter.",
    tags: ["ai", "rag", "vectors", "embeddings"],
  },
  {
    id: "sit-runtime-pick",
    title: "Choosing backend runtime: .NET vs Python vs Go",
    need: "Pick the cleanest language per workload instead of forcing one stack everywhere.",
    primaryId: "dotnet",
    runnerUpId: "python",
    reasoning: "Use .NET 8+ for strict high-RPS domain APIs, Python FastAPI for AI/RAG/ML/data pipelines, and Go for ultra-lean proxies/infra binaries.",
    tags: ["dotnet", "python", "golang", "microservices"],
  },
];

export const COMPARISON_PRESETS: ComparisonPreset[] = [
  {
    id: "sql-showdown",
    label: "SQL: PostgreSQL vs MSSQL vs ClickHouse",
    ids: ["postgresql", "mssql", "clickhouse"],
    takeaway: "Use Postgres/MSSQL for transactional CRUD truth; offload massive multi-million/billion row analytical aggregations to ClickHouse.",
  },
  {
    id: "queue-showdown",
    label: "Messaging: AWS SQS vs RabbitMQ vs Kafka vs NATS",
    ids: ["sqs", "rabbitmq", "kafka", "nats"],
    takeaway: "SQS for zero-ops AWS queues, RabbitMQ for flexible self-hosted routing, Kafka for replayable event logs, NATS for microsecond cloud RPC/Edge.",
  },
  {
    id: "cache-showdown",
    label: "Caching: Redis vs Memcached",
    ids: ["redis", "memcached"],
    takeaway: "Pick Redis 95% of the time for locks, Sorted Sets, Streams, Lua & persistence; Memcached only for massive simple slab KV.",
  },
  {
    id: "search-showdown",
    label: "Search & AI: Elasticsearch vs Qdrant vs PostgreSQL",
    ids: ["elasticsearch", "qdrant", "postgresql"],
    takeaway: "Postgres pg_trgm+pgvector covers early apps; Elasticsearch dominates faceted BM25 catalog/log search; Qdrant leads quantized vector RAG.",
  },
  {
    id: "runtime-showdown",
    label: "Runtimes: .NET vs Python vs Go",
    ids: ["dotnet", "python", "golang"],
    takeaway: ".NET for high-throughput typed enterprise domains, Python for AI/ML/ETL speed, Go for ultra-lean cloud networking & CLIs.",
  },
];

export const RELIABILITY_PATTERNS: ReliabilityPattern[] = [
  {
    id: "idempotency",
    name: "Idempotency Keys",
    category: "Payments & APIs",
    situation: "Clients retry timed-out POST /charge or /orders requests — creating duplicate charges or duplicate records.",
    naiveFailure: "Checking 'does row exist' then inserting fails under concurrent race conditions, charging the card twice.",
    solutionSummary: "Require an `Idempotency-Key` UUID header stored atomically with a DB UNIQUE constraint or Redis SET NX EX + cached result.",
    steps: [
      "Client generates one UUID per logical user action (reused across automatic network retries).",
      "Server attempts atomic lock INSERT INTO idempotency_keys(key) ON CONFLICT DO NOTHING (or Redis SET NX EX).",
      "First request computes response, persists result payload alongside business write in ONE transaction, and returns 200.",
      "Concurrent/duplicate retry receives the stored response immediately without re-running side effects.",
    ],
    checklist: [
      "Hash request body & verify retry matches original payload (reject mismatched reuse with 422)",
      "Auto-expire old keys after 24–72h via TTL / partition drop",
      "Return 409 Conflict if original request is still mid-flight",
    ],
    codeExamples: [
      {
        label: ".NET + Redis Atomic Lock",
        lang: "csharp",
        snippet: `var key = $"idem:{tenantId}:{idempotencyKey}";
// Atomically claim key or fetch existing cached result
if (!await db.StringSetAsync(key, "IN_FLIGHT", TimeSpan.FromMinutes(1), When.NotExists)) {
  var existing = await db.StringGetAsync(key);
  if (existing == "IN_FLIGHT") return Results.Conflict("Request in progress");
  return Results.Content(existing!, "application/json");
}`,
      },
      {
        label: "PostgreSQL Transactional Table",
        lang: "sql",
        snippet: `INSERT INTO idempotency_records (tenant_id, key, status_code, response_json)
VALUES ($1, $2, 201, $3)
ON CONFLICT (tenant_id, key) DO NOTHING;`,
      },
    ],
  },
  {
    id: "outbox",
    name: "Transactional Outbox Pattern",
    category: "Messaging & Consistency",
    situation: "Writing to Postgres/MSSQL AND publishing to Kafka/SQS/RabbitMQ leaves partial failures if the broker blips after DB commit.",
    naiveFailure: "Publishing before commit leaks phantom events on rollback; publishing after commit loses events silently if pod crashes.",
    solutionSummary: "Insert domain entity AND an `outbox_events` row inside the SAME SQL transaction; let a relay worker (or CDC) publish & mark sent.",
    steps: [
      "Open single RDBMS transaction: UPDATE orders + INSERT INTO outbox_events (id, topic, payload, created_at).",
      "Relay background loop polls unpublished rows (SELECT ... FOR UPDATE SKIP LOCKED) or tails WAL via Debezium.",
      "Publish to SQS/Kafka/RabbitMQ with event.id as deduplication key, then mark published_at.",
    ],
    checklist: [
      "Consumers must still be idempotent because at-least-once relay can retry before marking published_at",
      "Add partial index WHERE published_at IS NULL so polling stays O(pending) forever",
      "Archive/delete rows older than 7 days",
    ],
    codeExamples: [
      {
        label: "SQL Partial Index + Relay",
        lang: "sql",
        snippet: `CREATE INDEX IX_Outbox_Unpublished ON outbox_events (created_at)
WHERE published_at IS NULL;

-- Atomic app write:
BEGIN;
INSERT INTO orders(id, total) VALUES ($1, $2);
INSERT INTO outbox_events(id, topic, payload) VALUES ($3, 'order.paid', $4);
COMMIT;`,
      },
    ],
  },
  {
    id: "cache-stampede",
    name: "Cache Stampede & Thundering Herd Guard",
    category: "Caching & High Scale",
    situation: "A super-hot Redis key expires and 5,000 concurrent requests hammer Postgres/MSSQL simultaneously, knocking the DB offline.",
    naiveFailure: "Simple GetOrSetCache lets every simultaneous miss query the origin DB concurrently.",
    solutionSummary: "Combine TTL random jitter, single-flight coalescing per key (SemaphoreSlim / HybridCache), and stale-while-revalidate soft TTL.",
    steps: [
      "Add 10–20% random jitter to every cache TTL so keys never expire in lockstep.",
      "Use single-flight / per-key async lock (HybridCache in .NET 9, singleflight in Go) so only 1 caller hits the DB on miss while others await.",
      "Optionally store a soft expiry timestamp inside the JSON value to serve slightly stale data while refreshing in the background.",
    ],
    checklist: [
      "Cache negative nulls briefly (e.g. 30s) to stop repeated lookups for missing IDs (cache penetration)",
      "Always set fallback timeout on distributed lock so crashed holders don't wedge callers",
    ],
    codeExamples: [
      {
        label: "Python Singleflight Async Coalescing",
        lang: "python",
        snippet: `_inflight: dict[str, asyncio.Future] = {}

async def get_coalesced(key: str, loader):
    if fut := _inflight.get(key):
        return await fut
    fut = asyncio.get_running_loop().create_future()
    _inflight[key] = fut
    try:
        val = await loader()
        fut.set_result(val)
        return val
    finally:
        _inflight.pop(key, None)`,
      },
    ],
  },
  {
    id: "circuit-breaker",
    name: "Timeouts, Bounded Retries w/ Jitter & Circuit Breaker",
    category: "Resilience",
    situation: "A degraded downstream payment/shipping API hangs for 30s, exhausting thread pools & cascading outages across your whole platform.",
    naiveFailure: "Retrying immediately in tight loops amplifies outage traffic 3x (retry storm) with no HTTP client timeout.",
    solutionSummary: "Always set aggressive connect+request timeouts, retry ONLY transient 429/503/network faults with exponential backoff + jitter, and trip a circuit breaker when failure rate spikes.",
    steps: [
      "Enforce explicit timeouts (e.g. 2s–5s) on EVERY outbound HTTP, Redis, and SQL call.",
      "Never blindly retry non-idempotent POST calls without an Idempotency-Key.",
      "Use Full Jitter backoff: sleep = rand(0, min(cap, base * 2^attempt)).",
      "Wrap flaky third parties in a Circuit Breaker (e.g. >50% errors in 10s -> Open 30s -> Half-Open probe).",
    ],
    checklist: [
      "Honour Retry-After headers on HTTP 429 responses",
      "Emit metrics when circuit opens so on-call sees dependency degradation immediately",
    ],
    codeExamples: [
      {
        label: "Full Jitter Backoff (Python)",
        lang: "python",
        snippet: `import asyncio, random

async def retry_with_jitter(fn, attempts=4, base=0.2, cap=5.0):
    for i in range(attempts):
        try:
            return await fn()
        except TransientError:
            if i == attempts - 1: raise
            delay = random.uniform(0, min(cap, base * (2 ** i)))
            await asyncio.sleep(delay)`,
      },
    ],
  },
  {
    id: "expand-contract",
    name: "Zero-Downtime DB Migration (Expand & Contract)",
    category: "Database & Releases",
    situation: "Deploying a column rename or NOT NULL constraint breaks old running pods during rolling Kubernetes/ECS deploys.",
    naiveFailure: "Running ALTER TABLE RENAME COLUMN directly causes immediate 500 errors until 100% of containers finish rolling over.",
    solutionSummary: "Split breaking schema changes into safe backward-compatible phases: Expand -> Dual-Write/Backfill -> Cutover -> Contract.",
    steps: [
      "Expand: Add new nullable column/table (old pods still work seamlessly).",
      "App v1.1: Dual-write both old and new columns, then backfill historical NULL rows in small batches.",
      "App v1.2: Read strictly from new column; stop writing old column.",
      "Contract: Drop unused old column in the next clean release.",
    ],
    checklist: [
      "Always set lock_timeout (e.g. 2s) before DDL so waiting ALTER never queues behind a long SELECT and stalls all writes",
      "Use CREATE INDEX CONCURRENTLY in Postgres",
    ],
    codeExamples: [
      {
        label: "Safe Postgres DDL Guard",
        lang: "sql",
        snippet: `SET lock_timeout = '2s';
SET statement_timeout = '10s';
ALTER TABLE users ADD COLUMN IF NOT EXISTS full_name TEXT NULL;
-- Index without blocking concurrent reads/writes:
CREATE INDEX CONCURRENTLY IF NOT EXISTS ix_users_fullname ON users (full_name);`,
      },
    ],
  },
  {
    id: "health-probes",
    name: "Kubernetes Liveness vs Readiness Probes + Graceful Drain",
    category: "Containers & DevOps",
    situation: "Pods get killed mid-request during deploys or crash-loop when Redis/Postgres temporarily blips.",
    naiveFailure: "Checking DB health inside /health/live causes Kubernetes to restart every app pod at the exact worst time during a DB failover!",
    solutionSummary: "Keep `/health/live` purely internal (process loop responsive) and put dependency checks (DB/Redis) ONLY in `/health/ready`, paired with SIGTERM drain.",
    steps: [
      "Expose /health/live returning 200 if process event loop isn't deadlocked (NO external DB calls!).",
      "Expose /health/ready checking DB/Redis ping with short timeout (removes pod from Load Balancer without killing it).",
      "On SIGTERM: mark /health/ready failing -> wait 5s for LB deregistration -> finish in-flight HTTP/queue work -> exit cleanly.",
    ],
    checklist: [
      "Configure preStop sleep (5s) in K8s so kube-proxy removes endpoint before socket closes",
      "Propagate CancellationToken to cleanly finish active consumer messages before exit",
    ],
    codeExamples: [
      {
        label: "ASP.NET Core Liveness vs Readiness",
        lang: "csharp",
        snippet: `builder.Services.AddHealthChecks()
  .AddNpgSql(cfg.GetConnectionString("Db")!, tags: ["ready"])
  .AddRedis(cfg["Redis"]!, tags: ["ready"]);

app.MapHealthChecks("/health/live", new() { Predicate = _ => false });
app.MapHealthChecks("/health/ready", new() { Predicate = r => r.Tags.Contains("ready") });`,
      },
    ],
  },
];
