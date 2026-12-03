# Universal Website Control — Integration Guide

The Websites workspace is a **site registry and integration-status UI**. Registering a public URL does not grant permission to edit it. Live controls become available only after that site has an authenticated adapter.

## Current scope

> **Do not connect live write actions while demo login is enabled.** The starter dashboard currently describes demo sign-in as accepting any email and password. Configure real server-side authentication and authorization before connecting an adapter that can change a production site. The existing generic API-token setting is browser-stored; do not reuse that storage pattern for GitHub, Vercel or website-administration secrets.


- The browser stores only site metadata: display name, HTTPS URL, category and optional repository name.
- The starter list includes Mukesh Portfolio, Eshwar Home Products and ICSE Study Vault.
- Custom websites can be registered and removed from the local list.
- The UI intentionally labels every site `Integration needed`; it does not claim that a site is connected, editable or healthy.
- No API keys, passwords, GitHub tokens or deployment secrets are collected or stored by this feature.

## Recommended architecture

```text
Dashboard (browser)
        | authenticated same-origin requests
        v
Control API / backend-for-frontend
        | verifies user + site permissions
        v
Site adapter (one adapter per website/platform)
        | allowlisted API operations
        v
Website CMS / store backend / GitHub + deployment provider
```

Do not build an unrestricted URL proxy that accepts an arbitrary host from the browser. The backend must map a registered `siteId` to a server-owned adapter configuration. This avoids turning the dashboard into an open proxy or creating server-side request forgery risks.

## Suggested control API contract

All routes below are illustrative contracts for a future backend; they are **not implemented by this static dashboard yet**.

| Route | Purpose |
|---|---|
| `GET /api/sites` | List sites available to the signed-in administrator |
| `GET /api/sites/:siteId/capabilities` | Return the exact actions supported by that site's adapter |
| `GET /api/sites/:siteId/health` | Check adapter and upstream health |
| `GET /api/sites/:siteId/pages` | List editable pages when supported |
| `PATCH /api/sites/:siteId/pages/:pageId` | Update an allowed page |
| `GET /api/sites/:siteId/media` | List media when supported |
| `POST /api/sites/:siteId/publish` | Publish after explicit confirmation |

A capabilities response should be explicit, for example:

```json
{
  "siteId": "portfolio",
  "connected": true,
  "capabilities": {
    "pages.read": true,
    "pages.update": true,
    "media.manage": true,
    "deployments.read": true,
    "deployments.publish": false
  }
}
```

The dashboard should render controls only when the adapter reports that capability. Never infer permission from a URL, site category or repository name.

## Adapter responsibilities

1. Authenticate the administrator on the server and enforce per-site authorization on every request.
2. Keep provider tokens and API secrets in server-side environment variables or a secrets manager. Never put them in `js/config.js`, browser storage, HTML or public repositories.
3. Restrict upstream destinations to configured hosts and fixed API paths. Do not accept arbitrary upstream URLs from user input.
4. Validate request bodies, allowed fields, content types and file sizes.
5. Use CSRF protection for cookie-authenticated writes, rate limits, audit logs and safe error messages.
6. Require a separate confirmation for destructive actions and production publishing.
7. Return normalized JSON and an explicit capabilities list; hide unsupported features rather than showing fake controls.

## Site-specific integration plan

### Mukesh Portfolio

The accessible `mukesh-portfolio` repository is a static multi-page site. Its README lists pages such as Home, About, Projects, Experience, AI Lab, Education and Contact. A suitable first adapter would use a server-side GitHub App or narrowly scoped GitHub credential to create reviewable commits or pull requests for approved content files. Publishing/deployment status should be reported separately. Do not place a GitHub token in the browser.

### Eshwar Home Products

The deployment URL alone does not identify its source repository, commerce backend or product/order API. Before enabling product, inventory or order controls, identify the source repository and the actual server-side data system. Do not assume that a Vercel URL implies a Vercel API or a particular commerce platform.

### ICSE Study Vault

The preview URL alone does not identify its source repository, content store or upload system. Before enabling subject, chapter, notes or resource controls, identify the source repository and the actual content/storage backend.

### Any other website

Register the URL and then implement an adapter for its CMS, backend or hosting provider. A site may expose only read-only health/status controls, or it may support a larger set of content and publishing actions. The capabilities response is the source of truth.

## Local testing checklist

- Add a custom HTTPS site and confirm it appears after reload.
- Reject HTTP URLs, malformed URLs, embedded credentials and duplicate hostnames.
- Confirm custom entries can be removed while the three starter entries cannot.
- Confirm no secret fields are present and no browser request is made to an arbitrary registered URL.
- Test each adapter's authorization, capabilities, validation, audit logging and failure states before enabling live writes.
