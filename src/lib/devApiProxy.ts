import { parseBaseUrl } from "./baseUrl";

/**
 * Local development only (`next dev`): the browser signs in and out through
 * the Portal's own address, and Next.js forwards each call to the portal
 * backend (`rewrites` in next.config.ts).
 *
 * Without it, local runs can't work. The backend's CORS lists only the
 * deployed sites, and its `access_token` cookie would belong to the backend's
 * host, out of reach of the products running on `localhost`. Through the
 * proxy, the browser stores the cookie for `localhost`, where Ability CRM and
 * Community Admin (each with its own proxy) receive it.
 *
 * The one difference from a deployment: on a developer's machine, the
 * password passes through the local dev server on its way to the backend.
 * `next build` and `next start` have no rewrites: deployed, the browser calls
 * the backend directly, and the password never reaches the Portal's server.
 */
export const DEV_API_PROXY_PATH = "/api/dev-proxy/portal";

/**
 * Only the Portal's own pages, or an address typed in the browser, may use
 * the proxy. A request from another site doesn't match the rewrite and gets
 * a 404. Next.js matches the value as a whole (`^...$`).
 */
const SAME_ORIGIN_ONLY = [
  {
    type: "header" as const,
    key: "sec-fetch-site",
    value: "(same-origin|none)",
  },
];

export function isDevApiProxyEnabled(): boolean {
  // Literal access, so that Next.js inlines it in the browser bundle.
  return process.env.NODE_ENV === "development";
}

/** The rewrite to the portal backend, when its address is valid. */
export function devApiProxyRewrites(portalApiUrl: string | undefined) {
  const parsed = parseBaseUrl(portalApiUrl, { allowPrivateNetworkHttp: true });

  return parsed.status === "configured"
    ? [
        {
          source: `${DEV_API_PROXY_PATH}/:path*`,
          destination: `${parsed.baseUrl}/:path*`,
          has: SAME_ORIGIN_ONLY,
        },
      ]
    : [];
}
