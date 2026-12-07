# Team Membership & Granular Permissions

## Product decision

Workspace owners can grant access to the dashboard at a granular level. Fixed roles remain convenience presets only; a custom policy can define the exact websites, dashboard resources and actions available to each member.

## Permission policy format

A versioned policy has three parts:

- `websites.mode`: `all` or `selected`.
- `websites.ids`: the selected website IDs when mode is `selected`.
- `grants`: resource keys mapped to explicit action lists, for example `cms.posts: [read, create, update, publish]`.
- Optional `expiresAt`: an ISO-8601 expiry for temporary access.

Resource names are extensible (for example `dashboard.overview`, `cms.posts`, `commerce.orders`, `media.assets`, `analytics.reports`, `team.members`, `integrations.connections`, `settings.general`, and `developer.webhooks`). New modules register their resource/action identifiers with the permission catalog. Unknown actions and malformed policies are rejected. Empty policy JSON preserves legacy role behavior for existing memberships.

Supported actions include read, create, update, delete, publish, unpublish, approve, export, import, manage, manage_permissions, invite, revoke, configure, connect, disconnect, view_secrets and rotate_secrets. Secrets must remain protected by separate server-side secret-management controls; a dashboard permission must never return raw credentials to a browser.

## Security invariants

- Deny by default; authorization is evaluated on the server for every protected operation.
- Workspace membership and selected website scope are separate checks.
- A site-specific restriction cannot expand workspace access.
- Suspended memberships and expired policies are denied.
- The owner retains ownership authority; delegated admins cannot transfer ownership or manage owner-only security credentials.
- Permission updates and membership changes must create audit events.
- Capabilities advertised by a connected website adapter are not permission grants.
- Custom roles/presets are saved policy templates, not a substitute for checking the effective policy on each request.

## Implementation status on `foundation/deployment-auth-abstraction`

- Added a versioned permission-policy validator and authorization evaluator.
- Added migration columns for workspace and site membership permissions and suspension state.
- Added focused tests for explicit grants, selected-site scope, expiry, suspension, legacy role compatibility and invalid policies.

## Not implemented yet

- Invitation delivery and acceptance endpoints.
- Member-management HTTP routes and UI.
- Persisted reusable permission presets.
- Per-record/resource ownership filters and adapter-side authorization enforcement.
- Full end-to-end multi-user and cross-tenant integration tests.

Do not describe team invitations or end-to-end member management as available until those pieces are implemented and tested.
