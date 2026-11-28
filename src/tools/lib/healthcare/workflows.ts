export interface HealthcareWorkflowSpec {
  id: string;
  order: number;
  name: string;
  domain: "Front Office" | "Clinical" | "Diagnostics & Orders" | "RCM & Payer" | "Interoperability & Quality";
  businessObjective: string;
  actors: string[];
  preconditions: string[];
  steps: string[];
  inputs: string[];
  outputs: string[];
  systems: string[];
  dataElements: string[];
  standards: { label: string; kind: "regulatory" | "adopted_standard" | "industry_convention" | "org_practice" }[];
  apiMessaging: string[];
  errorsAndExceptions: string[];
  statusTransitions: string[];
  dbEntities: string[];
  fhirResources: string[];
  hl7X12Mappings: string[];
  securityAuth: string;
  testScenarios: string[];
  levels: {
    beginner: string;
    developer: string;
    architect: string;
  };
}

const RAW_WORKFLOW_NAMES: [string, HealthcareWorkflowSpec["domain"], string, string[], string[]][] = [
  ["Patient Registration", "Front Office", "Establish authoritative demographic record and master patient index identity.", ["Patient", "Coverage", "RelatedPerson"], ["HL7 ADT^A04", "HL7 ADT^A28"]],
  ["Patient Identity Management & Matching", "Front Office", "Prevent duplicate charts and overlays across EHRs via deterministic/probabilistic EMPI matching.", ["Patient"], ["HL7 ADT^A40 (Merge)", "IHE PIXm / PDQm ($match)"]],
  ["Insurance & Coverage Management", "Front Office", "Capture subscriber, policy, group number, coordination of benefits order, and card images.", ["Coverage", "Organization", "RelatedPerson"], ["X12 834", "X12 271", "HL7 IN1/GT1"]],
  ["Eligibility & Benefits Verification", "Front Office", "Verify active coverage, copay, deductible, and plan limitations prior to service.", ["CoverageEligibilityRequest", "CoverageEligibilityResponse", "Coverage"], ["X12 270 -> 271 (5010X279A1)"]],
  ["Appointment Scheduling", "Front Office", "Reserve provider/resource time slots aligned with visit reason and location.", ["Appointment", "Schedule", "Slot", "Practitioner", "Location"], ["HL7 SIU^S12..S15", "SMART Scheduling Links"]],
  ["Patient Check-In & Check-Out", "Front Office", "Confirm arrival, consents, copay collection, after-visit summary, and follow-up.", ["Encounter", "Consent", "DocumentReference", "Appointment"], ["HL7 ADT^A04", "HL7 ADT^A08"]],
  ["Clinical Documentation", "Clinical", "Capture structured HPI, progress notes, vitals, allergies, and clinical assessments.", ["DocumentReference", "Observation", "AllergyIntolerance", "CareTeam"], ["HL7 MDM^T02", "C-CDA Progress Note"]],
  ["Encounter Management", "Clinical", "Track inpatient/outpatient/emergency episodes from arrival through discharge/transfer.", ["Encounter", "Location", "PractitionerRole"], ["HL7 ADT^A01/A02/A03"]],
  ["Diagnosis & Procedure Documentation", "Clinical", "Record active problem list (SNOMED CT/ICD-10-CM) and procedures (CPT/ICD-10-PCS).", ["Condition", "Procedure", "Encounter"], ["HL7 DG1/PR1", "C-CDA Problems Section"]],
  ["Medication Management & e-Prescribing", "Clinical", "Reconcile active meds, screen DDI allergies, and transmit outpatient/inpatient orders.", ["MedicationRequest", "MedicationDispense", "AllergyIntolerance"], ["NCPDP SCRIPT 2017071", "HL7 RDE^O11"]],
  ["Laboratory & Imaging Orders", "Diagnostics & Orders", "Send electronic lab/radiology orders with specimen details and ICD medical necessity.", ["ServiceRequest", "Specimen", "Patient"], ["HL7 ORM^O01 / OML^O21", "DICOM Modality Worklist"]],
  ["Results Management", "Diagnostics & Orders", "Receive structured discrete analytes, narrative reports, critical alerts, and DICOM images.", ["Observation", "DiagnosticReport", "ImagingStudy"], ["HL7 ORU^R01", "ASTM E1381/E1394", "DICOMweb"]],
  ["Referral Management", "Diagnostics & Orders", "Coordinate closed-loop specialist referrals and consult summary feedback.", ["ServiceRequest", "Task", "DocumentReference"], ["Da Vinci BSeR / 360X", "HL7 REF^I12"]],
  ["Prior Authorization", "RCM & Payer", "Determine PA requirement, gather clinical documentation rules (CRD/DTR), and submit PA request.", ["Claim", "ClaimResponse", "Questionnaire", "Coverage"], ["X12 278 (5010X217)", "Da Vinci CRD/DTR/PAS"]],
  ["Medical Coding", "RCM & Payer", "Assign compliant ICD-10-CM, CPT, HCPCS, and modifier codes supported by chart evidence.", ["Condition", "Procedure", "Encounter"], ["Coding Audit / 3M Encoder Integration"]],
  ["Charge Capture", "RCM & Payer", "Convert billable services, supplies, and facility fees into claimable ChargeItems.", ["ChargeItem", "Account", "Encounter"], ["HL7 DFT^P03"]],
  ["Claim Generation & Submission", "RCM & Payer", "Assemble 837P/837I/837D EDI claims with NPI, taxonomy, rendering/billing provider IDs.", ["Claim", "Coverage", "Organization"], ["X12 837P (X222A1) / 837I (X223A2) / 837D (X224A2)"]],
  ["Clearinghouse Processing", "RCM & Payer", "Run HIPAA SNIP level 1-7 edits, split multi-payer batches, and route to payer EDI gateways.", ["Bundle", "OperationOutcome"], ["X12 TA1", "X12 999", "X12 277CA"]],
  ["Claim Adjudication", "RCM & Payer", "Payer validates eligibility, medical necessity, fee schedule, and calculates allowed/paid amounts.", ["ClaimResponse", "ExplanationOfBenefit"], ["X12 835 / Proprietary Payer Adjudication"]],
  ["Payment Posting", "RCM & Payer", "Reconcile ERA/EFT deposits using CARC/RARC adjustment codes against open AR balances.", ["Account", "ClaimResponse", "ExplanationOfBenefit"], ["X12 835 (5010X221A1)", "NACHA CCD+"]],
  ["Denial Management", "RCM & Payer", "Categorize soft/hard denials (CO-16, CO-197, PR-1), correct records, and resubmit appeals.", ["ClaimResponse", "Task", "Communication"], ["X12 835 CARC/RARC", "X12 276/277 Claim Status"]],
  ["Patient Billing & Collections", "RCM & Payer", "Calculate patient responsibility after payer ERA, issue statements, and manage payment plans.", ["Account", "Invoice", "Coverage"], ["Patient Portal / Payment Gateway API"]],
  ["Clinical Record Exchange", "Interoperability & Quality", "Share longitudinal USCDI records via CommonWell, Carequality, TEFCA QHIN, and Patient Access APIs.", ["Patient", "Bundle", "DocumentReference", "Consent"], ["FHIR US Core R4", "C-CDA CCD", "Bulk FHIR $export"]],
  ["Quality Reporting & Analytics", "Interoperability & Quality", "Compute eCQM, HEDIS, and public health immunization/ELR surveillance feeds.", ["Measure", "MeasureReport", "Immunization", "Observation"], ["QRDA Cat I/III", "HL7 VXU^V04", "Bulk Data"]],
];

export const HEALTHCARE_WORKFLOWS: HealthcareWorkflowSpec[] = RAW_WORKFLOW_NAMES.map(
  ([name, domain, objective, fhirResources, hl7X12Mappings], idx) => ({
    id: `wf-${idx + 1}`,
    order: idx + 1,
    name,
    domain,
    businessObjective: objective,
    actors: ["Patient", "Clinician / Front Desk", "EHR / PM System", domain === "RCM & Payer" ? "Clearinghouse & Payer" : "Integration Engine / FHIR Gateway"],
    preconditions: ["Authenticated actor session with minimum-necessary RBAC scope", "Active synthetic or authorized patient context"],
    steps: [
      `1. Initiate ${name} trigger in source system with correlation ID.`,
      "2. Validate mandatory demographic/clinical/subscriber fields against active implementation guide.",
      `3. Transform & dispatch message (${hl7X12Mappings.join(" / ")}) with idempotency key.`,
      "4. Persist acknowledgement, status transition, and immutable HIPAA-aligned audit log.",
    ],
    inputs: ["Patient Identifier (MRN / Master ID)", "Organization NPI / Payer ID", "Context Timestamp & Encounter"],
    outputs: [`Validated ${fhirResources[0]} / transaction record`, "AuditEvent & protocol acknowledgment"],
    systems: ["EHR / EMR", "Practice Management (PM)", "Integration Engine (Mirth/Rhapsody)", domain === "RCM & Payer" ? "Clearinghouse + Payer EDI" : "External Clinical Partner"],
    dataElements: ["Patient Name, DOB, Sex (USCDI)", "Provider NPI (10-digit Luhn)", "CodeableConcept (SNOMED/LOINC/ICD-10/CPT)"],
    standards: [
      { label: hl7X12Mappings[0] || "HL7 / X12", kind: "adopted_standard" },
      { label: `FHIR US Core (${fhirResources[0]})`, kind: "adopted_standard" },
      { label: "HIPAA Administrative Simplification / ONC HTI-1 USCDI", kind: "regulatory" },
      { label: "Organization-specific payer companion guide edits", kind: "org_practice" },
    ],
    apiMessaging: [
      `FHIR REST: GET/POST /${fhirResources[0]}`,
      `Messaging: ${hl7X12Mappings.join(", ")}`,
    ],
    errorsAndExceptions: [
      "Missing subscriber ID or mismatched member DOB -> Payer rejection (271 AAA03).",
      "Invalid code system OID/URI or retired ICD-10-CM code -> 999 IK5=R / FHIR OperationOutcome.",
      "Duplicate control number or timeout -> Retry with exponential backoff -> Dead-Letter Queue.",
    ],
    statusTransitions: ["Draft / Pending -> Validated -> Submitted / In-Transit -> Acknowledged / Completed (or Rejected / Appeal)"],
    dbEntities: ["Patients", "Encounters", "Coverages", "IntegrationMessages", "AuditEvents"],
    fhirResources,
    hl7X12Mappings,
    securityAuth: "SMART on FHIR OAuth 2.0 / OIDC + mTLS for B2B MLLP/EDI + minimum-necessary RBAC + immutable AuditEvent logging.",
    testScenarios: [
      `Happy path ${name} using synthetic patient Jane Doe (MRN-100293).`,
      "Negative test: missing required US Core mustSupport field returns structured error.",
      "Transport resilience: simulate transient 503 timeout and verify idempotent replay without duplicate records.",
    ],
    levels: {
      beginner: `${name}: ${objective} It connects clinical/front-office actions to accurate patient care or reimbursement.`,
      developer: `Implement payload mapping between EHR database tables, ${fhirResources.join("/")}, and ${hl7X12Mappings.join(" / ")}. Handle acknowledgments, schema validation, and retries.`,
      architect: `Design loose coupling via an Integration Engine + Canonical Event Bus with Dead-Letter Queues, correlation IDs, companion-guide versioning, and zero-PHI-in-logs telemetry.`,
    },
  })
);
