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

- `main` is the released source-of-truth branch; open PRs must be described as pending until merged.
- PR #7 contains view-scoped resource loading and explicit recovery after API-token changes. It is not yet merged in the reviewed snapshot. The latest CodeRabbit review on its current head reports five findings involving reload state, stale-result feedback and preserving unsaved Settings edits; resolve these before merge.
- PR #8 contains the next generic workspace overview slice but is stacked on an earlier PR #7 head; reconcile it after PR #7 is integrated.
- The immediate UI sequence is: finish PR #7 review/browser validation, integrate PR #7, rebase/review PR #8, then implement verified capability-driven navigation and analytics.
- The separate production-readiness sequence remains: persistent authenticated registry, per-site key provisioning and encrypted storage, independent installation identity, durable replay store, live signed transport, real provider integration and cross-tenant tests.

## Required handoff report

Report changed files, purpose, roadmap item, exact checks run/results, limitations/unverified assumptions, branch/commit/PR status and any roadmap status changes. Never claim browser/device or live-backend testing unless it actually happened.
