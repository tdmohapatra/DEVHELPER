import type { Question } from "./types";

export const CACHING_QUESTIONS: Question[] = [
  {
    id: "cache-inmemory",
    topic: "caching",
    subtopic: "Cache Types",
    level: "basic",
    mustKnow: true,
    question: "When should you use In-Memory Cache (`IMemoryCache`) vs Distributed Cache?",
    answer:
      "**In-Memory Cache** (`IMemoryCache` in .NET) stores objects directly in the app process RAM—nanosecond access with zero serialization cost, ideal for single-instance data or immutable reference lookup tables. However, each server node has its own isolated cache, so multi-instance apps risk stale divergence and higher RAM usage compared to a **Distributed Cache** (Redis).",
    language: "csharp",
    code: `public async Task<CurrencyRates> GetRatesAsync(IMemoryCache cache) =>
    (await cache.GetOrCreateAsync("fx:rates", async entry => {
        entry.AbsoluteExpirationRelativeToNow = TimeSpan.FromMinutes(10);
        entry.Size = 1; // required if SizeLimit is configured
        return await FetchRatesFromProviderAsync();
    }))!;`,
    useCases: ["Country/currency lookup tables, compiled config, local L1 cache"],
    commonMistakes: ["Mutating cached reference objects in-place (corrupts shared cache for concurrent requests)", "Forgetting `SizeLimit` allowing unbounded RAM growth"],
    prosCons: {
      pros: ["Sub-microsecond reads", "No network or serialization overhead"],
      cons: ["Not shared across containers/pods", "Lost on app restart"],
    },
    bestPractices: ["Always set `SizeLimit` + expiration and treat cached objects as immutable."],
    exercises: ["Configure `AddMemoryCache(o => o.SizeLimit = 1024)` and cache a read-only config object."],
    revisionNotes: ["IMemoryCache = fastest, per-node. Distributed Cache = shared across nodes, network hop."],
    tags: ["in-memory", "imemorycache", "dotnet", "caching"],
  },
  {
    id: "cache-distributed-redis",
    topic: "caching",
    subtopic: "Redis & Distributed",
    level: "intermediate",
    mustKnow: true,
    question: "How does Distributed Caching with Redis work in .NET (`IDistributedCache` / `StackExchange.Redis`)?",
    answer:
      "**Redis** runs as an external in-memory data store shared across all application instances. In .NET, `IDistributedCache` provides basic byte/string `Get`/`Set` with expiration, while `IConnectionMultiplexer` (`StackExchange.Redis`) unlocks Redis Hashes, Sorted Sets, Lua scripts, Pub/Sub, and atomic increments.",
    language: "csharp",
    code: `// Register StackExchange.Redis distributed cache
builder.Services.AddStackExchangeRedisCache(o => {
    o.Configuration = builder.Configuration.GetConnectionString("Redis");
    o.InstanceName = "devhelper:";
});`,
    useCases: ["Multi-pod web APIs, rate limit counters, shared user sessions, leaderboards"],
    commonMistakes: ["Creating a new `ConnectionMultiplexer` per request instead of registering a single Singleton"],
    prosCons: {
      pros: ["Consistent state across horizontal replicas", "Rich atomic data structures"],
      cons: ["Network latency + JSON/MessagePack serialization cost"],
    },
    bestPractices: ["Use a single `ConnectionMultiplexer` Singleton and prefix keys with service/version (`v1:user:42`)."],
    exercises: ["Use DevHelper Redis tool to inspect keys, TTLs, and `INFO` memory stats."],
    revisionNotes: ["`IDistributedCache` = simple key-value abstraction; `StackExchange.Redis` = full Redis power."],
    tags: ["redis", "distributed-cache", "stackexchange-redis", "dotnet"],
  },
  {
    id: "cache-hybrid",
    topic: "caching",
    subtopic: "Cache Types",
    level: "intermediate",
    question: "What is Two-Level / HybridCache in modern .NET (L1 In-Memory + L2 Redis)?",
    answer:
      "**HybridCache** (introduced in .NET 9/10 `Microsoft.Extensions.Caching.Hybrid`) combines ultra-fast **L1 in-memory caching** with shared **L2 distributed caching (Redis)** behind a single `GetOrCreateAsync` API—plus built-in **stampede protection** so concurrent misses on the same key execute the factory only once.",
    language: "csharp",
    code: `builder.Services.AddHybridCache(o => {
    o.DefaultEntryOptions = new HybridCacheEntryOptions {
        Expiration = TimeSpan.FromMinutes(10),
        LocalCacheExpiration = TimeSpan.FromMinutes(2)
    };
});

var product = await hybridCache.GetOrCreateAsync($"product:{id}",
    async ct => await repo.GetProductAsync(id, ct),
    tags: ["products"],
    cancellationToken: ct);`,
    useCases: ["High-throughput APIs needing sub-ms reads with Redis sharing and stampede safety"],
    commonMistakes: ["Setting L1 TTL longer than L2 TTL or forgetting invalidation across nodes"],
    prosCons: {
      pros: ["L1 speed + L2 scale + built-in stampede protection + tag invalidation"],
      cons: ["L1 on other nodes can stay warm up to `LocalCacheExpiration` unless invalidated via Pub/Sub"],
    },
    bestPractices: ["Keep `LocalCacheExpiration` short (30s–2m) or wire Redis Pub/Sub backplane invalidation."],
    exercises: ["Compare `HybridCache.RemoveByTagAsync(\"products\")` vs manual key tracking."],
    revisionNotes: ["HybridCache = L1 (RAM) + L2 (Redis) + Stampede protection + Tag invalidation."],
    tags: ["hybrid-cache", "l1-l2", "dotnet10", "caching"],
  },
  {
    id: "cache-aside",
    topic: "caching",
    subtopic: "Caching Patterns",
    level: "basic",
    mustKnow: true,
    question: "Explain the Cache-Aside (Lazy Loading) pattern and its pros/cons.",
    answer:
      "In **Cache-Aside**, the application checks the cache first. On a **cache hit**, it returns cached data immediately. On a **cache miss**, it queries the database, writes the result to the cache with a TTL, and returns it. On writes, the app updates the DB and **deletes** (invalidates) the cache key.",
    diagram: `flowchart LR
  App["Application"] -->|1. Get key| Cache["Redis Cache"]
  Cache -->|2. Miss| DB["Primary DB"]
  App -->|3. Set key + TTL| Cache`,
    language: "csharp",
    code: `var cached = await cache.GetStringAsync(key, ct);
if (cached is not null) return JsonSerializer.Deserialize<OrderDto>(cached);
var dto = await db.Orders.Where(o => o.Id == id).Select(...).FirstOrDefaultAsync(ct);
if (dto is not null)
    await cache.SetStringAsync(key, JsonSerializer.Serialize(dto), opts, ct);
return dto;`,
    useCases: ["Read-heavy catalogs, user profiles, product details"],
    commonMistakes: ["Updating cache instead of deleting on writes (race condition leaves stale value in cache)"],
    prosCons: {
      pros: ["Only requested data is cached", "Resilient if cache goes down (falls back to DB)"],
      cons: ["First request after miss pays full DB latency", "Possible brief staleness until invalidation/TTL"],
    },
    bestPractices: ["Delete the cache key after committing the DB transaction, and always set an expiration TTL."],
    exercises: ["Trace what happens if two concurrent writes update DB and cache in opposite order."],
    revisionNotes: ["Cache-Aside: Read → Cache? → DB → Populate Cache. Write → Update DB → Delete Cache."],
    tags: ["cache-aside", "patterns", "redis"],
  },
  {
    id: "cache-write-through",
    topic: "caching",
    subtopic: "Caching Patterns",
    level: "intermediate",
    question: "How do Write-Through and Write-Behind (Write-Back) caching patterns differ?",
    answer:
      "In **Write-Through**, the application writes to the cache, and the cache synchronously writes to the database before returning—keeping cache and DB strongly consistent at the cost of write latency. In **Write-Behind (Write-Back)**, the cache acknowledges immediately and flushes batched writes asynchronously to the DB—giving blazing write speed at the risk of data loss if the cache crashes before flushing.",
    language: "csharp",
    code: `// Write-Through helper: update DB and refresh cache synchronously
public async Task SaveProductAsync(Product p, CancellationToken ct) {
    await db.SaveAsync(p, ct);
    await redis.StringSetAsync($"prod:{p.Id}", JsonSerializer.Serialize(p), TimeSpan.FromHours(1));
}`,
    useCases: ["Write-Through: financial/config caches needing immediate read-after-write consistency. Write-Behind: high-volume telemetry/like counters."],
    commonMistakes: ["Using Write-Behind for financial balances where losing un-flushed cache writes is unacceptable"],
    prosCons: {
      pros: ["Write-Through: cache never stale; Write-Behind: ultra-fast writes & DB batching"],
      cons: ["Write-Through: slower writes + caches cold data; Write-Behind: durability risk"],
    },
    bestPractices: ["Use Write-Behind only for metrics/counters or backed by persistent append logs (Kafka/Redis Streams)."],
    exercises: ["Pick Cache-Aside, Write-Through, or Write-Behind for: (a) page view counter, (b) user permissions, (c) product catalog."],
    revisionNotes: ["Write-Through = sync DB write; Write-Behind = async batched DB write."],
    tags: ["write-through", "write-behind", "caching-patterns"],
  },
  {
    id: "cache-invalidation",
    topic: "caching",
    subtopic: "Invalidation & Expiration",
    level: "intermediate",
    mustKnow: true,
    question: "What strategies exist for Cache Invalidation and Expiration (TTL)?",
    answer:
      "Invalidation strategies: **Absolute Expiration** (expires after fixed duration), **Sliding Expiration** (resets timer on each hit—use with a max absolute cap to avoid stale immortal keys), **Event-Driven Invalidation** (delete/publish on domain change), and **Versioned Keys** (`user:v3:42` so old keys age out naturally).",
    language: "csharp",
    code: `var options = new DistributedCacheEntryOptions {
    SlidingExpiration = TimeSpan.FromMinutes(5),
    AbsoluteExpirationRelativeToNow = TimeSpan.FromHours(1) // prevents infinite staleness!
};`,
    useCases: ["Preventing stale reads after admin updates while maintaining high hit rates"],
    commonMistakes: ["Using Sliding Expiration without an Absolute cap on frequently accessed data (never refreshes!)"],
    prosCons: {
      pros: ["TTL bounds staleness; key versioning eliminates race conditions on schema changes"],
      cons: ["Event-driven invalidation adds messaging complexity"],
    },
    bestPractices: ["Combine short TTLs with explicit invalidation on critical writes, and add jitter to TTLs."],
    exercises: ["Add ±15% random jitter to a 10-minute cache TTL to avoid synchronized expiration spikes."],
    revisionNotes: ["Always pair SlidingExpiration with AbsoluteExpirationRelativeToNow."],
    tags: ["invalidation", "ttl", "expiration", "caching"],
  },
  {
    id: "cache-pubsub",
    topic: "caching",
    subtopic: "Redis & Distributed",
    level: "intermediate",
    question: "How is Redis Pub/Sub used for L1 cache invalidation across multiple app instances?",
    answer:
      "When Pod A updates an entity, Pod A updates Redis (L2) and publishes an invalidation message (`cache:invalidate`, key) on **Redis Pub/Sub**. All pods subscribed to that channel immediately evict the key from their local **L1 `IMemoryCache`**. Note that Redis Pub/Sub is fire-and-forget—messages are not persisted if a subscriber is disconnected.",
    language: "csharp",
    code: `// Subscriber on startup:
var sub = mux.GetSubscriber();
await sub.SubscribeAsync(RedisChannel.Literal("cache:invalidate"), (_, key) => {
    memoryCache.Remove(key.ToString());
});

// Publisher after DB commit:
await sub.PublishAsync(RedisChannel.Literal("cache:invalidate"), $"tenant:{id}");`,
    useCases: ["Invalidating local in-memory caches across a Kubernetes deployment"],
    commonMistakes: ["Using Redis Pub/Sub for durable business events (use Redis Streams, RabbitMQ, or Kafka instead)"],
    prosCons: {
      pros: ["Sub-millisecond fan-out to all nodes", "Keeps L1 caches synchronized"],
      cons: ["At-most-once delivery; combine with short L1 TTLs as safety net"],
    },
    bestPractices: ["Keep L1 TTLs short (1–5 min) so even a missed Pub/Sub message self-heals."],
    exercises: ["Test `PUBLISH` and `SUBSCRIBE` in DevHelper's Redis tool."],
    revisionNotes: ["Redis Pub/Sub = ephemeral broadcast; ideal for L1 cache invalidation, not durable queues."],
    tags: ["redis-pubsub", "l1-invalidation", "distributed"],
  },
  {
    id: "cache-distributed-lock",
    topic: "caching",
    subtopic: "Concurrency & Locking",
    level: "advanced",
    mustKnow: true,
    question: "How do you implement a safe Distributed Lock in Redis, and what are its pitfalls?",
    answer:
      "A basic Redis lock uses `SET lock_key unique_owner_token NX PX 30000` (set only if not exists, with a TTL). Release **must** use an atomic **Lua script** checking that the caller still owns the token before `DEL`—otherwise a slow node whose TTL expired could delete another node's lock! For critical invariants, pair locks with fencing tokens in the DB.",
    language: "csharp",
    code: `string token = Guid.NewGuid().ToString("N");
bool acquired = await db.StringSetAsync("lock:billing-run", token, TimeSpan.FromSeconds(30), When.NotExists);
if (!acquired) return;
try {
    await RunJobAsync();
} finally {
    // Atomic check-and-delete Lua script
    const string lua = "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end";
    await db.ScriptEvaluateAsync(lua, ["lock:billing-run"], [token]);
}`,
    useCases: ["Preventing duplicate cron job runs across replicas", "Serializing single-user balance updates"],
    commonMistakes: ["Using `DEL` directly on unlock without verifying the owner token", "No TTL (deadlock on crash)"],
    prosCons: {
      pros: ["Simple coordination across stateless pods"],
      cons: ["GC pauses/clock skew can break Redis locks unless fencing tokens are used on storage"],
    },
    bestPractices: ["Always set a TTL, use a unique owner token + Lua release, and use optimistic concurrency (`RowVersion`) in SQL for correctness."],
    exercises: ["Explain why `SETNX` followed by `EXPIRE` as two separate commands is unsafe."],
    revisionNotes: ["`SET key val NX PX ttl` + unique token + Lua atomic release."],
    tags: ["distributed-lock", "redis", "lua", "concurrency"],
  },
  {
    id: "cache-stampede",
    topic: "caching",
    subtopic: "Failure Modes",
    level: "advanced",
    mustKnow: true,
    question: "What are Cache Stampede, Cache Penetration, and Cache Avalanche, and how do you prevent them?",
    answer:
      "- **Cache Stampede (Thundering Herd)**: a hot key expires and 1,000 requests hit the DB simultaneously → prevent with single-flight coalescing (`HybridCache`, `SemaphoreSlim` per key) or background refresh.\n- **Cache Penetration**: queries for non-existent IDs bypass cache every time → cache `null`/empty sentinel with short TTL or check a Bloom Filter.\n- **Cache Avalanche**: many keys expire together → add random **TTL jitter**.",
    language: "csharp",
    code: `// Single-flight coalescing with keyed SemaphoreSlim
private static readonly ConcurrentDictionary<string, SemaphoreSlim> _locks = new();
var sem = _locks.GetOrAdd(key, _ => new SemaphoreSlim(1, 1));
await sem.WaitAsync(ct);
try {
    return await cache.GetAsync(key) ?? await LoadAndCacheAsync(key);
} finally { sem.Release(); }`,
    useCases: ["High-traffic homepages, flash sales, public lookup endpoints"],
    commonMistakes: ["Setting identical `00:00` midnight expiration on 100,000 keys (triggers Cache Avalanche)"],
    prosCons: {
      pros: ["Protects primary DB from sudden traffic spikes"],
      cons: ["Caching null sentinels needs invalidation when that ID is later created"],
    },
    bestPractices: ["Use `HybridCache` for automatic single-flight coalescing + add ±15% TTL jitter."],
    exercises: ["Write a helper computing `TimeSpan.FromMinutes(10) + TimeSpan.FromSeconds(Random.Shared.Next(0, 90))`."],
    revisionNotes: ["Stampede → single-flight/locking; Penetration → null-cache/Bloom; Avalanche → TTL jitter."],
    tags: ["stampede", "penetration", "avalanche", "resilience"],
  },
  {
    id: "cache-eviction",
    topic: "caching",
    subtopic: "Redis Internals",
    level: "intermediate",
    question: "How do Redis eviction policies (`allkeys-lru`, `volatile-lru`, `allkeys-lfu`, `noeviction`) work?",
    answer:
      "When Redis hits `maxmemory`, its eviction policy decides what happens: `noeviction` returns errors on writes (safe when Redis holds primary/session/queue state); `allkeys-lru` evicts least-recently-used keys (great for pure caches); `allkeys-lfu` evicts least-frequently-used keys (great when hot/cold skew is strong); `volatile-*` only evicts keys with a TTL.",
    language: "bash",
    code: `CONFIG GET maxmemory-policy
CONFIG SET maxmemory-policy allkeys-lfu`,
    useCases: ["Sizing Redis clusters and avoiding OOM write failures"],
    commonMistakes: ["Mixing durable queues/sessions and ephemeral cache in the same Redis instance using `allkeys-lru`"],
    prosCons: {
      pros: ["Predictable memory ceiling"],
      cons: ["Wrong policy silently drops session/lock keys under pressure"],
    },
    bestPractices: ["Separate cache Redis (`allkeys-lfu`/`lru`) from lock/session/stream Redis (`noeviction`)."],
    exercises: ["Check `evicted_keys` and `keyspace_hits` in Redis `INFO stats`."],
    revisionNotes: ["Pure cache → `allkeys-lfu`/`allkeys-lru`; Locks/Sessions/Streams → `noeviction`."],
    tags: ["redis", "eviction", "lru", "lfu"],
  },
  {
    id: "cache-output-response",
    topic: "caching",
    subtopic: "ASP.NET Core Caching",
    level: "intermediate",
    question: "What is the difference between Response Caching and Output Caching in ASP.NET Core?",
    answer:
      "**Response Caching** relies on HTTP `Cache-Control` headers—clients or proxies can bypass it with `Cache-Control: no-cache` and it doesn't protect against stampedes. **Output Caching** (`app.UseOutputCache()`) is server-controlled, caches responses in memory or Redis, supports tag-based eviction (`EvictByTagAsync`), and prevents stampedes via request locking.",
    language: "csharp",
    code: `builder.Services.AddOutputCache(o => {
    o.AddPolicy("Catalog", p => p.Expire(TimeSpan.FromMinutes(5)).Tag("catalog"));
});
app.UseOutputCache();
app.MapGet("/api/catalog", GetCatalog).CacheOutput("Catalog");`,
    useCases: ["Public GET endpoints, search facets, product catalogs"],
    commonMistakes: ["Caching personalized/authenticated responses without `SetVaryByHeader` or user-scoped policies"],
    prosCons: {
      pros: ["Server-enforced, stampede-safe, zero handler execution on hit"],
      cons: ["Not suitable for user-specific un-varied endpoints"],
    },
    bestPractices: ["Prefer Output Caching over Response Caching for server-side endpoint protection."],
    exercises: ["Add `.CacheOutput(p => p.Expire(TimeSpan.FromSeconds(30)).SetVaryByQuery(\"page\"))` to a paginated endpoint."],
    revisionNotes: ["Response Caching = HTTP header driven; Output Caching = server-controlled + tag eviction."],
    tags: ["output-cache", "response-cache", "aspnet-core"],
  },
  {
    id: "cache-serialization",
    topic: "caching",
    subtopic: "Performance",
    level: "intermediate",
    question: "How do serialization format and payload size impact distributed cache performance?",
    answer:
      "Every Redis read/write pays CPU serialization + network transfer. Storing huge uncompressed JSON blobs (>100 KB) saturates Redis single-threaded I/O and causes latency spikes across unrelated keys. Use compact DTO projections, **System.Text.Json source generation** or **MessagePack**, and compress large values selectively.",
    language: "csharp",
    code: `[JsonSerializable(typeof(ProductCacheDto))]
internal partial class CacheJsonContext : JsonSerializerContext { }

// Fast zero-reflection serialization:
var bytes = JsonSerializer.SerializeToUtf8Bytes(dto, CacheJsonContext.Default.ProductCacheDto);`,
    useCases: ["High-RPS microservices where CPU/bandwidth on Redis serialization dominates"],
    commonMistakes: ["Caching full EF Core entity graphs with nested navigation collections"],
    prosCons: {
      pros: ["Smaller Redis memory footprint and faster P99 latency"],
      cons: ["Binary formats like MessagePack are harder to inspect manually in Redis CLI"],
    },
    bestPractices: ["Keep cached payloads small (<50 KB), project only needed fields, and avoid circular references."],
    exercises: ["Benchmark `JsonSerializer.SerializeToUtf8Bytes` with and without `JsonSerializerContext`."],
    revisionNotes: ["Keep cache values small and flat; use System.Text.Json source-gen or MessagePack."],
    tags: ["serialization", "redis", "performance", "json"],
  },
  {
    id: "cache-http-etag",
    topic: "caching",
    subtopic: "HTTP Caching",
    level: "intermediate",
    question: "How do `ETag`, `If-None-Match`, and `304 Not Modified` save bandwidth?",
    answer:
      "The server returns an `ETag` (hash or version) with a resource. On subsequent requests, the client sends `If-None-Match: \"v42\"`. If unchanged, the server responds with `304 Not Modified` and an empty body—saving payload bandwidth and JSON parsing on mobile/browser clients.",
    language: "csharp",
    code: `var etag = $"\\\"v{item.RowVersion}\\\"";
if (Request.Headers.IfNoneMatch == etag) return Results.StatusCode(StatusCodes.Status304NotModified);
Response.Headers.ETag = etag;
return Results.Ok(item);`,
    useCases: ["Large read endpoints, mobile sync, static/semi-static JSON configs"],
    commonMistakes: ["Forgetting to include `ETag` or `Vary` headers consistently"],
    prosCons: {
      pros: ["Cuts network egress dramatically for unchanged payloads"],
      cons: ["Still hits the server for validation unless paired with `max-age`"],
    },
    bestPractices: ["Use strong ETags backed by row version/hash and pair with `Cache-Control: private, must-revalidate`."],
    exercises: ["Add `If-None-Match` conditional GET handling to an endpoint."],
    revisionNotes: ["ETag + If-None-Match → 304 Not Modified (no body sent)."],
    tags: ["etag", "http-caching", "304", "rest"],
  },
  {
    id: "cache-redis-data-structures",
    topic: "caching",
    subtopic: "Redis & Distributed",
    level: "intermediate",
    question: "When should you use Redis Hashes, Sorted Sets, or HyperLogLog instead of plain Strings?",
    answer:
      "- **Hashes (`HSET/HGET`)**: store objects with field-level updates without re-serializing the whole blob.\n- **Sorted Sets (`ZADD/ZRANGE`)**: real-time leaderboards, sliding-window rate limiters (score = timestamp), priority queues.\n- **HyperLogLog (`PFADD/PFCOUNT`)**: count millions of unique visitors/IPs in ~12 KB memory with <1% error.",
    language: "bash",
    code: `ZADD leaderboard 1500 "alice" 2100 "bob"
ZREVRANGE leaderboard 0 9 WITHSCORES
HSET user:42 name "Alice" plan "pro"`,
    useCases: ["Sliding window rate limiting, gaming leaderboards, unique visitor counting"],
    commonMistakes: ["Using `KEYS *` in production (blocks Redis!) instead of `SCAN`"],
    prosCons: {
      pros: ["O(log N) range queries and O(1) field updates natively inside Redis"],
      cons: ["Hash fields don't have individual TTLs in older Redis versions (Redis 7.4+ added HEXPIRE)"],
    },
    bestPractices: ["Never run `KEYS *` in production; always use `SCAN` with `COUNT`."],
    exercises: ["Run `SCAN 0 COUNT 50` in DevHelper's Redis tool."],
    revisionNotes: ["Hashes = partial updates; Sorted Sets = leaderboards & sliding rate limits; Never `KEYS *`."],
    tags: ["redis", "sorted-sets", "hashes", "hyperloglog"],
  },
  {
    id: "cache-consistency-cdc",
    topic: "caching",
    subtopic: "Invalidation & Expiration",
    level: "advanced",
    question: "How does Change Data Capture (CDC / Debezium) keep caches in sync reliably?",
    answer:
      "When multiple writers or legacy stored procedures update a database directly, app-level invalidation misses changes. **CDC (e.g., Debezium reading Postgres WAL / SQL Server CDC)** streams committed row changes to Kafka/Redis, and a lightweight consumer updates or deletes corresponding cache keys reliably.",
    language: "csharp",
    code: `// Consumer handling CDC event from Debezium topic "db.public.products"
public Task HandleChangeAsync(CdcEvent evt, CancellationToken ct) =>
    evt.Op == "d"
        ? redis.KeyDeleteAsync($"prod:{evt.BeforeId}")
        : redis.StringSetAsync($"prod:{evt.After.Id}", JsonSerializer.Serialize(evt.After));`,
    useCases: ["Legacy databases modified by multiple apps/jobs", "Search index + Redis cache sync"],
    commonMistakes: ["Assuming CDC events arrive with zero lag (there is always sub-second eventual consistency)"],
    prosCons: {
      pros: ["Zero missed invalidations even when external SQL scripts mutate tables"],
      cons: ["Adds CDC + Kafka/stream infrastructure complexity"],
    },
    bestPractices: ["Use CDC when you cannot route all DB mutations through a single owning service."],
    exercises: ["Compare App-level invalidation vs Outbox vs CDC for cache freshness guarantees."],
    revisionNotes: ["CDC reads DB transaction logs directly so no writer can bypass cache invalidation."],
    tags: ["cdc", "debezium", "cache-sync", "architecture"],
  },
];
