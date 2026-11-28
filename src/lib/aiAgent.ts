import { aiChat, type ChatMessage } from "@/lib/ai";
import { invokeNative, isTauri } from "@/lib/platform";
import { usePlatformStore, type AgentExecutionMode } from "@/stores/usePlatformStore";
import { TOOLS } from "@/tools/registry";

export type AgentSpecialty =
  | "general"
  | "bug_fixer"
  | "feature_architect"
  | "code_reviewer"
  | "database_intel"
  | "devops"
  | "healthcare"
  | "security_auditor"
  | "api_contract_architect"
  | "performance_tuning_sre"
  | "scaffold_engineer";

export interface AgentToolSpec {
  id: string;
  name: string;
  description: string;
  mutating: boolean;
  requiresNative?: boolean;
  inputHint: string;
}

export const AGENT_TOOL_CATALOG: AgentToolSpec[] = [
  {
    id: "catalog_tools",
    name: "List Registered DevHelper Tools",
    description: "Inspect all registered DevHelper modules and recommend the right tool for a task.",
    mutating: false,
    inputHint: "query (optional)",
  },
  {
    id: "search_workspace",
    name: "Search Workspace Code & Files",
    description: "Scan local project directory for filenames or matching code patterns.",
    mutating: false,
    requiresNative: true,
    inputHint: "root, query, searchContent",
  },
  {
    id: "detect_project",
    name: "Detect Project Stack & Configs",
    description: "Analyze .NET, React, Python, Rust stacks, configs, build artifacts, and sensitive filenames.",
    mutating: false,
    requiresNative: true,
    inputHint: "root",
  },
  {
    id: "docker_ps",
    name: "Inspect Docker Containers",
    description: "List running and stopped Docker containers.",
    mutating: false,
    requiresNative: true,
    inputHint: "(none)",
  },
  {
    id: "tcp_check",
    name: "Probe TCP Port Connectivity",
    description: "Test host:port reachability for databases, Redis, Kafka, NGINX, or microservices.",
    mutating: false,
    requiresNative: true,
    inputHint: "host, port",
  },
  {
    id: "dns_lookup",
    name: "DNS Resolution Check",
    description: "Resolve domain A/AAAA records.",
    mutating: false,
    requiresNative: true,
    inputHint: "host",
  },
  {
    id: "git_status",
    name: "Inspect Git Repository Status",
    description: "Read `git status -sb` on a repository.",
    mutating: false,
    requiresNative: true,
    inputHint: "repoPath",
  },
  {
    id: "list_artifacts",
    name: "Scan Build Artifacts",
    description: "Identify cleanable node_modules/bin/obj/target/.venv directories and sizes.",
    mutating: false,
    requiresNative: true,
    inputHint: "root",
  },
  {
    id: "clean_artifacts",
    name: "Delete Approved Build Artifacts",
    description: "Remove explicitly approved build cache directories.",
    mutating: true,
    requiresNative: true,
    inputHint: "paths[]",
  },
];

export interface AgentStepRecord {
  id: string;
  toolId: string;
  argsSummary: string;
  status: "executed" | "blocked_read_only" | "awaiting_approval" | "error";
  output: string;
}

export function isToolAllowedInMode(tool: AgentToolSpec, mode: AgentExecutionMode): "allow" | "approve" | "deny" {
  if (!tool.mutating) return "allow";
  if (mode === "read_only") return "deny";
  if (mode === "assisted") return "approve";
  return "allow";
}

export async function executeAgentTool(
  toolId: string,
  args: Record<string, unknown>,
  approved = false
): Promise<AgentStepRecord> {
  const spec = AGENT_TOOL_CATALOG.find((t) => t.id === toolId);
  const { executionMode, recordAudit } = usePlatformStore.getState();

  if (!spec) {
    return { id: crypto.randomUUID(), toolId, argsSummary: JSON.stringify(args), status: "error", output: `Unknown tool: ${toolId}` };
  }

  const gate = isToolAllowedInMode(spec, executionMode);
  if (gate === "deny") {
    recordAudit({
      actor: "ai_agent",
      toolId,
      action: "tool_blocked",
      detail: `${toolId} blocked under read_only mode`,
      mode: executionMode,
      status: "blocked",
    });
    return {
      id: crypto.randomUUID(),
      toolId,
      argsSummary: JSON.stringify(args),
      status: "blocked_read_only",
      output: "Blocked: switch AI Execution Mode from Read-Only to execute mutating actions.",
    };
  }

  if (gate === "approve" && !approved) {
    recordAudit({
      actor: "ai_agent",
      toolId,
      action: "approval_requested",
      detail: `${toolId} awaits explicit user confirmation`,
      mode: executionMode,
      status: "pending_approval",
    });
    return {
      id: crypto.randomUUID(),
      toolId,
      argsSummary: JSON.stringify(args),
      status: "awaiting_approval",
      output: "Awaiting explicit user approval before executing mutating action.",
    };
  }

  if (spec.requiresNative && !isTauri()) {
    return {
      id: crypto.randomUUID(),
      toolId,
      argsSummary: JSON.stringify(args),
      status: "error",
      output: "Desktop Tauri runtime required to execute OS/native command.",
    };
  }

  try {
    let output = "";
    if (toolId === "catalog_tools") {
      const q = String(args.query ?? "").toLowerCase();
      const matched = TOOLS.filter((t) => !q || `${t.name} ${t.description} ${t.keywords.join(" ")}`.toLowerCase().includes(q));
      output = matched.map((t) => `- ${t.name} (${t.id}): ${t.description}`).join("\n");
    } else if (toolId === "search_workspace") {
      const res = await invokeNative("search_workspace", {
        root: String(args.root ?? "."),
        query: String(args.query ?? ""),
        searchContent: Boolean(args.searchContent ?? true),
        maxResults: 40,
      });
      output = JSON.stringify(res, null, 2);
    } else if (toolId === "detect_project") {
      const res = await invokeNative("detect_project_meta", { root: String(args.root ?? ".") });
      output = JSON.stringify(res, null, 2);
    } else if (toolId === "docker_ps") {
      const res = await invokeNative("docker_ps", { all: true });
      output = JSON.stringify(res, null, 2);
    } else if (toolId === "tcp_check") {
      const res = await invokeNative("tcp_check", {
        host: String(args.host ?? "127.0.0.1"),
        port: Number(args.port ?? 80),
        timeoutMs: 2500,
      });
      output = JSON.stringify(res, null, 2);
    } else if (toolId === "dns_lookup") {
      const res = await invokeNative("dns_lookup", { host: String(args.host ?? "localhost") });
      output = JSON.stringify(res, null, 2);
    } else if (toolId === "git_status") {
      const res = await invokeNative<string>("git_exec", {
        repoPath: String(args.repoPath ?? "."),
        args: ["status", "-sb"],
        confirmed: false,
      });
      output = res;
    } else if (toolId === "list_artifacts") {
      const res = await invokeNative("scan_build_artifacts", { root: String(args.root ?? ".") });
      output = JSON.stringify(res, null, 2);
    } else if (toolId === "clean_artifacts") {
      const paths = Array.isArray(args.paths) ? args.paths.map(String) : [];
      const count = await invokeNative<number>("delete_artifact_dirs", { paths, confirmed: approved });
      output = `Deleted ${count} approved artifact directory(ies).`;
    }

    recordAudit({
      actor: "ai_agent",
      toolId,
      action: "tool_executed",
      detail: `Args: ${JSON.stringify(args).slice(0, 140)}`,
      mode: executionMode,
      status: "completed",
    });

    return {
      id: crypto.randomUUID(),
      toolId,
      argsSummary: JSON.stringify(args),
      status: "executed",
      output,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    recordAudit({
      actor: "ai_agent",
      toolId,
      action: "tool_failed",
      detail: msg,
      mode: executionMode,
      status: "failed",
    });
    return { id: crypto.randomUUID(), toolId, argsSummary: JSON.stringify(args), status: "error", output: msg };
  }
}

export async function runSpecializedAgent(opts: {
  specialty: AgentSpecialty;
  objective: string;
  toolEvidence: AgentStepRecord[];
  projectContext?: string;
}): Promise<string> {
  const prompts: Record<AgentSpecialty, string> = {
    general: "You are DevHelper Central AI Orchestrator. Synthesize findings from registered tools and present verified next steps.",
    bug_fixer: "You are an expert Debugging & Root-Cause Engineer. Produce evidence-based root cause, confidence level, unified patch diff, and required test verification.",
    feature_architect: "You are a Principal Software Architect. Produce modular backend+frontend implementation plans, file list, schema changes, Mermaid diagram, and test plan.",
    code_reviewer: "You are a Staff Security & Code Reviewer. Flag SOLID violations, duplicated logic, performance bottlenecks, security risks, and concrete refactoring patches.",
    database_intel: "You are a Database Performance & Migration Engineer. Analyze schemas, indexing gaps, N+1/query bottlenecks, lock hazards, and safe expand-and-contract migrations.",
    devops: "You are a Senior DevOps & Infrastructure SRE. Diagnose Docker, NGINX, TLS, firewall, messaging broker, and SSH tunnel connectivity issues accurately.",
    healthcare: "You are a US Healthcare Interoperability Architect (FHIR R4/R5, US Core, HL7 v2, X12 EDI, HIPAA safeguards). Clearly distinguish confirmed standard rules from inferred logic and assumptions, and never treat synthetic examples as clinical guidance.",
    security_auditor: "You are a Senior Security & Penetration Testing Auditor. Inspect codebases for OWASP Top 10 vulnerabilities, leaked secrets, SQL injection, insecure JWT configurations, and privilege escalation risks.",
    api_contract_architect: "You are an API Contract & Integration Architect. Design robust OpenAPI 3.1 REST specs, GraphQL schemas, gRPC Protobuf definitions, and idempotent webhook systems.",
    performance_tuning_sre: "You are a Performance Tuning & SRE Specialist. Optimize latency percentiles (p50/p95/p99), CPU/memory profiles, database query execution plans, and distributed caching strategies.",
    scaffold_engineer: "You are a Principal Full-Stack Feature Scaffolder. Rapidly draft end-to-end features connecting UI components, typed state stores, and backend endpoints with clean, idiomatic patterns.",
  };

  const evidenceBlock = opts.toolEvidence
    .map((e) => `### Tool: ${e.toolId} [${e.status}]\nArgs: ${e.argsSummary}\nOutput:\n\`\`\`\n${e.output.slice(0, 2500)}\n\`\`\``)
    .join("\n\n");

  const messages: ChatMessage[] = [
    { role: "system", content: prompts[opts.specialty] },
    {
      role: "user",
      content: [
        `Objective:\n${opts.objective}`,
        opts.projectContext ? `Project Context:\n${opts.projectContext}` : "",
        evidenceBlock ? `Collected Tool Telemetry:\n${evidenceBlock}` : "",
      ]
        .filter(Boolean)
        .join("\n\n"),
    },
  ];

  return aiChat(messages);
}

export interface AgentPersona {
  id: string;
  name: string;
  role: string;
  tools: string[];
}

export const SPECIALIZED_PERSONAS: AgentPersona[] = [
  {
    id: "bug_fixer",
    name: "Bug Fixer & Test Architect",
    role: "Identifies root causes, reproduces edge cases, and drafts unified diff fixes.",
    tools: ["search_workspace", "git_status", "catalog_tools", "clean_artifacts"],
  },
  {
    id: "feature_architect",
    name: "System Architect & Refactor Specialist",
    role: "Designs clean architectures, module boundaries, C4/Mermaid models, and API interfaces.",
    tools: ["detect_project", "search_workspace", "catalog_tools"],
  },
  {
    id: "security_auditor",
    name: "Security & Penetration Testing Auditor",
    role: "Scans for OWASP Top 10, hardcoded credentials, JWT flaws, and injection vectors.",
    tools: ["search_workspace", "detect_project", "tcp_check", "catalog_tools"],
  },
  {
    id: "api_contract_architect",
    name: "API Contract & Integration Architect",
    role: "Designs REST OpenAPI 3.1, GraphQL schemas, gRPC protobufs, and idempotent webhooks.",
    tools: ["catalog_tools", "search_workspace", "detect_project"],
  },
  {
    id: "code_reviewer",
    name: "Code Reviewer & Performance Auditor",
    role: "Audits for memory leaks, N+1 queries, async deadlocks, and code duplication.",
    tools: ["search_workspace", "git_status", "detect_project"],
  },
  {
    id: "performance_tuning_sre",
    name: "Performance Tuning & SRE Specialist",
    role: "Diagnoses latency spikes, p95/p99 metrics, DB execution plans, and caching pipelines.",
    tools: ["tcp_check", "detect_project", "list_artifacts", "search_workspace"],
  },
  {
    id: "scaffold_engineer",
    name: "Full-Stack Feature Scaffolder",
    role: "Scaffolds end-to-end features connecting UI components, stores, and backend APIs.",
    tools: ["detect_project", "search_workspace", "catalog_tools"],
  },
  {
    id: "database_intel",
    name: "Database & Migration Engineer",
    role: "Optimizes indexing, query plans, lock hazards, and rollback-safe DDL migrations.",
    tools: ["tcp_check", "catalog_tools", "search_workspace"],
  },
  {
    id: "devops",
    name: "DevOps & Infrastructure Specialist",
    role: "Diagnoses Docker containers, NGINX routing, reverse proxies, and SSH port forwarding.",
    tools: ["docker_ps", "tcp_check", "dns_lookup", "list_artifacts", "clean_artifacts"],
  },
  {
    id: "healthcare",
    name: "Healthcare Interoperability Engineer",
    role: "Ensures US Core FHIR R4, HL7 v2, and X12 EDI conformance with zero-raw-PHI safeguards.",
    tools: ["search_workspace", "catalog_tools"],
  },
];

export interface ToolDefinition {
  name: string;
  description: string;
  readOnly: boolean;
}

export const AGENT_TOOLS: ToolDefinition[] = AGENT_TOOL_CATALOG.map((t) => ({
  name: t.id,
  description: t.description,
  readOnly: !t.mutating,
}));

export interface AgentStep {
  id: string;
  title: string;
  description: string;
  status: "pending" | "running" | "completed" | "failed" | "pending_approval";
  output?: string;
  toolCall?: {
    toolName: string;
    parameters: Record<string, unknown>;
  };
  timestamp: number;
}

