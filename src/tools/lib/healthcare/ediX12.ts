export interface X12Segment {
  index: number;
  tag: string;
  description: string;
  elements: string[];
  raw: string;
}

export interface ParsedX12Interchange {
  transactionSetId: string;
  transactionLabel: string;
  senderId: string;
  receiverId: string;
  controlNumber: string;
  elementSep: string;
  segmentTerm: string;
  segments: X12Segment[];
  validationIssues: { severity: "error" | "warning"; message: string }[];
}

export interface TerminologyEntry {
  system: "ICD-10-CM" | "ICD-10-PCS" | "CPT" | "HCPCS" | "SNOMED CT" | "LOINC" | "RxNorm" | "NDC" | "DICOM" | "NCPDP";
  code: string;
  display: string;
  category: string;
}

export const X12_TRANSACTION_INFO: Record<string, { name: string; ig: string; sample: string }> = {
  "270": {
    name: "270 Health Care Eligibility Benefit Inquiry",
    ig: "005010X279A1",
    sample: "ISA*00*          *00*          *ZZ*SENDERCLINIC   *ZZ*PAYER001       *261128*0900*^*00501*000000001*0*T*:~GS*HS*SENDERCLINIC*PAYER001*20261128*0900*1*X*005010X279A1~ST*270*0001*005010X279A1~BHT*0022*13*REQ-270-01*20261128*0900~HL*1**20*1~NM1*PR*2*ACME HEALTH PLAN*****PI*PAYER001~HL*2*1*21*1~NM1*1P*2*COMMUNITY CLINIC*****XX*1234567893~HL*3*2*22*0~NM1*IL*1*DOE*JANE****MI*MEM998877~DMG*D8*19860412*F~EQ*30~SE*11*0001~GE*1*1~IEA*1*000000001~",
  },
  "271": {
    name: "271 Eligibility Benefit Response",
    ig: "005010X279A1",
    sample: "ISA*00*          *00*          *ZZ*PAYER001       *ZZ*SENDERCLINIC   *261128*0901*^*00501*000000002*0*T*:~GS*HB*PAYER001*SENDERCLINIC*20261128*0901*2*X*005010X279A1~ST*271*0001*005010X279A1~BHT*0022*11*REQ-270-01*20261128*0901~HL*1**20*1~NM1*PR*2*ACME HEALTH PLAN*****PI*PAYER001~HL*2*1*21*1~NM1*1P*2*COMMUNITY CLINIC*****XX*1234567893~HL*3*2*22*0~NM1*IL*1*DOE*JANE****MI*MEM998877~EB*1*IND*30**GOLD PPO*27*2500~SE*10*0001~GE*1*2~IEA*1*000000002~",
  },
  "278": {
    name: "278 Prior Authorization Request / Response",
    ig: "005010X217",
    sample: "ISA*00*          *00*          *ZZ*SENDERCLINIC   *ZZ*PAYER001       *261128*0905*^*00501*000000003*0*T*:~GS*HI*SENDERCLINIC*PAYER001*20261128*0905*3*X*005010X217~ST*278*0001*005010X217~BHT*0007*13*PA-001*20261128*0905~HL*1**20*1~NM1*X3*2*ACME HEALTH PLAN*****PI*PAYER001~HL*2*1*21*1~NM1*1P*2*COMMUNITY CLINIC*****XX*1234567893~HL*3*2*22*1~NM1*IL*1*DOE*JANE****MI*MEM998877~UM*HS*I~SV1*HC:70551*850*UN*1~SE*11*0001~GE*1*3~IEA*1*000000003~",
  },
  "837P": {
    name: "837P Professional Health Care Claim",
    ig: "005010X222A1",
    sample: "ISA*00*          *00*          *ZZ*CLINICBILLING  *ZZ*CLEARINGHOUSE  *261128*1000*^*00501*000000010*0*T*:~GS*HC*CLINICBILLING*CLEARINGHOUSE*20261128*1000*10*X*005010X222A1~ST*837*0001*005010X222A1~BHT*0019*00*CLM-BATCH-1*20261128*1000*CH~NM1*41*2*COMMUNITY CLINIC*****46*123456789~NM1*85*2*COMMUNITY CLINIC*****XX*1234567893~HL*1**20*1~HL*2*1*22*0~SBR*P*18*******CI~NM1*IL*1*DOE*JANE****MI*MEM998877~CLM*CLM-1042*175.00***11:B:1*Y*A*Y*I~HI*ABK:I10~LX*1~SV1*HC:99213*175.00*UN*1***1~SE*13*0001~GE*1*10~IEA*1*000000010~",
  },
  "837I": {
    name: "837I Institutional Claim",
    ig: "005010X223A2",
    sample: "ISA*00*          *00*          *ZZ*HOSPITALBILL   *ZZ*CLEARINGHOUSE  *261128*1015*^*00501*000000011*0*T*:~GS*HC*HOSPITALBILL*CLEARINGHOUSE*20261128*1015*11*X*005010X223A2~ST*837*0001*005010X223A2~BHT*0019*00*INST-01*20261128*1015*CH~CLM*INST-900*4250.00***11:A:1*Y*A*Y*I~CL1*1*1*01~HI*ABK:J189~LX*1~SV2*0450*HC:99284*4250.00*UN*1~SE*8*0001~GE*1*11~IEA*1*000000011~",
  },
  "837D": {
    name: "837D Dental Claim",
    ig: "005010X224A2",
    sample: "ISA*00*          *00*          *ZZ*DENTALCLINIC   *ZZ*CLEARINGHOUSE  *261128*1020*^*00501*000000012*0*T*:~GS*HC*DENTALCLINIC*CLEARINGHOUSE*20261128*1020*12*X*005010X224A2~ST*837*0001*005010X224A2~BHT*0019*00*DEN-01*20261128*1020*CH~CLM*DEN-500*220.00***11:B:1*Y*A*Y*I~LX*1~SV3*AD:D0150*220.00****1~SE*6*0001~GE*1*12~IEA*1*000000012~",
  },
  "835": {
    name: "835 Health Care Claim Payment / Advice (ERA)",
    ig: "005010X221A1",
    sample: "ISA*00*          *00*          *ZZ*PAYER001       *ZZ*CLINICBILLING  *261128*1100*^*00501*000000020*0*T*:~GS*HP*PAYER001*CLINICBILLING*20261128*1100*20*X*005010X221A1~ST*835*0001~BPR*I*140.00*C*ACH*CCP*01*123456789*DA*9876543*1512345678**01*021000021*DA*11223344*20261128~TRN*1*EFT-88990*1512345678~N1*PR*ACME HEALTH PLAN~N1*PE*COMMUNITY CLINIC*XX*1234567893~CLP*CLM-1042*1*175.00*140.00*10.00*CI*PAYERCLM99~CAS*CO*45*25.00~CAS*PR*3*10.00~SE*9*0001~GE*1*20~IEA*1*000000020~",
  },
  "276": {
    name: "276/277 Claim Status Inquiry & Response",
    ig: "005010X212",
    sample: "ISA*00*          *00*          *ZZ*CLINICBILLING  *ZZ*PAYER001       *261128*1200*^*00501*000000030*0*T*:~GS*HR*CLINICBILLING*PAYER001*20261128*1200*30*X*005010X212~ST*276*0001*005010X212~BHT*0010*13*CS-01*20261128*1200~HL*1**20*1~NM1*PR*2*ACME HEALTH PLAN*****PI*PAYER001~HL*2*1*21*1~NM1*41*2*COMMUNITY CLINIC*****46*123456789~HL*3*2*19*1~TRN*1*CLM-1042~REF*1K*PAYERCLM99~SE*10*0001~GE*1*30~IEA*1*000000030~",
  },
  "277CA": {
    name: "277CA Health Care Claim Acknowledgment",
    ig: "005010X214",
    sample: "ISA*00*          *00*          *ZZ*CLEARINGHOUSE  *ZZ*CLINICBILLING  *261128*1205*^*00501*000000031*0*T*:~GS*HN*CLEARINGHOUSE*CLINICBILLING*20261128*1205*31*X*005010X214~ST*277*0001*005010X214~BHT*0085*08*ACK-01*20261128*1205*TH~HL*1**20*1~NM1*85*2*COMMUNITY CLINIC*****XX*1234567893~TRN*2*CLM-1042~STC*A1:19:PR*20261128*WQ*175.00~SE*7*0001~GE*1*31~IEA*1*000000031~",
  },
  "999": {
    name: "999 Implementation Acknowledgment",
    ig: "005010X231A1",
    sample: "ISA*00*          *00*          *ZZ*CLEARINGHOUSE  *ZZ*CLINICBILLING  *261128*1206*^*00501*000000032*0*T*:~GS*FA*CLEARINGHOUSE*CLINICBILLING*20261128*1206*32*X*005010X231A1~ST*999*0001*005010X231A1~AK1*HC*10*005010X222A1~AK2*837*0001*005010X222A1~IK5*A~AK9*A*1*1*1~SE*6*0001~GE*1*32~IEA*1*000000032~",
  },
  "TA1": {
    name: "TA1 Interchange Acknowledgment",
    ig: "ASC X12 Control",
    sample: "ISA*00*          *00*          *ZZ*CLEARINGHOUSE  *ZZ*CLINICBILLING  *261128*1206*^*00501*000000033*0*T*:~TA1*000000010*261128*1000*A*000~IEA*0*000000033~",
  },
  "834": {
    name: "834 Benefit Enrollment & Maintenance",
    ig: "005010X220A1",
    sample: "ISA*00*          *00*          *ZZ*EMPLOYERGRP    *ZZ*PAYER001       *261128*1300*^*00501*000000040*0*T*:~GS*BE*EMPLOYERGRP*PAYER001*20261128*1300*40*X*005010X220A1~ST*834*0001*005010X220A1~BGN*00*ENR-01*20261128*1300~INS*Y*18*021**A~REF*0F*MEM998877~NM1*IL*1*DOE*JANE~SE*6*0001~GE*1*40~IEA*1*000000040~",
  },
  "820": {
    name: "820 Payment Order / Remittance Advice (Premium)",
    ig: "005010X218",
    sample: "ISA*00*          *00*          *ZZ*EMPLOYERGRP    *ZZ*PAYER001       *261128*1305*^*00501*000000041*0*T*:~GS*RA*EMPLOYERGRP*PAYER001*20261128*1305*41*X*005010X218~ST*820*0001*005010X218~BPR*C*5420.00*C*ACH~TRN*1*PREM-202611~ENT*1~RMR*11*GRP100**5420.00~SE*6*0001~GE*1*41~IEA*1*000000041~",
  },
};

const SEGMENT_NAMES: Record<string, string> = {
  ISA: "Interchange Control Header",
  GS: "Functional Group Header",
  ST: "Transaction Set Header",
  BHT: "Beginning of Hierarchical Transaction",
  BPR: "Financial Information (EFT / Payment)",
  TRN: "Trace Number",
  HL: "Hierarchical Level",
  NM1: "Individual or Organizational Name",
  SBR: "Subscriber Information",
  CLM: "Claim Information",
  HI: "Health Care Information / Diagnosis Codes",
  SV1: "Professional Service Line",
  SV2: "Institutional Service Line",
  SV3: "Dental Service Line",
  CLP: "Claim Payment Information",
  CAS: "Claims Adjustment Reason/Amount",
  EB: "Eligibility or Benefit Information",
  STC: "Status Information",
  AK1: "Functional Group Response Header",
  IK5: "Transaction Set Implementation Response",
  TA1: "Interchange Acknowledgment",
  SE: "Transaction Set Trailer",
  GE: "Functional Group Trailer",
  IEA: "Interchange Control Trailer",
};

export function parseX12Edi(raw: string): ParsedX12Interchange {
  const trimmed = raw.trim();
  const issues: { severity: "error" | "warning"; message: string }[] = [];
  if (!trimmed.startsWith("ISA")) {
    issues.push({ severity: "error", message: "X12 interchange should start with an `ISA` envelope segment." });
  }
  const elementSep = trimmed.length > 3 ? trimmed[3] : "*";
  const segmentTerm = trimmed.includes("~") ? "~" : "\n";
  const rawSegs = trimmed
    .split(segmentTerm)
    .map((s) => s.trim())
    .filter(Boolean);

  const segments: X12Segment[] = rawSegs.map((s, idx) => {
    const els = s.split(elementSep);
    const tag = els[0] ?? "";
    return {
      index: idx + 1,
      tag,
      description: SEGMENT_NAMES[tag] ?? `Segment ${tag}`,
      elements: els.slice(1),
      raw: s,
    };
  });

  const isa = segments.find((s) => s.tag === "ISA");
  const st = segments.find((s) => s.tag === "ST");
  const se = segments.find((s) => s.tag === "SE");
  const iea = segments.find((s) => s.tag === "IEA");

  const txId = st?.elements[0] ?? (segments.some((s) => s.tag === "TA1") ? "TA1" : "UNKNOWN");
  if (st && se) {
    const expectedCount = Number(se.elements[0] ?? 0);
    const stIdx = segments.indexOf(st);
    const seIdx = segments.indexOf(se);
    const actualCount = seIdx - stIdx + 1;
    if (expectedCount > 0 && expectedCount !== actualCount) {
      issues.push({
        severity: "error",
        message: `SE01 segment count mismatch: declared ${expectedCount}, actual ST..SE count is ${actualCount}.`,
      });
    }
  } else if (txId !== "TA1") {
    issues.push({ severity: "warning", message: "Missing paired ST / SE transaction envelope." });
  }
  if (!iea) issues.push({ severity: "warning", message: "Missing IEA interchange trailer." });

  return {
    transactionSetId: txId,
    transactionLabel: X12_TRANSACTION_INFO[txId]?.name ?? `X12 Transaction ${txId}`,
    senderId: isa?.elements[5]?.trim() ?? "",
    receiverId: isa?.elements[7]?.trim() ?? "",
    controlNumber: isa?.elements[12]?.trim() ?? "",
    elementSep,
    segmentTerm,
    segments,
    validationIssues: issues,
  };
}

export const HEALTHCARE_TERMINOLOGY_CATALOG: TerminologyEntry[] = [
  { system: "ICD-10-CM", code: "I10", display: "Essential (primary) hypertension", category: "Diagnosis" },
  { system: "ICD-10-CM", code: "E11.9", display: "Type 2 diabetes mellitus without complications", category: "Diagnosis" },
  { system: "ICD-10-CM", code: "J18.9", display: "Pneumonia, unspecified organism", category: "Diagnosis" },
  { system: "ICD-10-PCS", code: "0DB60ZZ", display: "Excision of Stomach, Open Approach", category: "Inpatient Procedure" },
  { system: "CPT", code: "99213", display: "Office/outpatient visit, established patient, low complexity", category: "E&M" },
  { system: "CPT", code: "99284", display: "Emergency department visit, moderate complexity", category: "ED" },
  { system: "CPT", code: "70551", display: "MRI brain without contrast", category: "Radiology" },
  { system: "HCPCS", code: "J3490", display: "Unclassified drugs", category: "Supply/Drug" },
  { system: "SNOMED CT", code: "38341003", display: "Hypertensive disorder, systemic arterial", category: "Clinical Problem" },
  { system: "LOINC", code: "4548-4", display: "Hemoglobin A1c/Hemoglobin.total in Blood", category: "Lab Observation" },
  { system: "LOINC", code: "8480-6", display: "Systolic blood pressure", category: "Vital Sign" },
  { system: "RxNorm", code: "197361", display: "Amlodipine 5 MG Oral Tablet", category: "Clinical Drug" },
  { system: "NDC", code: "00069-0154-01", display: "Amlodipine Besylate 5mg Tablet Bottle", category: "Package Drug" },
  { system: "DICOM", code: "1.2.840.10008.5.1.4.1.1.2", display: "CT Image Storage SOP Class UID", category: "Imaging" },
  { system: "NCPDP", code: "B1", display: "Claim Billing Pharmacy Transaction (D.0)", category: "Pharmacy EDI" },
];
