# DevHelper — Phase 1 Architecture Analysis, Gap Assessment & Implementation Roadmap

Generated: 2026-11-28

---

## 1. Current Architecture Map

DevHelper is a **Tauri v2 desktop workstation** combining a Rust native backend (`src-tauri/`) with a React 18 + TypeScript + Vite 6 + Tailwind CSS 3 + Zustand 5 frontend (`src/`).

```text
+-------------------------------------------------------------------------+
| React Frontend (Vite 6, React 18, TypeScript, Tailwind, Monaco, Leaflet)|
|  +-- App.tsx (Hash router, global shortcuts Ctrl+K/B/`, LogDock, Toast)   |
|  +-- Components (ToolShell, Markdown, CodeEditor, ConfirmDialog, LogDock)|
|  +-- Stores (Zustand + persist: useAppStore, useAiStore, useApiStore,   |
|  |           useDbStore, useDebugStore, useLearnStore, useBrowserStore, |
|  |           useMapStore, useMediaStore, useProjectStore)               |
|  +-- Tools (src/tools/registry.ts -> 49 lazy-loaded Tool screens)       |
+------------------------------------+------------------------------------+
                                     | Tauri IPC (invoke) + HTTP Plugin
+------------------------------------v------------------------------------+
| Rust Backend (src-tauri/src/lib.rs)                                     |
|  +-- credentials.rs (Windows DPAPI CryptProtectData/UnprotectData vault)|
|  +-- db.rs & mssql.rs (Postgres, MySQL, SQLite, MSSQL via tiberius)     |
|  +-- docker.rs, nginx.rs, process.rs, ports.rs, network.rs, sysprobe.rs |
|  +-- ws.rs (tokio-tungstenite native WebSocket registry)                |
|  +-- media.rs (Token-authenticated localhost HTTP 206 Range server)     |
|  +-- security.rs (SHA-256/512 file checksum & SslStream TLS inspector)  |
|  +-- toolchain.rs, redis.rs, files.rs (717B tail reader), system.rs     |
+-------------------------------------------------------------------------+
```

---

## 2. Existing Registered Tool Inventory (`src/tools/registry.ts`)

Total currently registered: **49 tools across 19 categories**:

- **Quick Tools (`quick`)**: `guid-generator`, `unix-timestamp`, `base64`, `url-tools`, `regex-tester`, `cron`
- **AI Assistant (`ai`)**: `ai-assistant` (Ctrl+Shift+C), `error-explainer`, `code-explainer`, `api-failure-analyzer`, `test-generator`
- **Learn & Revise (`learn`)**: `learn-hub` (`LearnHub`, Ctrl+Shift+L)
- **Database (`database`)**: `database-toolkit` (`DatabaseToolkit`, full-width SQL Studio + DPAPI vault + Schema Diff + Monitor)
- **API (`api`)**: `api-tester` (Ctrl+Shift+A), `websocket-tester`, `environments`, `openapi`
- **Security (`security`)**: `jwt-decoder`, `security-toolkit`
- **DevOps & NGINX (`devops`)**: `docker`, `environment-checker`, `config-inspector`, `nginx-studio`
- **Data & Code (`data`)**: `json-formatter` (Ctrl+Shift+J), `json-diff`, `json-to-csharp`, `xml-tools`, `yaml-tools`, `sql-formatter`, `dev-toolkit`
- **Testing (`testing`)**: `test-data-generator`
- **Messaging (`messaging`)**: `rabbitmq`, `nats`
- **Integration (`integration`)**: `redis`
- **Diagnostics (`diagnostics`)**: `process-manager`, `network-tools`, `log-viewer`, `stack-trace-analyzer`, `context-pack`, `port-checker` (Ctrl+Shift+P), `debug-session`, `trace-explorer`
- **Healthcare (`healthcare`)**: `hl7-toolkit`, `fhir-toolkit`, `astm-toolkit`, `healthcare-deidentifier`, `medical-text-utility`, `soap-tester`
- **Map & Travel (`map`)**: `map-studio`
- **Multimedia (`multimedia`)**: `multimedia-studio`
- **Custom Browser (`browser`)**: `custom-browser`
- **Snippets (`snippets`)**: `snippet-library`
- **Project Profiles (`projects`)**: `project-profiles`
- **Command Reference (`commands`)**: `command-cheatsheet`

---

## 3. Gap Analysis Against Platform & Healthcare Specifications

| Area | Existing Capability | Missing / Required Capabilities |
|---|---|---|
| **A. API & Protocols** | REST `ApiTester`, `WebSocketTester`, `OpenApiTool`, `SoapTester` | **A1 Webhook Receiver & Mock HTTP Server**; **A2 Concurrent Load & Latency Benchmarker**; **A3 gRPC & Protobuf Studio**; **A4 GraphQL Schema Explorer** |
| **B. Code, Architecture & DB** | `JsonDiff`, `SqlFormatter`, `DatabaseToolkit`, `DbSchemaDiff` | **B1 Multi-language Code Diff & Patch (2-way/3-way)**; **B2 Full Mermaid & Architecture Diagram Studio**; **B3 Interactive ER Diagram & Safe Migration Generator**; **B4 JSON Schema Draft 2020-12 & OpenAPI Mock Validator** |
| **C. AI, RAG & Messaging** | `LearnHub` AI/RAG topics, `RabbitMqTool`, `NatsTool` | **C1 RAG Chunking & Embedding/Vector Similarity Playground**; **C2 Apache Kafka Topic/Partition/Consumer Group Inspector** |
| **D. Windows/DevOps/Git** | `DockerTool`, `NginxStudio`, `ProcessManager`, `PortChecker` | **D1 Build Artifact & Workspace Cleaner**; **D2 SSH/SFTP & Port-Forward Tunnel Manager**; **D3 Windows Services & `hosts` File Inspector**; **D4 Full Git Workbench** |
| **E. Frontend & Notes** | `SnippetLibrary`, `ProjectProfiles` | **E1 Design & WCAG Accessibility / Grid / SVG / Favicon Toolkit**; **E2 Project Scratchpad & Clipboard History** |
| **Phase 3: File Explorer** | `files.rs` (`read_text_file` 19 lines only) | **Full Intelligent Multi-Tab/Split File Explorer**, code/regex search, project type detection, Git overlay, sensitive file warnings |
| **Phase 4: Unified AI Agent** | Stateless `aiChat`/`aiStreamChat`, `AiAssistant` chat only | **Central Orchestrator, Tool Registry, Planner, Execution Modes (`Read-only`/`Assisted`/`Controlled`/`Advanced`), Permission Approval, Audit Log** |
| **Phase 5: Visual Workflows** | None | **Node-based Visual Workflow Builder & Execution Engine** with loops/conditions/parallel/approvals/templates/history |
| **Phase 6: In-Tool AI** | Separate `ErrorExplainer`/`CodeExplainer` screens | **Contextual AI Drawer integrated into `ToolShell` across every tool**, aware of active tool state |
| **Phase 7: Intelligent Browser** | Single-tab `CustomBrowser` (Text/Lite/Original) | **Multi-tab/split browsing, Network/XHR/Storage/Console inspector, HAR export, AI summarize/framework/API detect -> API Tester** |
| **Phase 8–9: UI & Cross-Tool Bus** | `ToolShell`, `LogDock`, `AddToDebug` | **Cross-tool Integration Bus (`usePlatformStore`), IDE Status Bar, structured tool handoffs** |
| **US Healthcare Master Studio** | Basic HL7 v2, FHIR R4 starter, ASTM, Deidentifier, SOAP | **24 US Healthcare Workflows (3 skill levels), Version-Aware FHIR IG Studio (R4/R4B/R5, US Core, SMART, Bulk, CARIN, Da Vinci), X12 EDI (270/271, 278, 837, 835, 276/277, 999, TA1, 834, 820), Terminology lookup, Integration Designer, Workflow Simulator, 17-section Requirement Analyzer, PHI/Audit controls** |

---

## 4. Reusable Components and Services

1. **`ToolShell` (`src/components/ToolShell.tsx`)** — single integration point to mount the **Contextual AI Assistant Drawer** inside all 65+ tools without rewriting every screen individually.
2. **`vault.ts` + `credentials.rs`** — Windows DPAPI encrypted storage ready for SSH keys/passwords, Kafka/FHIR auth secrets, and clipboard protection.
3. **`executeRequest` (`src/lib/http.ts`)** — Tauri-native CORS-free HTTP transport reused by GraphQL introspection, FHIR server requests, RAG Ollama/OpenAI calls, and Browser fetch capture.
4. **`aiChat` / `aiStreamChat` (`src/lib/ai.ts`) + `useAiStore`** — reused by the Unified AI Agent, Contextual Drawer, Diagram Generator, Schema Error Explainer, Git Commit Reviewer, Browser AI, and Healthcare Agent.
5. **`Markdown` (`src/components/Markdown.tsx`) & `MonacoEditor` (`src/components/MonacoEditor.tsx`)** — reused across Code Diff, Diagram Studio, Workflow outputs, Scratchpad, and Healthcare documentation export.
6. **`ConfirmDialog` (`src/components/ConfirmDialog.tsx`)** — reused for destructive Database migrations, Workspace Cleaner deletions, Git resets, `hosts` edits, and Workflow approval checkpoints.
7. **`useApiStore`, `useDbStore`, `useProjectStore`, `logBus`** — state & logging backbone connected via the new Integration Bus.

---

## 5. Identified Duplications, Tech Debt & Security Boundaries

- **Duplication to avoid**: Do not duplicate `ApiTester` inside Browser/gRPC/FHIR or `DockerTool` commands inside DevOps; connect them via the Integration Bus so Browser/FHIR/Mock requests open directly in `ApiTester` and SQL schemas flow into `ErMigrationStudio`.
- **Technical Debt**:
  - `CustomBrowser` had only single-URL navigation without tabs or captured request telemetry.
  - `files.rs` only exposed `read_text_file`, lacking directory enumeration, git status, artifact scanning, or search.
  - Healthcare tools (`hl7.ts`, `fhir.ts`, `astm.ts`) operated in isolation without shared patient/encounter simulation, X12 EDI support, or US IG versioning.
- **Security Boundaries**:
  - Every new Rust filesystem/command endpoint validates paths against traversal, enforces confirmation flags on writes/deletions, never logs decrypted credentials, keeps script execution strict (`script-src 'self'`), and guards AI tool execution behind the active **Execution Mode**.
  - Healthcare modules default strictly to synthetic patient fixtures (`hl7`, `fhir`, `ediX12`, `simulator`) and display explicit warnings before sending data to external AI endpoints.

---

## 6. Target Architecture & Feature Dependency Graph

```text
[Platform Foundation: integrationBus + usePlatformStore + AuditLog + PermissionModes]
   |
   +--> [ToolShell Contextual AI Drawer] <---> [Unified AI Agent Orchestrator]
   |                                                |
   +--> [IDE Status Bar + Global Cross-Tool Bus]    +--> [Visual Workflow Engine]
   |                                                        |
   +--> [Rust Native Modules: mock_server, load_test, workspace(git/scan/hosts/svc), ssh]
   |        |
   |        +--> Tools Batch A (MockServer, LoadBenchmark, gRPC, GraphQL)
   |        +--> Tools Batch B (CodeDiff, DiagramStudio, ER/Migration, SchemaValidator)
   |        +--> Tools Batch C (RagPlayground, KafkaInspector)
   |        +--> Tools Batch D (WorkspaceCleaner, SshManager, WinServicesHosts, GitWorkbench)
   |        +--> Tools Batch E (DesignToolkit, Scratchpad & Clipboard History)
   |        +--> Phase 3 (Intelligent File Explorer & Project Intelligence)
   |        +--> Phase 7 (Multi-Tab Developer Browser w/ Network/Storage/Console + AI)
   |
   +--> [US Healthcare Engineering Studio]
            +--> 24 Clinical/RCM Workflows + 3-Tier Docs
            +--> FHIR R4/R4B/R5 + US Implementation Guides + SMART/Bulk Studio
            +--> X12 EDI (270/271/278/837/835/276/277/999/834/820) + Terminology + Integrator
            +--> Chronological Workflow Simulator + 17-Section Requirement Analyzer
```

---

## 7. Prioritized Implementation Roadmap & Live Tracker

| Feature ID | Feature Name | Target Stage | Status |
|---|---|---|---|
| `CORE-BUS` | Platform Integration Bus, Permission Modes & Audit Log | Stage 2 | In Progress |
| `AI-DRAWER` | Contextual AI Drawer inside `ToolShell` + Status Bar | Stage 2 | In Progress |
| `RUST-NAT` | Native Rust: Mock/Webhook Server, Load Runner, Workspace/Git/Services/Hosts, SSH | Stage 3 | In Progress |
| `TOOL-A1..A4` | Webhook Mock Server, Load Benchmarker, gRPC Studio, GraphQL Explorer | Stage 3 | Not Started |
| `TOOL-B1..B4` | Code Diff & Patch, Diagram Studio, ER & Migration Visualizer, JSON/OpenAPI Validator | Stage 3 | Not Started |
| `TOOL-C1..C2` | RAG Chunking & Vector Playground, Apache Kafka Inspector | Stage 3 | Not Started |
| `TOOL-D1..D4` | Workspace Cleaner, SSH/Tunnel Manager, Windows Services & Hosts, Git Workbench | Stage 3 | Not Started |
| `TOOL-E1..E2` | Design & WCAG Accessibility Toolkit, Scratchpad & Clipboard History | Stage 3 | Not Started |
| `EXPLORER` | Intelligent Multi-Tab/Split File Explorer & Search | Stage 4 | Not Started |
| `AI-AGENT` | Unified AI Agent Orchestrator, Planner & Specialized Agents | Stage 5 | Not Started |
| `WORKFLOW` | Visual AI Workflow & Pipeline Builder + Execution Engine | Stage 6 | Not Started |
| `BROWSER2` | Modernized Multi-Tab Intelligent Developer Browser + HAR/DOM/AI | Stage 7 | Not Started |
| `HC-STUDIO` | US Healthcare Workflows, FHIR IG Studio, X12 EDI, Simulator & Req Analyzer | Stage 8 | Not Started |
| `QA-VERIFY` | Full `typecheck`, `vitest`, `vite build`, and `cargo test` Verification | Stage 9–10 | Not Started |

---

## 8. Risk & Compatibility Assessment

1. **Tauri WebView CSP (`script-src 'self'`)**: All diagrams, diffs, workflow canvases, healthcare visualizers, and browser reader views must render strictly via local bundled React/Canvas/SVG components without inline scripts or external CDN `<script>` tags.
2. **External Service Optionality**: Local/remote services (Kafka REST proxy, Ollama, Qdrant/Chroma, PostgreSQL/MSSQL, OpenSSH, live FHIR endpoints) may be offline during user sessions or CI tests. Every connector provides genuine live protocol calls *plus* clearly labeled simulated/offline inspection & fixture modes so developers can always design, parse, validate, and test without crashes.
3. **Destructive Safety**: Git force resets, artifact directory deletions, `hosts` modifications, Windows service stop/restart, and destructive SQL migrations enforce `ConfirmDialog` verification and are blocked under `read_only` AI Agent mode.
4. **Bundle Chunking & Test Preservation**: New tools remain lazy-loaded via `L(...)` in `src/tools/registry.ts`, preserving fast startup and maintaining 100% compatibility with existing 1,069 unit tests and 33 Rust tests.
