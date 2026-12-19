import type { ReactNode } from "react";
import type { CategoryId } from "@/tools/types";
import { CATEGORY_COLORS } from "@/tools/categoryColors";
import { useVisualStore } from "@/stores/useVisualStore";
import { cn } from "@/lib/utils";

export type VisualArchetype =
  | "ast-json"
  | "code-diff"
  | "sql-er"
  | "api-mesh"
  | "browser-dom"
  | "security-pki"
  | "healthcare-ecg"
  | "git-dag"
  | "container-mesh"
  | "ci-pipeline"
  | "diagnostics-flame"
  | "messaging-broker"
  | "ai-neural"
  | "testing-bench"
  | "map-topo"
  | "multimedia-wave"
  | "cron-clock"
  | "regex-nfa"
  | "design-golden"
  | "terminal-tree"
  | "tabular-grid"
  | "learn-constellation";

export interface ToolVisualSpec {
  archetype: VisualArchetype;
  label: string;
}

const TOOL_VISUALS: Record<string, ToolVisualSpec> = {
  // Learn & devchoice
  "learn-hub": { archetype: "learn-constellation", label: "SPACED RECALL · GRAPH" },
  "devchoice-advisor": { archetype: "design-golden", label: "ARCHITECT · STACK MATRIX" },
  "devchoice-compare": { archetype: "code-diff", label: "TRADEOFF · BENCHMARK" },
  "devchoice-patterns": { archetype: "ci-pipeline", label: "RELIABILITY · BLUEPRINTS" },
  "devchoice-product": { archetype: "api-mesh", label: "PRODUCT · SAAS SYSTEM" },
  "devchoice-production": { archetype: "diagnostics-flame", label: "PRODUCTION · SRE OPS" },
  // Data & Code
  "json-formatter": { archetype: "ast-json", label: "JSON AST · JSONPATH" },
  "json-diff": { archetype: "code-diff", label: "STRUCTURAL DIFF · PATCH" },
  "json-to-csharp": { archetype: "ast-json", label: "POCO · RECORD GEN" },
  "xml-tools": { archetype: "ast-json", label: "XML DOM · XSD" },
  "yaml-tools": { archetype: "ast-json", label: "YAML · KEY TREE" },
  "sql-formatter": { archetype: "sql-er", label: "SQL AST · DIALECT" },
  "dev-toolkit": { archetype: "ast-json", label: "SYNTAX TRANSFORM" },
  "code-diff": { archetype: "code-diff", label: "UNIFIED DIFF · HUNKS" },
  "diagram-studio": { archetype: "design-golden", label: "UML · TOPOLOGY CANVAS" },
  "schema-validator": { archetype: "ast-json", label: "SCHEMA DRAFT-2020" },
  "tabular-pdf": { archetype: "tabular-grid", label: "COLUMNAR · PDF MATRIX" },
  // Database
  "database-toolkit": { archetype: "sql-er", label: "RELATIONAL · QUERY PLAN" },
  "er-migration": { archetype: "sql-er", label: "ER SCHEMA · DDL MIGRATE" },
  // API
  "api-tester": { archetype: "api-mesh", label: "HTTP/2 · REST TRACE" },
  "websocket-tester": { archetype: "api-mesh", label: "WS/WSS · DUPLEX FRAMES" },
  "environments": { archetype: "api-mesh", label: "ENV · VAR MATRIX" },
  "openapi": { archetype: "api-mesh", label: "OPENAPI 3.1 · SPEC" },
  "mock-server": { archetype: "api-mesh", label: "LOCAL EDGE · MOCK STUBS" },
  "grpc-studio": { archetype: "api-mesh", label: "GRPC · PROTOBUF RPC" },
  "graphql-explorer": { archetype: "api-mesh", label: "GRAPHQL · RESOLVER DAG" },
  "http-proxy": { archetype: "api-mesh", label: "MITM PROXY · TRAFFIC" },
  "tcp-sse-workbench": { archetype: "api-mesh", label: "TCP SOCKET · SSE STREAM" },
  // Testing
  "test-data-generator": { archetype: "testing-bench", label: "SYNTHETIC · FIXTURES" },
  "load-benchmarker": { archetype: "testing-bench", label: "RPS · P95 / P99 LATENCY" },
  "task-runner": { archetype: "testing-bench", label: "SUITE · ASSERTION RUN" },
  // Healthcare
  "hl7-toolkit": { archetype: "healthcare-ecg", label: "HL7 V2 · MSH / OBX" },
  "fhir-toolkit": { archetype: "healthcare-ecg", label: "FHIR R4 · BUNDLE GRAPH" },
  "astm-toolkit": { archetype: "healthcare-ecg", label: "ASTM E1381 · ANALYZER" },
  "healthcare-deidentifier": { archetype: "healthcare-ecg", label: "HIPAA SAFE HARBOR" },
  "medical-text-utility": { archetype: "healthcare-ecg", label: "CLINICAL NLP · CODING" },
  "soap-tester": { archetype: "healthcare-ecg", label: "SOAP · WSDL ENVELOPE" },
  "healthcare-studio": { archetype: "healthcare-ecg", label: "CLINICAL PIPELINE · ECG" },
  // Security
  "jwt-decoder": { archetype: "security-pki", label: "JWT · HDR . PAY . SIG" },
  "security-toolkit": { archetype: "security-pki", label: "CRYPTO · HMAC / HASH" },
  "env-vault": { archetype: "security-pki", label: "AES-GCM · SECRET VAULT" },
  "auth-debugger": { archetype: "security-pki", label: "OIDC · PKCE FLOW" },
  // Quick
  "guid-generator": { archetype: "cron-clock", label: "UUID V4 / V7 · ENTROPY" },
  "unix-timestamp": { archetype: "cron-clock", label: "UTC · UNIX EPOCH" },
  "base64": { archetype: "ast-json", label: "RFC 4648 · BITSTREAM" },
  "url-tools": { archetype: "ast-json", label: "RFC 3986 · QUERY PARSE" },
  "regex-tester": { archetype: "regex-nfa", label: "REGEX · NFA AUTOMATON" },
  "cron": { archetype: "cron-clock", label: "CRON · NEXT SCHEDULE" },
  "design-toolkit": { archetype: "design-golden", label: "COLOR · GOLDEN RATIO" },
  "scratchpad": { archetype: "terminal-tree", label: "LOCAL NOTES · BUFFER" },
  // DevOps
  "docker": { archetype: "container-mesh", label: "DOCKER · CONTAINER MESH" },
  "kubernetes": { archetype: "container-mesh", label: "K8S · POD TOPOLOGY" },
  "nginx-studio": { archetype: "container-mesh", label: "NGINX · INGRESS ROUTER" },
  "git-workbench": { archetype: "git-dag", label: "GIT · COMMIT DAG" },
  "environment-checker": { archetype: "ci-pipeline", label: "TOOLCHAIN · PREFLIGHT" },
  "config-inspector": { archetype: "ci-pipeline", label: "CONFIG · EFFECTIVE DIFF" },
  "workspace-cleaner": { archetype: "ci-pipeline", label: "DISK · ARTIFACT PRUNE" },
  "ssh-manager": { archetype: "ci-pipeline", label: "SSH · TUNNEL HOSTS" },
  "win-services-hosts": { archetype: "ci-pipeline", label: "SERVICES · HOSTS ACL" },
  "workflow-builder": { archetype: "ci-pipeline", label: "PIPELINE · TASK GRAPH" },
  "release-gate": { archetype: "ci-pipeline", label: "PRE-SHIP · RELEASE GATE" },
  // Messaging & Integration
  "redis": { archetype: "messaging-broker", label: "REDIS · IN-MEMORY KEYS" },
  "rabbitmq": { archetype: "messaging-broker", label: "AMQP · EXCHANGE / QUEUE" },
  "nats": { archetype: "messaging-broker", label: "NATS · PUBSUB / JETSTREAM" },
  "kafka-inspector": { archetype: "messaging-broker", label: "KAFKA · PARTITIONS / LAG" },
  "smtp-catcher": { archetype: "messaging-broker", label: "SMTP · LOCAL RELAY" },
  // Diagnostics
  "process-manager": { archetype: "diagnostics-flame", label: "PROC · CPU / MEMORY" },
  "network-tools": { archetype: "diagnostics-flame", label: "NET · DNS / ROUTE" },
  "log-viewer": { archetype: "diagnostics-flame", label: "LOGS · TAIL STREAM" },
  "stack-trace-analyzer": { archetype: "diagnostics-flame", label: "STACK · FRAME TRACE" },
  "context-pack": { archetype: "diagnostics-flame", label: "INCIDENT · BUNDLE" },
  "port-checker": { archetype: "diagnostics-flame", label: "PORTS · TCP LISTENERS" },
  "debug-session": { archetype: "diagnostics-flame", label: "TIMELINE · TRACE SYNC" },
  "trace-explorer": { archetype: "diagnostics-flame", label: "OTLP · SPAN WATERFALL" },
  "web-audit": { archetype: "diagnostics-flame", label: "WEB VITALS · SEO / A11Y" },
  // AI
  "ai-assistant": { archetype: "ai-neural", label: "LLM · REASONING CORE" },
  "ai-agent-hub": { archetype: "ai-neural", label: "AGENTS · TOOL ORCHESTRA" },
  "error-explainer": { archetype: "ai-neural", label: "AI · ROOT CAUSE MAP" },
  "code-explainer": { archetype: "ai-neural", label: "AI · CONTROL FLOW" },
  "api-failure-analyzer": { archetype: "ai-neural", label: "AI · FAULT TRIAGE" },
  "test-generator": { archetype: "ai-neural", label: "AI · EDGE COVERAGE" },
  "rag-playground": { archetype: "ai-neural", label: "VECTOR RAG · CHUNK INDEX" },
  "mcp-rag": { archetype: "ai-neural", label: "MCP · KNOWLEDGE INDEX" },
  // Map, Multimedia, Browser
  "map-studio": { archetype: "map-topo", label: "GEODESIC · TOPO CONTOUR" },
  "multimedia-studio": { archetype: "multimedia-wave", label: "AV · WAVEFORM SPECTRUM" },
  "custom-browser": { archetype: "browser-dom", label: "EMBEDDED · DEV VIEWPORT" },
  "browser-automation": { archetype: "browser-dom", label: "CDP · DOM AUTOMATION" },
  // Snippets, Projects, Commands
  "snippet-library": { archetype: "terminal-tree", label: "SNIPPETS · CODE VAULT" },
  "project-profiles": { archetype: "terminal-tree", label: "PROFILES · WORKSPACE" },
  "file-explorer": { archetype: "terminal-tree", label: "FS TREE · PREVIEW" },
  "code-search": { archetype: "terminal-tree", label: "RIPGREP · SYMBOL INDEX" },
  "command-cheatsheet": { archetype: "terminal-tree", label: "CLI · REFERENCE" },
  "terminal": { archetype: "terminal-tree", label: "PTY · SHELL SESSION" },
};

const CATEGORY_FALLBACK: Record<CategoryId, ToolVisualSpec> = {
  quick: { archetype: "cron-clock", label: "QUICK UTILITY" },
  learn: { archetype: "learn-constellation", label: "STUDY GRAPH" },
  devchoice: { archetype: "design-golden", label: "ARCHITECT CHOICE" },
  data: { archetype: "ast-json", label: "DATA SCHEMA" },
  api: { archetype: "api-mesh", label: "API TOPOLOGY" },
  security: { archetype: "security-pki", label: "ZERO-TRUST CRYPTO" },
  healthcare: { archetype: "healthcare-ecg", label: "CLINICAL INTEROP" },
  integration: { archetype: "messaging-broker", label: "CACHE & STORE" },
  testing: { archetype: "testing-bench", label: "LOAD & FIXTURES" },
  devops: { archetype: "container-mesh", label: "INFRA & DEPLOY" },
  database: { archetype: "sql-er", label: "SCHEMA & SQL" },
  messaging: { archetype: "messaging-broker", label: "EVENT STREAM" },
  diagnostics: { archetype: "diagnostics-flame", label: "TRACE & TELEMETRY" },
  ai: { archetype: "ai-neural", label: "NEURAL & RAG" },
  map: { archetype: "map-topo", label: "GEO CONTOUR" },
  multimedia: { archetype: "multimedia-wave", label: "MEDIA SPECTRUM" },
  browser: { archetype: "browser-dom", label: "BROWSER & DOM" },
  snippets: { archetype: "terminal-tree", label: "CODE SNIPPETS" },
  projects: { archetype: "terminal-tree", label: "WORKSPACE TREE" },
  commands: { archetype: "terminal-tree", label: "CLI SESSION" },
};

export function resolveToolVisual(toolId: string, category?: CategoryId): ToolVisualSpec {
  return TOOL_VISUALS[toolId] ?? (category ? CATEGORY_FALLBACK[category] : { archetype: "ast-json", label: "DEV TOOL" });
}

function ArchetypeMotif({ archetype, compact = false }: { archetype: VisualArchetype; compact?: boolean }): ReactNode {
  switch (archetype) {
    case "ast-json":
      return (
        <g>
          {/* Bracket syntax rails & nested AST key nodes */}
          <path d="M 790 120 C 760 120 760 175 735 190 C 760 205 760 260 790 260" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M 1090 120 C 1120 120 1120 175 1145 190 C 1120 205 1120 260 1090 260" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
          <line x1="820" y1="145" x2="960" y2="145" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          <line x1="848" y1="178" x2="1040" y2="178" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeDasharray="8 6" />
          <line x1="848" y1="210" x2="990" y2="210" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          <line x1="820" y1="242" x2="910" y2="242" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          {!compact && (
            <g className="animate-viz-float">
              <circle cx="805" cy="510" r="6" fill="currentColor" />
              <circle cx="910" cy="465" r="5" fill="currentColor" fillOpacity="0.65" />
              <circle cx="910" cy="555" r="5" fill="currentColor" fillOpacity="0.65" />
              <circle cx="1040" cy="445" r="4.5" fill="currentColor" fillOpacity="0.5" />
              <circle cx="1040" cy="495" r="4.5" fill="currentColor" fillOpacity="0.5" />
              <circle cx="1040" cy="555" r="4.5" fill="currentColor" fillOpacity="0.5" />
              <path d="M 811 510 C 855 510 855 465 905 465 M 811 510 C 855 510 855 555 905 555 M 915 465 C 975 465 975 445 1035 445 M 915 465 C 975 465 975 495 1035 495 M 915 555 H 1035" fill="none" stroke="currentColor" strokeWidth="1.5" />
            </g>
          )}
        </g>
      );

    case "code-diff":
      return (
        <g>
          {/* Side-by-side structural diff panes with patch bezier bridge */}
          <rect x="740" y="130" width="170" height="240" rx="8" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <rect x="975" y="130" width="170" height="240" rx="8" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <rect x="752" y="192" width="146" height="26" rx="4" fill="currentColor" fillOpacity="0.16" />
          <rect x="987" y="192" width="146" height="44" rx="4" fill="currentColor" fillOpacity="0.22" />
          <path d="M 910 205 C 942 205 942 214 975 214" fill="none" stroke="currentColor" strokeWidth="2" className="animate-viz-dash" strokeDasharray="6 4" />
          <line x1="760" y1="160" x2="860" y2="160" stroke="currentColor" strokeWidth="2" />
          <line x1="760" y1="250" x2="880" y2="250" stroke="currentColor" strokeWidth="2" />
          <line x1="995" y1="160" x2="1095" y2="160" stroke="currentColor" strokeWidth="2" />
          <line x1="995" y1="265" x2="1115" y2="265" stroke="currentColor" strokeWidth="2" />
          {!compact && (
            <g opacity="0.6">
              <path d="M 800 500 h 16 M 990 500 h 16 M 998 492 v 16" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
            </g>
          )}
        </g>
      );

    case "sql-er":
      return (
        <g>
          {/* Relational ER tables + 1:N crow's-foot joins */}
          <rect x="750" y="130" width="140" height="105" rx="6" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <line x1="750" y1="158" x2="890" y2="158" stroke="currentColor" strokeWidth="1.5" />
          <line x1="765" y1="178" x2="855" y2="178" stroke="currentColor" strokeWidth="1.5" />
          <line x1="765" y1="198" x2="840" y2="198" stroke="currentColor" strokeWidth="1.5" />
          <line x1="765" y1="218" x2="870" y2="218" stroke="currentColor" strokeWidth="1.5" />

          <rect x="985" y="190" width="150" height="115" rx="6" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <line x1="985" y1="218" x2="1135" y2="218" stroke="currentColor" strokeWidth="1.5" />
          <line x1="1000" y1="242" x2="1100" y2="242" stroke="currentColor" strokeWidth="1.5" />
          <line x1="1000" y1="264" x2="1080" y2="264" stroke="currentColor" strokeWidth="1.5" />

          <path d="M 890 185 H 938 V 245 H 985" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <path d="M 974 238 L 985 245 L 974 252" fill="none" stroke="currentColor" strokeWidth="1.6" />
          {!compact && (
            <g className="animate-viz-float">
              {/* Storage cylinder stack */}
              <ellipse cx="835" cy="465" rx="68" ry="18" fill="none" stroke="currentColor" strokeWidth="1.6" />
              <path d="M 767 465 V 555 C 767 565 798 573 835 573 C 872 573 903 565 903 555 V 465" fill="none" stroke="currentColor" strokeWidth="1.6" />
              <path d="M 767 510 C 767 520 798 528 835 528 C 872 528 903 520 903 510" fill="none" stroke="currentColor" strokeWidth="1.4" />
            </g>
          )}
        </g>
      );

    case "api-mesh":
      return (
        <g>
          {/* Gateway mesh & latency radar rings */}
          <circle cx="965" cy="310" r="145" fill="none" stroke="currentColor" strokeWidth="1" strokeDasharray="4 6" className="animate-viz-spin-slow" />
          <circle cx="965" cy="310" r="92" fill="none" stroke="currentColor" strokeWidth="1.4" strokeDasharray="10 6" />
          <circle cx="965" cy="310" r="16" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="2" />
          <circle cx="800" cy="210" r="11" fill="none" stroke="currentColor" strokeWidth="2" />
          <circle cx="1115" cy="205" r="11" fill="none" stroke="currentColor" strokeWidth="2" />
          <circle cx="1105" cy="435" r="11" fill="none" stroke="currentColor" strokeWidth="2" />
          <circle cx="815" cy="425" r="11" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="M 810 216 Q 890 250 950 302 M 1105 212 Q 1035 252 980 302 M 978 320 Q 1045 370 1095 426 M 950 318 Q 885 375 824 416" fill="none" stroke="currentColor" strokeWidth="1.6" strokeDasharray="7 5" className="animate-viz-dash" />
        </g>
      );

    case "browser-dom":
      return (
        <g>
          {/* Viewport chrome wireframe + selector crosshair + step pipeline */}
          <rect x="740" y="135" width="400" height="245" rx="12" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <line x1="740" y1="175" x2="1140" y2="175" stroke="currentColor" strokeWidth="1.4" />
          <circle cx="764" cy="155" r="4" fill="currentColor" />
          <circle cx="780" cy="155" r="4" fill="currentColor" />
          <circle cx="796" cy="155" r="4" fill="currentColor" />
          <rect x="820" y="147" width="230" height="16" rx="4" fill="currentColor" fillOpacity="0.12" />
          {/* DOM hierarchy & targeting crosshair */}
          <rect x="765" y="198" width="150" height="150" rx="6" fill="none" stroke="currentColor" strokeWidth="1.3" strokeDasharray="5 4" />
          <circle cx="1030" cy="272" r="34" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <line x1="984" y1="272" x2="1076" y2="272" stroke="currentColor" strokeWidth="1.3" />
          <line x1="1030" y1="226" x2="1030" y2="318" stroke="currentColor" strokeWidth="1.3" />
          <circle cx="1030" cy="272" r="6" fill="currentColor" />
          {!compact && (
            <g>
              <line x1="775" y1="470" x2="1115" y2="470" stroke="currentColor" strokeWidth="1.6" strokeDasharray="8 6" className="animate-viz-dash" />
              {[775, 888, 1002, 1115].map((x) => (
                <circle key={x} cx={x} cy={470} r="9" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.8" />
              ))}
            </g>
          )}
        </g>
      );

    case "security-pki":
      return (
        <g>
          {/* Shield & JWT concentric tri-segment ring */}
          <path d="M 960 135 L 1065 178 V 270 C 1065 342 1020 398 960 426 C 900 398 855 342 855 270 V 178 Z" fill="none" stroke="currentColor" strokeWidth="2" />
          <circle cx="960" cy="268" r="66" fill="none" stroke="currentColor" strokeWidth="2.5" strokeDasharray="110 22" className="animate-viz-spin-slow" />
          <circle cx="960" cy="268" r="42" fill="none" stroke="currentColor" strokeWidth="1.6" strokeDasharray="6 5" />
          <rect x="945" y="258" width="30" height="24" rx="4" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <path d="M 951 258 V 249 A 9 9 0 0 1 969 249 V 258" fill="none" stroke="currentColor" strokeWidth="1.8" />
        </g>
      );

    case "healthcare-ecg":
      return (
        <g>
          {/* Clinical ECG grid + PQRST physiological tracing */}
          {!compact && (
            <g opacity="0.35">
              {[180, 220, 260, 300, 340, 380].map((y) => (
                <line key={y} x1="680" y1={y} x2="1170" y2={y} stroke="currentColor" strokeWidth="0.8" />
              ))}
              {[720, 780, 840, 900, 960, 1020, 1080, 1140].map((x) => (
                <line key={x} x1={x} y1="160" x2={x} y2="410" stroke="currentColor" strokeWidth="0.8" />
              ))}
            </g>
          )}
          <path
            d="M 680 300 H 775 L 792 278 L 806 300 H 832 L 844 326 L 864 185 L 882 365 L 896 300 H 932 Q 950 268 968 300 H 1028 L 1044 278 L 1058 300 H 1084 L 1096 324 L 1114 205 L 1130 350 L 1142 300 H 1180"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="animate-viz-dash"
            strokeDasharray="18 5"
          />
          {/* Medical cross motif */}
          <path d="M 1050 480 h 28 v 28 h 28 v 28 h -28 v 28 h -28 v -28 h -28 v -28 h 28 z" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.5" />
        </g>
      );

    case "git-dag":
      return (
        <g>
          {/* Multi-lane Git commit DAG with branch/merge curves */}
          <line x1="820" y1="120" x2="820" y2="560" stroke="currentColor" strokeWidth="2.2" />
          <path d="M 820 210 C 820 250 930 245 930 295 V 410 C 930 455 820 455 820 495" fill="none" stroke="currentColor" strokeWidth="2.2" />
          <path d="M 930 295 C 930 335 1035 335 1035 380 V 450 C 1035 495 930 475 820 530" fill="none" stroke="currentColor" strokeWidth="1.8" strokeDasharray="7 4" />
          {[155, 210, 345, 495, 535].map((y) => (
            <circle key={y} cx="820" cy={y} r="8" fill="currentColor" fillOpacity="0.28" stroke="currentColor" strokeWidth="2" />
          ))}
          {[295, 360, 410].map((y) => (
            <circle key={y} cx="930" cy={y} r="7" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="2" />
          ))}
          <circle cx="1035" cy="395" r="7" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="2" />
        </g>
      );

    case "container-mesh":
      return (
        <g>
          {/* Hexagonal Kubernetes/Docker pod honeycomb cluster */}
          {[
            [860, 210],
            [955, 210],
            [907, 290],
            [1002, 290],
            [860, 370],
            [955, 370],
            [1050, 210],
          ].map(([cx, cy], idx) => (
            <polygon
              key={idx}
              points={`${cx},${cy - 42} ${cx + 36},${cy - 21} ${cx + 36},${cy + 21} ${cx},${cy + 42} ${cx - 36},${cy + 21} ${cx - 36},${cy - 21}`}
              fill="currentColor"
              fillOpacity={idx === 2 ? "0.2" : "0.08"}
              stroke="currentColor"
              strokeWidth="1.7"
            />
          ))}
        </g>
      );

    case "ci-pipeline":
      return (
        <g>
          {/* Stage-gate pipeline flow */}
          <path d="M 735 265 H 1140" stroke="currentColor" strokeWidth="2" strokeDasharray="8 5" className="animate-viz-dash" />
          {[
            [770, 265, true],
            [885, 205, false],
            [885, 325, false],
            [1005, 265, true],
            [1110, 265, false],
          ].map(([cx, cy, solid], idx) => (
            <g key={idx}>
              <rect x={(cx as number) - 26} y={(cy as number) - 20} width="52" height="40" rx="8" fill="currentColor" fillOpacity={solid ? "0.24" : "0.1"} stroke="currentColor" strokeWidth="1.8" />
            </g>
          ))}
          <path d="M 796 265 C 835 265 835 205 859 205 M 796 265 C 835 265 835 325 859 325 M 911 205 C 950 205 950 265 979 265 M 911 325 C 950 325 950 265 979 265" fill="none" stroke="currentColor" strokeWidth="1.6" />
        </g>
      );

    case "diagnostics-flame":
      return (
        <g>
          {/* Flamegraph waterfall span bars + telemetry wave */}
          {[
            [740, 170, 390],
            [740, 206, 220],
            [970, 206, 150],
            [765, 242, 130],
            [905, 242, 85],
            [1005, 242, 95],
            [785, 278, 88],
          ].map(([x, y, w], idx) => (
            <rect key={idx} x={x} y={y} width={w} height="26" rx="4" fill="currentColor" fillOpacity={0.14 + (idx % 3) * 0.06} stroke="currentColor" strokeWidth="1.4" />
          ))}
          <polyline
            points="730,455 770,455 790,415 812,485 836,438 860,455 910,455 935,395 958,490 982,442 1015,455 1135,455"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </g>
      );

    case "messaging-broker":
      return (
        <g>
          {/* Partitioned message lanes + consumer group fan-out */}
          {[195, 255, 315].map((y, lane) => (
            <g key={y}>
              <rect x="815" y={y - 16} width="225" height="32" rx="6" fill="none" stroke="currentColor" strokeWidth="1.6" />
              {[0, 1, 2, 3, 4].map((slot) => (
                <rect key={slot} x={828 + slot * 42} y={y - 8} width="28" height="16" rx="3" fill="currentColor" fillOpacity={slot <= lane + 1 ? "0.26" : "0.1"} />
              ))}
            </g>
          ))}
          <circle cx="745" cy="255" r="14" fill="currentColor" fillOpacity="0.24" stroke="currentColor" strokeWidth="1.8" />
          <path d="M 759 255 C 785 255 785 195 815 195 M 759 255 H 815 M 759 255 C 785 255 785 315 815 315" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <circle cx="1115" cy="215" r="11" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="1115" cy="295" r="11" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <path d="M 1040 195 H 1075 L 1104 212 M 1040 255 H 1075 L 1104 292 M 1040 315 H 1075 L 1104 298" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="6 4" className="animate-viz-dash" />
        </g>
      );

    case "ai-neural":
      return (
        <g className="animate-viz-float">
          {/* 3-layer Neural / RAG Vector constellation */}
          {[
            [785, 190, 920, 165],
            [785, 190, 920, 255],
            [785, 190, 920, 345],
            [785, 310, 920, 165],
            [785, 310, 920, 255],
            [785, 310, 920, 345],
            [920, 165, 1070, 220],
            [920, 255, 1070, 220],
            [920, 345, 1070, 220],
            [920, 165, 1070, 320],
            [920, 255, 1070, 320],
            [920, 345, 1070, 320],
          ].map(([x1, y1, x2, y2], idx) => (
            <line key={idx} x1={x1} y1={y1} x2={x2} y2={y2} stroke="currentColor" strokeWidth="1.2" opacity="0.7" />
          ))}
          {[
            [785, 190],
            [785, 310],
            [920, 165],
            [920, 255],
            [920, 345],
            [1070, 220],
            [1070, 320],
          ].map(([cx, cy], idx) => (
            <circle key={idx} cx={cx} cy={cy} r="10" fill="currentColor" fillOpacity="0.25" stroke="currentColor" strokeWidth="2" />
          ))}
        </g>
      );

    case "testing-bench":
      return (
        <g>
          {/* Throughput bell/ramp curve + p95 histogram */}
          {[140, 200, 270, 225, 175, 115, 75].map((h, idx) => (
            <rect key={idx} x={775 + idx * 46} y={420 - h} width="28" height={h} rx="4" fill="currentColor" fillOpacity={0.14 + (idx === 2 ? 0.14 : 0)} stroke="currentColor" strokeWidth="1.4" />
          ))}
          <path d="M 755 380 Q 860 155 960 220 T 1130 390" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        </g>
      );

    case "map-topo":
      return (
        <g>
          {/* Topographic contour isolines + geodesic arc + waypoint pin */}
          {[0, 1, 2, 3].map((ring) => (
            <path
              key={ring}
              d={`M ${760 + ring * 26} 310 C ${780 + ring * 18} ${170 + ring * 22}, ${1030 - ring * 22} ${150 + ring * 26}, ${1095 - ring * 26} ${295} C ${1125 - ring * 28} ${425 - ring * 22}, ${820 + ring * 22} ${455 - ring * 26}, ${760 + ring * 26} 310 Z`}
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
            />
          ))}
          <path d="M 800 355 Q 940 165 1075 265" fill="none" stroke="currentColor" strokeWidth="2.2" strokeDasharray="7 5" className="animate-viz-dash" />
          <circle cx="800" cy="355" r="7" fill="currentColor" />
          <circle cx="1075" cy="265" r="9" fill="currentColor" fillOpacity="0.28" stroke="currentColor" strokeWidth="2" />
        </g>
      );

    case "multimedia-wave":
      return (
        <g>
          {/* Harmonic sine interference + audio equalizer spectrum */}
          <path d="M 725 255 Q 785 150 845 255 T 965 255 T 1085 255 T 1165 255" fill="none" stroke="currentColor" strokeWidth="2.4" />
          <path d="M 725 255 Q 785 340 845 255 T 965 255 T 1085 255 T 1165 255" fill="none" stroke="currentColor" strokeWidth="1.6" strokeDasharray="6 4" />
          {[42, 86, 60, 110, 74, 96, 52, 120, 68, 44].map((h, idx) => (
            <rect key={idx} x={755 + idx * 38} y={465 - h} width="18" height={h} rx="4" fill="currentColor" fillOpacity="0.24" />
          ))}
        </g>
      );

    case "cron-clock":
      return (
        <g>
          {/* Orbital cron dials & tick indices */}
          <circle cx="955" cy="285" r="130" fill="none" stroke="currentColor" strokeWidth="1.6" strokeDasharray="3 9" />
          <circle cx="955" cy="285" r="96" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="65 18" className="animate-viz-spin-slow" />
          <circle cx="955" cy="285" r="56" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <line x1="955" y1="285" x2="955" y2="215" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
          <line x1="955" y1="285" x2="1010" y2="305" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          <circle cx="955" cy="285" r="6" fill="currentColor" />
        </g>
      );

    case "regex-nfa":
      return (
        <g>
          {/* Finite-state automaton q0 -> q1 -> (q2) */}
          <circle cx="775" cy="285" r="24" fill="none" stroke="currentColor" strokeWidth="2" />
          <circle cx="930" cy="285" r="24" fill="none" stroke="currentColor" strokeWidth="2" />
          <circle cx="1085" cy="285" r="26" fill="none" stroke="currentColor" strokeWidth="2" />
          <circle cx="1085" cy="285" r="19" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.6" />
          <path d="M 799 285 H 906 M 954 285 H 1059" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <path d="M 915 262 C 915 205 945 205 945 262" fill="none" stroke="currentColor" strokeWidth="1.8" strokeDasharray="5 4" className="animate-viz-dash" />
        </g>
      );

    case "design-golden":
      return (
        <g>
          {/* Golden-ratio grid rectangles & Fibonacci spiral */}
          <rect x="770" y="155" width="340" height="210" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <line x1="980" y1="155" x2="980" y2="365" stroke="currentColor" strokeWidth="1.4" />
          <line x1="980" y1="285" x2="1110" y2="285" stroke="currentColor" strokeWidth="1.4" />
          <line x1="1030" y1="285" x2="1030" y2="365" stroke="currentColor" strokeWidth="1.4" />
          <path d="M 770 365 A 210 210 0 0 1 980 155 A 130 130 0 0 1 1110 285 A 80 80 0 0 1 1030 365 A 50 50 0 0 1 980 315" fill="none" stroke="currentColor" strokeWidth="2.2" />
        </g>
      );

    case "tabular-grid":
      return (
        <g>
          {/* Columnar matrix & distribution bars */}
          <rect x="760" y="155" width="360" height="240" rx="8" fill="none" stroke="currentColor" strokeWidth="1.6" />
          {[200, 245, 290, 335].map((y) => (
            <line key={y} x1="760" y1={y} x2="1120" y2={y} stroke="currentColor" strokeWidth="1.2" />
          ))}
          {[865, 965, 1045].map((x) => (
            <line key={x} x1={x} y1="155" x2={x} y2="395" stroke="currentColor" strokeWidth="1.2" />
          ))}
          <rect x="760" y="155" width="360" height="45" rx="8" fill="currentColor" fillOpacity="0.16" />
        </g>
      );

    case "learn-constellation":
      return (
        <g className="animate-viz-float">
          {/* Knowledge constellation + retention curve */}
          <path d="M 760 410 Q 825 220 935 250 T 1120 190" fill="none" stroke="currentColor" strokeWidth="2.2" />
          <circle cx="805" cy="215" r="10" fill="currentColor" fillOpacity="0.25" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="945" cy="175" r="12" fill="currentColor" fillOpacity="0.25" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="1055" cy="260" r="9" fill="currentColor" fillOpacity="0.25" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="890" cy="315" r="8" fill="currentColor" fillOpacity="0.25" stroke="currentColor" strokeWidth="1.8" />
          <path d="M 815 215 L 933 179 M 955 182 L 1047 254 M 812 223 L 884 309 M 898 312 L 1046 263" stroke="currentColor" strokeWidth="1.3" strokeDasharray="4 4" />
        </g>
      );

    case "terminal-tree":
    default:
      return (
        <g>
          {/* Command prompt chevron + directory hierarchy branches */}
          <polyline points="775,180 810,205 775,230" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          <line x1="825" y1="230" x2="875" y2="230" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
          <path d="M 790 275 V 430 M 790 315 H 860 M 790 370 H 885 M 790 425 H 845" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          <rect x="875" y="305" width="175" height="18" rx="4" fill="currentColor" fillOpacity="0.16" />
          <rect x="900" y="360" width="210" height="18" rx="4" fill="currentColor" fillOpacity="0.12" />
          <rect x="860" y="415" width="145" height="18" rx="4" fill="currentColor" fillOpacity="0.18" />
        </g>
      );
  }
}

/**
 * Subtle, domain-authentic ambient SVG backdrop rendered behind every tool inside ToolShell.
 */
export function ToolBackgroundVisualization({
  toolId,
  category,
  fullBleed,
}: {
  toolId: string;
  category?: CategoryId;
  fullBleed?: boolean;
}) {
  const enabled = useVisualStore((s) => s.enabled);
  const intensity = useVisualStore((s) => s.intensity);
  if (!enabled) return null;

  const spec = resolveToolVisual(toolId, category);
  const color = category ? CATEGORY_COLORS[category] : CATEGORY_COLORS.quick;

  const opacityClass = fullBleed
    ? "opacity-[0.045] dark:opacity-[0.06]"
    : intensity === "vivid"
      ? "opacity-[0.14] dark:opacity-[0.20]"
      : "opacity-[0.08] dark:opacity-[0.12]";

  return (
    <div
      aria-hidden="true"
      data-visual-archetype={spec.archetype}
      className="pointer-events-none fixed inset-0 z-0 select-none overflow-hidden sm:absolute"
    >
      {/* Blueprint dot grid anchored with soft radial edge fade */}
      <div
        className="absolute inset-0 bg-grid opacity-45 dark:opacity-35"
        style={{
          maskImage: "radial-gradient(ellipse 75% 75% at 82% 38%, #000 15%, transparent 85%)",
          WebkitMaskImage: "radial-gradient(ellipse 75% 75% at 82% 38%, #000 15%, transparent 85%)",
        }}
      />

      {/* Category-tinted ambient radial halo */}
      <div
        className={cn(
          "absolute -right-24 -top-24 size-[460px] rounded-full blur-3xl",
          color.bgSolid,
          intensity === "vivid" ? "opacity-[0.09]" : "opacity-[0.045]",
        )}
      />

      {/* Domain-specific telemetry vector scene */}
      <svg
        viewBox="0 0 1200 760"
        preserveAspectRatio="xMaxYMid slice"
        className={cn("h-full w-full transition-opacity duration-300", color.text, opacityClass)}
      >
        <ArchetypeMotif archetype={spec.archetype} />
      </svg>

      {/* Subtle blueprint corner tag */}
      <div className={cn("absolute bottom-3 right-5 font-mono text-[10px] tracking-[0.22em] opacity-25 dark:opacity-20", color.text)}>
        {spec.label}
      </div>
    </div>
  );
}

/**
 * Compact domain watermark motif embedded inside dashboard/list ToolCard tiles.
 */
export function ToolCardBackdrop({ toolId, category }: { toolId: string; category: CategoryId }) {
  const enabled = useVisualStore((s) => s.enabled);
  if (!enabled) return null;

  const spec = resolveToolVisual(toolId, category);
  const color = CATEGORY_COLORS[category];

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden rounded-lg select-none"
    >
      <svg
        viewBox="700 110 470 330"
        preserveAspectRatio="xMaxYMax slice"
        className={cn(
          "absolute -bottom-3 -right-3 h-[84%] w-[78%] transition-opacity duration-200",
          "opacity-[0.08] group-hover:opacity-[0.17] dark:opacity-[0.11] dark:group-hover:opacity-[0.22]",
          color.text,
        )}
      >
        <ArchetypeMotif archetype={spec.archetype} compact />
      </svg>
    </div>
  );
}
