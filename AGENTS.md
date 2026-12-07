# Agent Instructions

Before changing this repository, read **[docs/PRODUCT_PLAN.md](docs/PRODUCT_PLAN.md)**. It is the canonical product vision, reviewed implementation status, architecture, limitations and roadmap.

## Non-negotiable architecture

- This is a standalone, reusable Universal Admin Dashboard. It is not embedded in or injected into customer websites.
- Each website owner independently installs/configures a server-side adapter in that website's trusted codebase.
- Bring Your Own Backend: provider selection is per site; no provider is mandatory.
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
4. Add regression tests for behavior changes, especially authentication, tenant isolation, input validation, provider boundaries, cache invalidation and pairing.
5. Run the actual test/check commands. If npm is unavailable, run the equivalent Node commands and say so. Never invent test outcomes.
6. Update the relevant Markdown documentation and `docs/PRODUCT_PLAN.md` when implementation status or architecture changes. Mark a feature complete only when the code, tests and deployment evidence support it.
7. Keep secrets out of commits, logs, screenshots and browser storage.
8. Do not merge PRs, deploy production, connect real customer websites or perform destructive actions without explicit owner approval.

## Current handoff

- `main` is the source-of-truth branch; always verify open PRs and their exact base/head SHAs before editing.
- PR #7 (view-scoped resource loading) and PR #8 (generic workspace Overview) were merged into `main` on 2026-12-06. Their merged code is covered by the current 86-test suite and 17 syntax checks; browser/device validation remains outstanding.
- PR #9 (documentation refresh) was merged into main on 2026-12-06. Keep canonical docs aligned with merged implementation and do not reintroduce obsolete PR #7/#8 pending-status notes.
- PR #11 is the open draft security-remediation PR. Its latest documentation and cookie-session work must remain unmerged until explicitly approved; verify the current head and checks before further changes.
- Next UI work: add real desktop/mobile browser interaction tests; implement the proposed welcome/consent/deployment chooser, one-time first-login setup, accessible website switcher and site-type layouts; then make navigation and Analytics capability/configuration-driven. Overview is generic but still uses local preview configuration, not live adapter capability discovery.
- The separate production-readiness sequence remains: persistent authenticated registry, per-site key provisioning and encrypted storage, independent installation identity, durable replay store, live signed transport, real provider integration and cross-tenant tests.

## Required handoff report

Report changed files, purpose, roadmap item, exact checks run/results, limitations/unverified assumptions, branch/commit/PR status and any roadmap status changes. Never claim browser/device or live-backend testing unless it actually happened.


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
