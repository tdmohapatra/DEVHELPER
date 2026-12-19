import type { CodeExample } from "./devchoiceData";

export interface ProductionTopic {
  id: string;
  name: string;
  badge: string;
  summary: string;
  whyMatters: string[];
  productionRules: string[];
  antiPatterns: string[];
  codeExample: CodeExample;
}

export interface GoLiveCheckItem {
  id: string;
  group: "Security & Edge" | "Database & Integrity" | "Resilience & Traffic" | "Observability & Deploys";
  title: string;
  detail: string;
}

export interface IncidentRunbook {
  id: string;
  symptom: string;
  severity: "SEV-1" | "SEV-2";
  likelyCauses: string[];
  first60Seconds: string[];
  permanentFix: string[];
  diagnosticSnippet: CodeExample;
}

export const PRODUCTION_TOPICS: ProductionTopic[] = [
  {
    id: "prod-observability",
    name: "Observability: Logs, RED Metrics & Distributed Tracing",
    badge: "OpenTelemetry · Prometheus · Grafana",
    summary: "You cannot fix what you cannot see at 3 AM. Correlate structured JSON logs, golden-signal metrics, and OpenTelemetry traces via trace_id.",
    whyMatters: [
      "Without a shared `trace_id` propagated across API gateway -> service -> SQL -> Queue worker, debugging cross-service 500s takes hours of guesswork.",
      "RED metrics (Rate, Errors, Duration percentiles p50/p95/p99) catch slow degradations minutes before customers open tickets.",
    ],
    productionRules: [
      "Emit single-line JSON logs to stdout/stderr containing timestamp, level, service, trace_id, route, and status_code.",
      "Track p95 and p99 latency histograms — averages hide 1-in-20 broken checkouts.",
      "NEVER put high-cardinality IDs (`user_id`, `email`, `request_id`) into Prometheus metric labels (causes TSDB RAM explosion) — keep IDs in structured logs & traces.",
    ],
    antiPatterns: [
      "Logging raw Authorization headers, cookies, passwords, credit cards, or patient PHI.",
      "Writing local log files inside ephemeral Kubernetes containers without stdout shipping or log rotation.",
    ],
    codeExample: {
      label: "NGINX Structured JSON Access Log w/ Upstream Latency",
      lang: "nginx",
      snippet: `log_format json_combined escape=json
  '{"ts":"$time_iso8601","req_id":"$request_id","method":"$request_method",'
  '"uri":"$uri","status":$status,"bytes":$body_bytes_sent,'
  '"req_time":$request_time,"upstream_time":"$upstream_response_time"}';
access_log /var/log/nginx/access.log json_combined;`,
    },
  },
  {
    id: "prod-pooling-timeouts",
    name: "Connection Pooling & End-to-End Timeout Budgets",
    badge: "PgBouncer · HttpClient · Deadlines",
    summary: "Most production cascading outages are not CPU crashes — they are exhausted socket/DB connection pools stalled on missing timeouts.",
    whyMatters: [
      "A single downstream API hanging for 60s freezes worker threads/sockets until upstream Load Balancers report 502/504 across unrelated endpoints.",
      "Every PostgreSQL backend process consumes ~5–10 MB RAM; opening 500 idle microservice connections melts the primary DB.",
    ],
    productionRules: [
      "Set a clear timeout hierarchy: External API call (2s–5s) < Internal Service (8s) < Edge Proxy (15s–30s).",
      "Put PgBouncer (transaction pooling) in front of Postgres once multiple containers share one DB primary.",
      "Propagate `CancellationToken` / Go `ctx` / `AbortSignal` everywhere so disconnected browsers cancel expensive SQL scans immediately.",
    ],
    antiPatterns: [
      "Leaving `HttpClient` or SQL driver defaults at 100s or infinite timeout.",
      "Creating a `new HttpClient()` / `new SqlConnection` pool per request (port exhaustion `TIME_WAIT` socket starvation).",
    ],
    codeExample: {
      label: "PostgreSQL Production Statement & Lock Timeout",
      lang: "sql",
      snippet: `-- Protect production OLTP from runaway dashboards & DDL lock queues
ALTER ROLE app_api SET statement_timeout = '8s';
ALTER ROLE app_api SET idle_in_transaction_session_timeout = '15s';
ALTER ROLE migrator SET lock_timeout = '2s';`,
    },
  },
  {
    id: "prod-edge-nginx",
    name: "Reverse Proxy, TLS & Zero-Exposure Edge",
    badge: "NGINX · Envoy · Cloudflare · WAF",
    summary: "Never bind application frameworks directly to public ports 80/443 — terminate TLS, buffer slow clients, and enforce request caps at the edge.",
    whyMatters: [
      "Edge proxies absorb slow-loris uploads/downloads using fast C/Rust buffers while freeing expensive .NET/Python worker threads immediately.",
      "Centralized `client_max_body_size`, security headers (HSTS, CSP, X-Content-Type-Options), and IP/rate limits protect every backend uniformly.",
    ],
    productionRules: [
      "Enable HTTP/1.1 `keepalive` pools from NGINX/Envoy to backend upstreams so TLS/TCP handshakes aren't repeated per call.",
      "Disable server tokens (`server_tokens off;`), enforce TLS 1.2/1.3 only, and strip internal debug headers (`X-Debug-*`) from public traffic.",
      "Set strict request body limits (`client_max_body_size 10m;`) except explicit presigned direct-to-S3/Blob upload endpoints.",
    ],
    antiPatterns: [
      "Buffering large 500 MB file uploads/downloads through your backend API process instead of presigned object storage URLs.",
    ],
    codeExample: {
      label: "Production NGINX Reverse Proxy Hardenings",
      lang: "nginx",
      snippet: `upstream api_backend {
  server 127.0.0.1:5000;
  keepalive 64;
}
server {
  listen 443 ssl http2;
  server_tokens off;
  client_max_body_size 10m;
  add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
  add_header X-Content-Type-Options "nosniff" always;

  location / {
    proxy_pass http://api_backend;
    proxy_http_version 1.1;
    proxy_set_header Connection "";
    proxy_connect_timeout 3s;
    proxy_read_timeout 30s;
  }
}`,
    },
  },
  {
    id: "prod-secrets-iam",
    name: "Secrets Management, Identity & Key Rotation",
    badge: "KMS · Key Vault · Workload Identity",
    summary: "Zero hardcoded credentials in Git, Docker images, or plain appsettings files — inject runtime secrets securely with instant rotation.",
    whyMatters: [
      "Leaked `.env` files in container layers or Git history remain the #1 cloud compromise vector.",
      "Workload Identity / IAM Roles eliminate static AWS/Azure keys completely for pod-to-DB/storage auth.",
    ],
    productionRules: [
      "Inject secrets via Cloud Secrets Manager / Vault / DPAPI encrypted stores at startup, never baked into `Dockerfile` `ENV`.",
      "Store previous + current signing secrets simultaneously during rotation windows (e.g., JWT JWKS kid or dual webhook verification).",
      "Scope DB users using least privilege: `app_rw` cannot `DROP TABLE` or read admin schemas.",
    ],
    antiPatterns: [
      "Sharing one superuser `sa` / `postgres` root password across every app microservice and developer laptop.",
    ],
    codeExample: {
      label: "Dual-Key Zero-Downtime Secret Rotation Verify (Python)",
      lang: "python",
      snippet: `import hmac, hashlib

def verify_webhook_sig(payload: bytes, header_sig: str, active_secrets: list[str]) -> bool:
    # Accepts both current & previous secret during zero-downtime rotation window
    return any(
        hmac.compare_digest(
            hmac.new(sec.encode(), payload, hashlib.sha256).hexdigest(),
            header_sig,
        )
        for sec in active_secrets
    )`,
    },
  },
  {
    id: "prod-backups-dr",
    name: "Backups, PITR & Disaster Recovery Drills",
    badge: "RPO · RTO · Restore Verification",
    summary: "A backup nobody has practiced restoring is just a false sense of security. Measure explicit RPO (max data loss) & RTO (max downtime).",
    whyMatters: [
      "Human mistakes (`DELETE` without `WHERE`, bad migration script) happen faster than disk failures — logical snapshots once a night lose up to 24 hours of orders.",
      "Continuous WAL / transaction log archiving gives Point-In-Time Recovery (PITR) to the exact second before the mistake.",
    ],
    productionRules: [
      "Enable Continuous WAL / PITR archiving plus encrypted cross-region immutable snapshots (protected from accidental/ransomware deletion).",
      "Automate quarterly staging restore drills and time how long a full restore + re-index takes (`RTO`).",
    ],
    antiPatterns: [
      "Storing backups on the exact same server/disk volume as the live database.",
    ],
    codeExample: {
      label: "Verify Backup Integrity Checklist (Bash)",
      lang: "bash",
      snippet: `# Automated staging restore smoke verification
pg_restore --no-owner --dbname="$STAGING_DR_URL" latest.dump
psql "$STAGING_DR_URL" -c "SELECT count(*) AS orders, max(created_at) AS newest FROM orders;"`,
    },
  },
  {
    id: "prod-deploy-rollout",
    name: "Deployment Safety: Rolling, Blue/Green & Canary",
    badge: "Zero-Downtime · Instant Rollback",
    summary: "Ship small incremental changes behind Readiness probes, backward-compatible schemas, and <60s immutable image rollbacks.",
    whyMatters: [
      "Rolling back by re-running a 15-minute CI pipeline during an outage leaves customers down unnecessarily — promote the previous container digest in seconds instead.",
    ],
    productionRules: [
      "Always build immutable tagged container images (`sha-<git_commit>`), never `:latest` in production manifests.",
      "Separate DB Expand migrations (safe backward-compatible step) from code rollout so old & new pods coexist cleanly.",
      "Monitor error rate (`5xx`) and p95 latency for 10 minutes post-deploy with automatic or 1-click revert.",
    ],
    antiPatterns: [
      "Manual RDP/SSH file edits on live production servers ('snowflake servers').",
    ],
    codeExample: {
      label: "Kubernetes Safe RollingUpdate Spec",
      lang: "yaml",
      snippet: `strategy:
  type: RollingUpdate
  rollingUpdate:
    maxUnavailable: 0
    maxSurge: 1
readinessProbe:
  httpGet: { path: /health/ready, port: 8080 }
  periodSeconds: 5
  failureThreshold: 2`,
    },
  },
];

export const GO_LIVE_CHECKLIST: GoLiveCheckItem[] = [
  { id: "sec-tls", group: "Security & Edge", title: "HTTPS / HSTS & Secure Headers enforced at edge", detail: "Strict-Transport-Security, X-Content-Type-Options, strict CORS origin allowlist." },
  { id: "sec-secrets", group: "Security & Edge", title: "Zero hardcoded secrets; scoped DB/IAM credentials", detail: "Injected via Vault/KMS/Workload Identity; no root/superuser DB credentials in app." },
  { id: "sec-ratelimit", group: "Security & Edge", title: "Edge & per-tenant rate limiting enabled", detail: "Protects auth endpoints (login/OTP) and noisy multi-tenant API routes (429 + Retry-After)." },
  { id: "db-timeouts", group: "Database & Integrity", title: "Statement, lock & idle-tx timeouts configured", detail: "Prevents runaway queries or ALTER locks from stalling production traffic." },
  { id: "db-backup", group: "Database & Integrity", title: "PITR automated backups + staging restore tested", detail: "Verified RPO/RTO recovery in cross-region or off-host storage." },
  { id: "db-indexes", group: "Database & Integrity", title: "Foreign keys & hot query filters indexed cleanly", detail: "Verified via EXPLAIN ANALYZE / Query Store without full table scans." },
  { id: "res-timeouts", group: "Resilience & Traffic", title: "Explicit HTTP/gRPC/Redis timeouts + CancellationToken", detail: "No unbounded outbound calls; retries capped with exponential backoff + full jitter." },
  { id: "res-dlq", group: "Resilience & Traffic", title: "Async queues have Dead-Letter Queues + alerts", detail: "Poison messages move to DLQ after 3–5 attempts instead of blocking workers forever." },
  { id: "res-idemp", group: "Resilience & Traffic", title: "Mutating webhooks & payment APIs are idempotent", detail: "Protected against duplicate retries with Idempotency-Key or UNIQUE constraints." },
  { id: "obs-logs", group: "Observability & Deploys", title: "Structured JSON logs with trace_id & PII redaction", detail: "No passwords, tokens, SSNs or PHI printed in logs or exception traces." },
  { id: "obs-probes", group: "Observability & Deploys", title: "/health/live vs /health/ready separated + graceful SIGTERM", detail: "In-flight HTTP/queue work drains cleanly before container stop." },
  { id: "obs-alerts", group: "Observability & Deploys", title: "Actionable alerts on 5xx spike, p99 latency & disk/DB CPU", detail: "Every alert maps to an owner & runbook; no alert fatigue noise." },
];

export const INCIDENT_RUNBOOKS: IncidentRunbook[] = [
  {
    id: "inc-504-pool",
    symptom: "Sudden 502 / 504 Gateway Timeouts & Thread-Pool Exhaustion",
    severity: "SEV-1",
    likelyCauses: [
      "Downstream external API or database hung without short timeouts, pinning every worker thread.",
      "Sync-over-async deadlock (`.Result` / `.Wait()` in .NET or blocking `requests.get()` inside FastAPI `async def`).",
      "SQL DDL migration waiting for an ExclusiveLock, queuing all subsequent reads behind it.",
    ],
    first60Seconds: [
      "Check upstream latency & 5xx breakdown by route to isolate whether 1 dependency or all endpoints stopped.",
      "Inspect active blocked SQL locks (`pg_stat_activity` / `sp_who2`); cancel blocked migration or runaway lock holder immediately.",
      "Flip feature flag / circuit breaker to shed non-critical downstream calls (recommendations, analytics).",
    ],
    permanentFix: [
      "Add strict 2s–5s outbound timeouts + circuit breakers + `lock_timeout = '2s'` before migrations.",
      "Audit async paths and enforce `PgBouncer` / bounded connection pools.",
    ],
    diagnosticSnippet: {
      label: "Find Blocking SQL Queries & Locks (Postgres)",
      lang: "sql",
      snippet: `SELECT pid, now() - query_start AS duration, wait_event_type, wait_event, state, left(query, 120)
FROM pg_stat_activity
WHERE state <> 'idle'
ORDER BY duration DESC LIMIT 20;
-- Emergency cancel only: SELECT pg_cancel_backend(<pid>);`,
    },
  },
  {
    id: "inc-db-cpu",
    symptom: "Primary Database CPU Pinned at 95–100%",
    severity: "SEV-1",
    likelyCauses: [
      "Recent deploy introduced an unindexed `WHERE` / `ORDER BY` query or `N+1` loop inside a list endpoint.",
      "Redis cache flushed / expired all hot keys simultaneously (thundering herd cache stampede).",
    ],
    first60Seconds: [
      "Inspect top total-execution-time queries (`pg_stat_statements` / MSSQL Query Store).",
      "Throttle or roll back the newly deployed route, or temporarily enable read-replica routing for read reports.",
    ],
    permanentFix: [
      "Add missing composite index using `CREATE INDEX CONCURRENTLY`.",
      "Implement cache-aside w/ jitter + single-flight coalescing + CI N+1 query count tests.",
    ],
    diagnosticSnippet: {
      label: "Top CPU Queries (pg_stat_statements)",
      lang: "sql",
      snippet: `SELECT calls, round(total_exec_time::numeric, 1) AS total_ms,
       round(mean_exec_time::numeric, 2) AS avg_ms, left(query, 120) AS sql
FROM pg_stat_statements
ORDER BY total_exec_time DESC LIMIT 10;`,
    },
  },
  {
    id: "inc-oom",
    symptom: "Pods Restarting in CrashLoopBackOff (OOMKilled / Exit 137)",
    severity: "SEV-1",
    likelyCauses: [
      "Export/download endpoint loading entire multi-GB query or Excel/PDF payload into RAM instead of streaming.",
      "Unbounded in-memory dictionary/cache growing without eviction limits (`IMemoryCache` / global dict).",
      "Queue worker prefetch set too high (pulling 5,000 large messages into RAM at once).",
    ],
    first60Seconds: [
      "Check container memory trend (`kubectl top pods`) leading up to restart to see leak vs sudden spike.",
      "Bump container memory limit briefly ONLY if needed to restore traffic while capturing a heap/allocation dump.",
    ],
    permanentFix: [
      "Stream large responses (`IAsyncEnumerable` / chunked streaming) and cap prefetch (`prefetchCount = 10`).",
      "Enforce bounded cache sizes or move cache state into Redis with `maxmemory` policy.",
    ],
    diagnosticSnippet: {
      label: "Inspect Pod OOM Events & Live Memory (kubectl)",
      lang: "bash",
      snippet: `kubectl get events --sort-by='.lastTimestamp' | grep -i oom
kubectl describe pod <pod-name> | grep -A 6 "Last State"
kubectl top pods --sort-by=memory`,
    },
  },
  {
    id: "inc-dlq-storm",
    symptom: "Queue Depth Skyrocketing & Workers Stuck Looping One Message",
    severity: "SEV-2",
    likelyCauses: [
      "Malformed payload ('poison pill') crashing consumer before ACK, causing infinite redelivery.",
      "Downstream webhook/SMTP provider down while worker lacks exponential backoff + DLQ.",
    ],
    first60Seconds: [
      "Inspect queue unacked/retry count and verify messages have `maxReceiveCount` / DLX configured.",
      "Do NOT purge the main queue unless data is disposable — move poison IDs to DLQ or fix consumer bug and deploy.",
    ],
    permanentFix: [
      "Wire Dead-Letter Queue after 3–5 attempts + exponential backoff visibility timeout + schema validation before enqueue.",
    ],
    diagnosticSnippet: {
      label: "Pause & Inspect RabbitMQ / SQS Queue Depth",
      lang: "bash",
      snippet: `# AWS SQS quick queue backlog & DLQ check
aws sqs get-queue-attributes --queue-url "$QUEUE_URL" \\
  --attribute-names ApproximateNumberOfMessages ApproximateNumberOfMessagesNotVisible`,
    },
  },
];
