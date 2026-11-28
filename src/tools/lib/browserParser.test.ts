import { describe, expect, it } from "vitest";
import { normalizeAddressBarUrl, parseHtmlForBrowser, sanitizeBrowserUrl } from "./browserParser";

describe("browserParser security and extraction", () => {
  it("normalizes valid URLs and rejects unsafe schemes", () => {
    expect(normalizeAddressBarUrl("example.com/docs")).toBe("https://example.com/docs");
    expect(normalizeAddressBarUrl("http://localhost:5000/api")).toBe("http://localhost:5000/api");
    expect(normalizeAddressBarUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeAddressBarUrl("file:///C:/Windows/win.ini")).toBeNull();

    expect(sanitizeBrowserUrl("/guide/intro", "https://docs.example.com/v1/")).toBe(
      "https://docs.example.com/guide/intro"
    );
    expect(sanitizeBrowserUrl("javascript:void(0)", "https://docs.example.com")).toBeNull();
    expect(sanitizeBrowserUrl("data:text/html,<script>alert(1)</script>", "https://docs.example.com")).toBeNull();
  });

  it("strips scripts, event handlers, ads, and preserves structured reader blocks", () => {
    const html = `
      <!doctype html>
      <html>
        <head>
          <title>Developer Handbook</title>
          <meta name="description" content="Clean engineering docs" />
          <meta name="robots" content="noindex" />
          <script>window.pwned = true;</script>
          <style>body { color: red; }</style>
        </head>
        <body>
          <div class="ad-banner">Buy now!</div>
          <main onclick="evil()">
            <h1>Architecture Guide</h1>
            <p>Read the <a href="/api">API Reference</a> and avoid <a href="javascript:alert(1)">XSS</a>.</p>
            <ul><li>First item</li><li>Second item</li></ul>
            <table><tr><th>Name</th><th>Port</th></tr><tr><td>NGINX</td><td>443</td></tr></table>
            <img src="/assets/diagram.png" alt="Topology" />
          </main>
        </body>
      </html>
    `;

    const parsed = parseHtmlForBrowser(html, "https://example.org/home");
    expect(parsed.title).toBe("Developer Handbook");
    expect(parsed.description).toBe("Clean engineering docs");
    expect(parsed.hasRobotsNoIndex).toBe(true);
    expect(parsed.plainText).not.toContain("Buy now!");
    expect(parsed.plainText).not.toContain("window.pwned");
    expect(parsed.links.some((l) => l.href === "https://example.org/api")).toBe(true);
    expect(parsed.links.some((l) => l.href.startsWith("javascript:"))).toBe(false);
    expect(parsed.images).toEqual([{ src: "https://example.org/assets/diagram.png", alt: "Topology" }]);
    expect(parsed.blocks.some((b) => b.kind === "table")).toBe(true);
    expect(parsed.blocks.some((b) => b.kind === "list" && b.items.length === 2)).toBe(true);
  });
});
