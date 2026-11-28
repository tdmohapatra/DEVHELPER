export interface FhirResourceSpec {
  resourceType: string;
  category: "Foundation" | "Clinical" | "Diagnostics & Meds" | "Financial" | "Security & Workflow";
  supportedVersions: ("R4" | "R4B" | "R5")[];
  purpose: string;
  requiredElements: string[];
  optionalElements: string[];
  references: string[];
  profiles: string[];
  searchParams: string[];
  commonErrors: string[];
  sampleJson: Record<string, unknown>;
}

export interface UsIgSpec {
  id: string;
  name: string;
  canonicalUrl: string;
  versions: { version: string; fhirRelease: "R4" | "R4B" | "R5"; status: string; breakingChanges: string }[];
  purpose: string;
  dependencies: string[];
  keyProfiles: string[];
  terminologyNotes: string;
}

const RAW_RESOURCES: [string, FhirResourceSpec["category"], string, string[], string[], string[]][] = [
  ["Patient", "Foundation", "Demographics and administrative identity of the care recipient.", ["identifier", "name", "gender"], ["birthDate", "telecom", "address"], ["managingOrganization", "generalPractitioner"]],
  ["Practitioner", "Foundation", "Licensed clinician or care provider participating in care.", ["identifier (NPI)", "name"], ["qualification", "telecom"], []],
  ["PractitionerRole", "Foundation", "Clinician role, specialty, and locations linked to an Organization.", ["practitioner", "organization"], ["code", "specialty", "location"], ["Practitioner", "Organization", "Location"]],
  ["Organization", "Foundation", "Healthcare provider organization, clinic, lab, or payer.", ["name", "identifier (NPI/TaxID)"], ["type", "address"], ["partOf"]],
  ["Location", "Foundation", "Physical facility, ward, clinic suite, or mobile service site.", ["name", "status"], ["address", "type"], ["managingOrganization"]],
  ["RelatedPerson", "Foundation", "Family member, guardian, guarantor, or non-clinician care partner.", ["patient", "relationship"], ["name", "telecom"], ["Patient"]],
  ["Coverage", "Financial", "Patient insurance policy, subscriber, payer reference, and plan class.", ["status", "beneficiary", "payor"], ["subscriberId", "class", "relationship"], ["Patient", "Organization", "RelatedPerson"]],
  ["InsurancePlan", "Financial", "Health insurance product and benefit plan definition offered by a payer.", ["status", "name", "ownedBy"], ["coverage", "plan"], ["Organization"]],
  ["Appointment", "Security & Workflow", "Scheduled healthcare event for patient/practitioner/location.", ["status", "participant"], ["start", "end", "serviceType"], ["Patient", "Practitioner", "Slot"]],
  ["Schedule", "Security & Workflow", "Container for bookable time windows for a resource or practitioner.", ["actor"], ["planningHorizon", "specialty"], ["Practitioner", "Location"]],
  ["Slot", "Security & Workflow", "Specific free/busy bookable interval within a Schedule.", ["schedule", "status", "start", "end"], ["serviceType"], ["Schedule"]],
  ["Encounter", "Clinical", "Clinical interaction/visit linking patient, providers, class, and timeframe.", ["status", "class", "subject"], ["period", "type", "participant", "location"], ["Patient", "Location", "Practitioner"]],
  ["Condition", "Clinical", "Active or historical clinical diagnosis, problem, or health concern.", ["subject", "code"], ["clinicalStatus", "verificationStatus", "category"], ["Patient", "Encounter"]],
  ["Observation", "Diagnostics & Meds", "Vital signs, lab measurements, social history, and clinical findings.", ["status", "code", "subject"], ["valueQuantity", "effectiveDateTime", "category"], ["Patient", "Encounter"]],
  ["DiagnosticReport", "Diagnostics & Meds", "Lab panel or radiology report summarizing observations and conclusions.", ["status", "code", "subject"], ["result", "presentedForm", "effectiveDateTime"], ["Patient", "Observation", "ServiceRequest"]],
  ["ServiceRequest", "Diagnostics & Meds", "Order/referral for diagnostic tests, imaging, consultations, or procedures.", ["status", "intent", "code", "subject"], ["requester", "reasonCode", "authoredOn"], ["Patient", "Practitioner", "Coverage"]],
  ["MedicationRequest", "Diagnostics & Meds", "Outpatient prescription or inpatient medication order.", ["status", "intent", "medicationCodeableConcept", "subject"], ["dosageInstruction", "requester", "dispenseRequest"], ["Patient", "Practitioner"]],
  ["MedicationDispense", "Diagnostics & Meds", "Pharmacy fill/dispense event documenting supplied quantity and NDC.", ["status", "medicationCodeableConcept", "subject"], ["quantity", "whenHandedOver", "authorizingPrescription"], ["Patient", "MedicationRequest"]],
  ["Procedure", "Clinical", "Surgical, diagnostic, or therapeutic action performed for a patient.", ["status", "code", "subject"], ["performedDateTime", "performer", "reasonCode"], ["Patient", "Encounter"]],
  ["AllergyIntolerance", "Clinical", "Documented allergy or adverse reaction risk (drug/food/environment).", ["code", "patient"], ["clinicalStatus", "verificationStatus", "reaction"], ["Patient"]],
  ["CarePlan", "Clinical", "Coordinated longitudinal goals and activities across care team members.", ["status", "intent", "subject"], ["category", "activity", "goal"], ["Patient", "CareTeam"]],
  ["CareTeam", "Clinical", "Practitioners and organizations collaborating on a patient's care.", ["subject"], ["participant", "status"], ["Patient", "Practitioner"]],
  ["Claim", "Financial", "Healthcare billing claim or prior authorization request submitted to a payer.", ["status", "type", "use", "patient", "created", "provider", "priority", "insurance"], ["item", "diagnosis", "total"], ["Patient", "Coverage", "Organization"]],
  ["ClaimResponse", "Financial", "Adjudication or pre-authorization decision returned by payer.", ["status", "type", "use", "patient", "created", "insurer", "outcome"], ["adjudication", "item", "preAuthRef"], ["Claim", "Patient"]],
  ["ExplanationOfBenefit", "Financial", "Member-facing processed claim summary (CARIN Blue Button core resource).", ["status", "type", "use", "patient", "created", "insurer", "outcome"], ["payment", "item", "benefitBalance"], ["Patient", "Claim", "Coverage"]],
  ["Account", "Financial", "Guarantor financial ledger tracking charges, balances, and billing coverage.", ["status"], ["subject", "coverage", "guarantor"], ["Patient", "Coverage"]],
  ["ChargeItem", "Financial", "Billable service fee line captured from clinical encounter actions.", ["status", "code", "subject"], ["quantity", "priceOverride", "context"], ["Patient", "Encounter"]],
  ["DocumentReference", "Security & Workflow", "Metadata & pointer to clinical notes, C-CDA documents, PDFs, or scans.", ["status", "content"], ["type", "category", "subject", "date"], ["Patient", "Encounter"]],
  ["Provenance", "Security & Workflow", "Who/what created or transformed clinical data (required by US Core).", ["target", "recorded", "agent"], ["activity", "entity"], ["Patient", "Practitioner", "Organization"]],
  ["AuditEvent", "Security & Workflow", "Security & HIPAA access/disclosure log capturing user, outcome, and entities.", ["type", "recorded", "agent", "source"], ["outcome", "entity"], ["Patient", "Practitioner"]],
  ["Consent", "Security & Workflow", "Patient privacy directive, HIPAA authorization, or 42 CFR Part 2 consent.", ["status", "scope", "category", "patient"], ["provision", "policyRule"], ["Patient", "Organization"]],
  ["Questionnaire", "Security & Workflow", "Structured assessment, screening (SDOH/PHQ-9), or DTR prior-auth form definition.", ["status"], ["title", "item", "url"], []],
];

export const FHIR_RESOURCE_CATALOG: FhirResourceSpec[] = RAW_RESOURCES.map(
  ([resourceType, category, purpose, requiredElements, optionalElements, references]) => ({
    resourceType,
    category,
    supportedVersions: ["R4", "R4B", "R5"],
    purpose,
    requiredElements,
    optionalElements,
    references,
    profiles: [
      `http://hl7.org/fhir/us/core/StructureDefinition/us-core-${resourceType.toLowerCase()}`,
      `http://hl7.org/fhir/StructureDefinition/${resourceType}`,
    ],
    searchParams: ["_id", "_lastUpdated", ...(references.includes("Patient") ? ["patient"] : []), ...(resourceType === "Patient" ? ["family", "given", "birthdate", "identifier"] : ["status"])],
    commonErrors: [
      `Missing US Core MustSupport element (${requiredElements[0] ?? "status"}) triggers profile warning.`,
      "Unresolved relative Reference target or mismatched identifier system URI.",
    ],
    sampleJson: {
      resourceType,
      id: `syn-${resourceType.toLowerCase()}-001`,
      meta: { profile: [`http://hl7.org/fhir/StructureDefinition/${resourceType}`] },
      status: resourceType === "Patient" ? undefined : "active",
      ...(resourceType === "Patient"
        ? {
            identifier: [{ system: "http://hospital.example.org/mrn", value: "SYN-MRN-1042" }],
            name: [{ family: "Doe", given: ["Jane"] }],
            gender: "female",
            birthDate: "1986-04-12",
          }
        : references.includes("Patient")
          ? { subject: { reference: "Patient/syn-patient-001" } }
          : { name: `Synthetic ${resourceType}` }),
    },
  })
);

export const US_IMPLEMENTATION_GUIDES: UsIgSpec[] = [
  {
    id: "us-core",
    name: "HL7 FHIR US Core Implementation Guide",
    canonicalUrl: "http://hl7.org/fhir/us/core",
    purpose: "Baseline ONC HTI-1 USCDI profiles required across certified US EHR Patient/Provider APIs.",
    dependencies: ["FHIR R4 4.0.1", "US Terminology / VSAC"],
    keyProfiles: ["US Core Patient", "US Core Observation (Vitals/Lab)", "US Core Condition", "US Core MedicationRequest", "US Core Provenance"],
    terminologyNotes: "USCDI enforces OMB race/ethnicity, SNOMED CT problems, LOINC labs, RxNorm meds, CVX vaccines.",
    versions: [
      { version: "3.1.1", fhirRelease: "R4", status: "Active (ONC 2015 Cures)", breakingChanges: "Baseline USCDI v1 conformance" },
      { version: "6.1.0", fhirRelease: "R4", status: "Active (ONC HTI-1 / USCDI v3)", breakingChanges: "Added SDOH Screening/Assessment, Specimen, MedicationDispense, tribal affiliation & sex parameters." },
      { version: "7.0.0", fhirRelease: "R4", status: "STU7 (USCDI v4)", breakingChanges: "Adds Interpreter Needed, Health Status Assessments, Average Blood Pressure." },
    ],
  },
  {
    id: "smart-launch",
    name: "SMART App Launch Framework",
    canonicalUrl: "http://hl7.org/fhir/smart-app-launch",
    purpose: "OAuth 2.0 + OIDC + EHR Launch / Standalone Launch & granular FHIR scopes.",
    dependencies: ["RFC 7636 PKCE", "OpenID Connect"],
    keyProfiles: [".well-known/smart-configuration", "patient/*.rs scopes", "user/*.cruds"],
    terminologyNotes: "Scopes transition from v1 (.read/.write) to v2 (.cruds) fine-grained query filters.",
    versions: [
      { version: "1.0.0", fhirRelease: "R4", status: "Historical", breakingChanges: "Static .read/.write scopes" },
      { version: "2.1.0", fhirRelease: "R4", status: "Published STU", breakingChanges: "Mandatory PKCE, asymmetric client auth, .cruds granular scopes." },
    ],
  },
  {
    id: "bulk-data",
    name: "FHIR Bulk Data Access (Flat FHIR)",
    canonicalUrl: "http://hl7.org/fhir/uv/bulkdata",
    purpose: "Asynchronous NDJSON population-level $export for payers, ACOs, and analytics.",
    dependencies: ["SMART Backend Services (JWT client assertion)"],
    keyProfiles: ["$export (System, Patient, Group)", "Prefer: respond-async", "X-Progress polling"],
    terminologyNotes: "Always verify payer-specific _type and _since constraints.",
    versions: [
      { version: "1.0.1", fhirRelease: "R4", status: "Trial Use", breakingChanges: "Initial NDJSON export" },
      { version: "2.0.0", fhirRelease: "R4", status: "Active STU2", breakingChanges: "Adds _elements, includeAssociatedData, output format negotiation." },
    ],
  },
  {
    id: "carin-bb",
    name: "CARIN Consumer-Directed Payer Data Exchange (Blue Button)",
    canonicalUrl: "http://hl7.org/fhir/us/carin-bb",
    purpose: "CMS Patient Access API exposing ExplanationOfBenefit, Coverage, Organization, Practitioner.",
    dependencies: ["US Core 3.1.1 / 6.1.0", "X12 835/837 mapping"],
    keyProfiles: ["C4BB ExplanationOfBenefit (Inpatient/Outpatient/Professional/Pharmacy)", "C4BB Coverage"],
    terminologyNotes: "Uses NUBC revenue codes, X12 CARC/RARC, NCPDP reject codes.",
    versions: [
      { version: "1.1.0", fhirRelease: "R4", status: "Active (CMS Interop Rule)", breakingChanges: "Initial EOB profiles" },
      { version: "2.0.0", fhirRelease: "R4", status: "Active STU2", breakingChanges: "Oral/Dental EOB support, updated financial slices & payer identifiers." },
    ],
  },
  {
    id: "davinci-crd",
    name: "Da Vinci Coverage Requirements Discovery (CRD)",
    canonicalUrl: "http://hl7.org/fhir/us/davinci-crd",
    purpose: "CDS Hooks alerts inside EHR order workflow informing clinicians of payer PA requirements.",
    dependencies: ["CDS Hooks 2.0", "US Core"],
    keyProfiles: ["order-sign", "order-select", "appointment-book"],
    terminologyNotes: "Returns systemActions + coverage-information extension.",
    versions: [
      { version: "2.0.1", fhirRelease: "R4", status: "Active (CMS-0057)", breakingChanges: "Standardized CoverageInformation extension & SMART DTR launch link." },
    ],
  },
  {
    id: "davinci-dtr",
    name: "Da Vinci Documentation Templates and Rules (DTR)",
    canonicalUrl: "http://hl7.org/fhir/us/davinci-dtr",
    purpose: "SMART app + CQL pre-population of payer Questionnaire forms from EHR FHIR data.",
    dependencies: ["SDC (Structured Data Capture)", "CQL"],
    keyProfiles: ["DTR Std Questionnaire", "$questionnaire-package"],
    terminologyNotes: "Separates payer policy rule authorship from EHR storage.",
    versions: [
      { version: "2.0.1", fhirRelease: "R4", status: "Active STU2", breakingChanges: "Adaptive Questionnaire support & $questionnaire-package operation." },
    ],
  },
  {
    id: "davinci-pas",
    name: "Da Vinci Prior Authorization Support (PAS)",
    canonicalUrl: "http://hl7.org/fhir/us/davinci-pas",
    purpose: "Real-time FHIR Claim ($submit) mapped cleanly to HIPAA X12 278 transactions.",
    dependencies: ["X12 278 5010X217", "US Core"],
    keyProfiles: ["PAS Claim", "PAS ClaimResponse", "Claim/$submit", "Claim/$inquire"],
    terminologyNotes: "Payers behind HIPAA mandate convert PAS FHIR Bundle to/from X12 278.",
    versions: [
      { version: "2.0.1", fhirRelease: "R4", status: "Active STU2", breakingChanges: "Aligned with CMS-0057 72h/7d turnaround SLA & subscription notifications." },
    ],
  },
  {
    id: "davinci-pdex",
    name: "Da Vinci Payer Data Exchange (PDex)",
    canonicalUrl: "http://hl7.org/fhir/us/davinci-pdex",
    purpose: "Payer-to-Payer & Provider Access member clinical history sharing.",
    dependencies: ["US Core", "Da Vinci HRex"],
    keyProfiles: ["$member-match", "Provider Access API", "Payer-to-Payer Bulk"],
    terminologyNotes: "Maps adjudicated claims to USCDI clinical resources cleanly.",
    versions: [
      { version: "2.0.0", fhirRelease: "R4", status: "Active STU2", breakingChanges: "Required under CMS-0057 for Payer-to-Payer opt-in & Provider Access Bulk." },
    ],
  },
  {
    id: "davinci-hrex",
    name: "Da Vinci Health Record Exchange (HRex)",
    canonicalUrl: "http://hl7.org/fhir/us/davinci-hrex",
    purpose: "Shared foundation profiles ($member-match, Consent, Coverage) used across all Da Vinci IGs.",
    dependencies: ["US Core"],
    keyProfiles: ["HRex MemberMatch", "HRex Coverage", "HRex Consent"],
    terminologyNotes: "Canonical base for PAS, PDex, CRD, and DTR.",
    versions: [{ version: "1.0.0", fhirRelease: "R4", status: "Active STU1", breakingChanges: "Foundational cross-IG profiles." }],
  },
  {
    id: "ccda-on-fhir",
    name: "C-CDA on FHIR",
    canonicalUrl: "http://hl7.org/fhir/us/ccda",
    purpose: "Mapping standard between HL7 C-CDA R2.1 XML clinical documents and FHIR Composition Bundles.",
    dependencies: ["US Core", "C-CDA R2.1"],
    keyProfiles: ["CCD Composition", "Discharge Summary", "Referral Note"],
    terminologyNotes: "Supports bidirectional conversion between TEFCA/Carequality C-CDA and FHIR REST.",
    versions: [{ version: "1.2.0", fhirRelease: "R4", status: "Active STU1.2", breakingChanges: "Updated US Core alignment for USCDI." }],
  },
];

export const US_IG_CATALOG = US_IMPLEMENTATION_GUIDES;

export function validateFhirResourcePayload(rawJson: string): {
  valid: boolean;
  resourceType?: string;
  issues: { severity: "error" | "warning"; message: string }[];
} {
  try {
    const obj = JSON.parse(rawJson) as Record<string, unknown>;
    const issues: { severity: "error" | "warning"; message: string }[] = [];
    const rt = String(obj.resourceType ?? "");
    if (!rt) {
      return { valid: false, issues: [{ severity: "error", message: "Missing top-level 'resourceType'." }] };
    }
    const spec = FHIR_RESOURCE_CATALOG.find((r) => r.resourceType === rt);
    if (!spec && rt !== "Bundle") {
      issues.push({ severity: "warning", message: `'${rt}' is not in the 32 core US Studio catalog; validating base structure.` });
    }
    if (rt === "Bundle") {
      if (!obj.type) issues.push({ severity: "error", message: "Bundle requires 'type' (e.g. collection, transaction, searchset)." });
      if (!Array.isArray(obj.entry)) issues.push({ severity: "warning", message: "Bundle has no 'entry' array." });
    } else if (spec) {
      for (const req of spec.requiredElements) {
        const key = req.split(" ")[0];
        if (key === "subject" && !obj.subject && !obj.patient) {
          issues.push({ severity: "warning", message: `Expected reference '${key}' for ${rt}.` });
        } else if (key !== "subject" && key !== "beneficiary" && !(key in obj)) {
          issues.push({ severity: "warning", message: `Recommended/Required element '${req}' is absent in ${rt}.` });
        }
      }
    }
    if (!obj.id) issues.push({ severity: "warning", message: "No 'id' field present (normal only on POST create)." });
    return {
      valid: !issues.some((i) => i.severity === "error"),
      resourceType: rt,
      issues,
    };
  } catch (e) {
    return {
      valid: false,
      issues: [{ severity: "error", message: `Invalid JSON: ${(e as Error).message}` }],
    };
  }
}
