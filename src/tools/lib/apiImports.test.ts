import { describe, expect, it } from "vitest";
import { parseImportedApiSpec } from "./apiImports";

describe("parseImportedApiSpec", () => {
  it("parses Postman v2 collection requests", () => {
    const postman = JSON.stringify({
      info: { name: "Demo" },
      item: [
        {
          name: "Orders",
          item: [
            {
              name: "Get Orders",
              request: {
                method: "POST",
                header: [{ key: "Authorization", value: "Bearer 123" }],
                url: { raw: "https://api.example.com/orders" },
                body: { raw: '{"id":1}' },
              },
            },
          ],
        },
      ],
    });
    const out = parseImportedApiSpec(postman);
    expect(out.format).toBe("Postman v2");
    expect(out.requests).toHaveLength(1);
    expect(out.requests[0].method).toBe("POST");
    expect(out.requests[0].headers.Authorization).toBe("Bearer 123");
  });

  it("parses VS Code .http request blocks", () => {
    const http = "### Health\nGET https://localhost:5001/health\nAccept: application/json\n\n### Create\nPOST https://localhost:5001/items\nContent-Type: application/json\n\n{\"ok\":true}";
    const out = parseImportedApiSpec(http);
    expect(out.format).toBe(".http");
    expect(out.requests).toHaveLength(2);
    expect(out.requests[1].body).toBe('{"ok":true}');
  });
});
