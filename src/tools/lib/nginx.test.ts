import { describe, expect, it } from "vitest";
import { generateNginxConfig } from "./nginx";

describe("nginx config generator", () => {
  it("generates HTTP reverse proxy config with WebSocket, rate limit, and security headers", () => {
    const cfg = generateNginxConfig({
      localIp: "192.168.1.50",
      localPort: 5000,
      publicDomain: "api.myapp.example",
      publicPort: 80,
      https: false,
      redirectHttpToHttps: false,
      websocketSupport: true,
      securityHeaders: true,
      rateLimitRps: 25,
      clientMaxBodyMb: 20,
    });

    expect(cfg).toContain("server_name api.myapp.example;");
    expect(cfg).toContain("listen 80;");
    expect(cfg).toContain("proxy_pass http://192.168.1.50:5000;");
    expect(cfg).toContain("limit_req_zone");
    expect(cfg).toContain("limit_req zone=api_limit");
    expect(cfg).toContain("proxy_set_header Upgrade $http_upgrade;");
    expect(cfg).toContain("X-Content-Type-Options");
    expect(cfg).toContain("client_max_body_size 20m;");
  });

  it("generates HTTPS server block with SSL certificates and optional HTTP->HTTPS redirect", () => {
    const cfg = generateNginxConfig({
      localIp: "127.0.0.1",
      localPort: 8080,
      publicDomain: "secure.example.com",
      publicPort: 443,
      https: true,
      redirectHttpToHttps: true,
      sslCertPath: "/etc/letsencrypt/live/secure.example.com/fullchain.pem",
      sslKeyPath: "/etc/letsencrypt/live/secure.example.com/privkey.pem",
      websocketSupport: false,
      securityHeaders: true,
      rateLimitRps: 0,
      clientMaxBodyMb: 10,
    });

    expect(cfg).toContain("return 301 https://$host$request_uri;");
    expect(cfg).toContain("listen 443 ssl http2;");
    expect(cfg).toContain('ssl_certificate     "/etc/letsencrypt/live/secure.example.com/fullchain.pem";');
    expect(cfg).toContain('ssl_certificate_key "/etc/letsencrypt/live/secure.example.com/privkey.pem";');
    expect(cfg).toContain("Strict-Transport-Security");
    expect(cfg).not.toContain("limit_req_zone");
  });
});
