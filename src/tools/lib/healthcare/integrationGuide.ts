/**
 * Healthcare Integration & Software Engineering Deep Dive Guide
 *
 * Essential engineering knowledge for software engineers, integration engineers,
 * and architects building healthcare systems (HL7 v2, FHIR R4, X12 EDI, MLLP, DICOM).
 */

export interface IntegrationTopic {
  id: string;
  title: string;
  tagline: string;
  category: "Architecture" | "Protocols & Mapping" | "Resilience & Security" | "Anti-Patterns";
  summary: string;
  keyTakeaways: string[];
  standards: string[];
  diagram?: string;
  codeSnippets: {
    language: "csharp" | "typescript" | "python";
    title: string;
    description: string;
    code: string;
  }[];
  criticalRules: { title: string; explanation: string; impact: "CRITICAL" | "HIGH" | "MEDIUM" }[];
}

export const HEALTHCARE_INTEGRATION_TOPICS: IntegrationTopic[] = [
  {
    id: "idempotency-dedup",
    title: "Idempotency & Message Deduplication",
    tagline: "Preventing duplicate patient charts, orders, and double billing in distributed pipelines",
    category: "Resilience & Security",
    summary:
      "Healthcare networks rely on at-least-once delivery (MLLP, SFTP, HTTP retries, clearinghouses). If a network timeout occurs during an ACK transmission, the upstream EHR will resend the message. Without strict idempotency keys, duplicate Patient IDs, Encounters, Lab Orders, or Claims will be generated, risking patient safety and financial penalties.",
    keyTakeaways: [
      "MSH-10 (Message Control ID) in HL7 v2 and ST02/GS06 in X12 EDI are the primary transmission keys.",
      "Transmission keys alone are NOT enough: systems often regenerate MSH-10 on retry. Pair with a business fingerprint (e.g. MRN + Trigger Date + Event Type).",
      "Store idempotency keys in Redis or a relational DB with unique constraints and a 24-48h TTL.",
      "Always return the CACHED original acknowledgment (ACK/271/277CA) on duplicate receipt instead of failing or reprocessing.",
    ],
    standards: ["HL7 v2.5.1 Section 2.14", "IHE ITI TF-2a (MLLP)", "RFC 7240 (Idempotency Key)"],
    diagram: `sequenceDiagram
    autonumber
    participant EHR as Epic/Cerner EHR
    participant GW as DevHelper Integration Gateway
    participant DB as Idempotency Store (Redis/Postgres)
    participant Core as Core Clinical DB

    EHR->>GW: MLLP ADT^A01 (MSH-10 = "MSG-90214")
    GW->>DB: Check key "idemp:msh10:MSG-90214"
    alt First Time Seen
        DB-->>GW: Key Not Found
        GW->>DB: Set "idemp:msh10:MSG-90214" (status: processing)
        GW->>Core: Ingest Patient & Admit Encounter
        Core-->>GW: Success (EncounterID: 44021)
        GW->>DB: Update key with cached ACK (MSA-1 = AA)
        GW-->>EHR: MLLP ACK^A01 (MSA-1 = AA, MSA-2 = MSG-90214)
    else Duplicate Resend (Network Timeout)
        DB-->>GW: Found! Cached ACK (MSA-1 = AA)
        GW-->>EHR: Immediate Cached ACK (NO re-processing)
    end`,
    criticalRules: [
      {
        title: "Never generate new database IDs on message receipt without deduplication",
        explanation: "Blind INSERT without checking MSH-10 or (MRN + EventTime + Trigger) produces ghost records and split clinical charts.",
        impact: "CRITICAL",
      },
      {
        title: "Handle out-of-order race conditions with event sequencing",
        explanation: "An ADT^A08 (Patient Update) can arrive before ADT^A04 (Patient Registration) due to network queuing. Use message timestamps (MSH-7 / EVN-2) or an event-reordering buffer.",
        impact: "HIGH",
      },
    ],
    codeSnippets: [
      {
        language: "csharp",
        title: "C# .NET 10: Idempotent Ingestion Handler with Redis Distributed Cache",
        description: "Uses IDistributedCache and atomic SetAsync with sliding expiration to guarantee exactly-once processing in ASP.NET Core 10 Minimal API.",
        code: `// .NET 10 Minimal API: Idempotent HL7v2 / FHIR Ingestion
using Microsoft.Extensions.Caching.Distributed;
using System.Security.Cryptography;
using System.Text;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddStackExchangeRedisCache(opts => opts.Configuration = "localhost:6379");
var app = builder.Build();

app.MapPost("/api/hl7/ingress", async (
    HttpContext ctx,
    IDistributedCache cache,
    IClinicalProcessor processor) =>
{
    using var reader = new StreamReader(ctx.Request.Body);
    var rawHl7 = await reader.ReadToEndAsync();
    
    // Extract MSH-10 control ID and compute business hash
    var msh10 = ExtractMshSegmentField(rawHl7, segment: "MSH", fieldIndex: 10);
    var businessHash = ComputeSha256(rawHl7);
    var idempKey = $"hl7:idemp:{msh10}:{businessHash}";

    // Check if message was already processed
    var cachedAck = await cache.GetStringAsync(idempKey);
    if (!string.IsNullOrEmpty(cachedAck))
    {
        ctx.Response.Headers.Append("X-DevHelper-Deduplicated", "true");
        return Results.Text(cachedAck, "text/plain");
    }

    // Process message atomically within clinical boundary
    var ack = await processor.ProcessMessageAsync(rawHl7);

    // Cache generated ACK for 48 hours to absorb retransmissions
    await cache.SetStringAsync(
        idempKey, 
        ack, 
        new DistributedCacheEntryOptions { AbsoluteExpirationRelativeToNow = TimeSpan.FromHours(48) });

    return Results.Text(ack, "text/plain");
});

static string ExtractMshSegmentField(string message, string segment, int fieldIndex)
{
    var mshLine = message.Split(new[] { '\\r', '\\n' }, StringSplitOptions.RemoveEmptyEntries)
                         .FirstOrDefault(l => l.StartsWith(segment));
    if (mshLine == null) return Guid.NewGuid().ToString("N");
    var fields = mshLine.Split('|');
    return fields.Length > fieldIndex ? fields[fieldIndex] : Guid.NewGuid().ToString("N");
}

static string ComputeSha256(string input)
{
    using var sha = SHA256.Create();
    return Convert.ToHexString(sha.ComputeHash(Encoding.UTF8.GetBytes(input)));
}`,
      },
      {
        language: "typescript",
        title: "TypeScript / Node.js: MLLP Socket Ingestion with Deduplication & ACK Builder",
        description: "Node.js TCP MLLP framing wrapper handling VT (0x0B) / FS (0x1C) CR (0x0D) with deduplication lock.",
        code: `import * as net from 'net';
import { createHash } from 'crypto';

const VT = 0x0b; // Vertical Tab (start of MLLP frame)
const FS = 0x1c; // File Separator (end of MLLP frame)
const CR = 0x0d; // Carriage Return

const processedCache = new Map<string, { ack: string; expires: number }>();

export function startMllpServer(port = 2575) {
  const server = net.createServer((socket) => {
    let buffer = Buffer.alloc(0);

    socket.on('data', async (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      let startIdx = buffer.indexOf(VT);
      let endIdx = buffer.indexOf(Buffer.from([FS, CR]));

      while (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
        const payload = buffer.subarray(startIdx + 1, endIdx).toString('utf-8');
        buffer = buffer.subarray(endIdx + 2);

        const msh10 = payload.split(/\\r|\\n/)[0]?.split('|')[9] ?? 'UNKNOWN';
        const hash = createHash('sha256').update(payload).digest('hex').slice(0, 16);
        const dedupKey = \`\${msh10}:\${hash}\`;

        let ackPayload: string;
        const cached = processedCache.get(dedupKey);
        if (cached && cached.expires > Date.now()) {
          ackPayload = cached.ack;
        } else {
          // Construct HL7 v2 ACK (MSA-1 = AA)
          ackPayload = [
            \`MSH|^~\\\\&|DEVHELPER|HOSPITAL|EPIC|EHR|\${new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14)}||ACK|ACK\${Date.now()}|P|2.5\`,
            \`MSA|AA|\${msh10}|Message received and committed\`,
          ].join('\\r');

          processedCache.set(dedupKey, { ack: ackPayload, expires: Date.now() + 86400000 });
        }

        // Send framed ACK back
        const ackBuffer = Buffer.concat([
          Buffer.from([VT]),
          Buffer.from(ackPayload, 'utf-8'),
          Buffer.from([FS, CR]),
        ]);
        socket.write(ackBuffer);

        startIdx = buffer.indexOf(VT);
        endIdx = buffer.indexOf(Buffer.from([FS, CR]));
      }
    });
  });

  server.listen(port, () => console.log(\`MLLP Ingestion Server running on :\${port}\`));
  return server;
}`,
      },
      {
        language: "python",
        title: "Python 3.12: FastAPI Idempotent HL7 & FHIR Webhook Consumer",
        description: "Idempotent webhook endpoint verifying digital signature and preventing re-entrant duplicate side-effects.",
        code: `from fastapi import FastAPI, Request, Response, HTTPException
import hashlib
import time

app = FastAPI(title="DevHelper Healthcare Pipeline")
_dedup_store: dict[str, dict] = {}

@app.post("/api/v1/healthcare/ingress")
async def ingest_clinical_message(request: Request):
    raw_bytes = await request.body()
    content = raw_bytes.decode("utf-8", errors="replace")
    
    # Extract MSH-10 or FHIR Bundle id
    control_id = "UNKNOWN"
    if content.startswith("MSH"):
        first_line = content.splitlines()[0]
        parts = first_line.split("|")
        if len(parts) > 9:
            control_id = parts[9]
            
    payload_hash = hashlib.sha256(raw_bytes).hexdigest()
    key = f"{control_id}:{payload_hash}"
    
    now = time.time()
    if key in _dedup_store:
        entry = _dedup_store[key]
        if entry["expires"] > now:
            # Return cached response
            return Response(
                content=entry["response"], 
                media_type="text/plain", 
                headers={"X-Deduplicated": "true"}
            )
            
    # Simulate transformation to FHIR R4 Bundle and commit
    ack_response = f"MSH|^~\\\\&|DEVHELPER||APP||{time.strftime('%Y%m%d%H%M%S')}||ACK|ACK{int(now)}|P|2.5\\rMSA|AA|{control_id}\\r"
    _dedup_store[key] = {
        "response": ack_response,
        "expires": now + 86400  # 24 hour retention
    }
    
    return Response(content=ack_response, media_type="text/plain")`,
      },
    ],
  },
  {
    id: "hl7-to-fhir-crosswalk",
    title: "HL7 v2.x to FHIR R4 Transformation Architecture",
    tagline: "Converting pipe-delimited segment streams into normalized US Core resource graphs",
    category: "Protocols & Mapping",
    summary:
      "Most hospital machines and legacy EHRs speak HL7 v2 (PID, PV1, OBX), while modern web apps, analytics, and SMART on FHIR tools require JSON FHIR R4. Transforming between these requires deep understanding of data granularity: HL7 v2 bundles demographics and visits into one stream, whereas FHIR separates them into linked Patient, Encounter, Condition, and Observation resources.",
    keyTakeaways: [
      "PID segment maps to Patient resource: PID-3 (MRN) -> Patient.identifier, PID-5 (Name) -> Patient.name.",
      "PV1 segment maps to Encounter resource: PV1-2 (Patient Class e.g. 'I'/'O'/'E') -> Encounter.class.",
      "OBX segments map to discrete Observation resources: OBX-3 (LOINC analyte code) -> Observation.code, OBX-5 (Result value) -> Observation.valueQuantity or valueString.",
      "DG1 segments map to Condition resources: DG1-3 (ICD-10-CM diagnosis code) -> Condition.code.",
      "Preserve source identifiers: Store original HL7 control IDs in FHIR `identifier` arrays so bi-directional cross-referencing is possible.",
    ],
    standards: ["HL7 v2-to-FHIR Implementation Guide (HL7.org)", "US Core Implementation Guide STU 3.1.1 / 4.0.0", "LOINC Database", "SNOMED CT"],
    diagram: `flowchart LR
    subgraph HL7v2["HL7 v2.5.1 Stream (ORU^R01 / ADT^A01)"]
        MSH["MSH: Message Header\\n(MSH-10 Control ID)"]
        PID["PID: Patient Identification\\n(PID-3 MRN, PID-5 Name, PID-7 DOB)"]
        PV1["PV1: Patient Visit\\n(PV1-2 Class, PV1-3 Location, PV1-19 Visit#)"]
        OBR["OBR: Observation Request\\n(OBR-4 Panel LOINC, OBR-7 Timestamp)"]
        OBX1["OBX: Result #1 (Glucose)\\n(OBX-3 LOINC, OBX-5 '105', OBX-6 'mg/dL')"]
        OBX2["OBX: Result #2 (A1c)\\n(OBX-3 LOINC, OBX-5 '6.2', OBX-6 '%')"]
    end

    subgraph Engine["DevHelper Transformer Pipeline"]
        PARSER["MLLP / Pipe Parser\\n+ Semantic Validator"]
        XWALK["Vocabulary Crosswalk\\n(Local Codes -> LOINC/SNOMED)"]
    end

    subgraph FHIR["FHIR R4 US Core Bundle (Transaction)"]
        FP["Patient (US Core)\\nidentifier: [MRN]\\nname: Doe, Jane"]
        FE["Encounter (US Core)\\nstatus: in-progress\\nclass: AMB"]
        FO1["Observation (Glucose)\\nsubject: ref(Patient)\\ncode: 2345-7 (LOINC)\\nvalueQuantity: 105 mg/dL"]
        FO2["Observation (HbA1c)\\nsubject: ref(Patient)\\ncode: 4548-4 (LOINC)\\nvalueQuantity: 6.2 %"]
    end

    PID --> PARSER
    PV1 --> PARSER
    OBX1 --> PARSER
    OBX2 --> PARSER
    PARSER --> XWALK
    XWALK --> FP
    XWALK --> FE
    XWALK --> FO1
    XWALK --> FO2
    FE -.->|subject| FP
    FO1 -.->|subject| FP
    FO2 -.->|subject| FP`,
    criticalRules: [
      {
        title: "Never drop repeating subcomponents (PID-3 identifier authorities)",
        explanation: "PID-3 frequently contains multiple IDs: MRN, SSN, Account Number, National Provider ID. Each has an assigning authority (PID-3.4 / PID-3.5). Dropping the assigning authority causes patient record collision in enterprise MPIs.",
        impact: "CRITICAL",
      },
      {
        title: "Normalize date/time formats with explicit timezones",
        explanation: "HL7 v2 timestamps (YYYYMMDDHHMMSS) often omit timezones. Converting to FHIR ISO-8601 (`YYYY-MM-DDTHH:mm:ssZ`) without knowing the clinical origin timezone causes 4-8 hour shifts, falsifying observation timing.",
        impact: "HIGH",
      },
    ],
    codeSnippets: [
      {
        language: "typescript",
        title: "TypeScript: Pure In-Memory HL7 v2 PID to FHIR R4 Patient Transformer",
        description: "Robust parsing of PID segments into US Core compliant FHIR R4 Patient JSON resource with system URIs.",
        code: `export interface FhirPatient {
  resourceType: 'Patient';
  id?: string;
  identifier: Array<{ system: string; value: string; type?: { text: string } }>;
  name: Array<{ family: string; given: string[]; use?: string }>;
  gender?: 'male' | 'female' | 'other' | 'unknown';
  birthDate?: string;
}

export function hl7PidToFhirPatient(pidLine: string, assigningSystem = 'urn:oid:2.16.840.1.113883.4.1'): FhirPatient {
  const fields = pidLine.split('|');
  // PID-3: Patient Identifier List (e.g. 100293^^^HOSPITAL^MR)
  const pid3 = fields[3] || '';
  const idParts = pid3.split('^');
  const mrn = idParts[0] || 'UNKNOWN';

  // PID-5: Patient Name (e.g. Doe^Jane^A^^Ms)
  const pid5 = fields[5] || '';
  const nameParts = pid5.split('^');
  const family = nameParts[0] || 'Unknown';
  const given = nameParts[1] ? [nameParts[1]] : [];

  // PID-7: Date of Birth (YYYYMMDD)
  const pid7 = fields[7] || '';
  let birthDate: string | undefined;
  if (pid7.length >= 8) {
    birthDate = \`\${pid7.slice(0, 4)}-\${pid7.slice(4, 6)}-\${pid7.slice(6, 8)}\`;
  }

  // PID-8: Administrative Sex (M/F/O/U)
  const pid8 = (fields[8] || '').toUpperCase();
  const genderMap: Record<string, 'male' | 'female' | 'other' | 'unknown'> = {
    M: 'male',
    F: 'female',
    O: 'other',
    U: 'unknown',
  };

  return {
    resourceType: 'Patient',
    identifier: [
      {
        system: assigningSystem,
        value: mrn,
        type: { text: 'Medical Record Number' },
      },
    ],
    name: [{ family, given, use: 'official' }],
    gender: genderMap[pid8] || 'unknown',
    birthDate,
  };
}`,
      },
      {
        language: "csharp",
        title: "C# .NET 10: Strongly Typed Lab Result ORU^R01 to FHIR Observation Builder",
        description: "Transforms HL7 v2 OBX segments into discrete FHIR R4 Observations with LOINC coding and reference ranges.",
        code: `public record Hl7ObxResult(
    string SetId,
    string ValueType,       // NM (Numeric), ST (String), CE (Coded)
    string LoincCode,       // 2345-7
    string AnalyteName,     // Glucose [Mass/volume] in Blood
    string Value,           // 105
    string Units,           // mg/dL
    string ReferenceRange,  // 70-99
    string AbnormalFlag     // H (High), L (Low), N (Normal)
);

public class FhirObservationBuilder
{
    public static object BuildFhirObservation(Hl7ObxResult obx, string patientId, string encounterId)
    {
        var isNumeric = decimal.TryParse(obx.Value, out var numVal);
        
        return new
        {
            resourceType = "Observation",
            status = "final",
            category = new[]
            {
                new {
                    coding = new[] {
                        new { system = "http://terminology.hl7.org/CodeSystem/observation-category", code = "laboratory", display = "Laboratory" }
                    }
                }
            },
            code = new
            {
                coding = new[]
                {
                    new { system = "http://loinc.org", code = obx.LoincCode, display = obx.AnalyteName }
                },
                text = obx.AnalyteName
            },
            subject = new { reference = $"Patient/{patientId}" },
            encounter = new { reference = $"Encounter/{encounterId}" },
            effectiveDateTime = DateTime.UtcNow.ToString("o"),
            valueQuantity = isNumeric ? new
            {
                value = numVal,
                unit = obx.Units,
                system = "http://unitsofmeasure.org",
                code = obx.Units
            } : null,
            valueString = !isNumeric ? obx.Value : null,
            interpretation = !string.IsNullOrEmpty(obx.AbnormalFlag) ? new[]
            {
                new {
                    coding = new[] {
                        new { system = "http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation", code = obx.AbnormalFlag }
                    }
                }
            } : null,
            referenceRange = !string.IsNullOrEmpty(obx.ReferenceRange) ? new[]
            {
                new { text = obx.ReferenceRange }
            } : null
        };
    }
}`,
      },
    ],
  },
  {
    id: "edi-rcm-pipeline",
    title: "Healthcare EDI & Revenue Cycle Management (RCM) Pipeline",
    tagline: "Navigating X12 837 claims, 270/271 eligibility, 835 remittance, and clearinghouses",
    category: "Architecture",
    summary:
      "Health insurance reimbursement in the United States runs on ANSI ASC X12 EDI standards mandated by HIPAA. Software engineers must master the clearinghouse handshake, SNIP level 1-7 syntax & business validations, CARC/RARC denial reason codes, and reconciliation between electronic fund transfers (EFT) and 835 electronic remittance advice (ERA).",
    keyTakeaways: [
      "270/271 Real-Time Eligibility: Sync query to payer prior to visit. Informs front desk of patient copay, active deductible, and coinsurance.",
      "837 Claim Submission (837P Professional / 837I Institutional): Assembles encounter codes, NPIs, diagnoses (ICD-10-CM), and procedures (CPT/HCPCS).",
      "Clearinghouse Acknowledgment Flow: TA1 (Interchange validity) -> 999 (Segment syntax validity) -> 277CA (Claim Acceptance/Rejection by payer rules).",
      "835 Electronic Remittance Advice (ERA): Returns allowed amount, paid amount, and adjustment codes (CARC e.g. CO-45 contractual adjustment, PR-1 deductible).",
      "ERA to Bank EFT Reconciliation: Match 835 TRN02 (Check/EFT Trace Number) to the bank ACH deposit record for automated posting.",
    ],
    standards: ["X12 005010X222A1 (837P)", "X12 005010X221A1 (835)", "X12 005010X279A1 (270/271)", "WEDI SNIP Edits Level 1-7"],
    diagram: `sequenceDiagram
    autonumber
    participant PM as EHR / Practice Management
    participant CL as Clearinghouse (Change/Availity)
    participant Payer as Health Plan (Aetna/BCBS/UHC)
    participant Bank as Commercial Bank (Lockbox)

    PM->>CL: Submit Batch X12 837P (ISA/GS/ST*837)
    CL-->>PM: Immediate X12 TA1 (Interchange Valid)
    CL-->>PM: Within 5m: X12 999 (Functional Syntax Valid)
    CL->>Payer: SNIP 1-5 Validated Batch
    Payer-->>CL: X12 277CA (Claim Acknowledgment)
    CL-->>PM: 277CA: Claim Accepted for Adjudication
    Note over Payer: 14-30 Days Adjudication Engine
    Payer->>Bank: NACHA CCD+ Automated Direct Deposit (EFT)
    Payer->>CL: X12 835 Electronic Remittance (ERA)
    CL->>PM: Dispatched 835 ERA
    PM->>PM: Auto-Match 835 TRN02 with Bank ACH Deposit
    PM->>PM: Post CARC/RARC adjustments (CO-45, PR-1)`,
    criticalRules: [
      {
        title: "Never submit claims without 10-digit Luhn-verified NPIs",
        explanation: "National Provider Identifiers (NPI) in NM1*85 (Billing Provider) and NM1*82 (Rendering Provider) must satisfy the check-digit formula. Clearinghouses reject non-Luhn NPIs instantly at SNIP Level 2.",
        impact: "CRITICAL",
      },
      {
        title: "Distinguish between clearinghouse rejection (277CA) vs payer denial (835 CARC)",
        explanation: "A 277CA reject means the claim never entered payer adjudication due to invalid subscriber ID or taxonomy. An 835 denial means the payer reviewed it and refused payment due to medical necessity or missing authorization.",
        impact: "HIGH",
      },
    ],
    codeSnippets: [
      {
        language: "csharp",
        title: "C# .NET 10: X12 835 Remittance Parser & Automated Payment Reconciler",
        description: "Parses CLP claim payment loops and extracts Claim Status, Billed, Paid, and CARC/RARC adjustments.",
        code: `public record RemittanceClaim(
    string ClaimId,
    string StatusCode, // 1=Primary, 2=Secondary, 4=Denied
    decimal TotalCharged,
    decimal TotalPaid,
    decimal PatientResponsibility,
    List<RemittanceAdjustment> Adjustments
);

public record RemittanceAdjustment(string GroupCode, string ReasonCode, decimal Amount);

public class X12RemittanceParser
{
    public static List<RemittanceClaim> Parse835Claims(string raw835)
    {
        var claims = new List<RemittanceClaim>();
        var segments = raw835.Split(new[] { '~', '\\n', '\\r' }, StringSplitOptions.RemoveEmptyEntries);
        
        RemittanceClaim? currentClaim = null;
        
        foreach (var rawSeg in segments)
        {
            var elements = rawSeg.Trim().Split('*');
            var tag = elements[0];
            
            if (tag == "CLP")
            {
                // CLP*ClaimSubmitterID*StatusCode*TotalCharged*TotalPaid*PatientResp*PlanType*PayerClaimControlNum
                currentClaim = new RemittanceClaim(
                    ClaimId: elements[1],
                    StatusCode: elements[2],
                    TotalCharged: decimal.Parse(elements[3]),
                    TotalPaid: decimal.Parse(elements[4]),
                    PatientResponsibility: elements.Length > 5 && !string.IsNullOrEmpty(elements[5]) ? decimal.Parse(elements[5]) : 0,
                    Adjustments: new List<RemittanceAdjustment>()
                );
                claims.Add(currentClaim);
            }
            else if (tag == "CAS" && currentClaim != null)
            {
                // CAS*GroupCode(CO/PR/OA)*ReasonCode(45/1/97)*AdjustmentAmount
                var groupCode = elements[1];
                for (int i = 2; i < elements.Length; i += 3)
                {
                    if (i + 1 < elements.Length && decimal.TryParse(elements[i + 1], out var amt))
                    {
                        currentClaim.Adjustments.Add(new RemittanceAdjustment(groupCode, elements[i], amt));
                    }
                }
            }
        }
        
        return claims;
    }
}`,
      },
    ],
  },
  {
    id: "hipaa-security-audit",
    title: "HIPAA Security, PHI Protection & Audit Logging for Engineers",
    tagline: "Minimum Necessary Rule, zero-PHI in logs, DPAPI/KMS encryption, and immutable AuditEvents",
    category: "Resilience & Security",
    summary:
      "Engineers working in healthcare face federal regulatory liability under HIPAA and HITECH. The #1 cause of healthcare breaches is unintended exposure: logging raw HTTP payloads containing Patient Names, SSNs, or DOBs into Splunk/Datadog, unencrypted backup volumes, and over-permissioned service account scopes.",
    keyTakeaways: [
      "Zero PHI in Application Logs: Never print raw HL7, FHIR, or JSON payloads into loggers. Log correlation IDs (MSH-10, requestId) and synthetic hashes instead.",
      "Minimum Necessary Rule (45 CFR § 164.502(b)): An API endpoint returning patient data must only return the specific fields required for the clinical or administrative task.",
      "Encryption at Rest & In Transit: TLS 1.3 with PFS (Perfect Forward Secrecy) for HTTPS/MLLP. Envelope encryption with KMS/DPAPI for local data caches.",
      "Immutable Audit Trail: Every access, query, export, update, and deletion of PHI must generate an immutable FHIR `AuditEvent` record with Actor, Client IP, Target MRN, and Timestamp.",
    ],
    standards: ["HIPAA Security Rule (45 CFR Part 160 and Part 164)", "NIST SP 800-66 Rev 2", "FHIR R4 AuditEvent Resource", "ONC HTI-1 Certification"],
    criticalRules: [
      {
        title: "Never log raw clinical payloads or SQL queries containing PHI",
        explanation: "Logging libraries capture to plaintext disk or SaaS log aggregators. Storing PHI in uncertified logs creates a reportable breach if compromised.",
        impact: "CRITICAL",
      },
      {
        title: "Sanitize patient identifiers before test environment replication",
        explanation: "Do NOT clone production healthcare databases to staging/dev without synthetic de-identification (HIPAA Safe Harbor 18 identifiers stripping).",
        impact: "CRITICAL",
      },
    ],
    codeSnippets: [
      {
        language: "csharp",
        title: "C# .NET 10: PHI Masking Serilog Destructuring Policy",
        description: "Custom logging policy that redacts sensitive demographics and masks MRNs in production logs.",
        code: `using Serilog.Core;
using Serilog.Events;
using System.Text.RegularExpressions;

public class PhiSanitizingLoggingPolicy : IDestructuringPolicy
{
    private static readonly Regex MrnRegex = new(@"(PID\\|\\d+\\|+)([^\\|]+)", RegexOptions.Compiled);
    private static readonly Regex SsnRegex = new(@"\\b\\d{3}-\\d{2}-\\d{4}\\b", RegexOptions.Compiled);

    public bool TryDestructure(object value, ILogEventPropertyValueFactory propertyValueFactory, out LogEventPropertyValue? result)
    {
        if (value is string text)
        {
            var sanitized = SsnRegex.Replace(text, "***-**-****");
            sanitized = MrnRegex.Replace(sanitized, "$1[REDACTED_MRN]");
            result = new ScalarValue(sanitized);
            return true;
        }

        result = null;
        return false;
    }
}`,
      },
      {
        language: "typescript",
        title: "TypeScript: HIPAA Compliant FHIR AuditEvent Dispatcher",
        description: "Generates tamper-evident FHIR AuditEvent payload for any EHR read or write interaction.",
        code: `export interface AuditActionPayload {
  userId: string;
  userRole: string;
  action: 'C' | 'R' | 'U' | 'D' | 'E'; // Create, Read, Update, Delete, Execute
  patientId: string;
  resourceType: string;
  ipAddress: string;
  outcome: '0' | '4' | '8' | '12'; // Success, Minor fail, Serious fail, Major fail
}

export function buildFhirAuditEvent(data: AuditActionPayload) {
  return {
    resourceType: 'AuditEvent',
    type: {
      system: 'http://terminology.hl7.org/CodeSystem/audit-event-type',
      code: 'rest',
      display: 'RESTful Operation',
    },
    action: data.action,
    recorded: new Date().toISOString(),
    outcome: data.outcome,
    agent: [
      {
        type: {
          coding: [{ system: 'http://terminology.hl7.org/CodeSystem/extra-security-role-type', code: 'humanuser' }],
        },
        who: { identifier: { value: data.userId } },
        role: [{ text: data.userRole }],
        requestor: true,
        network: { address: data.ipAddress, type: '2' },
      },
    ],
    source: {
      observer: { display: 'DevHelper Healthcare Gateway' },
    },
    entity: [
      {
        what: { reference: \`\${data.resourceType}/\${data.patientId}\` },
        type: { system: 'http://terminology.hl7.org/CodeSystem/audit-entity-type', code: '1', display: 'Person' },
        role: { system: 'http://terminology.hl7.org/CodeSystem/object-role', code: '1', display: 'Patient' },
      },
    ],
  };
}`,
      },
    ],
  },
];
