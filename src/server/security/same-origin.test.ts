import { describe, expect, it } from "vitest";

import { isSameOrigin } from "./same-origin";

const request = (headers: Record<string, string>) =>
  new Request("http://localhost:4399/api/x", { method: "POST", headers });

describe("isSameOrigin", () => {
  it("accepts the host the browser used", () => {
    expect(
      isSameOrigin(
        request({ origin: "http://127.0.0.1:4399", host: "127.0.0.1:4399" }),
      ),
    ).toBe(true);
  });
  it("refuses other sites and missing origins", () => {
    expect(
      isSameOrigin(
        request({ origin: "https://evil.example", host: "127.0.0.1:4399" }),
      ),
    ).toBe(false);
    expect(isSameOrigin(request({ host: "127.0.0.1:4399" }))).toBe(false);
  });
});
