# TDM-DEV-HELPER — Advanced AI-Powered Full-Stack Developer Engineering Workstation

> **Version:** 0.1.0  
> **Platform:** Windows Desktop Native (Tauri 2 + Rust + React 18 + TypeScript)  
> **Security:** Local-First Architecture · Windows DPAPI Credential Vault · Zero-Raw-PHI Privacy

---

## 👨‍💻 Creator & Lead Architect

* **Lead Architect & Developer:** **TARAKANTA DASMOHAPATRA**
* **Email:** [tmohapatra111@gmail.com](mailto:tmohapatra111@gmail.com)
* **GitHub:** [https://github.com/tdmohapatra](https://github.com/tdmohapatra)
* **LinkedIn:** [https://www.linkedin.com/in/tarakanta-dasmohapatra](https://www.linkedin.com/in/tarakanta-dasmohapatra)

---

## 🌟 Executive Overview

**TDM-DEV-HELPER** is an enterprise-grade, high-performance developer workstation designed to unify the everyday workflows of software engineers, solution architects, DevOps engineers, integration specialists, and technical leads into a single, cohesive, keyboard-driven application.

Unlike disparate, browser-based web tools that compromise security and leak sensitive data (API keys, JWT tokens, customer schemas, database credentials, healthcare PHI), **TDM-DEV-HELPER** operates **local-first** directly on the host operating system. Sensitive secrets are protected with Windows DPAPI encryption, and network operations are powered by a native Rust backend running asynchronous Tokio runtimes and SChannel TLS.

---

## 🏛️ Architecture & Core Pillars

```
┌────────────────────────────────────────────────────────────────────────┐
│                   TDM-DEV-HELPER DESKTOP WORKSTATION                   │
│                                                                        │
│  ┌─────────────────────────┐           ┌────────────────────────────┐  │
│  │   React 18 Frontend     │  IPC /    │    Rust Native Backend     │  │
│  │   • TypeScript + Vite   │  Tauri 2  │    • Tokio Async Runtime   │  │
│  │   • Tailwind + Lucide   │ ────────> │    • Native DB Drivers     │  │
│  │   • Monaco Code Editor  │ <──────── │    • SChannel TLS Engine   │  │
│  │   • Zustand State Bus   │           │    • DPAPI Encrypted Vault │  │
│  └─────────────────────────┘           └────────────────────────────┘  │
│               │                                       │                │
│               ▼                                       ▼                │
│  ┌─────────────────────────┐           ┌────────────────────────────┐  │
│  │ Cross-Tool AI Engine    │           │ Local Infrastructure       │  │
│  │ • OpenAI / Claude       │           │ • SQLite / Postgres / MS   │  │
│  │ • Gemini / Groq / Ollama│           │ • Docker & NGINX Engine    │  │
│  │ • 8 Autonomous Agents   │           │ • Redis / Kafka / NATS     │  │
│  └─────────────────────────┘           └────────────────────────────┘  │
└────────────────────────────────────────────────────────────────────────┘
```

1. **Desktop Native Performance:**
   - Powered by **Tauri 2** and **Rust 1.77+**. Ultra-low idle memory (<60 MB), instant startup, zero Electron bloatware.
   - Native TCP/UDP networking, port inspection via Windows API, and background thread execution.

2. **Local-First Zero-Leak Security:**
   - Native credentials protected with **Windows DPAPI** (`CryptProtectData` / `CryptUnprotectData`).
   - Built-in HIPAA/GDPR clinical de-identification pipelines to redact patient PHI before any AI inspection.

3. **Multi-Model AI Ecosystem:**
   - Direct integration with **Groq** (ultra-fast LPU inference), **Anthropic Claude 3.5**, **OpenAI GPT-4o**, **Google Gemini 2.0 / 1.5 Pro**, **DeepSeek**, and local self-hosted **Ollama** instances.
   - Context-aware copilot drawer accessible from every single workbench tool.

4. **Unified Engineering Hub:**
   - Replaces 20+ standalone applications with zero context-switching: Postman, DBeaver, Wireshark mockers, DiffMerge, Mermaid editors, Docker desktop clients, NGINX config editors, Kafka inspectors, and regex testers.

---

## 🛠️ Complete Feature Matrix & Tool Suites

### 1. 🌐 API, Protocols & Local Servers
- **Webhook Receiver & Mock API Server:** Spin up local HTTP servers to intercept webhooks, inspect headers and payloads, and return custom mock status codes (200, 201, 400, 404, 500) with configurable latency.
- **API Load & Latency Benchmarker:** Execute high-concurrency stress tests with virtual users, measuring throughput, error rates, p50, p90, p95, and p99 latency with real-time graphical charts.
- **gRPC & Protobuf Studio:** Import `.proto` definitions, auto-discover services and RPC methods, generate JSON payloads, and test unary/streaming endpoints.
- **GraphQL Explorer:** Introspect GraphQL schemas, browse queries/mutations/subscriptions, and test GraphQL requests with syntax highlighting and variable editors.
- **WebSocket & SSE Tester:** Native bidirectional WebSocket client with custom header authorization and Server-Sent Events stream monitoring.
- **SOAP & XML Tester:** WSDL inspector, XML envelope generator, XPath extractor, and WS-Security validator.
- **Full API Client:** Comprehensive HTTP/REST client with authentication presets, parameter builders, environment variables, and history logging.

### 2. 🗄️ Database & Schema Engineering
- **Database Toolkit:** High-performance direct connection and query editor for:
  - **SQLite** (bundled local engine)
  - **PostgreSQL** (`tokio-postgres`)
  - **MySQL / MariaDB** (`mysql_async`)
  - **Microsoft SQL Server** (`tiberius` with Windows SSPI / integrated auth)
  - **Oracle Database** (Instant Client support)
- **ER Diagram & Migration Studio:** Visual entity-relationship diagram generator, automatic schema migration script generator (Postgres ↔ MySQL ↔ SQLite ↔ SQL Server), and indexing advisor.
- **SQL Formatter & Query Analyzer:** Formats ANSI SQL, T-SQL, PL/SQL, and PostgreSQL dialects with execution plan hints.
- **Schema Validator Tool:** Validate and generate JSON Schema, XML Schema (XSD), YAML Schemas, and OpenAPI specifications.

### 3. 🧩 Code, Architecture & Design Studio
- **Advanced Code Diff & Patch Viewer:** Side-by-side and unified file/folder comparison with syntax highlighting, whitespace filtering, and patch generation.
- **Mermaid & Architecture Studio:** Professional diagram workspace supporting flowcharts, sequence diagrams, class diagrams, ER models, state machines, and C4 architecture diagrams with PNG/SVG export.
- **Design & UI Studio:** Contrast ratio calculator (WCAG 2.1 compliance), color palette generator, Tailwind CSS class builder, and responsive layout previewer.
- **Developer Swiss-Army Toolkit:** Hash generator (MD5, SHA-1, SHA-256, SHA-512), JWT decoder with signature validation, Base64 encoder/decoder, URL parser, GUID/UUID v4 generator, and Cron expression builder.

### 4. 🐳 DevOps, Infrastructure & System Tools
- **Docker Manager:** Inspect local Docker containers, images, volumes, and networks with real-time log streaming and one-click start/stop/restart commands.
- **NGINX Studio:** Configuration syntax validator, reverse proxy upstream visualizer, SSL certificate expiration inspector, and automated configuration generator.
- **Kafka & Messaging Inspector:** Cluster connection tester, topic explorer, consumer group lag monitor, and message producer/consumer simulator.
- **Redis Studio & In-Memory Cache:** Key browser, memory usage analyzer, TTL inspector, slow log monitor, and CLI command execution.
- **NATS Operator:** Subject pub/sub tester, JetStream stream and consumer monitor, and latency benchmark.
- **Windows Services & Hosts Manager:** System-level Windows services controller and hosts file editor with quick toggle presets.
- **SSH & Remote Terminal Manager:** Secure SSH key manager, remote command runner, and SFTP connection profiles.

### 5. 🏥 Healthcare Integration Studio
- **HL7 v2.x Message Studio:** Parse, validate, and generate ADT, ORU, MDM, and SIU messages with complete segment/field/component breakdown.
- **FHIR R4 Studio:** JSON/XML FHIR resource viewer, bundle inspector, and conformance validator.
- **ASTM E1381 / E1394 Analyzer:** Laboratory Instrument Data protocol analyzer for clinical analyzers and LIS interfaces.
- **Healthcare PHI De-Identifier:** Automated regex and rule-based redaction of patient names, MRNs, SSNs, phone numbers, and addresses.
- **Integration Workflow Guides:** Comprehensive architectural diagrams and real-world implementation checklists for HL7 ↔ FHIR gateways, LIS integrations, and clinical audit pipelines.

### 6. 🤖 AI Assistant, Autonomous Agents & Technical Hub
- **AI Assistant:** Multi-provider conversational engineering assistant with syntax-highlighted code output, SQL generation, and project context awareness.
- **Autonomous Agent Hub:**
  1. *Security Auditor Agent* (vulnerability and dependency scanner)
  2. *Architecture Reviewer Agent* (Clean Architecture, DDD, and SOLID validation)
  3. *Performance Profiler Agent* (bottleneck detection and memory optimization)
  4. *Test Generation Agent* (xUnit, NUnit, Vitest, Jest automated tests)
  5. *Database Migration Agent* (multi-dialect SQL migration scripts)
  6. *API Integration Agent* (client SDK and contract generator)
  7. *Refactoring & Clean Code Agent* (code smell elimination)
  8. *Healthcare Integration Agent* (HL7/FHIR mapping expert)
- **RAG Playground:** Interactive Vector Search and Retrieval-Augmented Generation simulator with document chunking strategies and semantic cosine similarity ranking.
- **Learn & Revise Knowledge Hub:** Deep-dive technical knowledge modules with real-world architecture diagrams, code examples, best practices, and interview notes for:
  - **.NET 10 & C#:** Minimal APIs, EF Core, Dapper, Async/Await, Background Services.
  - **Software Architecture:** Clean Architecture, Onion, Hexagonal, CQRS, MediatR, Event-Driven, Saga Pattern, Modular Monolith.
  - **Authentication & Security:** OAuth 2.0, OpenID Connect, JWT, Keycloak, RBAC, Claims, CSRF, XSS, SQLi.
  - **Distributed Systems & Messaging:** RabbitMQ, Kafka, NATS, Azure Service Bus, Dead Letter Queues, Idempotency.
  - **Modern Caching:** Redis, Cache-Aside, Write-Through, Invalidation, Distributed Locking.
  - **AI & Vector Databases:** LLMs, Prompt Engineering, Vector Search, Chunking & RAG.

### 7. 📁 Intelligent File Explorer & Developer Browser
- **Intelligent File Explorer:** Native navigation with Back/Forward/Up buttons, file previewing, one-click handoff to AI Copilot or Code Diff, and disk usage visualizer.
- **Custom Developer Browser:** Secure developer webview pre-configured with curated developer quick-links (GitHub, GitLab, Stack Overflow, Docker Hub, DevDocs, Bundlephobia, NPM, Crates.io, NuGet).

---

## 📦 Build & Release Artifacts

The standalone binaries and installers are located directly in the workspace:

| Artifact | Type | Description | Location |
| :--- | :--- | :--- | :--- |
| **`TDM-DEV-HELPER_Setup.exe`** | NSIS Installer | Full Windows installer with Start Menu & Desktop shortcuts | [`./TDM-DEV-HELPER_Setup.exe`](file:///D:/WORK%20ZONE/MY%20PROJ/DEV%20HELPER%20TOOL/DEVHELPER/TDM-DEV-HELPER_Setup.exe) |
| **`TDM-DEV-HELPER_Standalone.exe`** | Portable Binary | Standalone executable, run anywhere without installation | [`./TDM-DEV-HELPER_Standalone.exe`](file:///D:/WORK%20ZONE/MY%20PROJ/DEV%20HELPER%20TOOL/DEVHELPER/TDM-DEV-HELPER_Standalone.exe) |
| **`TDM-DEV-HELPER_0.1.0_x64_en-US.msi`** | Windows MSI | Enterprise Windows Installer package | [`src-tauri/target/release/bundle/msi/`](file:///D:/WORK%20ZONE/MY%20PROJ/DEV%20HELPER%20TOOL/DEVHELPER/src-tauri/target/release/bundle/msi/TDM-DEV-HELPER_0.1.0_x64_en-US.msi) |

---

## 🚀 Getting Started & Development

### Prerequisites
- **Node.js:** `>= 18.0.0` (Tested on Node 22+)
- **Rust:** `>= 1.77.2` (via [rustup.rs](https://rustup.rs))
- **OS:** Windows 10 (1809+) or Windows 11 (64-bit) with Microsoft Edge WebView2

### Local Setup
```bash
# Clone the repository
git clone <repository-url>
cd DEVHELPER

# Install npm dependencies
npm install

# Run the frontend in web development mode
npm run dev

# Run the full Tauri desktop application
npm run tauri:dev

# Build production Windows EXE and installers
npm run tauri:build
```

---

## 📄 License & Attribution

Architected and developed with ❤️ by **TARAKANTA DASMOHAPATRA** ([tmohapatra111@gmail.com](mailto:tmohapatra111@gmail.com)).  
All rights reserved © 2026.
