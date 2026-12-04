# Agent Instructions

Before changing this repository, read **[docs/PRODUCT_PLAN.md](docs/PRODUCT_PLAN.md)**. It is the canonical product vision, architecture, roadmap, implementation status and cross-agent handoff guide.

## Non-negotiable architecture
- This is a standalone, reusable Universal Admin Dashboard; it is not injected into customer websites.
- Each website owner independently installs a server-side adapter in their own website codebase.
- Bring Your Own Backend: each connected site may use a different provider. No provider is mandatory.
- Provider credentials and privileged keys stay server-side; never expose them to browser code or localStorage.
- Capabilities are not authorization grants. Enforce actor, workspace, site, role and operation permissions server-side on every request.
- Reference connector drivers and the optional Supabase control plane do not mean a website is live-connected. Do not claim production readiness.
- The browser website list is a local demo scratchpad, not an authenticated/private registry.
- Never merge, deploy production, connect real customer websites or perform destructive actions without explicit owner approval.

## Workflow
1. Inspect current branch, status, recent commits, PR and relevant files before editing.
2. Work incrementally; preserve the standalone and BYOB architecture.
3. Add regression tests for behaviour changes, especially auth, tenant isolation, input validation, provider boundaries and pairing.
4. Run the actual test/check commands and report exact results. Never invent test outcomes.
5. Update `docs/PRODUCT_PLAN.md` when architecture, implementation status or roadmap changes. Only mark work complete when code, tests and docs support it.
6. Keep secrets out of commits, logs and browser storage.

## Required handoff
Report changed files, roadmap item, checks actually run, limitations/unverified assumptions, branch/commit/PR status and roadmap checkboxes that should change.

## First task when resuming
Continue Phase 1 in `docs/PRODUCT_PLAN.md`: signed adapter pairing/request authentication, short-lived site-scoped credentials, replay protection, rotation/revocation and end-to-end tenant-isolation tests. Do not start CMS write operations before that boundary exists.
