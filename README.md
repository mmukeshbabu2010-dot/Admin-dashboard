# Universal Admin Dashboard

A standalone, reusable administration platform that website owners and developers can integrate with their own projects. It is not hardcoded for one company, store, portfolio or school, and it is not automatically embedded into connected websites.

**Product principle: integrate once, manage independently.** A website owner adds the connector to their own codebase; the separate dashboard communicates with that website through an authenticated, site-scoped API.

## Product architecture

```text
Website owner's browser
        |
        v
Universal Admin Dashboard (standalone app)
        | same-origin, authenticated API requests
        v
Dashboard control API / backend-for-frontend
        | tenant + site authorization on every request
        v
Website-specific adapter (installed by its owner)
        |
        v
That website's CMS, database, commerce system or deployment provider
```

### Core layers

- **Dashboard Core:** navigation, connected-site workspace, authentication integration, roles, permissions, audit history and settings.
- **Integration SDK:** typed request helpers and a stable contract for website developers.
- **Control API:** authenticates each request, resolves the signed-in user's site membership, checks capabilities and dispatches only allowlisted operations.
- **Feature modules:** CMS/pages, media, products, orders, enquiries, users, analytics, SEO and publishing. Modules are shown only when a connected adapter explicitly reports support.

## Current repository status

This repository currently contains a static dashboard shell and a local demo experience. The website registry stores display metadata in the current browser; it is not yet a multi-user cloud registry. The SDK and Node adapter example document the integration boundary and are starter references, not a production backend. Live cross-site editing, production authentication, tenant isolation and provider integrations must be implemented and security-tested before deployment for real customers.

## Quick start

1. Open `index.html` in a browser, or run `python3 -m http.server 8080` from the repository root.
2. Visit `http://localhost:8080`.
3. Use demo mode to explore the interface with sample data.
4. Open **Websites → Add website** to register a site in this browser. Registration does not verify ownership or grant access.

The registry starts empty by design. Every owner adds their own sites; no personal or sample business websites are preloaded.

## Developer integration

Read [the website integration guide](docs/website-integration.md), then review:

- `sdk/client.js` — small same-origin client for the control API.
- `examples/node-adapter/handler.mjs` — framework-neutral Node handler factory with injected authentication, site authorization and operation handlers.
- `docs/security-model.md` — tenant isolation, secrets, CSRF, audit and publishing requirements.

A connected website must implement its adapter on its own server. Do not put provider credentials in the browser, dashboard configuration, local storage or public repository. Do not build an arbitrary URL proxy; the backend must resolve a site ID to a server-owned adapter configuration.

## Capability model

Capabilities are explicit permissioned actions, not labels inferred from a website category. Examples include `pages.read`, `pages.update`, `media.manage`, `products.read`, `orders.read`, `analytics.read` and `deployments.publish`. The dashboard should request the capability document for a connected site and render only supported actions. The backend must independently enforce each permission on every request.

## Roadmap

1. Replace demo-only sign-in with production identity and session management.
2. Implement a central control API with tenant/site membership and audit events.
3. Finalize the SDK contract and add automated contract tests.
4. Build the first complete reference adapter and feature module end-to-end.
5. Add adapter health checks, connection onboarding and safe publish workflows.
6. Add optional modules and hosting/provider integrations without coupling the dashboard to any single website.

## Safety and honesty

- A public URL is not proof of ownership or authorization.
- Browser-side hiding is not access control; every read and write must be authorized on the server.
- Production writes and destructive operations require audit logging and explicit confirmation.
- Unsupported capabilities must remain unavailable rather than being simulated as working controls.
- The current demo login is not suitable for production or live write-capable integrations.
