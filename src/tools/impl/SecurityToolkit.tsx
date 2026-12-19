import { useMemo, useState } from "react";
import {
  ShieldCheck,
  ShieldAlert,
  Lock,
  KeyRound,
  FileCheck2,
  Globe,
  Binary,
  Sparkles,
  AlertTriangle,
} from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { CopyButton } from "@/components/CopyButton";
import { invokeNative, isTauri } from "@/lib/platform";
import { executeRequest } from "@/lib/http";
import { decodeJwt } from "@/tools/lib/jwt";
import { formatJson, minifyJson } from "@/tools/lib/json";
import { formatXml, minifyXml } from "@/tools/lib/xml";
import {
  analyzeSecurityHeaders,
  base64ToUtf8,
  binaryToText,
  buildCspHeader,
  digestHex,
  evaluatePasswordStrength,
  generateSecureToken,
  hexToText,
  hmacHex,
  htmlDecode,
  htmlEncode,
  textToBinary,
  textToHex,
  timingSafeEqualStr,
  unicodeEscape,
  unicodeUnescape,
  utf8ToBase64,
  verifyJwtHs256,
} from "@/tools/lib/security";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

type Tab = "encoders" | "jwt" | "crypto" | "passwords" | "inspect" | "csp";
type Codec = "base64" | "url" | "html" | "unicode" | "hex" | "binary" | "json" | "xml";

interface TlsInfo {
  host: string;
  port: number;
  subject: string;
  issuer: string;
  notBefore: string;
  notAfter: string;
  thumbprint: string;
  serialNumber: string;
  protocol: string;
  cipher: string;
  daysRemaining: number;
  isValidChain: boolean;
}

export function SecurityToolkit() {
  const [tab, setTab] = useState<Tab>("encoders");
  const [localCertDomain, setLocalCertDomain] = useState("localhost *.local");

  // Encoders/Decoders
  const [codec, setCodec] = useState<Codec>("base64");
  const [codecIn, setCodecIn] = useState("Hello DevHelper!");
  const [codecOut, setCodecOut] = useState("");
  const [codecErr, setCodecErr] = useState("");

  // JWT
  const [jwtInput, setJwtInput] = useState(
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c",
  );
  const [jwtSecret, setJwtSecret] = useState("");
  const [jwtVerifyRes, setJwtVerifyRes] = useState<{ valid: boolean; reason: string } | null>(null);

  // Hash, HMAC & Checksum
  const [hashText, setHashText] = useState("devhelper-payload");
  const [sha256, setSha256] = useState("");
  const [sha512, setSha512] = useState("");
  const [hmacSecret, setHmacSecret] = useState("my-webhook-secret");
  const [hmacOut, setHmacOut] = useState("");
  const [hmacExpected, setHmacExpected] = useState("");
  const [filePath, setFilePath] = useState("");
  const [fileExpectedSha, setFileExpectedSha] = useState("");
  const [fileHashes, setFileHashes] = useState<{ sha256: string; sha512: string; sizeBytes: number } | null>(null);

  // Passwords & Tokens
  const [pwInput, setPwInput] = useState("");
  const [tokenLen, setTokenLen] = useState(32);
  const [tokenFmt, setTokenFmt] = useState<"base64url" | "hex" | "alnum">("base64url");
  const [genToken, setGenToken] = useState(() => generateSecureToken(32, "base64url"));
  const [uuidVal, setUuidVal] = useState(() => crypto.randomUUID());

  // TLS, HTTP Headers & CORS Inspector
  const [inspectUrl, setInspectUrl] = useState("https://example.com");
  const [tlsInfo, setTlsInfo] = useState<TlsInfo | null>(null);
  const [httpHeaders, setHttpHeaders] = useState<Record<string, string> | null>(null);
  const [corsOrigin, setCorsOrigin] = useState("https://app.example.com");
  const [inspecting, setInspecting] = useState(false);

  // CSP Builder
  const [csp, setCsp] = useState({
    defaultSrc: "'self'",
    scriptSrc: "'self'",
    styleSrc: "'self' 'unsafe-inline'",
    imgSrc: "'self' data: https:",
    connectSrc: "'self'",
    frameAncestors: "'none'",
    upgradeInsecure: true,
  });

  const runCodec = (dir: "enc" | "dec") => {
    setCodecErr("");
    try {
      let res = "";
      if (codec === "base64") res = dir === "enc" ? utf8ToBase64(codecIn) : base64ToUtf8(codecIn);
      else if (codec === "url") res = dir === "enc" ? encodeURIComponent(codecIn) : decodeURIComponent(codecIn);
      else if (codec === "html") res = dir === "enc" ? htmlEncode(codecIn) : htmlDecode(codecIn);
      else if (codec === "unicode") res = dir === "enc" ? unicodeEscape(codecIn) : unicodeUnescape(codecIn);
      else if (codec === "hex") res = dir === "enc" ? textToHex(codecIn) : hexToText(codecIn);
      else if (codec === "binary") res = dir === "enc" ? textToBinary(codecIn) : binaryToText(codecIn);
      else if (codec === "json") res = dir === "enc" ? formatJson(codecIn, 2) : minifyJson(codecIn);
      else if (codec === "xml") res = dir === "enc" ? formatXml(codecIn, 2) : minifyXml(codecIn);
      setCodecOut(res);
    } catch (e) {
      setCodecErr((e as Error).message);
    }
  };

  const jwtDecoded = useMemo(() => {
    if (!jwtInput.trim()) return null;
    try {
      return { ok: true as const, data: decodeJwt(jwtInput) };
    } catch (e) {
      return { ok: false as const, error: (e as Error).message };
    }
  }, [jwtInput]);

  const computeHashes = async () => {
    setSha256(await digestHex("SHA-256", hashText));
    setSha512(await digestHex("SHA-512", hashText));
    if (hmacSecret) setHmacOut(await hmacHex("SHA-256", hmacSecret, hashText));
  };

  const checkNativeFile = async () => {
    if (!filePath.trim()) return;
    try {
      const r = await invokeNative<{ sha256: string; sha512: string; sizeBytes: number }>("file_checksum", { path: filePath });
      setFileHashes(r);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const checkBrowserFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const bytes = new Uint8Array(reader.result as ArrayBuffer);
      const [h256, h512] = await Promise.all([digestHex("SHA-256", bytes), digestHex("SHA-512", bytes)]);
      setFileHashes({ sha256: h256, sha512: h512, sizeBytes: bytes.byteLength });
    };
    reader.readAsArrayBuffer(f);
    e.target.value = "";
  };

  const runInspect = async () => {
    setInspecting(true);
    setTlsInfo(null);
    setHttpHeaders(null);
    try {
      const u = new URL(inspectUrl.startsWith("http") ? inspectUrl : `https://${inspectUrl}`);
      if (isTauri() && u.protocol === "https:") {
        const tls = await invokeNative<TlsInfo>("inspect_tls", { host: u.hostname, port: Number(u.port || 443) }).catch(() => null);
        setTlsInfo(tls);
      }
      const res = await executeRequest({
        method: "GET",
        url: u.toString(),
        headers: corsOrigin ? { Origin: corsOrigin } : {},
      });
      setHttpHeaders(res.headers);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setInspecting(false);
    }
  };

  const pwReport = useMemo(() => evaluatePasswordStrength(pwInput), [pwInput]);
  const cspOutput = useMemo(() => buildCspHeader(csp), [csp]);
  const headerFindings = useMemo(() => (httpHeaders ? analyzeSecurityHeaders(httpHeaders) : []), [httpHeaders]);

  return (
    <ToolShell
      toolId="security-toolkit"
      title="Security Toolkit"
      description="Encoders/decoders, JWT decoding vs signature verification, SHA/HMAC, file checksums, TLS & security header inspection, and CSP builder."
    >
      <div className="mb-4 flex flex-wrap gap-1 border-b border-border">
        {(
          [
            ["encoders", "Encoders & Formatters"],
            ["jwt", "JWT Decode & Verify"],
            ["crypto", "SHA / HMAC / Checksums"],
            ["passwords", "Passwords & Tokens"],
            ["inspect", "TLS, Headers & CORS"],
            ["csp", "CSP Builder"],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={cn(
              "px-3 py-1.5 text-xs font-medium",
              tab === id ? "border-b-2 border-primary text-primary" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "encoders" && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {(["base64", "url", "html", "unicode", "hex", "binary", "json", "xml"] as Codec[]).map((c) => (
              <Button key={c} size="sm" variant={codec === c ? "default" : "outline"} onClick={() => setCodec(c)}>
                <Binary className="size-3.5" /> {c.toUpperCase()}
              </Button>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Input</span>
                <div className="flex gap-1.5">
                  <Button size="sm" onClick={() => runCodec("enc")}>{codec === "json" || codec === "xml" ? "Format" : "Encode"}</Button>
                  <Button size="sm" variant="outline" onClick={() => runCodec("dec")}>{codec === "json" || codec === "xml" ? "Minify" : "Decode"}</Button>
                </div>
              </div>
              <Textarea mono className="h-56" value={codecIn} onChange={(e) => setCodecIn(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Output</span>
                <CopyButton value={codecOut} size="sm" variant="ghost" />
              </div>
              <Textarea mono readOnly className="h-56 bg-muted/30" value={codecOut} />
              {codecErr && <p className="text-xs text-destructive">{codecErr}</p>}
            </div>
          </div>
        </div>
      )}

      {tab === "jwt" && (
        <div className="space-y-3">
          <div className="rounded-md border border-warning/40 bg-warning/10 p-2.5 text-xs flex items-center gap-2">
            <AlertTriangle className="size-4 shrink-0 text-warning" />
            <span>
              <strong>Important:</strong> Decoding a JWT only Base64Url-decodes its Header and Payload. It does <strong>NOT</strong> validate authenticity or trust unless you cryptographically verify the signature below.
            </span>
          </div>
          <Textarea mono className="h-24 text-xs" value={jwtInput} onChange={(e) => { setJwtInput(e.target.value); setJwtVerifyRes(null); }} />
          {jwtDecoded && !jwtDecoded.ok && <p className="text-xs text-destructive">{jwtDecoded.error}</p>}
          {jwtDecoded && jwtDecoded.ok && (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <div>
                <div className="mb-1 flex justify-between text-xs text-muted-foreground"><span>Decoded Header (unverified)</span><CopyButton value={JSON.stringify(jwtDecoded.data.header, null, 2)} size="sm" variant="ghost" /></div>
                <Textarea mono readOnly className="h-44 bg-muted/30 text-xs" value={JSON.stringify(jwtDecoded.data.header, null, 2)} />
              </div>
              <div>
                <div className="mb-1 flex justify-between text-xs text-muted-foreground"><span>Decoded Claims / Payload (unverified)</span><CopyButton value={JSON.stringify(jwtDecoded.data.payload, null, 2)} size="sm" variant="ghost" /></div>
                <Textarea mono readOnly className="h-44 bg-muted/30 text-xs" value={JSON.stringify(jwtDecoded.data.payload, null, 2)} />
              </div>
            </div>
          )}
          <div className="rounded-md border border-border p-3 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold"><KeyRound className="size-3.5" /> Cryptographic Signature Verification (HS256)</div>
            <div className="flex flex-wrap gap-2">
              <Input type="password" className="max-w-md font-mono text-xs" value={jwtSecret} onChange={(e) => setJwtSecret(e.target.value)} placeholder="Enter HMAC secret (e.g. your-256-bit-secret)" />
              <Button size="sm" onClick={async () => setJwtVerifyRes(await verifyJwtHs256(jwtInput, jwtSecret))} disabled={!jwtSecret}>
                Verify Signature
              </Button>
              {jwtVerifyRes && (
                <Badge variant={jwtVerifyRes.valid ? "success" : "destructive"}>{jwtVerifyRes.reason}</Badge>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === "crypto" && (
        <div className="space-y-4">
          <div className="rounded-md border border-border p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">SHA-256 / SHA-512 &amp; HMAC-SHA256</span>
              <Button size="sm" onClick={computeHashes}>Compute Hashes</Button>
            </div>
            <Textarea mono className="h-24 text-xs" value={hashText} onChange={(e) => setHashText(e.target.value)} placeholder="Input text…" />
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              <Input className="font-mono text-xs" value={hmacSecret} onChange={(e) => setHmacSecret(e.target.value)} placeholder="HMAC secret key" />
              <Input className="font-mono text-xs" value={hmacExpected} onChange={(e) => setHmacExpected(e.target.value)} placeholder="Optional expected HMAC hex to verify" />
            </div>
            {sha256 && <HashRow label="SHA-256" value={sha256} />}
            {sha512 && <HashRow label="SHA-512" value={sha512} />}
            {hmacOut && (
              <div className="flex items-center gap-2">
                <div className="flex-1"><HashRow label="HMAC-SHA256" value={hmacOut} /></div>
                {hmacExpected.trim() && (
                  <Badge variant={timingSafeEqualStr(hmacOut.toLowerCase(), hmacExpected.trim().toLowerCase()) ? "success" : "destructive"}>
                    {timingSafeEqualStr(hmacOut.toLowerCase(), hmacExpected.trim().toLowerCase()) ? "Verified match" : "Mismatch"}
                  </Badge>
                )}
              </div>
            )}
          </div>

          <div className="rounded-md border border-border p-3 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold"><FileCheck2 className="size-4" /> File Checksum Verification</div>
            <div className="flex flex-wrap items-center gap-2">
              {isTauri() && (
                <>
                  <Input className="max-w-md font-mono text-xs" value={filePath} onChange={(e) => setFilePath(e.target.value)} placeholder="C:\path\to\installer.exe" />
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={async () => {
                      try {
                        const picked = await invokeNative<string | null>("pick_file", { title: "Select file to hash" });
                        if (picked) {
                          setFilePath(picked);
                          const r = await invokeNative<{ sha256: string; sha512: string; sizeBytes: number }>("file_checksum", { path: picked });
                          setFileHashes(r);
                        }
                      } catch (e) {
                        toast.error((e as Error).message);
                      }
                    }}
                  >
                    Browse…
                  </Button>
                  <Button size="sm" variant="outline" onClick={checkNativeFile}>Hash Local Path</Button>
                </>
              )}
              <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border px-3 py-1.5 text-xs hover:bg-secondary">
                Choose File…
                <input type="file" className="hidden" onChange={checkBrowserFile} />
              </label>
              <Input className="max-w-md font-mono text-xs" value={fileExpectedSha} onChange={(e) => setFileExpectedSha(e.target.value)} placeholder="Paste expected SHA-256 checksum to compare" />
            </div>
            {fileHashes && (
              <div className="space-y-1.5 pt-1">
                <HashRow label={`SHA-256 (${fileHashes.sizeBytes} bytes)`} value={fileHashes.sha256} />
                <HashRow label="SHA-512" value={fileHashes.sha512} />
                {fileExpectedSha.trim() && (
                  <Badge variant={timingSafeEqualStr(fileHashes.sha256, fileExpectedSha.trim().toLowerCase()) ? "success" : "destructive"}>
                    {timingSafeEqualStr(fileHashes.sha256, fileExpectedSha.trim().toLowerCase()) ? "Checksum verified!" : "Checksum does NOT match"}
                  </Badge>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === "passwords" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-md border border-border p-4 space-y-3">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold"><Lock className="size-4" /> Password Strength Checker</h3>
            <Input type="password" value={pwInput} onChange={(e) => setPwInput(e.target.value)} placeholder="Test password strength locally…" />
            <div className="flex items-center gap-2">
              <Badge variant={pwReport.score >= 3 ? "success" : pwReport.score === 2 ? "warning" : "destructive"}>{pwReport.label}</Badge>
              <span className="text-xs text-muted-foreground">~{pwReport.entropyBits} bits entropy</span>
            </div>
            <ul className="list-disc pl-5 text-xs text-muted-foreground space-y-0.5">
              {pwReport.warnings.map((w, i) => <li key={i}>{w}</li>)}
            </ul>
          </div>

          <div className="rounded-md border border-border p-4 space-y-3">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold"><Sparkles className="size-4" /> Secure Random Token &amp; UUID</h3>
            <div className="flex items-center gap-2">
              <Input type="number" className="h-8 w-20 text-xs" min={8} max={128} value={tokenLen} onChange={(e) => setTokenLen(Math.max(8, Math.min(128, Number(e.target.value) || 32)))} />
              <select className="h-8 rounded-md border border-input bg-transparent px-2 text-xs" value={tokenFmt} onChange={(e) => setTokenFmt(e.target.value as "base64url" | "hex" | "alnum")}>
                <option value="base64url">Base64Url</option>
                <option value="hex">Hex</option>
                <option value="alnum">Alphanumeric</option>
              </select>
              <Button size="sm" onClick={() => setGenToken(generateSecureToken(tokenLen, tokenFmt))}>Generate Token</Button>
            </div>
            <HashRow label="Random Token" value={genToken} />
            <div className="flex items-center gap-2">
              <div className="flex-1"><HashRow label="UUID v4" value={uuidVal} /></div>
              <Button size="sm" variant="outline" onClick={() => setUuidVal(crypto.randomUUID())}>New</Button>
            </div>
          </div>
        </div>
      )}

      {tab === "inspect" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Input className="max-w-md font-mono text-xs" value={inspectUrl} onChange={(e) => setInspectUrl(e.target.value)} placeholder="https://example.com" />
            <Input className="max-w-xs font-mono text-xs" value={corsOrigin} onChange={(e) => setCorsOrigin(e.target.value)} placeholder="Test Origin header (CORS)" />
            <Button size="sm" onClick={runInspect} disabled={inspecting}>
              <Globe className="size-3.5" /> {inspecting ? "Inspecting…" : "Inspect TLS & Headers"}
            </Button>
          </div>

          {tlsInfo && (
            <div className="rounded-md border border-border p-3 space-y-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className={cn("size-4", tlsInfo.isValidChain ? "text-success" : "text-warning")} />
                <span className="text-sm font-semibold">SSL / TLS Certificate — {tlsInfo.host}:{tlsInfo.port}</span>
                <Badge variant={tlsInfo.daysRemaining > 14 ? "success" : "destructive"}>{tlsInfo.daysRemaining} days remaining</Badge>
                <Badge variant={tlsInfo.isValidChain ? "success" : "warning"}>{tlsInfo.isValidChain ? "Trusted Chain" : "Untrusted/Self-Signed"}</Badge>
              </div>
              <div className="grid grid-cols-1 gap-1.5 text-xs md:grid-cols-2 font-mono">
                <div><span className="text-muted-foreground">Subject:</span> {tlsInfo.subject}</div>
                <div><span className="text-muted-foreground">Issuer:</span> {tlsInfo.issuer}</div>
                <div><span className="text-muted-foreground">Valid From:</span> {tlsInfo.notBefore}</div>
                <div><span className="text-muted-foreground">Valid Until:</span> {tlsInfo.notAfter}</div>
                <div><span className="text-muted-foreground">Protocol:</span> {tlsInfo.protocol} ({tlsInfo.cipher})</div>
                <div><span className="text-muted-foreground">Thumbprint:</span> {tlsInfo.thumbprint}</div>
              </div>
            </div>
          )}

          {httpHeaders && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="rounded-md border border-border p-3 space-y-2">
                <div className="text-xs font-semibold">Security Header &amp; CORS Audit</div>
                {headerFindings.map((f) => (
                  <div key={f.header} className="flex items-start gap-2 border-b border-border/40 pb-1.5 text-xs last:border-0">
                    {f.status === "ok"
                      ? <ShieldCheck className="size-3.5 shrink-0 text-success mt-0.5" />
                      : <ShieldAlert className={cn("size-3.5 shrink-0 mt-0.5", f.status === "warn" ? "text-warning" : "text-destructive")} />}
                    <div className="min-w-0 flex-1">
                      <div className="font-mono font-medium">{f.header}</div>
                      <div className="text-muted-foreground">{f.note}</div>
                    </div>
                  </div>
                ))}
                <div className="pt-1 text-xs">
                  <strong>CORS Access-Control-Allow-Origin:</strong>{" "}
                  <span className="font-mono">{httpHeaders["access-control-allow-origin"] ?? httpHeaders["Access-Control-Allow-Origin"] ?? "(not returned)"}</span>
                </div>
              </div>
              <div className="rounded-md border border-border p-3">
                <div className="mb-2 text-xs font-semibold">All Response Headers</div>
                <div className="max-h-64 overflow-auto font-mono text-[11px] space-y-1">
                  {Object.entries(httpHeaders).map(([k, v]) => (
                    <div key={k} className="break-all"><span className="text-muted-foreground">{k}:</span> {v}</div>
                  ))}
                </div>
              </div>
            </div>
          )}

          <div className="space-y-2 rounded-lg border border-border bg-card p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold">Local Dev SSL/TLS Certificate Generator</span>
              <Input
                value={localCertDomain}
                onChange={(e) => setLocalCertDomain(e.target.value)}
                placeholder="localhost *.local"
                className="h-7 w-56 font-mono text-xs"
              />
            </div>
            <div className="grid grid-cols-1 gap-2 md:grid-cols-3 text-xs">
              {[
                {
                  label: "mkcert (Recommended)",
                  cmd: `mkcert -install && mkcert ${localCertDomain}`,
                },
                {
                  label: "OpenSSL Self-Signed",
                  cmd: `openssl req -x509 -newkey rsa:2048 -nodes -keyout dev.key -out dev.crt -days 365 -subj "/CN=${localCertDomain.split(" ")[0] || "localhost"}"`,
                },
                {
                  label: "PowerShell (Windows Store)",
                  cmd: `New-SelfSignedCertificate -DnsName "${localCertDomain.split(" ")[0] || "localhost"}" -CertStoreLocation "cert:\\LocalMachine\\My"`,
                },
              ].map((item) => (
                <div key={item.label} className="space-y-1 rounded border border-border/60 bg-secondary/20 p-2">
                  <div className="flex items-center justify-between font-medium">
                    <span>{item.label}</span>
                    <CopyButton value={item.cmd} label="Copy" />
                  </div>
                  <pre className="overflow-auto font-mono text-[10px] text-muted-foreground whitespace-pre-wrap break-all">{item.cmd}</pre>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === "csp" && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {(
              [
                ["defaultSrc", "default-src"],
                ["scriptSrc", "script-src"],
                ["styleSrc", "style-src"],
                ["imgSrc", "img-src"],
                ["connectSrc", "connect-src"],
                ["frameAncestors", "frame-ancestors"],
              ] as const
            ).map(([field, label]) => (
              <label key={field} className="flex flex-col gap-1 text-xs">
                <span className="font-mono text-muted-foreground">{label}</span>
                <Input className="font-mono text-xs" value={csp[field]} onChange={(e) => setCsp((s) => ({ ...s, [field]: e.target.value }))} />
              </label>
            ))}
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={csp.upgradeInsecure} onChange={(e) => setCsp((s) => ({ ...s, upgradeInsecure: e.target.checked }))} />
            Include upgrade-insecure-requests
          </label>
          <HashRow label="Content-Security-Policy Header" value={cspOutput} />
        </div>
      )}
    </ToolShell>
  );
}

function HashRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center gap-2 rounded-md border border-border bg-secondary/20 px-2.5 py-1.5 text-xs">
      <span className="shrink-0 font-medium text-muted-foreground">{label}:</span>
      <code className="mono min-w-0 flex-1 truncate">{value}</code>
      <CopyButton value={value} size="sm" variant="ghost" className="h-6 px-1.5" />
    </div>
  );
}
