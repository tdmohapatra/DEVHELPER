import type { Question } from "./types";

export const SECURITY_QUESTIONS: Question[] = [
  {
    id: "sec-jwt",
    topic: "security",
    subtopic: "Tokens & Identity",
    level: "basic",
    mustKnow: true,
    question: "What is the structure of a JWT, and why is decoding NOT verification?",
    answer:
      "A **JWT (JSON Web Token)** has three Base64Url-encoded parts separated by dots: `Header.Payload.Signature`. Anyone can Base64-decode the Header and Payload without any key—**decoding only reads the claims**. Authenticity requires **cryptographic signature verification** using the issuer's secret (HMAC) or public key (RSA/ECDSA via JWKS), plus validating `iss`, `aud`, `exp`, and `nbf`.",
    language: "csharp",
    code: `builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(opts => {
        opts.Authority = "https://auth.example.com/realms/devhelper";
        opts.Audience = "devhelper-api";
        opts.TokenValidationParameters = new TokenValidationParameters {
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateLifetime = true,
            ClockSkew = TimeSpan.FromSeconds(30)
        };
    });`,
    useCases: ["Stateless API authentication across microservices", "SPA/Mobile bearer authorization"],
    commonMistakes: [
      "Trusting `alg: none` or accepting unverified decoded JWT claims",
      "Putting sensitive secrets/PII inside JWT payload (it is encoded, not encrypted!)",
    ],
    prosCons: {
      pros: ["Stateless validation using JWKS public keys", "Standard claims (`sub`, `exp`, `scope`)"],
      cons: ["Cannot be instantly revoked before expiry without a revocation list or short TTL + refresh tokens"],
    },
    bestPractices: ["Keep access token TTL short (5–15 min), verify signature + `iss` + `aud`, and never store secrets in payload."],
    exercises: ["Decode a sample JWT in DevHelper Security Toolkit and verify which claims are checked by `TokenValidationParameters`."],
    revisionNotes: ["Base64Url != encryption. Signature verification proves integrity & issuer; decoding proves nothing."],
    tags: ["jwt", "authentication", "tokens", "security"],
    followUps: [
      {
        question: "How do you revoke a compromised JWT before it expires?",
        answer: "Use short access token lifetimes (5 min) + revocable refresh tokens, or check a Redis `jti` denylist for high-security endpoints.",
      },
    ],
  },
  {
    id: "sec-oauth2",
    topic: "security",
    subtopic: "OAuth 2.0 & OIDC",
    level: "intermediate",
    mustKnow: true,
    question: "How does OAuth 2.0 Authorization Code Flow with PKCE work?",
    answer:
      "**OAuth 2.0** is an **authorization** framework (delegated access via Access Tokens). For SPAs, mobile apps, and web apps, **Authorization Code + PKCE** is the standard: the client generates a random `code_verifier`, sends its SHA-256 `code_challenge` to `/authorize`, receives a short-lived `code`, and exchanges `code` + `code_verifier` at `/token` so an intercepted code is useless.",
    diagram: `sequenceDiagram
  App->>AuthServer: /authorize?code_challenge=SHA256(verifier)
  AuthServer-->>App: Redirect with ?code=abc
  App->>AuthServer: POST /token (code + code_verifier)
  AuthServer-->>App: access_token + refresh_token`,
    language: "typescript",
    code: `// PKCE S256 challenge generation in browser Web Crypto
const verifier = crypto.randomUUID() + crypto.randomUUID();
const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
const challenge = btoa(String.fromCharCode(...new Uint8Array(digest)))
  .replace(/\\+/g, "-").replace(/\\//g, "_").replace(/=+$/, "");`,
    useCases: ["User login for React SPAs, mobile apps, and desktop apps (Tauri/Electron)"],
    commonMistakes: ["Using the deprecated Implicit Flow (`response_type=token`) which leaks tokens in URL fragments"],
    prosCons: {
      pros: ["Prevents authorization code interception attacks", "No client secret needed in public apps"],
      cons: ["More round trips than legacy flows"],
    },
    bestPractices: ["Always require `PKCE` (`S256`) and validate the `state` parameter to prevent login CSRF."],
    exercises: ["Trace the difference between `code_verifier` and `code_challenge`."],
    revisionNotes: ["OAuth 2.0 = Authorization (Access Token). Implicit flow is deprecated; use Auth Code + PKCE."],
    tags: ["oauth2", "pkce", "authorization", "security"],
  },
  {
    id: "sec-oidc",
    topic: "security",
    subtopic: "OAuth 2.0 & OIDC",
    level: "intermediate",
    mustKnow: true,
    question: "What does OpenID Connect (OIDC) add on top of OAuth 2.0?",
    answer:
      "**OAuth 2.0** grants API access (authorization) but does not standardize user identity. **OpenID Connect (OIDC)** is a thin identity layer on top of OAuth 2.0 that introduces the `openid` scope, an **ID Token** (a signed JWT containing user identity claims like `sub`, `email`, `name`), a standard `/userinfo` endpoint, and discovery metadata (`/.well-known/openid-configuration`).",
    language: "csharp",
    code: `builder.Services.AddAuthentication(options => {
    options.DefaultScheme = "Cookies";
    options.DefaultChallengeScheme = "oidc";
})
.AddCookie("Cookies")
.AddOpenIdConnect("oidc", opts => {
    opts.Authority = "https://auth.example.com";
    opts.ClientId = "web-bff";
    opts.ResponseType = "code";
    opts.UsePkce = true;
    opts.Scope.Add("openid");
    opts.Scope.Add("profile");
});`,
    useCases: ["Single Sign-On (SSO) across enterprise apps", "BFF cookie-backed ASP.NET Core authentication"],
    commonMistakes: ["Sending an ID Token as an API `Authorization: Bearer` token instead of an Access Token"],
    prosCons: {
      pros: ["Standardized SSO discovery and claims", "Works seamlessly with Azure Entra ID, Keycloak, Duende"],
      cons: ["Requires careful clock skew and logout/session handling"],
    },
    bestPractices: ["Use Access Tokens for APIs, ID Tokens only for authenticating the client app session."],
    exercises: ["Fetch `/.well-known/openid-configuration` from an OIDC provider and locate `jwks_uri` and `token_endpoint`."],
    revisionNotes: ["OAuth 2.0 = Access Token (what you can access). OIDC = ID Token (who you are)."],
    tags: ["oidc", "sso", "identity", "oauth2"],
  },
  {
    id: "sec-keycloak-idsvr",
    topic: "security",
    subtopic: "Identity Providers",
    level: "intermediate",
    question: "How do Keycloak and Duende IdentityServer fit into .NET / microservice architectures?",
    answer:
      "Both **Keycloak** (open-source Java IAM server) and **Duende IdentityServer** (.NET OAuth2/OIDC framework) act as centralized Security Token Services (STS). They issue signed JWTs, manage Realms/Clients/Roles, broker external social/SAML logins, and expose JWKS endpoints so every downstream microservice validates tokens locally without calling the IdP per request.",
    language: "csharp",
    code: `// Mapping Keycloak realm_access.roles claim into ASP.NET Core Roles
builder.Services.AddTransient<IClaimsTransformation, KeycloakRoleClaimsTransformer>();`,
    useCases: ["Multi-tenant SaaS SSO", "Centralizing MFA, password policies, and RBAC across heterogeneous services"],
    commonMistakes: ["Building custom password hashing/JWT-issuing endpoints from scratch instead of using an established IdP"],
    prosCons: {
      pros: ["Battle-tested OIDC/OAuth2 compliance, MFA, admin UI", "Decouples auth from business APIs"],
      cons: ["Operational dependency; must be deployed HA with backups"],
    },
    bestPractices: ["Pin `ValidIssuer`, cache JWKS keys cleanly, and normalize provider-specific role claims with `IClaimsTransformation`."],
    exercises: ["Run Keycloak locally in Docker and inspect its `/.well-known/openid-configuration` endpoint."],
    revisionNotes: ["Keycloak = turn-key IAM server; IdentityServer = extensible .NET OIDC middleware framework."],
    tags: ["keycloak", "identityserver", "sts", "oidc"],
  },
  {
    id: "sec-refresh-tokens",
    topic: "security",
    subtopic: "Tokens & Identity",
    level: "intermediate",
    question: "How should Refresh Tokens be stored, rotated, and protected against replay theft?",
    answer:
      "A **Refresh Token** lets a client obtain a new short-lived Access Token without re-prompting the user. Best security uses **Refresh Token Rotation with Reuse Detection**: each refresh invalidates the old refresh token and issues a new one. If an already-used refresh token is replayed, the server assumes theft and revokes the entire token family.",
    language: "csharp",
    code: `// Store only SHA-256 hash of refresh token in DB, never plaintext:
var tokenBytes = RandomNumberGenerator.GetBytes(64);
var rawToken = WebEncoders.Base64UrlEncode(tokenBytes);
var tokenHash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(rawToken)));`,
    useCases: ["Long-lived user sessions with 5-minute JWT access tokens"],
    commonMistakes: ["Storing refresh tokens in `localStorage` where XSS can exfiltrate them, or storing unhashed tokens in SQL"],
    prosCons: {
      pros: ["Instant session revocation + theft detection"],
      cons: ["Requires stateful DB/Redis lookup on refresh"],
    },
    bestPractices: ["Store refresh tokens in `HttpOnly; Secure; SameSite=Strict` cookies (web) or OS secure storage (desktop/mobile), hashed in DB."],
    exercises: ["Design a `RefreshTokens` table with `TokenHash`, `FamilyId`, `UsedAtUtc`, and `RevokedAtUtc`."],
    revisionNotes: ["Rotate on every use; revoke the whole family on reuse; store hashed in DB and HttpOnly cookie on web."],
    tags: ["refresh-token", "rotation", "jwt", "security"],
  },
  {
    id: "sec-rbac",
    topic: "security",
    subtopic: "Authorization",
    level: "basic",
    question: "Compare Role-Based (RBAC), Claims-Based, and Policy-Based Authorization in ASP.NET Core.",
    answer:
      "**RBAC** checks coarse role membership (`[Authorize(Roles = \"Admin\")]`). **Claims-Based** inspects identity attributes (`department`, `tenant_id`). **Policy-Based Authorization** is ASP.NET Core's recommended model: named policies combine multiple requirements, claims, and custom `IAuthorizationHandler` logic cleanly decoupled from controllers.",
    language: "csharp",
    code: `builder.Services.AddAuthorizationBuilder()
    .AddPolicy("CanApproveInvoices", policy =>
        policy.RequireAuthenticatedUser()
              .RequireRole("Finance", "Admin")
              .RequireClaim("approval_limit"));

app.MapPost("/invoices/{id}/approve", () => Results.Ok())
   .RequireAuthorization("CanApproveInvoices");`,
    useCases: ["Fine-grained enterprise permissions, tenant isolation, resource ownership checks"],
    commonMistakes: ["Scattering `if (User.IsInRole(...))` checks throughout business handlers"],
    prosCons: {
      pros: ["Centralized, testable policies; resource-based authorization via `IAuthorizationService`"],
      cons: ["Role explosion if RBAC is used without claims/policies"],
    },
    bestPractices: ["Use Policy-Based Authorization for endpoints and Resource-Based Authorization for row-level ownership."],
    exercises: ["Write an `IAuthorizationHandler` checking `resource.OwnerId == userId`."],
    revisionNotes: ["RBAC = roles; Claims = user attributes; Policy = composable rules + handlers."],
    tags: ["rbac", "claims", "policy", "authorization", "dotnet"],
  },
  {
    id: "sec-cors",
    topic: "security",
    subtopic: "Web Security",
    level: "basic",
    mustKnow: true,
    question: "How does CORS work, and what security mistakes should you avoid when configuring it?",
    answer:
      "**CORS (Cross-Origin Resource Sharing)** is a browser Same-Origin Policy relaxation mechanism controlled by server headers like `Access-Control-Allow-Origin`. Browsers send a preflight `OPTIONS` request for non-simple requests (e.g., `Authorization` header or JSON `POST`). CORS does **not** protect APIs from curl/server callers—it only governs browser cross-origin reads.",
    language: "csharp",
    code: `builder.Services.AddCors(opts => opts.AddPolicy("Frontend", p =>
    p.WithOrigins("https://app.example.com")
     .WithMethods("GET", "POST", "PUT", "DELETE")
     .WithHeaders("Content-Type", "Authorization")
     .AllowCredentials()));`,
    useCases: ["Allowing a React frontend on `app.example.com` to call `api.example.com`"],
    commonMistakes: [
      "Reflecting any incoming `Origin` header blindly while enabling `AllowCredentials()` (critical vulnerability!)",
      "Assuming CORS replaces server-side authentication",
    ],
    prosCons: {
      pros: ["Explicit browser origin allowlisting"],
      cons: ["Misconfiguration leads to cross-origin data theft"],
    },
    bestPractices: ["Allowlist exact origins per environment; never combine wildcard `*` or reflected origins with credentials."],
    exercises: ["Test a CORS preflight `OPTIONS` request in DevHelper API Tester."],
    revisionNotes: ["CORS is browser-enforced; never reflect arbitrary `Origin` with `Access-Control-Allow-Credentials: true`."],
    tags: ["cors", "browser-security", "http", "dotnet"],
  },
  {
    id: "sec-csrf",
    topic: "security",
    subtopic: "Web Security",
    level: "intermediate",
    question: "What is CSRF (Cross-Site Request Forgery) and how do SameSite cookies + anti-forgery tokens stop it?",
    answer:
      "**CSRF** tricks a victim's browser into sending an authenticated state-changing request (carrying ambient cookies) from a malicious third-party site. Defenses: set `SameSite=Lax` or `Strict` on session cookies, require **anti-forgery CSRF tokens** on cookie-authenticated endpoints, or send Bearer tokens via explicit `Authorization` headers (not auto-attached by browsers).",
    language: "csharp",
    code: `// ASP.NET Core Minimal APIs (8/9/10) include built-in Antiforgery middleware
builder.Services.AddAntiforgery();
app.UseAntiforgery();
app.MapPost("/profile", (HttpContext ctx) => Results.Ok()); // validates token automatically for forms`,
    useCases: ["Cookie-based BFF web apps and Razor/form submissions"],
    commonMistakes: ["Mutating state via `GET` requests, or using `SameSite=None` cookies without CSRF tokens"],
    prosCons: {
      pros: ["`SameSite=Lax/Strict` + Antiforgery tokens eliminate ambient cookie abuse"],
      cons: ["Requires token wiring in SPAs using cookie auth"],
    },
    bestPractices: ["Keep `GET` idempotent/read-only, enforce `SameSite=Lax`+, and use Antiforgery for cookie mutations."],
    exercises: ["Inspect `Set-Cookie` attributes in an API response and verify `HttpOnly`, `Secure`, `SameSite`."],
    revisionNotes: ["CSRF abuses automatic browser cookie attachment; Bearer headers aren't auto-attached."],
    tags: ["csrf", "cookies", "samesite", "web-security"],
  },
  {
    id: "sec-xss",
    topic: "security",
    subtopic: "Web Security",
    level: "basic",
    mustKnow: true,
    question: "How do XSS attacks happen and how do React, CSP, and encoding prevent them?",
    answer:
      "**XSS (Cross-Site Scripting)** occurs when untrusted input executes as JavaScript in a user's browser (Stored, Reflected, or DOM-based). React escapes text nodes by default, **unless** you bypass it with `dangerouslySetInnerHTML`, `javascript:` hrefs, or raw DOM injection. Pair output encoding/sanitization with a strict **Content-Security-Policy (CSP)** (`script-src 'self'`).",
    language: "typescript",
    code: `// Always validate href schemes before rendering links from AI or user input:
function safeHref(url: string): string {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? url : "#";
  } catch { return "#"; }
}`,
    useCases: ["Rendering user comments, Markdown/AI responses, and dynamic URLs safely"],
    commonMistakes: ["Passing Markdown-to-HTML output into `dangerouslySetInnerHTML` without DOMPurify or JSX parsing"],
    prosCons: {
      pros: ["Pure JSX rendering + CSP blocks script execution even if an edge case slips"],
      cons: ["Strict CSP requires eliminating inline `<script>` tags"],
    },
    bestPractices: ["Never use `dangerouslySetInnerHTML` on untrusted/AI output; sanitize URLs against `javascript:`."],
    exercises: ["Use DevHelper Security Toolkit's CSP Builder to craft a strict `default-src 'self'` policy."],
    revisionNotes: ["Stored/Reflected/DOM XSS → context-aware encoding + safe URL checks + `HttpOnly` cookies + CSP."],
    tags: ["xss", "csp", "react", "sanitization"],
  },
  {
    id: "sec-sqli",
    topic: "security",
    subtopic: "Database Security",
    level: "basic",
    mustKnow: true,
    question: "Why does SQL Injection happen and how do parameterized queries eliminate it?",
    answer:
      "**SQL Injection** happens when user input is concatenated into a SQL string, allowing attackers to break out of data literals and alter query structure. **Parameterized queries** (prepared statements, EF Core LINQ, Dapper `@Param`) send SQL structure and parameter values separately so input is strictly treated as data, never executable SQL.",
    language: "csharp",
    code: `// SAFE with Dapper:
var user = await conn.QuerySingleOrDefaultAsync<User>(
    "SELECT id, email FROM users WHERE email = @Email",
    new { Email = inputEmail });

// SAFE with EF Core interpolated SQL (automatically parameterized!):
var orders = await db.Orders
    .FromSql($"SELECT * FROM Orders WHERE CustomerId = {customerId}")
    .ToListAsync();`,
    useCases: ["All database queries, dynamic sorting/filtering, stored procedure calls"],
    commonMistakes: ["Using `FromSqlRaw(\"SELECT ... \" + userInput)` or dynamic `ORDER BY` without an allowlist"],
    prosCons: {
      pros: ["Complete immunity for parameter values + query plan caching"],
      cons: ["Identifiers (table/column names) cannot be parameterized — must be allowlisted"],
    },
    bestPractices: ["Always parameterize values and use a strict `switch`/dictionary allowlist for dynamic `ORDER BY` columns."],
    exercises: ["Convert a string-interpolated `FromSqlRaw` call into safe `FromSql` or Dapper parameters."],
    revisionNotes: ["Never concatenate user input into SQL. Values → parameters; column/table names → allowlist."],
    tags: ["sql-injection", "dapper", "ef-core", "security"],
  },
  {
    id: "sec-api-security",
    topic: "security",
    subtopic: "API Security",
    level: "intermediate",
    question: "What are the top API security controls (OWASP API Top 10) every backend needs?",
    answer:
      "Key controls include: **Object-Level Authorization (BOLA)** checks on every ID lookup (`where order.OwnerId == currentUserId`), **rate limiting**, strict **input/payload size validation**, **TLS everywhere**, least-privilege DB/cloud identities, and **no stack traces or internal secrets in error responses**.",
    language: "csharp",
    code: `// Prevent BOLA (Broken Object Level Authorization):
var order = await db.Orders
    .FirstOrDefaultAsync(o => o.Id == id && o.TenantId == currentUser.TenantId, ct);
if (order is null) return Results.NotFound();`,
    useCases: ["Public REST/GraphQL APIs, B2B integrations, multi-tenant SaaS"],
    commonMistakes: ["Checking `[Authorize]` on the route but forgetting to verify the caller owns the requested `id`"],
    prosCons: {
      pros: ["Stops enumeration, scraping, and cross-tenant data leaks"],
      cons: ["Requires consistent tenant/ownership filtering"],
    },
    bestPractices: ["Use EF Core global query filters for `TenantId`, enforce rate limits, and return RFC 7807 ProblemDetails without internal details."],
    exercises: ["Audit an endpoint accepting `/orders/{id}` and add tenant/owner enforcement."],
    revisionNotes: ["AuthN != AuthZ. Always verify object ownership (BOLA is #1 on OWASP API Top 10)."],
    tags: ["owasp", "api-security", "bola", "rate-limiting"],
  },
  {
    id: "sec-secrets",
    topic: "security",
    subtopic: "Secrets Management",
    level: "intermediate",
    question: "How should secrets (API keys, DB passwords, signing keys) be managed across dev and production?",
    answer:
      "Never commit secrets to Git or store them in plaintext config files. Locally use **.NET User Secrets** (`dotnet user-secrets`), `.env` (gitignored), or **OS DPAPI / Keychain**. In production use **Azure Key Vault**, AWS Secrets Manager, or HashiCorp Vault with **Managed Identity / Workload Identity** (zero static credentials) and automated secret rotation.",
    language: "bash",
    code: `dotnet user-secrets init
dotnet user-secrets set "ConnectionStrings:Default" "Server=localhost;Database=App;..."`,
    useCases: ["Database connection strings, OAuth client secrets, webhook HMAC keys, AI API keys"],
    commonMistakes: ["Committing `appsettings.Production.json` with passwords or logging `Configuration` dumps"],
    prosCons: {
      pros: ["Zero secrets in source control, auditable access, central rotation"],
      cons: ["Requires RBAC/Managed Identity wiring in cloud environments"],
    },
    bestPractices: ["Add secret scanning (`gitleaks`) in CI, mask secrets in logs, and encrypt local desktop secrets with DPAPI."],
    exercises: ["Run DevHelper Config Inspector to verify secret keys are masked across `appsettings` files."],
    revisionNotes: ["Local: User Secrets / DPAPI. Cloud: Key Vault + Managed Identity. Never commit secrets to Git."],
    tags: ["secrets", "dpapi", "key-vault", "user-secrets"],
  },
  {
    id: "sec-hashing-hmac",
    topic: "security",
    subtopic: "Cryptography",
    level: "intermediate",
    question: "When should you use SHA-256, HMAC-SHA256, and Argon2/bcrypt?",
    answer:
      "**SHA-256/SHA-512** are fast cryptographic hashes for file integrity checksums and content addressing—**never** for user passwords. **HMAC-SHA256** mixes a secret key with the message to verify webhook/payload authenticity and integrity (using constant-time comparison). **Argon2id / bcrypt** are slow, salted key-derivation functions built specifically for password hashing.",
    language: "csharp",
    code: `// Constant-time HMAC verification for webhooks
var key = Encoding.UTF8.GetBytes(webhookSecret);
var expected = HMACSHA256.HashData(key, Encoding.UTF8.GetBytes(rawBody));
var provided = Convert.FromHexString(headerSig);
bool valid = CryptographicOperations.FixedTimeEquals(expected, provided);`,
    useCases: ["Webhook signature validation (Stripe/GitHub)", "File checksum verification", "User password storage"],
    commonMistakes: ["Comparing HMAC strings with `==` (vulnerable to timing attacks) or hashing passwords with plain SHA-256"],
    prosCons: {
      pros: ["Right primitive prevents brute-force and timing leaks"],
      cons: ["Argon2 tuning requires balancing memory/CPU cost per login"],
    },
    bestPractices: ["Use `CryptographicOperations.FixedTimeEquals` for MAC comparison and `PasswordHasher<T>` / Argon2id for passwords."],
    exercises: ["Generate and verify an HMAC-SHA256 signature in DevHelper Security Toolkit."],
    revisionNotes: ["Checksums → SHA-256; Authenticity → HMAC + FixedTimeEquals; Passwords → Argon2id/bcrypt."],
    tags: ["cryptography", "hmac", "sha256", "argon2"],
  },
  {
    id: "sec-headers",
    topic: "security",
    subtopic: "Web Security",
    level: "basic",
    question: "Which HTTP Security Headers should every production web app and API return?",
    answer:
      "Essential headers include `Strict-Transport-Security` (forces HTTPS), `X-Content-Type-Options: nosniff` (stops MIME sniffing), `Content-Security-Policy` (restricts scripts/frames), `X-Frame-Options: DENY` or CSP `frame-ancestors 'none'` (stops clickjacking), `Referrer-Policy`, and `Permissions-Policy`.",
    language: "nginx",
    code: `add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
add_header X-Content-Type-Options "nosniff" always;
add_header X-Frame-Options "DENY" always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;`,
    useCases: ["NGINX reverse proxies, ASP.NET Core web apps, SPAs"],
    commonMistakes: ["Sending `Strict-Transport-Security` over plain HTTP or omitting `always` in NGINX (dropped on 4xx/5xx)"],
    prosCons: {
      pros: ["Defense-in-depth at negligible runtime cost"],
      cons: ["Overly restrictive CSP can block legitimate embeds/CDNs if untested"],
    },
    bestPractices: ["Test live headers using DevHelper Security Toolkit's HTTP Header Analyzer."],
    exercises: ["Generate a CSP header in Security Toolkit and inspect a live domain's headers."],
    revisionNotes: ["HSTS + nosniff + CSP + frame-ancestors + Referrer-Policy = baseline HTTP hardening."],
    tags: ["security-headers", "hsts", "csp", "nginx"],
  },
  {
    id: "sec-tls-mtls",
    topic: "security",
    subtopic: "Transport Security",
    level: "advanced",
    question: "How does TLS handshake work, and when do you use mTLS (Mutual TLS)?",
    answer:
      "In standard **TLS 1.3**, the server presents an X.509 certificate signed by a trusted CA, both sides verify identity and negotiate ephemeral keys via ECDHE for forward secrecy. **Mutual TLS (mTLS)** requires **both** client and server to present and validate certificates—commonly used for zero-trust service-to-service communication and B2B payment APIs.",
    language: "csharp",
    code: `builder.Services.AddAuthentication(CertificateAuthenticationDefaults.AuthenticationScheme)
    .AddCertificate(opts => {
        opts.AllowedCertificateTypes = CertificateTypes.Chained;
        opts.RevocationMode = X509RevocationMode.Online;
    });`,
    useCases: ["Zero-trust internal microservice meshes", "Open banking / healthcare HL7/FHIR B2B endpoints"],
    commonMistakes: ["Disabling certificate validation (`TrustServerCertificate=true` / `DangerousAcceptAnyServerCertificateValidator`) in production!"],
    prosCons: {
      pros: ["Cryptographic workload identity without shared API keys"],
      cons: ["Certificate rotation and CA lifecycle management overhead"],
    },
    bestPractices: ["Monitor cert expiration (`notAfter`) proactively and automate renewal via ACME/cert-manager."],
    exercises: ["Use DevHelper Security Toolkit TLS Inspector to check `daysRemaining` and `issuer` on any HTTPS host."],
    revisionNotes: ["TLS = server auth + encryption. mTLS = mutual cryptographic identity."],
    tags: ["tls", "mtls", "certificates", "x509"],
  },
];
