import { useState } from "react";
import { ToolShell } from "@/components/ToolShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/components/ui/toast";
import {
  HEALTHCARE_WORKFLOWS,
  type HealthcareWorkflowSpec,
} from "@/tools/lib/healthcare/workflows";
import {
  FHIR_RESOURCE_CATALOG,
  US_IG_CATALOG,
  validateFhirResourcePayload,
  type FhirResourceSpec,
  type UsIgSpec,
} from "@/tools/lib/healthcare/fhirStudioData";
import {
  X12_TRANSACTION_INFO,
  HEALTHCARE_TERMINOLOGY_CATALOG,
  parseX12Edi,
  type ParsedX12Interchange,
  type X12Segment,
  type TerminologyEntry,
} from "@/tools/lib/healthcare/ediX12";
import {
  buildSyntheticSimulationJourney,
  generateHealthcareRequirementsDeliverable,
  type SimulatedHealthcareEvent,
} from "@/tools/lib/healthcare/reqAnalyzer";
import {
  HEALTHCARE_INTEGRATION_TOPICS,
  type IntegrationTopic,
} from "@/tools/lib/healthcare/integrationGuide";
import { CopyButton } from "@/components/CopyButton";
import {
  Activity,
  FileText,
  Search,
  CheckCircle2,
  AlertTriangle,
  Layers,
  ArrowRight,
  Download,
  ShieldCheck,
  Play,
  Code2,
  Cpu,
} from "lucide-react";

export function HealthcareStudio() {
  const [activeTab, setActiveTab] = useState<
    "workflows" | "integration" | "fhir" | "x12" | "simulator" | "requirements"
  >("workflows");

  // Integration Guide Tab State
  const [selectedTopic, setSelectedTopic] = useState<IntegrationTopic>(
    HEALTHCARE_INTEGRATION_TOPICS[0]
  );
  const [activeCodeLang, setActiveCodeLang] = useState<"csharp" | "typescript" | "python">("csharp");
  const [topicSearch, setTopicSearch] = useState("");

  // Workflows Tab State
  const [selectedWorkflow, setSelectedWorkflow] = useState<HealthcareWorkflowSpec>(
    HEALTHCARE_WORKFLOWS[0]
  );
  const [workflowDomain, setWorkflowDomain] = useState<string>("all");
  const [workflowSearch, setWorkflowSearch] = useState("");
  const [docTier, setDocTier] = useState<"beginner" | "developer" | "architect">(
    "developer"
  );

  // FHIR Tab State
  const [selectedFhir, setSelectedFhir] = useState<FhirResourceSpec>(
    FHIR_RESOURCE_CATALOG[0]
  );
  const [fhirJsonInput, setFhirJsonInput] = useState<string>(
    JSON.stringify(FHIR_RESOURCE_CATALOG[0].sampleJson, null, 2)
  );
  const [fhirValidationResult, setFhirValidationResult] = useState<{
    valid: boolean;
    resourceType?: string;
    issues: { severity: "error" | "warning"; message: string }[];
  } | null>(null);
  const [selectedIg, setSelectedIg] = useState<UsIgSpec>(
    US_IG_CATALOG[0]
  );

  // X12 EDI Tab State
  const [selectedEdiKey, setSelectedEdiKey] = useState<string>("837P");
  const [ediInput, setEdiInput] = useState<string>(
    X12_TRANSACTION_INFO["837P"]?.sample || ""
  );
  const [ediParsed, setEdiParsed] = useState<ParsedX12Interchange | null>(null);
  const [termFilter, setTermFilter] = useState("");

  // Simulator Tab State
  const [simulationJourney] = useState<SimulatedHealthcareEvent[]>(() =>
    buildSyntheticSimulationJourney("Jane Doe", true)
  );
  const [simulatorStep, setSimulatorStep] = useState(0);

  // Requirements Analyzer State
  const [reqPrompt, setReqPrompt] = useState(
    "Implement an automated Prior Authorization service using Da Vinci PAS and X12 278 EDI with CRD/DTR clinical questionnaires."
  );
  const [deliverableMarkdown, setDeliverableMarkdown] = useState<string>("");

  // Workflow Filtering
  const filteredWorkflows = HEALTHCARE_WORKFLOWS.filter((wf: HealthcareWorkflowSpec) => {
    const matchesDomain = workflowDomain === "all" || wf.domain === workflowDomain;
    const matchesQuery =
      wf.name.toLowerCase().includes(workflowSearch.toLowerCase()) ||
      wf.businessObjective.toLowerCase().includes(workflowSearch.toLowerCase());
    return matchesDomain && matchesQuery;
  });

  const handleValidateFhir = () => {
    const res = validateFhirResourcePayload(fhirJsonInput);
    setFhirValidationResult(res);
    if (res.valid) {
      toast.success("Resource complies with core structural schema.");
    } else {
      toast.error(`Found ${res.issues.length} structural issues.`);
    }
  };

  const handleParseEdi = () => {
    const res = parseX12Edi(ediInput);
    setEdiParsed(res);
    if (res.validationIssues.length === 0) {
      toast.success(`Parsed ${res.segments.length} segments with 0 errors.`);
    } else {
      toast.info(`Parsed ${res.segments.length} segments with ${res.validationIssues.length} warnings.`);
    }
  };

  const handleGenerateDeliverable = () => {
    const md = generateHealthcareRequirementsDeliverable(reqPrompt);
    setDeliverableMarkdown(md);
    toast.success("17-Section Deliverable Generated successfully.");
  };

  const exportMarkdown = () => {
    const dataStr = "data:text/markdown;charset=utf-8," + encodeURIComponent(deliverableMarkdown);
    const dl = document.createElement("a");
    dl.setAttribute("href", dataStr);
    dl.setAttribute("download", `healthcare-deliverable-${Date.now()}.md`);
    dl.click();
    toast.success("Downloaded deliverable markdown.");
  };

  return (
    <ToolShell
      toolId="healthcare-studio"
      title="US Healthcare Workflow Intelligence & Interoperability Studio"
      description="Clinical & RCM workflow encyclopedia (24 processes), FHIR R4 & US Core IG validator, X12 EDI parser/analyzer, and end-to-end synthetic simulator."
    >
      <div className="flex flex-col gap-4">
        {/* Synthetic Data Guardrail Banner */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 shadow-sm">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-emerald-500 shrink-0" />
            <div>
              <h3 className="text-xs font-semibold text-emerald-500 leading-none">
                HIPAA & Zero-Raw-PHI Safeguard Active
              </h3>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                All mock payloads, records, and journeys use strictly synthetic fixtures (e.g. Jane Doe, SYN-MRN-1042).
              </p>
            </div>
          </div>
          <Badge variant="outline" className="border-emerald-500/40 text-emerald-500 text-[10px]">
            Synthetic Guardrail
          </Badge>
        </div>

        {/* Tab Navigation */}
        <div className="flex border-b border-border text-xs overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab("workflows")}
            className={`flex items-center gap-1.5 border-b-2 px-4 py-2 font-medium whitespace-nowrap transition-colors ${
              activeTab === "workflows"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <Activity className="h-3.5 w-3.5" /> 24 Workflows Encyclopedia
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("integration")}
            className={`flex items-center gap-1.5 border-b-2 px-4 py-2 font-medium whitespace-nowrap transition-colors ${
              activeTab === "integration"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <Cpu className="h-3.5 w-3.5" /> Integration &amp; Software Guide
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("fhir")}
            className={`flex items-center gap-1.5 border-b-2 px-4 py-2 font-medium whitespace-nowrap transition-colors ${
              activeTab === "fhir"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <Layers className="h-3.5 w-3.5" /> FHIR Resources & US IGs
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("x12")}
            className={`flex items-center gap-1.5 border-b-2 px-4 py-2 font-medium whitespace-nowrap transition-colors ${
              activeTab === "x12"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <Code2 className="h-3.5 w-3.5" /> X12 EDI Studio & Terminology
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("simulator")}
            className={`flex items-center gap-1.5 border-b-2 px-4 py-2 font-medium whitespace-nowrap transition-colors ${
              activeTab === "simulator"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <Play className="h-3.5 w-3.5" /> Chronological Simulator
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("requirements")}
            className={`flex items-center gap-1.5 border-b-2 px-4 py-2 font-medium whitespace-nowrap transition-colors ${
              activeTab === "requirements"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <FileText className="h-3.5 w-3.5" /> 17-Section Deliverable Analyzer
          </button>
        </div>

        {/* TAB 1: 24 WORKFLOWS ENCYCLOPEDIA */}
        {activeTab === "workflows" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Left: Workflow List with Categories */}
            <div className="lg:col-span-4 flex flex-col gap-2 rounded-xl border border-border/80 bg-card p-3 max-h-[620px] overflow-hidden">
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  placeholder="Filter 24 workflows..."
                  value={workflowSearch}
                  onChange={(e) => setWorkflowSearch(e.target.value)}
                  className="h-8 pl-8 text-xs"
                />
              </div>

              <div className="flex flex-wrap gap-1 py-1">
                {["all", "Front Office", "Clinical", "Diagnostics & Orders", "RCM & Payer", "Interoperability & Quality"].map((domain) => (
                  <button
                    key={domain}
                    type="button"
                    onClick={() => setWorkflowDomain(domain)}
                    className={`rounded-md px-2 py-0.5 text-[10px] uppercase font-bold tracking-wider transition-colors ${
                      workflowDomain === domain
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground hover:bg-accent"
                    }`}
                  >
                    {domain}
                  </button>
                ))}
              </div>

              <div className="flex-1 overflow-y-auto space-y-1 pr-1">
                {filteredWorkflows.map((wf: HealthcareWorkflowSpec) => {
                  const isSelected = selectedWorkflow.id === wf.id;
                  return (
                    <div
                      key={wf.id}
                      onClick={() => setSelectedWorkflow(wf)}
                      className={`flex flex-col rounded-lg p-2.5 text-xs cursor-pointer transition-colors ${
                        isSelected
                          ? "bg-primary text-primary-foreground font-medium"
                          : "hover:bg-accent/60 text-foreground"
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-semibold truncate">{wf.name}</span>
                        <Badge
                          variant={isSelected ? "outline" : "secondary"}
                          className="text-[9px] uppercase font-bold"
                        >
                          {wf.domain}
                        </Badge>
                      </div>
                      <p className={`text-[11px] line-clamp-2 ${isSelected ? "text-primary-foreground/80" : "text-muted-foreground"}`}>
                        {wf.businessObjective}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Right: 3-Tier Deep Documentation */}
            <div className="lg:col-span-8 flex flex-col rounded-xl border border-border/80 bg-card p-4 overflow-y-auto max-h-[620px] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3">
                <div>
                  <h3 className="text-sm font-bold text-foreground">{selectedWorkflow.name}</h3>
                  <div className="flex items-center gap-2 mt-1">
                    <Badge variant="outline" className="text-[10px] uppercase font-mono">
                      {selectedWorkflow.domain}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      Actors: {selectedWorkflow.actors.join(", ")}
                    </span>
                  </div>
                </div>

                {/* 3-Tier Toggle */}
                <div className="flex bg-muted p-1 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setDocTier("beginner")}
                    className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                      docTier === "beginner" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground"
                    }`}
                  >
                    Tier 1: Clinical
                  </button>
                  <button
                    type="button"
                    onClick={() => setDocTier("developer")}
                    className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                      docTier === "developer" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground"
                    }`}
                  >
                    Tier 2: Dev & Payloads
                  </button>
                  <button
                    type="button"
                    onClick={() => setDocTier("architect")}
                    className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                      docTier === "architect" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground"
                    }`}
                  >
                    Tier 3: Architecture
                  </button>
                </div>
              </div>

              {/* Tier 1 Content */}
              {docTier === "beginner" && (
                <div className="space-y-3 text-xs leading-relaxed">
                  <div className="rounded-lg bg-muted/40 p-3 border border-border/50">
                    <h4 className="font-semibold mb-1 text-foreground">Clinical Summary & Objectives</h4>
                    <p className="text-muted-foreground">{selectedWorkflow.levels.beginner}</p>
                  </div>

                  <div>
                    <h4 className="font-semibold mb-2 text-foreground">Preconditions & Key Steps</h4>
                    <ul className="space-y-1.5 list-disc list-inside text-muted-foreground">
                      {selectedWorkflow.steps.map((evt: string, i: number) => (
                        <li key={i}>{evt}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}

              {/* Tier 2 Content */}
              {docTier === "developer" && (
                <div className="space-y-3 text-xs leading-relaxed">
                  <div className="rounded-lg bg-muted/40 p-3 border border-border/50">
                    <h4 className="font-semibold mb-1 text-foreground">Developer Implementation & Protocols</h4>
                    <p className="text-muted-foreground">{selectedWorkflow.levels.developer}</p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="rounded-lg border border-border p-3 bg-background">
                      <span className="font-semibold block mb-1">FHIR Resources:</span>
                      <div className="flex flex-wrap gap-1">
                        {selectedWorkflow.fhirResources.map((f: string) => (
                          <Badge key={f} variant="outline" className="text-[10px] text-primary">
                            {f}
                          </Badge>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-lg border border-border p-3 bg-background">
                      <span className="font-semibold block mb-1">HL7 v2 & X12 Mappings:</span>
                      <div className="flex flex-wrap gap-1">
                        {selectedWorkflow.hl7X12Mappings.map((e: string) => (
                          <Badge key={e} variant="outline" className="text-[10px] text-sky-500">
                            {e}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Tier 3 Content */}
              {docTier === "architect" && (
                <div className="space-y-3 text-xs leading-relaxed">
                  <div className="rounded-lg bg-muted/40 p-3 border border-border/50">
                    <h4 className="font-semibold mb-1 text-foreground">Enterprise Pattern & Governance</h4>
                    <p className="text-muted-foreground font-mono">{selectedWorkflow.levels.architect}</p>
                  </div>

                  <div>
                    <h4 className="font-semibold mb-2 text-foreground">Security & Authorization Requirements</h4>
                    <p className="text-muted-foreground">{selectedWorkflow.securityAuth}</p>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
        {/* TAB 1B: INTEGRATION & SOFTWARE ENGINEERING DEEP DIVE */}
        {activeTab === "integration" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Left: Topics List */}
            <div className="lg:col-span-4 flex flex-col gap-3">
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  placeholder="Filter engineering topics..."
                  value={topicSearch}
                  onChange={(e) => setTopicSearch(e.target.value)}
                  className="pl-8 text-xs"
                />
              </div>

              <div className="space-y-1.5 max-h-[640px] overflow-y-auto pr-1">
                {HEALTHCARE_INTEGRATION_TOPICS.filter((t) =>
                  t.title.toLowerCase().includes(topicSearch.toLowerCase()) ||
                  t.tagline.toLowerCase().includes(topicSearch.toLowerCase()) ||
                  t.category.toLowerCase().includes(topicSearch.toLowerCase())
                ).map((t) => {
                  const isSelected = t.id === selectedTopic.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSelectedTopic(t)}
                      className={`w-full text-left rounded-xl border p-3 transition-all ${
                        isSelected
                          ? "border-primary bg-primary/10 shadow-sm"
                          : "border-border/80 bg-card hover:bg-muted/50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <span className="font-semibold text-xs leading-tight text-foreground line-clamp-1">
                          {t.title}
                        </span>
                        <Badge variant="outline" className="text-[10px] shrink-0 font-normal">
                          {t.category}
                        </Badge>
                      </div>
                      <p className="text-[11px] text-muted-foreground line-clamp-2">
                        {t.tagline}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right: Selected Topic Deep Dive */}
            <div className="lg:col-span-8 flex flex-col gap-4 rounded-xl border border-border/80 bg-card p-5">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <Badge variant="secondary" className="text-[11px]">
                    {selectedTopic.category}
                  </Badge>
                  <div className="flex flex-wrap gap-1">
                    {selectedTopic.standards.map((s) => (
                      <Badge key={s} variant="outline" className="text-[10px] font-mono">
                        {s}
                      </Badge>
                    ))}
                  </div>
                </div>
                <h2 className="text-lg font-bold text-foreground">{selectedTopic.title}</h2>
                <p className="text-xs text-primary font-medium mt-0.5">{selectedTopic.tagline}</p>
              </div>

              {/* Summary */}
              <div className="rounded-lg bg-muted/40 p-3.5 border border-border/60 text-xs text-muted-foreground leading-relaxed">
                <span className="font-semibold text-foreground block mb-1">Why Engineers Must Know This:</span>
                {selectedTopic.summary}
              </div>

              {/* Key Architectural Takeaways */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Key Architectural Takeaways &amp; Design Decisions
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {selectedTopic.keyTakeaways.map((takeaway, idx) => (
                    <div key={idx} className="flex items-start gap-2 rounded-lg border border-border/50 bg-background/50 p-2.5">
                      <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                      <span className="text-foreground leading-snug">{takeaway}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Critical Rules & Production Traps */}
              {selectedTopic.criticalRules && selectedTopic.criticalRules.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Critical Rules &amp; Production Traps
                  </h3>
                  <div className="space-y-2">
                    {selectedTopic.criticalRules.map((rule, idx) => (
                      <div key={idx} className="rounded-lg border border-border/70 bg-card p-3 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-foreground flex items-center gap-1.5">
                            <AlertTriangle className={`h-3.5 w-3.5 ${rule.impact === "CRITICAL" ? "text-rose-500" : "text-amber-500"}`} />
                            {rule.title}
                          </span>
                          <Badge
                            variant={rule.impact === "CRITICAL" ? "destructive" : "warning"}
                            className="text-[10px]"
                          >
                            {rule.impact}
                          </Badge>
                        </div>
                        <p className="text-muted-foreground pl-5">{rule.explanation}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Production Code Snippets */}
              {selectedTopic.codeSnippets && selectedTopic.codeSnippets.length > 0 && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Production Implementation Code
                    </h3>
                    <div className="flex gap-1">
                      {selectedTopic.codeSnippets.map((snip) => (
                        <button
                          key={snip.language}
                          type="button"
                          onClick={() => setActiveCodeLang(snip.language)}
                          className={`rounded px-2.5 py-1 text-xs font-medium uppercase transition-colors ${
                            activeCodeLang === snip.language
                              ? "bg-primary text-primary-foreground font-semibold"
                              : "bg-muted text-muted-foreground hover:bg-muted/80"
                          }`}
                        >
                          {snip.language === "csharp" ? ".NET 10 (C#)" : snip.language === "typescript" ? "TypeScript / Node" : "Python 3.12"}
                        </button>
                      ))}
                    </div>
                  </div>

                  {(() => {
                    const currentSnip = selectedTopic.codeSnippets.find((s) => s.language === activeCodeLang) || selectedTopic.codeSnippets[0];
                    if (!currentSnip) return null;
                    return (
                      <div className="rounded-xl border border-border/80 bg-zinc-950 text-zinc-100 p-3.5">
                        <div className="flex items-center justify-between pb-2 border-b border-zinc-800 mb-2.5 text-xs">
                          <div>
                            <span className="font-semibold text-zinc-200">{currentSnip.title}</span>
                            <p className="text-[11px] text-zinc-400 mt-0.5">{currentSnip.description}</p>
                          </div>
                          <CopyButton value={currentSnip.code} />
                        </div>
                        <pre className="text-xs font-mono overflow-x-auto max-h-[360px] p-1 text-zinc-300">
                          <code>{currentSnip.code}</code>
                        </pre>
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: FHIR RESOURCES & US REALM IGS */}
        {activeTab === "fhir" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Left: Resource Explorer & IG Info */}
            <div className="lg:col-span-5 flex flex-col gap-3">
              <div className="rounded-xl border border-border/80 bg-card p-3 space-y-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  32 Core FHIR R4 Resources
                </span>
                <div className="grid grid-cols-2 gap-1.5 max-h-[220px] overflow-y-auto">
                  {FHIR_RESOURCE_CATALOG.map((res: FhirResourceSpec) => (
                    <button
                      key={res.resourceType}
                      type="button"
                      onClick={() => {
                        setSelectedFhir(res);
                        setFhirJsonInput(JSON.stringify(res.sampleJson, null, 2));
                        setFhirValidationResult(null);
                      }}
                      className={`rounded px-2 py-1 text-left text-xs transition-colors truncate ${
                        selectedFhir.resourceType === res.resourceType
                          ? "bg-primary text-primary-foreground font-medium"
                          : "hover:bg-muted text-foreground"
                      }`}
                    >
                      {res.resourceType}
                    </button>
                  ))}
                </div>
              </div>

              {/* Implementation Guide Selector */}
              <div className="rounded-xl border border-border/80 bg-card p-3 space-y-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  US Realm Implementation Guides
                </span>
                <select
                  value={selectedIg.id}
                  onChange={(e) => {
                    const found = US_IG_CATALOG.find((ig: UsIgSpec) => ig.id === e.target.value);
                    if (found) setSelectedIg(found);
                  }}
                  className="w-full rounded-md border border-border bg-background p-1.5 text-xs font-semibold outline-none"
                >
                  {US_IG_CATALOG.map((ig: UsIgSpec) => (
                    <option key={ig.id} value={ig.id}>
                      {ig.name}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-muted-foreground">{selectedIg.purpose}</p>
                <div className="rounded bg-sky-500/10 border border-sky-500/20 p-2 text-[11px] text-sky-400">
                  <span className="font-semibold block mb-0.5">Canonical URL:</span>
                  {selectedIg.canonicalUrl}
                </div>
              </div>
            </div>

            {/* Right: Interactive Validator */}
            <div className="lg:col-span-7 flex flex-col rounded-xl border border-border/80 bg-card p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-border/70 pb-2">
                <div>
                  <h4 className="text-xs font-bold text-foreground">
                    FHIR Validator: {selectedFhir.resourceType}
                  </h4>
                  <p className="text-[11px] text-muted-foreground">{selectedFhir.purpose}</p>
                </div>
                <Button size="sm" onClick={handleValidateFhir} className="text-xs">
                  Validate Structure
                </Button>
              </div>

              <textarea
                rows={12}
                value={fhirJsonInput}
                onChange={(e) => setFhirJsonInput(e.target.value)}
                className="w-full rounded-md border border-border bg-background p-3 font-mono text-xs text-foreground outline-none"
              />

              {fhirValidationResult && (
                <div
                  className={`rounded-lg p-3 text-xs border ${
                    fhirValidationResult.valid
                      ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-500"
                      : "bg-rose-500/10 border-rose-500/30 text-rose-500"
                  }`}
                >
                  <div className="font-bold flex items-center gap-1.5 mb-1">
                    {fhirValidationResult.valid ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
                    {fhirValidationResult.valid ? "Structural Validation Passed" : "Structural Validation Failed"}
                  </div>
                  {fhirValidationResult.issues.length > 0 && (
                    <ul className="list-disc list-inside space-y-0.5 text-[11px]">
                      {fhirValidationResult.issues.map((iss, idx: number) => (
                        <li key={idx}>[{iss.severity}] {iss.message}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: X12 EDI STUDIO & TERMINOLOGY */}
        {activeTab === "x12" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 flex flex-col rounded-xl border border-border/80 bg-card p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold">Transaction Type:</span>
                  <select
                    value={selectedEdiKey}
                    onChange={(e) => {
                      const k = e.target.value;
                      setSelectedEdiKey(k);
                      setEdiInput(X12_TRANSACTION_INFO[k]?.sample || "");
                      setEdiParsed(null);
                    }}
                    className="rounded border border-border bg-background px-2 py-1 text-xs font-mono font-bold"
                  >
                    {Object.keys(X12_TRANSACTION_INFO).map((k) => (
                      <option key={k} value={k}>
                        {k} ({X12_TRANSACTION_INFO[k]?.name})
                      </option>
                    ))}
                  </select>
                </div>
                <Button size="sm" onClick={handleParseEdi} className="text-xs">
                  Parse & Validate EDI
                </Button>
              </div>

              <textarea
                rows={10}
                value={ediInput}
                onChange={(e) => setEdiInput(e.target.value)}
                className="w-full rounded-md border border-border bg-background p-3 font-mono text-xs text-foreground outline-none whitespace-pre"
              />

              {ediParsed && (
                <div className="space-y-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Parsed Segment Breakdown ({ediParsed.segments.length} segments)
                  </span>
                  <div className="rounded bg-black/90 p-3 font-mono text-xs text-sky-400 max-h-[220px] overflow-y-auto space-y-1">
                    {ediParsed.segments.map((seg: X12Segment, i: number) => (
                      <div key={i} className="hover:bg-muted/10 p-0.5 rounded">
                        <span className="text-amber-400 font-bold">{seg.tag}</span>:{" "}
                        <span className="text-foreground">{seg.elements.join(" | ")}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Right: Terminology Catalog */}
            <div className="lg:col-span-5 flex flex-col rounded-xl border border-border/80 bg-card p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-border/70 pb-2">
                <h4 className="text-xs font-bold text-foreground">Terminology Standards Explorer</h4>
                <Badge variant="outline" className="text-[10px]">
                  {HEALTHCARE_TERMINOLOGY_CATALOG.length} Codesets
                </Badge>
              </div>

              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  placeholder="Search ICD-10, CPT, LOINC, SNOMED..."
                  value={termFilter}
                  onChange={(e) => setTermFilter(e.target.value)}
                  className="h-8 pl-8 text-xs"
                />
              </div>

              <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
                {HEALTHCARE_TERMINOLOGY_CATALOG.filter((t: TerminologyEntry) =>
                  t.system.toLowerCase().includes(termFilter.toLowerCase()) ||
                  t.display.toLowerCase().includes(termFilter.toLowerCase()) ||
                  t.code.toLowerCase().includes(termFilter.toLowerCase())
                ).map((t: TerminologyEntry) => (
                  <div key={`${t.system}-${t.code}`} className="rounded-lg border border-border p-2.5 space-y-1 bg-background">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs text-primary">{t.system}</span>
                      <span className="text-[10px] text-muted-foreground font-mono">{t.code}</span>
                    </div>
                    <p className="text-[11px] text-foreground">{t.display}</p>
                    <Badge variant="secondary" className="text-[10px]">
                      {t.category}
                    </Badge>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: CHRONOLOGICAL SIMULATOR */}
        {activeTab === "simulator" && (
          <div className="rounded-xl border border-border/80 bg-card p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3">
              <div>
                <h3 className="text-sm font-bold text-foreground">
                  Synthetic Patient End-to-End Care Journey
                </h3>
                <p className="text-xs text-muted-foreground">
                  Chronological progression of Jane Doe (SYN-MRN-1042) through 5 core interoperability touchpoints.
                </p>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setSimulatorStep((s) => Math.max(0, s - 1))}
                  disabled={simulatorStep === 0}
                >
                  Previous Touchpoint
                </Button>
                <Button
                  size="sm"
                  onClick={() => setSimulatorStep((s) => Math.min(simulationJourney.length - 1, s + 1))}
                  disabled={simulatorStep === simulationJourney.length - 1}
                >
                  Next Touchpoint <ArrowRight className="ml-1 h-3.5 w-3.5" />
                </Button>
              </div>
            </div>

            {/* Stepper Header */}
            <div className="grid grid-cols-5 gap-2">
              {simulationJourney.map((step: SimulatedHealthcareEvent, idx: number) => (
                <div
                  key={step.id}
                  onClick={() => setSimulatorStep(idx)}
                  className={`flex flex-col p-2.5 rounded-lg border text-center cursor-pointer transition-all ${
                    simulatorStep === idx
                      ? "border-primary bg-primary/10 shadow-sm"
                      : "border-border/60 hover:border-primary/40 bg-background"
                  }`}
                >
                  <span className="text-[10px] font-bold text-muted-foreground">STEP {step.stepOrder}</span>
                  <span className="text-xs font-semibold truncate mt-0.5">{step.transactionType}</span>
                </div>
              ))}
            </div>

            {/* Active Step Details */}
            {(() => {
              const current = simulationJourney[simulatorStep];
              return (
                <div className="rounded-xl border border-border bg-background p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-xs font-bold text-primary">
                        Touchpoint {current.stepOrder}: {current.transactionType}
                      </h4>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {current.sourceSystem} -&gt; {current.targetSystem}
                      </p>
                    </div>
                    <Badge variant="outline" className="font-mono text-xs">
                      {current.protocol}
                    </Badge>
                  </div>

                  <div className="space-y-1">
                    <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                      Interoperability Payload
                    </span>
                    <pre className="rounded bg-black/90 p-4 font-mono text-xs text-emerald-400 overflow-x-auto whitespace-pre-wrap max-h-[300px]">
                      {current.payload}
                    </pre>
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {/* TAB 5: 17-SECTION DELIVERABLE ANALYZER */}
        {activeTab === "requirements" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-5 rounded-xl border border-border/80 bg-card p-4 space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Requirement Parameters
              </h4>
              <div>
                <label className="text-xs font-semibold block mb-1">Project Scope & Clinical Goal</label>
                <textarea
                  rows={4}
                  value={reqPrompt}
                  onChange={(e) => setReqPrompt(e.target.value)}
                  className="w-full rounded-md border border-border bg-background p-2.5 text-xs text-foreground outline-none"
                />
              </div>

              <div className="flex gap-2">
                <Button onClick={handleGenerateDeliverable} className="flex-1 text-xs">
                  Generate 17-Section Package
                </Button>
                {deliverableMarkdown && (
                  <Button variant="outline" onClick={exportMarkdown} className="text-xs">
                    <Download className="mr-1 h-3.5 w-3.5" /> Export MD
                  </Button>
                )}
              </div>
            </div>

            <div className="lg:col-span-7 rounded-xl border border-border/80 bg-card p-4 flex flex-col">
              <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-3">
                Generated 17-Section Architectural Deliverable
              </h4>
              <div className="flex-1 rounded-lg bg-background border border-border p-4 max-h-[500px] overflow-y-auto">
                {deliverableMarkdown ? (
                  <pre className="whitespace-pre-wrap font-mono text-xs text-foreground">
                    {deliverableMarkdown}
                  </pre>
                ) : (
                  <div className="py-20 text-center text-xs text-muted-foreground">
                    Click "Generate 17-Section Package" on the left to compile complete specifications.
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </ToolShell>
  );
}
