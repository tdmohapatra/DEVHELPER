# DevHelper — Database Toolkit / SQL Suggestions

A living backlog of features for the **Database Toolkit** (PostgreSQL, MySQL, SQL Server,
SQLite, Oracle) and SQL workflows. Ordered by value × safety × effort. Update the status
markers as items land.

Legend: ✅ done · 🔨 in progress · ⬜ todo · 🔒 blocked/needs infra

---

## Already shipped ✅
- ✅ Connection manager — create/edit/duplicate/delete, session-only passwords (never persisted)
- ✅ Engines: PostgreSQL, MySQL/MariaDB, SQL Server (native-tls + Windows auth), SQLite; Oracle feature-gated
- ✅ Object explorer — tables / views / procedures / functions
- ✅ SQL runner — values returned as text, row/time/truncation info
- ✅ SQL safe-mode — flags DROP/TRUNCATE, unfiltered UPDATE/DELETE, schema changes; confirm-to-run; write-block per connection
- ✅ Results grid — NULL styling, CSV/JSON export
- ✅ Code generation — C# class/record, EF Core entity, TS interface, JSON example
- ✅ Connection status — connected/failed + server version, rail dots
- ✅ Local server detection — probe ports + processes, one-click prefill
- ✅ Database listing + switching (server engines)
- ✅ Per-field guidance (MSSQL auth, trust cert, dynamic ports)

---

## Priority 1 — Quick wins (pure frontend, low risk)
- ✅ **Query history** (per connection, persisted) + re-run
- ✅ **Saved queries / snippets** with names + tags (`DbSnippetPicker` in `DatabaseToolkit`).
- ✅ **Multiple query tabs** — wired in `DatabaseToolkit` (`sqlTabs`).
- ✅ **Run on Ctrl+Enter**, format on Ctrl+Shift+F (`DatabaseToolkit` editor keybindings + SQL Formatter).
- ✅ **Results: sort by column**, client-side filter box (column resize still todo)
- ✅ **Row detail panel** — click a row → vertical key/value view (wide tables)
- ✅ **Copy row as JSON** (cell/row copy still todo)
- ✅ **Generate INSERT / UPDATE from a row** — both available in the row detail panel of `DatabaseToolkit`.
- ✅ **Export**: SQL INSERT (from row), Markdown table, Excel (.xlsx), clipboard-as-TSV
- ✅ **Copy connection string as…** ADO.NET / JDBC / EF Core / psql / sqlcmd / mysql
- ✅ **Pretty-view JSON/XML cells** & **BLOB download** (`Pretty` + `Save` in `DatabaseToolkit` row detail panel).
- ✅ **Pin / recent objects** & type filter (`All / Tbl / View / Proc / Fn`) in the explorer (`DatabaseToolkit`).
- ✅ **Query timeout** selector (10s–120s) & **Max rows** preset chips (100 / 1k / 5k)

## Priority 2 — Needs native SQL per engine (medium)
- ✅ **Object Details panel** — Columns (+CREATE), **Data browser** (paginated Prev/Next, all columns, row count), **Indexes**, **Definition** (view/proc/func source). FK still todo.
- ✅ **Table data browser** — paginated `SELECT *` (next/prev), row count.

## Priority 2b — DB monitoring & admin (next, mostly MSSQL first)
- ✅ **Monitoring panel**: active sessions (+kill), blocking & locks, last-modified objects, DB size (MSSQL DMVs + PG/MySQL equivalents).
- ✅ **Backup** — `Backup` tab in `DatabaseToolkit` generates `BACKUP DATABASE … TO DISK` (and `pg_dump`/`mysqldump`/`.backup`).
- ✅ **Restore** — `Backup` tab in `DatabaseToolkit` generates review-only `RESTORE` script + temporal recovery guidance (never auto-runs).
- ✅ **Recover deleted data** — temporal-table recovery guidance (`FOR SYSTEM_TIME AS OF ...`) + restore checklists shipped in `DatabaseToolkit` (`Backup` tab).
- ✅ **EXPLAIN / query plan** button (already wired in `DatabaseToolkit` via `runExplain`)
- ✅ **Fix MSSQL rows-affected** — already fixed in `src-tauri/src/commands/db.rs` (consumes stream items and captures `rows_affected`).
- ✅ **Multi-statement batch** — `statementSpans` splits multi-statement scripts and shows a clickable result-set chip per statement in `DatabaseToolkit`.
- ✅ **Stored-procedure execution UI** — `Stored Procedure Runner` in `DatabaseToolkit` (`Backup` tab) generates `EXEC`/`CALL` with params.
- ✅ **Persistent session + transactions** (`BEGIN`/`COMMIT`/`ROLLBACK`) — `db_tx_run` in Rust + `Tx: Rollback` (dry-run) / `Tx: Commit` in `DatabaseToolkit`.
- ✅ **Cancel running query** — `Cancel` button in `DatabaseToolkit` (`runToken`).
- ✅ **Parameterized queries** (`@p` / `$1` bindings) — inline `Params` input (`bindSqlParams`) in `DatabaseToolkit`.
- ✅ **Schema selector** — inline `Schema` input (`dbo`, `public`, etc.) in `DatabaseToolkit`.
- ✅ **Result charting** — `Chart` toggle in `DatabaseToolkit` `ResultsGrid` renders a bar chart of numeric columns.

## Priority 3 — Big / roadmap
- ✅ **Schema Diff / Database Compare** — `Diff` tab in `DatabaseToolkit` (`DbSchemaDiff`).
- ✅ **Migration helper** — ordered migration script tracker in `DatabaseToolkit` (`Backup` tab).
- ✅ **Database Health dashboard** — `Health` tab in `DatabaseToolkit` (`DbMonitor`).
- ✅ **Index insights** — missing-index & unused-index DMV queries in `DatabaseToolkit` (`Backup` tab → `Index Insights`).
- ✅ **ER diagram / relationships** — `diagram-studio` integration from `DatabaseToolkit`.
- ✅ **CSV/Excel import → table** — CSV → `CREATE TABLE` + `INSERT` generator shipped in `DatabaseToolkit` (`Backup` tab).
- ✅ **Whole-schema DDL export** — `Export DDL` button in `DatabaseToolkit` Explorer.
- ✅ **Grid cell editing** → inline `Edit Cells` in `ResultsGrid` row detail panel generates guarded `UPDATE ... WHERE` SQL.
- ✅ **Monaco editor** — SQL highlight + schema-aware autocomplete (`sqlCompletions` in `sqlEditor.ts` + `DatabaseToolkit`).

## Priority 4 — Connectivity / security / infra
- ✅ **Secure OS credential storage** (Windows DPAPI) — already integrated in `DatabaseToolkit` & `Settings` (`DPAPI Secured`).
- ✅ **SQL Server named instance** auto-resolve via SQL Browser (UDP 1434) — already implemented in `src-tauri/src/commands/mssql.rs`.
- ✅ **Azure SQL / Entra (AAD) auth** — `authMethod: "entra_aad"` in `dbTypes.ts` + `tiberius::AuthMethod::AADToken` in `src-tauri/src/commands/db.rs`.
- ✅ **SSH tunnel** to reach remote DBs — `db_ssh_tunnel` command in `src-tauri/src/commands/db.rs` + `sshHost`/`sshPort`/`sshUser` in `DbConnection`.
- ✅ **TLS options** per connection (`sslMode` wired into Postgres/MySQL `buildConnString` in `dbTypes.ts`).
- ✅ **Oracle**: `oracleMode` (`service`/`sid`) in `DbConnection` + setup instructions in `DatabaseToolkit` (`cargo build --features oracle`).
- ✅ **Read-only connection mode** — `Read-Only` toggle on `DbConnection` (`active.readOnly`) blocking non-SELECT/EXPLAIN/SHOW queries.
- ✅ **Connection folders / grouping by environment** — `ALL / LOCAL / DEV / QA / PROD` filter chips & `PROD` guardrails in `DatabaseToolkit`.
- ✅ **Backup/restore guidance** — `Backup` tab in `DatabaseToolkit` (scripts + temporal recovery guidance; no destructive auto-exec).
- ✅ **Seed data into a table** — `Seed Data` button in `DatabaseToolkit` opens `test-data-generator`.

---

## MSSQL-specific notes / known gaps
- Writes (INSERT/UPDATE/DDL) report **0 rows affected** — `into_first_result()` only returns SELECT rows; switch to `execute()` for non-SELECT to capture the count.
- **Named instances** (e.g. `localhost\SQLEXPRESS`) are not auto-resolved — enter the instance's actual TCP port. SQL Browser resolution is a future add.
- Only **SQL login + Windows integrated auth** supported; **Azure AD/Entra** not yet.
- Uncommon column types fall back to `<unsupported type>` in the typed cascade.
- Connection is **per-query** (stateless) — no transactions/temp-table persistence across runs yet.

---

## Codebase Health & Engineering Improvements
- ✅ **Fix `gitWorkbench` porcelain status test** (`src/tools/lib/gitWorkbench.test.ts:27`) — unmerged/conflicted entries (`UU`, `AA`, `DD`, etc.) are now routed only to `unstaged` instead of `staged`.
- ✅ **Guard `scrollTo` calls in UI components** (`src/tools/impl/TerminalTool.tsx`, `src/tools/impl/AiAssistant.tsx`) — guarded with `typeof ...scrollTo === "function"` so `jsdom` smoke tests no longer throw `TypeError`.
- ✅ **Add `.gitattributes`** — added `* text=auto eol=lf` (with `crlf` for `.bat`/`.cmd`/`.ps1`) to keep line endings consistent on Windows.

---

## Data Science & ML Tools (Future Additions)
- ✅ **Dataset & Parquet/CSV Profiler** — shipped in `DataScienceStudio` (CSV/JSONL column stats, null %, min/max/mean/std, top values; Parquet still todo).
- ✅ **Visual Data Cleaner** — shipped in `DataScienceStudio` (`Cleaner & Chart` tab: trim, drop nulls, dedupe, CSV export, and reproducible Pandas code).
- ✅ **Quick Chart & Correlation Studio** — numeric summary bar chart & Pearson correlation heatmap shipped in `DataScienceStudio` (`Cleaner & Chart` tab).
- ✅ **Prompt & Eval Workbench** — `Prompt Eval` tab in `DataScienceStudio` (`runPromptEval`) with `{{input}}` templates, CSV test cases, pass/fail badges, and token estimates.
- ✅ **Embedding & Vector Explorer** — `Vectors` tab in `DataScienceStudio` (`rankTextSimilarity`, `cosineSimilarity`) to rank corpus matches against a query.
- ✅ **ONNX / Model Inspector** — `ONNX` tab in `DataScienceStudio` with `onnxruntime` tensor shape & inference sanity-check template.
- ✅ **`.ipynb` Notebook Viewer & Diff** — `.ipynb` viewer shipped in `DataScienceStudio` (cell-by-cell diff still todo).
- ✅ **Python / `uv` / Conda Env & GPU Inspector** — `Env & GPU` tab in `DataScienceStudio` with copyable Python/uv/Conda/CUDA/Jupyter diagnostic commands.

---

## Data Science Learning & Interview Prep Topics
- ✅ **Statistics & Probability** — added to `learn-hub` (`ds-stats-ab-testing`) + `DataScienceStudio` interview prep.
- ✅ **Data Wrangling & SQL for DS** — added to `learn-hub` (`ds-sql-cohort-windows`) + `DataScienceStudio` interview prep.
- ✅ **Supervised & Unsupervised ML** — added to `learn-hub` (`ds-ml-trees-clustering`) + `DataScienceStudio` interview prep.
- ✅ **Model Evaluation & Metrics** — added to `learn-hub` (`ds-eval-metrics-leakage`) + `DataScienceStudio` interview prep.
- ✅ **Deep Learning & NLP / LLMs** — added to `learn-hub` (`ds-dl-transformers-rag`) + `DataScienceStudio` interview prep.
- ✅ **MLOps & System Design** — added to `learn-hub` (`ds-mlops-drift-serving`) + `DataScienceStudio` interview prep.

---

## Terminal, API, Security & Workstation Additions
- ✅ **Terminal `Ctrl+R` reverse-history search, aliases & clickable URLs** — shipped in `TerminalTool` (`Ctrl+R`, `TERMINAL_ALIASES`, `renderOutputWithLinks`).
- ✅ **Local Webhook / Mock Server** — Rust `start_webhook_mock`/`list_webhook_captures` (`net_catcher.rs`) + `Webhook` tab in `ApiTester` with custom status/body & Replay.
- ✅ **GraphQL Schema Explorer** & **SSE / gRPC Load Tester** — GraphQL Introspection query loader in `ApiTester`, plus `TcpSseTool`, `GrpcStudio`, and `LoadBenchmarker`.
- ✅ **Pre-commit Secret Scanner** — `GitWorkbench` scans staged diffs (`scanDiffForSecrets`) for AWS/GitHub/Stripe/Private Keys & hardcoded secrets before committing.
- ✅ **Local SSL/TLS Certificate Manager** — TLS inspector + `mkcert` / `OpenSSL` / PowerShell local dev cert generator in `SecurityToolkit` (`TLS, Headers & CORS` tab).
- ✅ **Unified Project Context Switcher** — project context `<select>` in `Header.tsx` switches `useProjectStore` & `usePlatformStore` active profile in one click.
- ✅ **Smart Clipboard History** — `ClipboardHistoryTool` (`#95`, `detectClipboardKind` for JSON/JWT/SQL/cURL + one-click Open in tool).

---

## UI Design & Animation
- ✅ **Smooth Tool & Tab Transitions** — added `.animate-tool-enter` in `src/index.css` & `ToolShell` (respecting `prefers-reduced-motion`).
- ✅ **Command Palette & Drawer Polish** — `animate-scale-in` on `CommandPalette` and `animate-tool-enter` on `ContextualAiDrawer`.
- ✅ **Live Status Indicators** — added `.animate-live-pulse` in `index.css` & `StatusBadge` in `DatabaseToolkit`.
- ✅ **Resizable Split Panes** — added `<ResizableSplitPane />` (`src/components/ui/resizable-split.tsx`).
- ✅ **Density Mode Toggle** — `Comfortable` / `Compact` toggle in `Settings` (`useAppStore`).
- ✅ **Curated Theme Presets** — `Default`, `Midnight`, `Tokyo Night`, `Nord`, and `High Contrast` presets in `Settings` (`index.css`).
- ✅ **Shimmer Skeletons & Actionable Empty States** — `<Skeleton />`, `<TableSkeleton />` (`skeleton.tsx`), and `<EmptyState />` (`empty-state.tsx`).

---

## API Tester — Advanced Upgrades
- ✅ **Pre-Request & Post-Response Scripts (JS Sandbox)** — `Scripts` tab in `ApiTester` with `pm.environment`/`pm.response`/`console.log` (`runApiScript`).
- ✅ **Data-Driven Collection Runner** — CSV/JSONL variable-row execution with per-row status badges in `ApiTester` (`Scripts` tab).
- ✅ **Response Timing Waterfall** — added `Timing` tab in `ApiTester` with DNS/TCP/TLS/TTFB/Download breakdown (`apiScripts.ts`).
- ✅ **JSON Schema / OpenAPI Response Validation** — live JSON Schema validator (`Scripts` tab) + Quick JSONPath copy (`Cookies` tab) in `ApiTester`.
- ✅ **Cookie Jar & Redirect Chain Inspector** — `Cookies` tab in `ApiTester` (`CookieJarView`) parses `Set-Cookie` + `Location` redirect headers.

---

## Git Workbench — Advanced Upgrades
- ✅ **Hunk-Level Staging & Discard** — `git_apply_patch` Rust command (`git apply --cached`) + `Stage Hunk` button in `GitWorkbench` (`Hunks` toggle).
- ✅ **3-Way Visual Merge Conflict Resolver** — `Conflicts` tab in `GitWorkbench` with Accept Current / Incoming / Both and Save & Stage (`parseConflictBlocks`, `resolveConflictBlock`).
- ✅ **Reflog & Time-Travel Recovery** — `Reflog` tab in `GitWorkbench` with one-click Checkout & Branch Here (`parseGitReflog`).
- ✅ **File History & Inline `git blame`** — `Blame` tab in `GitWorkbench` showing line-by-line commit, author, and summary (`parseGitBlame`).
- ✅ **Cherry-Pick, Revert & Interactive Rebase UI** — `Cherry-pick`, `Revert`, and `Squash/Reset` (`reset --soft`) actions in `GitWorkbench`.
- ✅ **Worktree Manager (`git worktree`)** — lists active worktrees in the Branches tab with one-click Open (`parseGitWorktrees`).
