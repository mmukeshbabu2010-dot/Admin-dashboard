# Agent Instructions

Before changing this repository, read **[docs/PRODUCT_PLAN.md](docs/PRODUCT_PLAN.md)**. It is the canonical product vision, reviewed implementation status, architecture, limitations and roadmap.

## Non-negotiable architecture

- This is a standalone, reusable Universal Admin Dashboard. It is not embedded in or injected into customer websites.
- Each website owner independently installs/configures a server-side adapter in that website's trusted codebase.
- Bring Your Own Backend: provider selection is per site; no provider is mandatory.
- Self-hosted mode must support the owner's own database server for the dashboard control plane; Supabase is optional. Treat this as distinct from each connected website's application database.
- Do not mark own-database support complete until a real database adapter, migrations, TLS/secret handling, connection health checks and integration/isolation tests exist.
- Do not promise automatic compatibility with every website. Each site needs a supported adapter/integration method, permissions and a suitable server/runtime.
- Provider credentials and privileged keys stay server-side. Never expose them to browser JavaScript, `localStorage`, URLs or logs.
- Capabilities describe support; they do not grant permission. Enforce actor, workspace, site, role and operation authorization server-side on every request.
- Reference drivers, a DNS ownership check, a signing primitive or an optional Supabase control plane do not mean a site is connected or production-ready.
- The browser website list is a local demo scratchpad, not a private authenticated registry.
- Do not enable production writes before authentication, signed transport, durable replay protection, authorization, audit and recovery controls are integrated and tested.

## Workflow

1. Inspect the current branch, working tree, recent commits, open PRs and their base/head relationships before editing. Do not assume an earlier conversation's branch or PR state is still current.
2. Read the relevant source and tests; verify documentation claims against code.
3. Work incrementally. Preserve the standalone/BYOB architecture and avoid broad rewrites without evidence.
3a. Complete and test the backend foundation (server runtime, owner-managed database provider, authentication/session lifecycle, workspace registry and tenant isolation) before starting first-run onboarding UI.
4. Add regression tests for behavior changes, especially authentication, tenant isolation, input validation, provider boundaries, cache invalidation and pairing.
5. Run the actual test/check commands. If npm is unavailable, run the equivalent Node commands and say so. Never invent test outcomes.
6. Update the relevant Markdown documentation and `docs/PRODUCT_PLAN.md` when implementation status or architecture changes. Mark a feature complete only when the code, tests and deployment evidence support it.
7. Keep secrets out of commits, logs, screenshots and browser storage.
8. Do not merge PRs, deploy production, connect real customer websites or perform destructive actions without explicit owner approval.

## Current handoff

- The backend foundation was merged into `main` via PR #12 on 2026-12-07 (merge commit `947daa196f1b507686971832f71bde90863b6247`). It includes a Node HTTP runtime, server-only provider loading, PostgreSQL database/control-plane/identity providers, one-time owner bootstrap, scrypt password hashing, persistent signed-cookie sessions, membership-scoped workspace/site routes, granular permission evaluation and migrations. The full Node suite passed 156/156 tests, the package syntax script passed 26/26 checks, GitHub Actions passed on Node 20 and 22, and CodeQL reported no new alerts. Live PostgreSQL connectivity, remote TLS certificate verification, backup/restore, browser/device and production deployment verification remain outstanding; do not treat the foundation as production-ready or connect the onboarding UI to production writes before those gates pass.

- `main` is the source-of-truth branch; always verify open PRs and their exact base/head SHAs before editing.
- PR #7 (view-scoped resource loading) and PR #8 (generic workspace Overview) were merged into `main` on 2026-12-06. PR #9 (documentation refresh) is merged. PR #10 and #11 remain separate open draft security-remediation PRs; do not modify them without explicit owner approval. PR #12 (backend foundation) is merged. Merge future PRs only with explicit owner approval and passing required checks.
- Next UI work: add real desktop/mobile browser interaction tests, then make navigation and Analytics capability/configuration-driven. Overview is now generic but still uses local preview configuration, not live adapter capability discovery.
- The separate production-readiness sequence remains: persistent authenticated registry, per-site key provisioning and encrypted storage, independent installation identity, durable replay store, live signed transport, real provider integration and cross-tenant tests.

## Required handoff report

Report changed files, purpose, roadmap item, exact checks run/results, limitations/unverified assumptions, branch/commit/PR status and any roadmap status changes. Never claim browser/device or live-backend testing unless it actually happened.

## Client platform scope

- Maintain all clients, shared code, server code, packaging, tests and documentation in this single repository.
- Current delivery targets: responsive web application and Windows desktop for Windows 10 and Windows 11.
- Linux, macOS, Android and iOS are future targets only; never describe them as implemented or downloadable before builds and platform tests exist.
- All clients use the authenticated dashboard HTTPS API. Clients must not connect directly to customer databases or contain provider credentials.
- Enforce identity, tenant isolation, permissions, audit and secret handling on the server; UI hiding is not authorization.
- Evaluate a shared desktop shell such as Tauri 2 through a proof of concept before selecting it. Verify Windows 10/11 support, signing, packaging and updates before claiming compatibility.
- A platform is supported only after installation, authentication, upgrade, security and OS-specific tests pass.

## Additional product requirements: onboarding and multi-site experience

Treat the following as planned product requirements, not implemented functionality:

- The first-run welcome screen must identify the product as the Universal Admin Dashboard and clearly explain Bring Your Own Backend, self-hosting, and flexible authentication.
- Show separate Terms & Conditions and Privacy Policy acceptance controls. Keep Continue disabled/neutral until all required acknowledgements are selected; then enable it with the active primary color. Legal copy must be reviewed before release.
- After consent, let the user choose hosted use or Download & Self-Host. The download path may link to the official GitHub repository; it must not imply that code has been deployed.
- Hosted and self-hosted deployments have separate trust/configuration boundaries. A self-hosted installation uses the operator's own database, auth provider and server secrets; it must not silently depend on the project maintainer's Supabase project or credentials.
- Support Google/email login where configured, plus an adapter/configuration contract for customer-selected auth providers. Use the selected provider to issue/validate sessions; do not invent a client-side token authority.
- Enforce user → workspace → site → operation authorization server-side. A user must never see another user's workspaces or websites.
- First-time setup guidance appears only until completion is persisted for that account/deployment; later logins must not repeat it. Provide a way to revisit setup from settings.
- Onboarding should collect an initial website count/intent, but users must be able to add more websites later without recreating their account.
- Provide an Instagram-inspired website switcher with an Add Website action. Long-press may be an enhancement, but an accessible visible/menu alternative is required for keyboard, mouse and assistive-technology users.
- Use website-type presets (portfolio, e-commerce, blog, custom) to shape each site's dashboard. Render modules from the adapter's actual capabilities and permissions; a type preset must never grant access or force unsupported modules.

Before implementation, update tests and the canonical product plan. Do not describe these requirements as shipped until code, security tests and relevant deployment/browser evidence exist.
