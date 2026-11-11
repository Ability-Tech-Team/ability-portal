import { describe, expect, it } from "vitest";
import { DEV_API_PROXY_PATH, devApiProxyRewrites } from "./devApiProxy";

describe("devApiProxyRewrites", () => {
  it("forwards the proxy path to the portal backend, same-origin requests only", () => {
    expect(devApiProxyRewrites("https://api.example.com/portal/")).toEqual([
      {
        source: `${DEV_API_PROXY_PATH}/:path*`,
        destination: "https://api.example.com/portal/:path*",
        has: [
          { type: "header", key: "sec-fetch-site", value: "(same-origin|none)" },
        ],
      },
    ]);
  });

  it("has nothing to forward without a valid address", () => {
    expect(devApiProxyRewrites(undefined)).toEqual([]);
    expect(devApiProxyRewrites("http://api.example.com/portal")).toEqual([]);
  });
});
