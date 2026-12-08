# Website Integration Guide — Bring Your Own Backend

The dashboard is a separate application. A website owner independently installs an adapter in that website's trusted server code. The adapter connects to the backend the site already uses. One dashboard account may eventually manage multiple sites using different providers; no site is forced to migrate databases.

**Important:** the dashboard's connection wizard and live pairing/operation transport are not implemented yet. This is an integration architecture and developer guide, not a one-click setup procedure.

## 1. Architecture

```text
Standalone dashboard
  |
  | authenticated, site-scoped control API
  v
Dashboard control plane (server)
  |
  | signed server-to-server request
  v
Website owner's adapter (server)
  | verify signature, nonce, site and actor
  | authorize exact operation
  v
Website owner's existing backend
```

The dashboard browser should call only the dashboard's same-origin API. The website adapter owns provider SDK clients and credentials, resolves the actor/site, authorizes every operation and exposes only configured capabilities. Do not make the browser call customer databases directly.

## 2. Reference provider drivers

| Provider | Code | Current scope |
|---|---|---|
| Supabase | `connectors/providers/supabase.mjs` | Configured Postgres tables and fields through a server-created Supabase JS client |
| Firebase | `connectors/providers/firebase-admin.mjs` | Configured Firestore collections/fields through Firebase Admin |
| Cloudflare | `connectors/providers/cloudflare-d1.mjs` | Configured D1 tables, validated identifiers and prepared statements |
| Custom REST | `connectors/providers/custom-rest.mjs` | Fixed HTTPS origin, allowlisted host/routes and server-held token |
| Other/self-hosted | `connectors/core.mjs` | Implement a driver using the provider-neutral operation contract |

These are server-side reference drivers, not hosted integrations or OAuth onboarding. They do not implement every service from each provider: Cloudflare KV/R2, Firebase Storage/Auth or Supabase Storage/Auth are not automatically included by these database drivers.

## 3. Integration responsibilities

For a future supported integration, the site owner/developer must:

1. Choose a supported backend driver or implement a driver behind `connectors/core.mjs`.
2. Create the provider SDK client/binding in the site's server runtime using secrets from that server's secret manager.
3. Define explicit resource maps, readable fields, writable fields and operation allowlists.
4. Implement `authorize(actor, site, operation)` using the site's real identity, membership and role model. Never trust an actor ID, tenant ID or role supplied only by the request body.
5. Mount the adapter behind HTTPS with rate limits and safe request-size limits.
6. Integrate the signed-request verifier, per-site key lookup and a durable atomic replay store. The production pairing/key provisioning workflow is not yet implemented by this repository.
7. Return only capabilities that are actually implemented by the adapter. UI visibility must not replace server authorization.
8. Add provider-specific tests for permissions, tenant isolation, validation, pagination and error behavior.

## 4. Example provider connector

The following is a server-side pattern. The authorization callback is intentionally illustrative; production code must check the actor's actual site membership and exact operation permission.

```js
import { createSupabaseConnector } from "./connectors/providers/supabase.mjs";
import { createClient } from "@supabase/supabase-js";

// Server runtime only. Keep the service key in the site's secret manager.
const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const connector = createSupabaseConnector({
  client: supabase,
  resources: {
    pages: {
      table: "pages",
      idField: "id",
      fields: ["id", "site_id", "title", "slug", "published"],
      siteField: "site_id", // required scope column; default is site_id
      writableFields: ["title", "slug", "published"],
      operations: ["list", "get", "create", "update"]
    }
  },
  authorize: async (actor, site, operation) => {
    // Replace with real membership and exact operation checks.
    return await userCan(actor.id, site.id, operation);
  },
  audit: async (event) => {
    await writeAuditMetadata(event); // Never log credentials or full payloads.
  }
});
```

## 5. Signed adapter requests

`security/signed-requests.mjs` implements the v1 HMAC-SHA-256 signer/verifier primitive. `examples/node-adapter/handler.mjs` requires an injected `verifyRequest` callback and currently exposes only read-only GET health/capabilities endpoints.

A hosting application must supply the trusted per-site key lookup, durable nonce store, site resolution, authorization, capability provider and health dispatcher. The example does not create those services. See [`signed-request-protocol.md`](signed-request-protocol.md).

Never verify a production signature in browser JavaScript. Never use an in-memory `Set` as a production replay store. Do not enable write routes until a versioned idempotency contract and the production key lifecycle are implemented.

## 6. Connector contract

`createBackendConnector` exposes provider/version metadata, a finite `capabilities` list, `supports(operation)` and `execute({ actor, site, operation, input })`. Execution requires an authenticated actor and resolved site, rejects unregistered operations, checks the authorization hook, validates bounded input and emits audit metadata.

Operation names are namespaced, such as `pages.list`, `pages.update` or `media.upload`. Every provider resource is isolated by its trusted `site.id` using `siteField` (default `site_id`); include that column in `fields` and never include it in `writableFields`. Create injects the scope from the resolved site, and update/delete operations are scoped too. Empty create/update payloads are rejected before trusted scope metadata is added. D1 also reserves case-insensitive aliases of the scope column because SQLite identifiers are case-insensitive. Existing records must be backfilled with the correct site ID before enabling the connector. Firestore scoped update/delete requires transactions and verifies ownership inside the transaction. Custom REST routes always bind the trusted site ID: GET/DELETE use the server-controlled `siteQueryParam` (default `site_id`) query parameter, while POST/PUT/PATCH inject `siteField` (default `site_id`) into the body. The upstream API must enforce that tenant filter for reads/deletes and writes; merely accepting or echoing the parameter is not sufficient. Client query/body mappings cannot override the reserved scope parameter/field. All write routes must declare `bodyFields`; unknown and empty write payloads are rejected. A capability is not a permission.

## 7. Custom REST safety

The custom REST driver is configured on the server with a fixed HTTPS `baseUrl`, hostname allowlist, server-held token and static operation-to-method/path map. Request data cannot choose the upstream host or arbitrary path. Redirects are rejected. Every route receives trusted site scope: reads/deletes get `siteQueryParam` (default `site_id`) as a server-added query parameter; writes get `siteField` (default `site_id`) in the server-built JSON body. The upstream API must apply that value as a tenant predicate/ownership check. The read/delete query parameter defaults independently to `site_id`, even when a write route uses a custom `siteField`; configure `siteQueryParam` when the upstream API uses a different query parameter name. `siteField` and `siteQueryParam` are separate settings because request-body field names and query parameter names need not match. Do not configure a client-controlled `queryParams` mapping to the reserved site query key. If the target API cannot enforce site ownership from these server-controlled values, do not expose that route through this connector; implement a dedicated driver with a verifiable tenant-scoping contract instead of turning this connector into a generic proxy.

### Safe tenant-scope rollout

1. Stop or upgrade every legacy writer that can create or modify records without a trusted site ID. Pause writes during migration if necessary.
2. Backfill existing records with the correct site ID using an audited migration; resolve ambiguous ownership rather than guessing.
3. Verify there are no missing, malformed or cross-assigned site IDs, and confirm the upstream API enforces the same tenant predicate.
4. Deploy the scoped connector and only then resume writes. Monitor authorization failures and tenant-isolation tests.
5. A rollback must retain tenant enforcement and the trusted site-scope contract. Never roll back to an unscoped connector or re-enable legacy unscoped writers. If the scoped release must be reverted, disable affected write operations until a tenant-safe replacement is deployed.

## 8. Optional Supabase control plane

The `supabase/` directory is one optional implementation for dashboard identity and workspace/site metadata. It is not mandatory for customer sites; their own backends remain independent. The current Edge Function can list registered sites and perform DNS ownership verification, but capability/health responses explicitly report that no adapter is configured. The control plane is not connected to the static dashboard UI and has not been validated against a live Supabase project.

See [`../supabase/README.md`](../supabase/README.md).

## 9. Current limitations

- No live dashboard provider-connection wizard or persistent authenticated registry in the static UI.
- No production bootstrap pairing, per-site key provisioning, encrypted key storage or independent installation identity channel.
- No deployed durable replay store or control-plane outbound signer.
- No live adapter CRUD transport; the Node example is read-only.
- No live provider credentials, customer site connections or real provider integration tests.
- The local browser registry is metadata only; adding a website does not install an adapter or connect a backend.

Do not place real provider credentials in the static preview. The product is not production-ready.


## Deployment and provider configuration

See [`deployment-modes.md`](deployment-modes.md) for hosted versus self-hosted deployment, independent dashboard authentication/control-plane provider selection, environment variables and server-only secret boundaries. These configuration contracts do not yet provide a production HTTP runtime or persistent session lifecycle.

## Client platform support plan

The first client targets are the responsive web app and a Windows desktop app for Windows 10 and Windows 11. Linux, macOS, Android and iOS are future targets. This does not change the integration model: every client uses the same authenticated dashboard API, while the website adapter and provider SDK remain in the website owner's trusted server environment. No client connects directly to the website database or stores provider credentials. Native packaging and platform compatibility have not yet been implemented or verified.
