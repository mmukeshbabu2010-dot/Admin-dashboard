# Website Integration Guide

This guide is for developers integrating the standalone Universal Admin Dashboard with a website they own or are authorised to administer. The dashboard is a separate application. The website owner independently installs an adapter in their own codebase; this project does not inject dashboard code into the website.

## 1. Integration model

```text
Dashboard UI -- same-origin HTTPS --> Control API
                                       | authenticate user
                                       | resolve tenant + site membership
                                       | check capability + input schema
                                       v
                                Site adapter (server-side)
                                       |
                                       v
                                Website's own services
```

The browser must never call an arbitrary host supplied by a user. A registered `siteId` is an opaque identifier; the server maps it to a configured adapter and approved upstream service. Never treat a website URL, category, repository name or successful registration as proof of ownership.

## 2. Minimal onboarding

1. The owner creates an account in the dashboard's production identity provider.
2. The owner verifies control of the website (for example, DNS challenge, a signed callback or an administrator invitation).
3. The owner installs the adapter in the website's server-side codebase.
4. The owner registers the site's public URL and completes a one-time pairing flow.
5. The control API stores the site-to-adapter mapping server-side and binds it to the owner's tenant.
6. The dashboard fetches the adapter's capabilities and renders the matching modules.

The current static demo does not yet implement account creation, domain verification, pairing or a cloud registry. Do not represent these steps as complete in production.

## 3. Control API contract

All endpoints are illustrative contract targets. They are not live backend routes in the current static demo.

| Method | Route | Purpose |
|---|---|---|
| `GET` | `/api/v1/sites` | List sites accessible to the signed-in user |
| `POST` | `/api/v1/sites/pairings` | Start a verified site-pairing flow |
| `GET` | `/api/v1/sites/:siteId/capabilities` | Return supported actions for this site |
| `GET` | `/api/v1/sites/:siteId/health` | Return adapter and upstream health |
| `GET` | `/api/v1/sites/:siteId/pages` | List pages if `pages.read` is supported |
| `PATCH` | `/api/v1/sites/:siteId/pages/:pageId` | Update an allowed page if `pages.update` is supported |
| `GET` | `/api/v1/sites/:siteId/orders` | List orders if `orders.read` is supported |
| `POST` | `/api/v1/sites/:siteId/publish` | Publish after permission checks and explicit confirmation |

Use a normalized response envelope, for example:

```json
{
  "apiVersion": "1",
  "siteId": "site_opaque_id",
  "connected": true,
  "capabilities": {
    "pages.read": true,
    "pages.update": true,
    "media.manage": false,
    "orders.read": false,
    "deployments.publish": false
  }
}
```

The server must enforce the same capability checks. A UI flag is never a security boundary.

## 4. SDK client

`sdk/client.js` provides a small same-origin fetch wrapper. Import it into a dashboard build or bundle it with your application. It sends requests only to the dashboard's configured same-origin API path; it does not accept arbitrary upstream URLs and does not store provider secrets. The SDK is a convenience layer, not an authorization mechanism.

## 5. Adapter implementation

See `examples/node-adapter/handler.mjs`. It is framework-neutral and receives four trusted functions from the host application:

- `authenticate(request)` — verify the dashboard session and return the user identity.
- `resolveSite(user, siteId)` — confirm that user belongs to the tenant and can access this exact site.
- `getCapabilities(site)` — return the allowlisted capabilities for the resolved site.
- `dispatch(site, operation, request)` — run a known operation after the handler's checks.

The example intentionally does not implement a database, identity provider, provider credentials or generic URL forwarding. Supply those through your server framework and infrastructure.

## 6. Capability naming

Use stable namespaced keys, such as:

- `pages.read`, `pages.create`, `pages.update`, `pages.delete`
- `media.read`, `media.upload`, `media.delete`
- `products.read`, `products.create`, `products.update`, `products.archive`
- `orders.read`, `orders.update_status`, `orders.refund`
- `enquiries.read`, `enquiries.reply`
- `users.read`, `users.invite`, `users.suspend`
- `analytics.read`, `seo.update`, `deployments.read`, `deployments.publish`

Only expose a capability when the adapter and upstream system genuinely support it. Separate high-impact actions such as refunds, user suspension, deletion and publishing from ordinary content edits; require stronger permission and confirmation.

## 7. Production checklist

- Verify website ownership before pairing.
- Use real identity, short-lived sessions and MFA where available.
- Enforce tenant and site membership on every request, including background jobs.
- Keep provider tokens in server-side secrets storage; never in browser storage or frontend configuration.
- Use CSRF protection for cookie-authenticated mutations, strict CORS, rate limits and request-size limits.
- Validate operation names, IDs, fields, file types and file sizes against allowlists.
- Prevent SSRF: no arbitrary upstream URL, hostname, redirect or IP from the browser.
- Record actor, tenant, site, action, timestamp and outcome in append-only audit events.
- Require explicit confirmation for destructive and production-publish operations.
- Test cross-tenant access denial and capability enforcement before enabling live writes.
