export interface SimulatedHealthcareEvent {
  id: string;
  stepOrder: number;
  timestamp: string;
  correlationId: string;
  patientRef: string;
  encounterRef: string;
  sourceSystem: string;
  targetSystem: string;
  protocol: "FHIR R4" | "HL7 v2" | "X12 EDI" | "SMART OAuth2" | "ASTM";
  transactionType: string;
  status: "Processed" | "Validation Warning" | "Rejected (Simulated)";
  payload: string;
  validationNotes: string[];
}

export function buildSyntheticSimulationJourney(patientName = "Jane Doe", includeFailureScenario = true): SimulatedHealthcareEvent[] {
  const corr = `CORR-${Math.floor(100000 + Math.random() * 899999)}`;
  const now = new Date();
  const ts = (offsetSec: number) => new Date(now.getTime() + offsetSec * 1000).toISOString();

  const events: SimulatedHealthcareEvent[] = [
    {
      id: "sim-1",
      stepOrder: 1,
      timestamp: ts(0),
      correlationId: corr,
      patientRef: "Patient/syn-1042",
      encounterRef: "Encounter/enc-8801",
      sourceSystem: "Front Desk / PM",
      targetSystem: "EHR + EMPI",
      protocol: "HL7 v2",
      transactionType: "ADT^A04 (Register Synthetic Patient)",
      status: "Processed",
      payload: `MSH|^~\\&|PM|CLINIC|EHR|MAIN|202611280900||ADT^A04|MSG001|P|2.5.1\rPID|1||SYN-1042^^^CLINIC^MR||${patientName.replace(" ", "^")}||19860412|F`,
      validationNotes: ["Synthetic fixture only — no real PHI.", "EMPI matched single candidate (score 0.98)."],
    },
    {
      id: "sim-2",
      stepOrder: 2,
      timestamp: ts(3),
      correlationId: corr,
      patientRef: "Patient/syn-1042",
      encounterRef: "Encounter/enc-8801",
      sourceSystem: "PM System",
      targetSystem: "Clearinghouse -> Payer",
      protocol: "X12 EDI",
      transactionType: "270 / 271 Eligibility Check",
      status: "Processed",
      payload: "ST*270*0001*005010X279A1~NM1*IL*1*DOE*JANE****MI*MEM998877~EQ*30~SE*4*0001~\n-->\nST*271*0001*005010X279A1~EB*1*IND*30**GOLD PPO*27*2500~SE*3*0001~",
      validationNotes: ["271 EB01=1 Active Coverage verified.", "Individual Deductible Remaining reported on EB."],
    },
    {
      id: "sim-3",
      stepOrder: 3,
      timestamp: ts(10),
      correlationId: corr,
      patientRef: "Patient/syn-1042",
      encounterRef: "Encounter/enc-8801",
      sourceSystem: "EHR Clinical",
      targetSystem: "LIS (Reference Lab)",
      protocol: "HL7 v2",
      transactionType: "ORM^O01 -> ORU^R01 Lab Order & Result",
      status: "Processed",
      payload: "ORC|NW|ORD771|||^20261128\rOBR|1|ORD771||4548-4^HbA1c^LN\r-->\rOBX|1|NM|4548-4^HbA1c^LN||6.4|%||N|||F",
      validationNotes: ["LOINC 4548-4 verified.", "Final result F posted back to Patient chart."],
    },
    {
      id: "sim-4",
      stepOrder: 4,
      timestamp: ts(18),
      correlationId: corr,
      patientRef: "Patient/syn-1042",
      encounterRef: "Encounter/enc-8801",
      sourceSystem: "RCM Billing",
      targetSystem: "Clearinghouse",
      protocol: "X12 EDI",
      transactionType: includeFailureScenario ? "837P -> 277CA Denial Example -> Appeal" : "837P -> 835 Payment Posting",
      status: includeFailureScenario ? "Rejected (Simulated)" : "Processed",
      payload: includeFailureScenario
        ? "CLM*CLM-1042*175.00***11:B:1*Y*A*Y*I~SV1*HC:99213*175.00*UN*1\n-->\nCAS*CO*16*175.00 (Missing ordering provider modifier - simulated denial)"
        : "CLP*CLM-1042*1*175.00*140.00*10.00~CAS*CO*45*25.00~",
      validationNotes: includeFailureScenario
        ? ["Simulated CARC CO-16 triggers Denial Management workflow.", "Correction appends required N4/NPI element and resubmits."]
        : ["Payment $140.00 reconciled against ERA 835."],
    },
    {
      id: "sim-5",
      stepOrder: 5,
      timestamp: ts(25),
      correlationId: corr,
      patientRef: "Patient/syn-1042",
      encounterRef: "Encounter/enc-8801",
      sourceSystem: "EHR FHIR Facade",
      targetSystem: "Partner App (SMART App)",
      protocol: "FHIR R4",
      transactionType: "GET /Patient/syn-1042/$everything (US Core Bundle)",
      status: "Processed",
      payload: JSON.stringify(
        {
          resourceType: "Bundle",
          type: "searchset",
          entry: [
            { resource: { resourceType: "Patient", id: "syn-1042", name: [{ family: "Doe", given: ["Jane"] }] } },
            { resource: { resourceType: "Observation", id: "obs-hba1c", code: { text: "HbA1c" }, valueQuantity: { value: 6.4, unit: "%" } } },
          ],
        },
        null,
        2
      ),
      validationNotes: ["SMART OAuth 2.0 scope `patient/Observation.rs` verified.", "AuditEvent written."],
    },
  ];
  return events;
}

export function generateHealthcareRequirementsDeliverable(requirementText: string): string {
  const req = requirementText.trim() || "Integrate EHR with external laboratory and payer prior authorization workflows.";
  const isLab = /lab|lis|order|result|orm|oru/i.test(req);
  const isAuth = /auth|278|pas|crd|dtr|payer/i.test(req);
  const isClaim = /claim|rcm|837|835|billing|denial/i.test(req);

  const primaryFhir = [
    "Patient",
    "Coverage",
    ...(isLab ? ["ServiceRequest", "Specimen", "Observation", "DiagnosticReport"] : []),
    ...(isAuth ? ["Claim ($submit)", "ClaimResponse", "Questionnaire"] : []),
    ...(isClaim ? ["Claim", "ClaimResponse", "ExplanationOfBenefit", "Account"] : []),
    "AuditEvent",
    "Provenance",
  ];

  const primaryTx = [
    ...(isLab ? ["HL7 v2 ORM^O01 / OML^O21 (Orders)", "HL7 v2 ORU^R01 (Results)", "ASTM E1381/E1394 (Analyzer)"] : []),
    ...(isAuth ? ["X12 278 (5010X217)", "Da Vinci CRD / DTR / PAS"] : []),
    ...(isClaim ? ["X12 837P/I/D", "X12 999 / 277CA", "X12 835 ERA"] : []),
    "FHIR R4 US Core REST API + SMART on FHIR OAuth 2.0",
  ];

  return [
    `# Healthcare Integration Engineering Specification`,
    ``,
    `> [!NOTE]`,
    `> Notice: Standards-based architecture blueprint. Compliance requires organizational, contractual (BAA), and trading-partner companion guide verification.`,
    ``,
    `## 1. Business Requirement Summary`,
    req,
    ``,
    `## 2. Stakeholder Identification`,
    `- Ordering Clinician / Practice Front Office`,
    `- EHR / Practice Management Vendor`,
    `- Integration / Interoperability Engineering Team`,
    `- Trading Partner (${isLab ? "Reference Laboratory / LIS" : "Clearinghouse / Health Plan Payer"})`,
    `- Compliance & Privacy Officer`,
    ``,
    `## 3. Current-State Workflow`,
    `Manual portal lookup / fax / batch flat-file drop causing delayed turnaround, re-keying errors, and missing tracking visibility.`,
    ``,
    `## 4. Proposed Future-State Workflow`,
    `Automated event-driven exchange triggered by EHR clinical/financial state changes -> Canonical mapping -> MLLP / SFTP / FHIR REST API -> Async acknowledgment & AuditEvent.`,
    ``,
    `## 5. Functional Requirements`,
    `- Deterministic patient matching before message emission`,
    `- Idempotent outbound dispatch with Correlation ID tracking`,
    `- Structured validation against active companion/implementation guides`,
    ``,
    `## 6. Non-Functional Requirements`,
    `- Availability >= 99.9%, P95 synchronous API latency < 800 ms, Retry + Dead-Letter Queue`,
    `- TLS 1.2+/1.3 in transit, DPAPI / KMS encrypted secrets at rest`,
    ``,
    `## 7. Data Requirements`,
    `- Patient Identifiers (MRN, Member ID), Ordering Provider NPI, LOINC/SNOMED/ICD-10/CPT codeables.`,
    ``,
    `## 8. FHIR Resource Mapping`,
    primaryFhir.map((r) => `- \`${r}\``).join("\n"),
    ``,
    `## 9. HL7 / X12 Transaction Mapping`,
    primaryTx.map((t) => `- ${t}`).join("\n"),
    ``,
    `## 10. API Specifications`,
    `- \`POST /fhir/R4/Bundle\` (Bearer SMART Backend Token)`,
    `- \`GET /fhir/R4/Patient?identifier={system}|{value}\``,
    ``,
    `## 11. Database Design`,
    `- \`IntegrationOutbox (Id, CorrelationId, Protocol, PayloadEncrypted, Status, RetryCount, CreatedUtc)\``,
    `- \`PartnerConfig (PartnerId, FhirBaseUrl, AuthSecretKeyRef, ActiveIgVersion)\``,
    ``,
    `## 12. Integration Architecture`,
    `\`\`\`mermaid`,
    `flowchart LR`,
    `  EHR[EHR System] --> Engine[Integration Engine + Outbox]`,
    `  Engine --> Validate[Schema / X12 / US Core Validator]`,
    `  Validate -->|Pass| Partner[External Partner / FHIR Gateway]`,
    `  Validate -->|Fail| DLQ[Dead-Letter Queue & Alert]`,
    `\`\`\``,
    ``,
    `## 13. Error Handling Strategy`,
    `- Distinguish transient network faults (exponential retry) vs permanent schema rejections (999 IK5=R / OperationOutcome -> manual remediation queue).`,
    ``,
    `## 14. Security Requirements`,
    `- Minimum-necessary SMART scopes, zero raw PHI in application debug logs, encrypted vault storage, immutable AuditEvent trail.`,
    ``,
    `## 15. Test Scenarios`,
    `- Happy path end-to-end with synthetic patient bundle`,
    `- Invalid NPI / missing MustSupport US Core field error handling`,
    `- Duplicate message replay idempotency check`,
    ``,
    `## 16. Implementation Roadmap`,
    `Phase 1: Trading Partner & IG Pinning -> Phase 2: Canonical Mapping -> Phase 3: Sandbox Testing -> Phase 4: Production Monitoring.`,
    ``,
    `## 17. Open Questions & Assumptions`,
    `- **Assumed**: Partner supports FHIR R4 / X12 5010 transaction versions listed above; exact payer companion-guide loops and LOINC/CPT subsets must be confirmed during onboarding.`,
  ].join("\n");
}
