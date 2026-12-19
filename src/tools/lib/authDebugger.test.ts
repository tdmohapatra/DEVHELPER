import { describe, expect, it } from "vitest";
import { buildAuthorizeUrl, parseSamlPayload } from "./authDebugger";

describe("authDebugger", () => {
  it("builds PKCE authorize URL", () => {
    const url = buildAuthorizeUrl({
      authEndpoint: "https://login.example.com/oauth2/authorize",
      clientId: "devhelper",
      redirectUri: "http://localhost:3000/cb",
      scope: "openid profile email",
      state: "xyz",
      codeChallenge: "chal123",
    });
    expect(url).toContain("code_challenge=chal123");
    expect(url).toContain("code_challenge_method=S256");
    expect(url).toContain("client_id=devhelper");
  });

  it("decodes Base64 SAML response claims and attributes", () => {
    const xml = `<samlp:Response><saml:Issuer>https://idp.test</saml:Issuer><samlp:Status><samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:Success"/></samlp:Status><saml:Assertion><saml:Subject><saml:NameID>alice@test.io</saml:NameID></saml:Subject><saml:Conditions NotBefore="2026-01-01T00:00Z" NotOnOrAfter="2026-01-01T01:00Z"><saml:AudienceRestriction><saml:Audience>app-api</saml:Audience></saml:AudienceRestriction></saml:Conditions><saml:AttributeStatement><saml:Attribute Name="role"><saml:AttributeValue>admin</saml:AttributeValue></saml:Attribute></saml:AttributeStatement></saml:Assertion></samlp:Response>`;
    const parsed = parseSamlPayload(btoa(xml));
    expect(parsed.issuer).toBe("https://idp.test");
    expect(parsed.nameId).toBe("alice@test.io");
    expect(parsed.audience).toBe("app-api");
    expect(parsed.attributes[0]).toEqual({ name: "role", values: ["admin"] });
  });
});
