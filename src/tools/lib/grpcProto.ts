export interface ProtoField {
  name: string;
  type: string;
  number: number;
  repeated: boolean;
  optional: boolean;
}

export interface ProtoMessage {
  name: string;
  fields: ProtoField[];
}

export interface ProtoEnum {
  name: string;
  values: { name: string; number: number }[];
}

export interface ProtoRpc {
  name: string;
  requestType: string;
  responseType: string;
  clientStreaming: boolean;
  serverStreaming: boolean;
}

export interface ProtoService {
  name: string;
  rpcs: ProtoRpc[];
}

export interface ParsedProto {
  syntax: string;
  packageName: string;
  services: ProtoService[];
  messages: ProtoMessage[];
  enums: ProtoEnum[];
}

/**
 * Parses Protobuf (.proto v2/v3) definitions into services, RPCs, messages, and enums.
 */
export function parseProtoSchema(source: string): ParsedProto {
  const cleaned = source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "");

  const syntaxMatch = cleaned.match(/syntax\s*=\s*["']([^"']+)["']\s*;/);
  const packageMatch = cleaned.match(/package\s+([a-zA-Z0-9_.]+)\s*;/);

  const services: ProtoService[] = [];
  const messages: ProtoMessage[] = [];
  const enums: ProtoEnum[] = [];

  const serviceRe = /service\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{([\s\S]*?)\}/g;
  let sm: RegExpExecArray | null;
  while ((sm = serviceRe.exec(cleaned)) !== null) {
    const svcName = sm[1];
    const body = sm[2];
    const rpcs: ProtoRpc[] = [];
    const rpcRe =
      /rpc\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(\s*(stream\s+)?([A-Za-z0-9_.]+)\s*\)\s+returns\s*\(\s*(stream\s+)?([A-Za-z0-9_.]+)\s*\)/g;
    let rm: RegExpExecArray | null;
    while ((rm = rpcRe.exec(body)) !== null) {
      rpcs.push({
        name: rm[1],
        clientStreaming: Boolean(rm[2]),
        requestType: rm[3].split(".").pop() || rm[3],
        serverStreaming: Boolean(rm[4]),
        responseType: rm[5].split(".").pop() || rm[5],
      });
    }
    services.push({ name: svcName, rpcs });
  }

  const msgRe = /message\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}/g;
  let mm: RegExpExecArray | null;
  while ((mm = msgRe.exec(cleaned)) !== null) {
    const msgName = mm[1];
    const body = mm[2];
    const fields: ProtoField[] = [];
    const fieldRe =
      /(?:(repeated|optional|required)\s+)?([A-Za-z0-9_.<>]+)\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(\d+)\s*(?:\[[^\]]*\])?\s*;/g;
    let fm: RegExpExecArray | null;
    while ((fm = fieldRe.exec(body)) !== null) {
      fields.push({
        repeated: fm[1] === "repeated",
        optional: fm[1] === "optional",
        type: fm[2],
        name: fm[3],
        number: Number(fm[4]),
      });
    }
    messages.push({ name: msgName, fields });
  }

  const enumRe = /enum\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{([\s\S]*?)\}/g;
  let em: RegExpExecArray | null;
  while ((em = enumRe.exec(cleaned)) !== null) {
    const enumName = em[1];
    const body = em[2];
    const values: { name: string; number: number }[] = [];
    const valRe = /([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(\d+)\s*;/g;
    let vm: RegExpExecArray | null;
    while ((vm = valRe.exec(body)) !== null) {
      values.push({ name: vm[1], number: Number(vm[2]) });
    }
    enums.push({ name: enumName, values });
  }

  return {
    syntax: syntaxMatch?.[1] ?? "proto3",
    packageName: packageMatch?.[1] ?? "",
    services,
    messages,
    enums,
  };
}

function sampleScalar(type: string): unknown {
  switch (type) {
    case "string":
      return "example";
    case "bool":
      return true;
    case "int32":
    case "uint32":
    case "sint32":
    case "fixed32":
      return 1;
    case "int64":
    case "uint64":
    case "sint64":
    case "fixed64":
      return "1001";
    case "float":
    case "double":
      return 19.99;
    case "bytes":
      return "AQID";
    default:
      return {};
  }
}

export function buildSampleProtoPayload(
  proto: ParsedProto,
  messageName: string,
  depth = 0
): Record<string, unknown> {
  if (depth > 4) return {};
  const msg = proto.messages.find((m) => m.name === messageName);
  if (!msg) return {};
  const out: Record<string, unknown> = {};
  for (const field of msg.fields) {
    const shortType = field.type.split(".").pop() || field.type;
    const nestedMsg = proto.messages.find((m) => m.name === shortType);
    const nestedEnum = proto.enums.find((e) => e.name === shortType);
    const val = nestedMsg
      ? buildSampleProtoPayload(proto, shortType, depth + 1)
      : nestedEnum
        ? nestedEnum.values[0]?.name ?? 0
        : sampleScalar(shortType);
    out[field.name] = field.repeated ? [val] : val;
  }
  return out;
}

export function buildGrpcurlCommand(opts: {
  endpoint: string;
  plaintext: boolean;
  packageName: string;
  service: string;
  rpc: string;
  headers: Record<string, string>;
  jsonPayload: string;
}): string {
  const fqService = opts.packageName ? `${opts.packageName}.${opts.service}` : opts.service;
  const parts = ["grpcurl"];
  if (opts.plaintext) parts.push("-plaintext");
  for (const [k, v] of Object.entries(opts.headers)) {
    if (k.trim()) parts.push(`-H "${k}: ${v}"`);
  }
  parts.push(`-d '${opts.jsonPayload.replace(/\s+/g, " ").trim()}'`);
  parts.push(opts.endpoint || "localhost:50051");
  parts.push(`${fqService}/${opts.rpc}`);
  return parts.join(" ");
}
