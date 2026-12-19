export interface PkcePair {
  verifier: string;
  challenge: string;
  method: "S256";
}

function base64UrlEncode(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function generatePkcePair(): Promise<PkcePair> {
  const arr = new Uint8Array(32);
  crypto.getRandomValues(arr);
  const verifier = base64UrlEncode(arr);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const challenge = base64UrlEncode(new Uint8Array(digest));
  return { verifier, challenge, method: "S256" };
}

export function buildAuthorizeUrl(opts: {
  authEndpoint: string;
  clientId: string;
  redirectUri: string;
  scope: string;
  state: string;
  codeChallenge?: string;
}): string {
  const u = new URL(opts.authEndpoint);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("client_id", opts.clientId);
  u.searchParams.set("redirect_uri", opts.redirectUri);
  if (opts.scope.trim()) u.searchParams.set("scope", opts.scope.trim());
  if (opts.state.trim()) u.searchParams.set("state", opts.state.trim());
  if (opts.codeChallenge) {
    u.searchParams.set("code_challenge", opts.codeChallenge);
    u.searchParams.set("code_challenge_method", "S256");
  }
  return u.toString();
}

export interface ParsedSamlAssertion {
  xml: string;
  issuer: string;
  statusCode: string;
  nameId: string;
  audience: string;
  notBefore: string;
  notOnOrAfter: string;
  attributes: { name: string; values: string[] }[];
}

/** Decode Base64 or raw XML SAML Response/Assertion and extract key identity claims. */
export function parseSamlPayload(input: string): ParsedSamlAssertion {
  let raw = input.trim();
  if (!raw) throw new Error("Paste a Base64 SAMLResponse or raw XML assertion.");
  if (raw.includes("%")) {
    try {
      raw = decodeURIComponent(raw);
    } catch {
      // keep raw
    }
  }
  let xml = raw;
  if (!raw.startsWith("<")) {
    const cleaned = raw.replace(/\s+/g, "");
    xml = atob(cleaned);
  }

  const grabTag = (tag: string): string => {
    const m = xml.match(new RegExp(`<(?:[\\w-]+:)?${tag}\\b[^>]*>([\\s\\S]*?)<\\/(?:[\\w-]+:)?${tag}>`, "i"));
    return m ? m[1].trim() : "";
  };
  const grabAttr = (tag: string, attr: string): string => {
    const m = xml.match(new RegExp(`<(?:[\\w-]+:)?${tag}\\b[^>]*\\b${attr}=["']([^"']+)["']`, "i"));
    return m ? m[1] : "";
  };

  const attributes: { name: string; values: string[] }[] = [];
  const attrRe = /<(?:[\w-]+:)?Attribute\b[^>]*\bName=["']([^"']+)["'][^>]*>([\s\S]*?)<\/(?:[\w-]+:)?Attribute>/gi;
  let match: RegExpExecArray | null;
  while ((match = attrRe.exec(xml)) !== null) {
    const name = match[1];
    const body = match[2];
    const vals: string[] = [];
    const valRe = /<(?:[\w-]+:)?AttributeValue\b[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?AttributeValue>/gi;
    let vm: RegExpExecArray | null;
    while ((vm = valRe.exec(body)) !== null) {
      vals.push(vm[1].trim());
    }
    attributes.push({ name, values: vals });
  }

  return {
    xml,
    issuer: grabTag("Issuer"),
    statusCode: grabAttr("StatusCode", "Value"),
    nameId: grabTag("NameID"),
    audience: grabTag("Audience"),
    notBefore: grabAttr("Conditions", "NotBefore"),
    notOnOrAfter: grabAttr("Conditions", "NotOnOrAfter"),
    attributes,
  };
}
