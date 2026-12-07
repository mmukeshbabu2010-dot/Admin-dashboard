# Node Adapter Example

`handler.mjs` is a framework-neutral **read-only** HTTP adapter example. It currently exposes only:

- `GET /api/v1/sites/:siteId/capabilities`
- `GET /api/v1/sites/:siteId/health`

It does not implement CRUD, CMS writes, uploads, publishing or a production pairing flow.

## Required injected functions

`createDashboardAdapter` requires five functions:

- `verifyRequest(request, context)` — verify the signed dashboard request, site binding, timestamp, signature and one-time nonce. The repository supplies the primitive in `security/signed-requests.mjs`; the host supplies the trusted per-site key lookup and durable atomic replay store.
- `resolveSite(actor, siteId)` — resolve this exact site and enforce the site's membership boundary.
- `authorize(actor, site, operation)` — enforce permission for the exact operation. The handler checks `capabilities.read` and `health.read`.
- `getCapabilities(site, actor)` — return an allowlisted map of namespaced boolean capabilities.
- `dispatch(actor, site, operation, request)` — return the health information for the specifically authorized operation.

The handler verifies the request before resolving the actor/site, checks that the verified site matches the route, then authorizes the exact read operation. It returns generic public errors rather than internal exception messages.

## What the host application must provide

This repository does **not** provide the production site registry, per-site key provisioning, installation identity, durable nonce database, `resolveSite`, `authorize`, `getCapabilities` or `dispatch` implementations. Those must be supplied by the hosting website/control-plane application. The nonce store must be durable, shared across instances and atomic; never replace it with an in-memory `Set` in production.

Mount behind HTTPS, apply rate limits and request-size limits, keep provider credentials in the website owner's server-side secret store, and log audit metadata without secrets. A valid HMAC signature authenticates the dashboard service request; it does not grant permission to perform every operation.

## Validation

From the repository root:

```sh
node --test tests/node-adapter.test.mjs tests/signed-requests.test.mjs
```

See [`../../docs/signed-request-protocol.md`](../../docs/signed-request-protocol.md) and [`../../docs/key-provisioning-design.md`](../../docs/key-provisioning-design.md).

## Client compatibility

This example adapter is independent of dashboard client platform. Initial client targets are web and Windows 10/11; Linux, macOS, Android and iOS are future targets. All clients communicate with the dashboard server, which alone communicates with this adapter using the server-side signing protocol. Do not call this adapter directly from a desktop or mobile client.

## Multi-user and self-hosted deployment notes

This example is intended to run inside the website owner's trusted server environment. A self-hosted dashboard operator must supply their own database, auth provider, server secrets, per-site key lookup, durable replay store and authorization implementation. Do not copy credentials from another deployment or rely on the repository maintainer's cloud project.

Dashboard login and site ownership are separate. Resolve the authenticated actor and exact site from trusted server-side context, then authorize every operation. The future portfolio/blog/e-commerce/custom dashboard presets do not add capabilities to this read-only example; it still exposes only the two GET endpoints listed above.
