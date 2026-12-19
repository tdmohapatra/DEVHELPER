import { useState } from "react";
import { KeyRound, ShieldCheck, RefreshCw, ExternalLink, Sparkles } from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { CopyButton } from "@/components/CopyButton";
import { toast } from "@/components/ui/toast";
import { executeRequest } from "@/lib/http";
import { usePlatformStore } from "@/stores/usePlatformStore";
import {
  buildAuthorizeUrl,
  generatePkcePair,
  parseSamlPayload,
  type ParsedSamlAssertion,
  type PkcePair,
} from "@/tools/lib/authDebugger";

const SAMPLE_SAML = `<samlp:Response xmlns:samlp="urn:oasis:names:tc:SAML:2.0:protocol" xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion">
  <saml:Issuer>https://idp.company.local/adfs/services/trust</saml:Issuer>
  <samlp:Status><samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:Success"/></samlp:Status>
  <saml:Assertion>
    <saml:Subject><saml:NameID>engineer@company.com</saml:NameID></saml:Subject>
    <saml:Conditions NotBefore="2026-12-05T10:00:00Z" NotOnOrAfter="2026-12-05T11:00:00Z">
      <saml:AudienceRestriction><saml:Audience>urn:devhelper:api</saml:Audience></saml:AudienceRestriction>
    </saml:Conditions>
    <saml:AttributeStatement>
      <saml:Attribute Name="http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress">
        <saml:AttributeValue>engineer@company.com</saml:AttributeValue>
      </saml:Attribute>
      <saml:Attribute Name="roles">
        <saml:AttributeValue>Admin</saml:AttributeValue>
        <saml:AttributeValue>DevOps</saml:AttributeValue>
      </saml:Attribute>
    </saml:AttributeStatement>
  </saml:Assertion>
</samlp:Response>`;

export function AuthDebuggerTool() {
  const { setContextualAiOpen, setAiDrawerPromptDraft, setToolSnapshot } = usePlatformStore();

  const [tab, setTab] = useState<"oidc" | "saml">("oidc");

  // OIDC / PKCE state
  const [issuerUrl, setIssuerUrl] = useState("https://accounts.google.com/.well-known/openid-configuration");
  const [discoveryJson, setDiscoveryJson] = useState("");
  const [authEndpoint, setAuthEndpoint] = useState("https://accounts.google.com/o/oauth2/v2/auth");
  const [clientId, setClientId] = useState("my-spa-client");
  const [redirectUri, setRedirectUri] = useState("http://localhost:5173/callback");
  const [scope, setScope] = useState("openid profile email");
  const [stateVal, setStateVal] = useState("state-123");
  const [pkce, setPkce] = useState<PkcePair | null>(null);

  // SAML state
  const [samlInput, setSamlInput] = useState(SAMPLE_SAML);
  const [samlParsed, setSamlParsed] = useState<ParsedSamlAssertion | null>(() => parseSamlPayload(SAMPLE_SAML));

  const fetchDiscovery = async () => {
    try {
      const target = issuerUrl.includes(".well-known")
        ? issuerUrl.trim()
        : `${issuerUrl.replace(/\/+$/, "")}/.well-known/openid-configuration`;
      const res = await executeRequest({ method: "GET", url: target, headers: {} });
      setDiscoveryJson(res.body);
      try {
        const parsed = JSON.parse(res.body) as { authorization_endpoint?: string };
        if (parsed.authorization_endpoint) setAuthEndpoint(parsed.authorization_endpoint);
      } catch {
        // ignore JSON error
      }
      toast.success(`Fetched OIDC discovery (HTTP ${res.status})`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const makePkce = async () => {
    const pair = await generatePkcePair();
    setPkce(pair);
    toast.success("Generated SHA-256 PKCE verifier & challenge");
  };

  const authUrl = (() => {
    try {
      return buildAuthorizeUrl({
        authEndpoint,
        clientId,
        redirectUri,
        scope,
        state: stateVal,
        codeChallenge: pkce?.challenge,
      });
    } catch {
      return "";
    }
  })();

  const decodeSaml = () => {
    try {
      const p = parseSamlPayload(samlInput);
      setSamlParsed(p);
      setToolSnapshot("auth-debugger", {
        summary: `SAML Issuer ${p.issuer} · NameID ${p.nameId}`,
        payload: JSON.stringify(p, null, 2).slice(0, 3000),
      });
      toast.success("Decoded SAML assertion");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <ToolShell
      toolId="auth-debugger"
      title="OAuth 2.0 PKCE, OIDC & SAML Debugger"
      description="Generate S256 PKCE pairs, fetch OpenID Connect discovery documents, build Auth Code URLs, and decode Base64 SAML assertions locally."
      fullBleed
      actions={
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant={tab === "oidc" ? "default" : "outline"} onClick={() => setTab("oidc")}>
            <KeyRound className="size-3.5" /> OAuth / OIDC PKCE
          </Button>
          <Button size="sm" variant={tab === "saml" ? "default" : "outline"} onClick={() => setTab("saml")}>
            <ShieldCheck className="size-3.5" /> SAML Decoder
          </Button>
        </div>
      }
    >
      {tab === "oidc" ? (
        <div className="grid h-full min-h-0 gap-4 overflow-auto p-4 lg:grid-cols-2">
          <div className="space-y-3 text-xs">
            <div className="rounded-lg border border-border bg-card p-3 space-y-2">
              <div className="font-semibold">1. OIDC Discovery Fetcher</div>
              <div className="flex gap-2">
                <Input value={issuerUrl} onChange={(e) => setIssuerUrl(e.target.value)} className="h-8 flex-1 font-mono text-xs" />
                <Button size="sm" onClick={() => void fetchDiscovery()}>Fetch Metadata</Button>
              </div>
            </div>

            <div className="rounded-lg border border-border bg-card p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold">2. Authorization Code + PKCE Builder</span>
                <Button size="sm" variant="outline" className="h-7" onClick={() => void makePkce()}>
                  <RefreshCw className="size-3" /> Generate PKCE S256
                </Button>
              </div>
              <Input value={authEndpoint} onChange={(e) => setAuthEndpoint(e.target.value)} placeholder="Authorize Endpoint" className="h-8 font-mono text-xs" />
              <div className="grid grid-cols-2 gap-2">
                <Input value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder="client_id" className="h-8 font-mono text-xs" />
                <Input value={redirectUri} onChange={(e) => setRedirectUri(e.target.value)} placeholder="redirect_uri" className="h-8 font-mono text-xs" />
                <Input value={scope} onChange={(e) => setScope(e.target.value)} placeholder="scope" className="h-8 font-mono text-xs" />
                <Input value={stateVal} onChange={(e) => setStateVal(e.target.value)} placeholder="state" className="h-8 font-mono text-xs" />
              </div>

              {pkce && (
                <div className="rounded bg-muted/40 p-2 font-mono text-[11px] space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-emerald-400">code_verifier: {pkce.verifier}</span>
                    <CopyButton value={pkce.verifier} size="sm" variant="ghost" />
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sky-400">code_challenge: {pkce.challenge}</span>
                    <CopyButton value={pkce.challenge} size="sm" variant="ghost" />
                  </div>
                </div>
              )}

              {authUrl && (
                <div className="rounded border border-border bg-zinc-950/70 p-2 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>Authorize URL</span>
                    <div className="flex gap-1">
                      <CopyButton value={authUrl} size="sm" variant="ghost" />
                      <a href={authUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-primary hover:bg-secondary">
                        <ExternalLink className="size-3" /> Open
                      </a>
                    </div>
                  </div>
                  <div className="break-all font-mono text-[11px] text-foreground/90">{authUrl}</div>
                </div>
              )}
            </div>
          </div>

          <div className="flex min-h-0 flex-col rounded-lg border border-border bg-zinc-950/80 p-3 gap-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold">Discovery Metadata JSON</span>
              {discoveryJson && <CopyButton value={discoveryJson} size="sm" variant="ghost" />}
            </div>
            <pre className="min-h-0 flex-1 overflow-auto font-mono text-[11px] whitespace-pre-wrap text-foreground/90">
              {discoveryJson || "Click Fetch Metadata to inspect supported scopes, signing algs, jwks_uri, and token endpoints."}
            </pre>
          </div>
        </div>
      ) : (
        <div className="grid h-full min-h-0 gap-3 p-4 lg:grid-cols-2">
          <div className="flex min-h-0 flex-col gap-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold">Base64 SAMLResponse or Raw XML</span>
              <div className="flex gap-1.5">
                <Button size="sm" onClick={decodeSaml}>Decode SAML</Button>
                {samlParsed && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setAiDrawerPromptDraft(`Inspect this decoded SAML assertion for claims, audience restrictions, clock skew/expiry, or security gaps:\n\n${samlParsed.xml.slice(0, 6000)}`);
                      setContextualAiOpen(true);
                    }}
                  >
                    <Sparkles className="size-3.5 text-fuchsia-400" /> AI Verify
                  </Button>
                )}
              </div>
            </div>
            <Textarea mono value={samlInput} onChange={(e) => setSamlInput(e.target.value)} className="min-h-0 flex-1 text-xs" />
          </div>

          <div className="min-h-0 overflow-auto rounded-lg border border-border bg-card p-3 space-y-3 text-xs">
            {samlParsed ? (
              <>
                <div className="flex flex-wrap gap-1.5">
                  <Badge variant={samlParsed.statusCode.includes("Success") ? "success" : "warning"}>
                    {samlParsed.statusCode || "Status Unknown"}
                  </Badge>
                  {samlParsed.audience && <Badge variant="outline">Audience: {samlParsed.audience}</Badge>}
                </div>
                <div className="space-y-1 font-mono text-[11px]">
                  <div><span className="text-muted-foreground">Issuer:</span> {samlParsed.issuer || "—"}</div>
                  <div><span className="text-muted-foreground">NameID:</span> <span className="text-emerald-400">{samlParsed.nameId || "—"}</span></div>
                  <div><span className="text-muted-foreground">Valid:</span> {samlParsed.notBefore || "?"} → {samlParsed.notOnOrAfter || "?"}</div>
                </div>
                <div>
                  <div className="mb-1 font-semibold">Attributes ({samlParsed.attributes.length})</div>
                  <div className="divide-y divide-border rounded border border-border">
                    {samlParsed.attributes.map((a, i) => (
                      <div key={i} className="flex gap-2 px-2.5 py-1.5 font-mono text-[11px]">
                        <span className="w-44 truncate text-sky-400" title={a.name}>{a.name}</span>
                        <span className="flex-1 break-all">{a.values.join(", ")}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <p className="text-muted-foreground">Paste a SAML payload and click Decode SAML.</p>
            )}
          </div>
        </div>
      )}
    </ToolShell>
  );
}
