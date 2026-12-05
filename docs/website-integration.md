# Website Integration Guide — Bring Your Own Backend

The dashboard is a separate application. Each website owner independently connects the backend already used by that website. A single dashboard account may connect multiple websites that use different providers. No website is forced to migrate to Supabase or any other provider.

## Architecture

```text
Dashboard (standalone)
  | provider-neutral capabilities and operation contract
  +--> Site A adapter --> Site A's Supabase project
  +--> Site B adapter --> Site B's Firebase / Firestore
  +--> Site C adapter --> Site C's Cloudflare Worker bindings
  +--> Site D adapter --> Custom REST / self-hosted backend
```

The backend is selected **per website**, not globally. The dashboard does not directly connect to a database from browser JavaScript. Each website's own server-side adapter owns the provider SDK client and credentials, checks the actor's access to that site, and exposes only explicitly configured operations.

## Supported reference connector drivers

| Backend | Included driver | What it currently maps |
|---|---|---|
| Supabase | `connectors/providers/supabase.mjs` | Configured Postgres tables and selected fields through a server-created Supabase JS client |
| Firebase | `connectors/providers/firebase-admin.mjs` | Configured Firestore collections and selected fields through Firebase Admin |
| Cloudflare | `connectors/providers/cloudflare-d1.mjs` | Configured D1 tables using prepared statements |
| Any custom backend | `connectors/providers/custom-rest.mjs` | Fixed-origin HTTPS routes configured on the server |
| Other/self-hosted | `connectors/core.mjs` contract | Implement a provider driver and expose the same capability/operation contract |

Cloudflare Workers can also expose KV and R2 bindings; dedicated KV/R2 drivers are future additions. The included Cloudflare driver is specifically for D1. Do not assume every provider service is already implemented.

## How a site owner connects a backend

1. Register the website and select its backend provider in the future dashboard connection flow. This UI flow is not implemented yet.
2. In that website's server-side codebase, create the provider SDK client/bindings using the owner's own credentials.
3. Add a server-side connector using the relevant driver and explicit resource mappings (table/collection names, readable fields, writable fields and allowed operations).
4. Implement `authorize(actor, site, operation)` using the website's real identity and role model. Never trust an actor ID, tenant ID or role supplied only in the request body.
5. Mount the adapter behind HTTPS and authenticate dashboard-to-adapter requests. Use signed, short-lived requests with replay protection when the production transport is implemented.
6. Report only the capabilities actually supported by the configured backend and adapter.

## Minimal connector example

```js
import { createSupabaseConnector } from "./connectors/providers/supabase.mjs";
import { createClient } from "@supabase/supabase-js";

// Run only in the website owner's server runtime.
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const connector = createSupabaseConnector({
  client: supabase,
  resources: {
    pages: {
      table: "pages",
      idField: "id",
      fields: ["id", "title", "slug", "published"],
      writableFields: ["title", "slug", "published"],
      operations: ["list", "get", "create", "update"]
    }
  },
  authorize: async (actor, site, operation) => {
    // Replace with checks against your actual user/site membership system.
    return Boolean(actor.id && site.id && operation.startsWith("pages."));
  },
  audit: async (event) => {
    // Send metadata to your server-side audit logger; never log credentials.
    console.info("dashboard operation", event);
  }
});
```

The example authorization callback above is illustrative only; production code must verify the actor's actual membership and permission for the specific site and operation. Never use a broad `startsWith` check as the only production authorization rule.

## Signed adapter requests

The Node adapter example now requires a `verifyRequest` callback. Use `verifyDashboardRequest` from `security/signed-requests.mjs` inside that server-only callback; see the [protocol specification](signed-request-protocol.md). Do not verify signatures in browser JavaScript. The callback must load a per-site key ring from server-side secret storage and provide a durable atomic nonce store. Never replace the nonce store with an in-memory `Set` in production.

```js
import { verifyDashboardRequest } from "../../security/signed-requests.mjs";
import { createDashboardAdapter } from "./handler.mjs";

// This lookup uses a trusted server-side registry, never request-supplied key data.
const adapter = createDashboardAdapter({
  verifyRequest: async (request, context) => {
    let siteConfig;
    try { siteConfig = await loadSiteAdapterConfig(context.siteId); }
    catch { const error = new Error("site_config_unavailable"); error.status = 503; throw error; }
    if (!siteConfig || siteConfig.siteId !== context.siteId) return null;
    return verifyDashboardRequest({
      headers: request.headers,
      ...context,
      expectedSiteId: siteConfig.siteId,
      keys: siteConfig.keyRing,
      consumeNonce: (entry) => siteConfig.replayStore.consumeOnce(entry),
    });
  },
  resolveSite,
  authorize,
  getCapabilities,
  dispatch,
});
```

`loadSiteAdapterConfig`, `siteConfig.keyRing`, `siteConfig.replayStore`, `resolveSite`, `authorize`, `getCapabilities` and `dispatch` are application-owned server functions; they are not provided by this repository. The trusted lookup must return a configuration pinned to the requested site. A missing or mismatched site configuration returns `null`, so the adapter emits the same public `401 unauthenticated` response as an invalid signature; do not throw a distinguishable 500 for an unknown site. Every key-ring record must include the matching `siteId` as well as its secret and optional validity window; the verifier rejects a key record bound to another site. Never pass one unscoped global key ring to a multi-site adapter. The replay store must be shared, durable and atomic. Its `consumeOnce` operation must use the store's own clock and atomically require both a unique `(siteId, keyId, nonce)` insert and `expiresAt > storeNow`; it must return `{ accepted: true, consumedAt: storeNowUnixSeconds }` only when both checks pass, or `{ accepted: false }` otherwise. `expiresAt` is exclusive, and the store clock must remain within the verifier-provided `storeClockToleranceSeconds` of `verifiedAt`. The verifier rejects late or clock-skewed store acknowledgements. The current example exposes only GET health/capabilities routes and signs an empty body. Future write routes must read bounded raw request bytes and pass those exact bytes to the verifier before parsing or dispatching them. The actor ID returned by signature verification is trusted only as a dashboard assertion; the site's `authorize` callback must still enforce its own user/site/operation rules.

The protocol module supports key IDs and validity windows for rotation. The control-plane key provisioning, encrypted key storage and outbound signer integration are not yet implemented, so this example is a verifier integration pattern, not a live one-click connection.

## Connector contract

`createBackendConnector` exposes:

- `provider` and `version` metadata.
- `capabilities`, the exact operation names registered by the adapter.
- `supports(operation)` for capability discovery.
- `execute({ actor, site, operation, input })`, which requires an authenticated actor and resolved site, rejects unregistered operations, invokes the authorization hook, validates bounded JSON input and emits an audit metadata event.

Operations use namespaced identifiers such as `pages.list`, `pages.update`, `media.upload`, `orders.read` or `deployments.publish`. Every write operation must have an explicit allowlist and server-side authorization. A capability shown in the UI is never a permission grant by itself.

## Custom REST backend

The custom REST driver is configured with a fixed HTTPS `baseUrl`, an explicit hostname `allowedHosts` list, a server-held token and a static map of operation-to-method/path. It rejects unapproved hosts, unsafe paths and redirects. Request input cannot select an upstream host or arbitrary route. If your API has a different auth mechanism, implement a custom driver using `connectors/core.mjs` instead.

## Optional Supabase control plane

The `supabase/` directory contains one optional way to host dashboard workspace/site metadata and identity. It is not required for a site whose own backend is Firebase, Cloudflare or custom REST. See [`../supabase/README.md`](../supabase/README.md).

## Current limitations

- The static dashboard UI is not yet connected to the connector registry or a provider setup wizard.
- Provider drivers are server-side libraries; they are not one-click cloud integrations and do not create provider credentials.
- The current Node HTTP example remains read-only for health/capabilities; a production signed handshake and operation transport still need implementation.
- No provider credential should be entered into the static browser preview.
