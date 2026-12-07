import test from "node:test";
import assert from "node:assert/strict";
import { createPostgresControlPlane } from "../server/providers/postgres-control-plane.mjs";

function harness({ role = "owner", workspaceRows = [], siteRows = [], siteMembershipRows = [], workspacePermissions = {} } = {}) {
  const calls = [];
  const db = {
    async query(sql, values = []) {
      calls.push({ sql, values, transaction: false });
      if (sql.includes("from dashboard_workspace_memberships where workspace_id")) return { rows: role ? [{ role, permissions: workspacePermissions, status: "active" }] : [] };
      if (sql.includes("select 1 from dashboard_sites")) return { rows: siteRows.length ? [{ id: "site-1" }] : [] };
      if (sql.includes("from dashboard_site_memberships")) return { rows: siteMembershipRows };
      if (sql.includes("join dashboard_workspace_memberships m")) return { rows: sql.includes("dashboard_sites s") ? siteRows : workspaceRows };
      if (sql.includes("join dashboard_workspace_memberships wm")) return { rows: siteRows };
      return { rows: [] };
    },
    async transaction(work) {
      return work(async (sql, values = []) => {
        calls.push({ sql, values, transaction: true });
        if (sql.includes("from dashboard_workspace_memberships") && sql.includes("for update")) return { rows: role ? [{ role, permissions: workspacePermissions, status: "active" }] : [] };
        if (sql.includes("insert into dashboard_workspaces")) return { rows: [{ id: "workspace-1", name: values[0], created_at: "2026-12-07T00:00:00Z" }] };
        if (sql.includes("insert into dashboard_sites")) return { rows: [{ id: "site-1", name: values[1], site_url: values[2], domain: values[3], status: "pending_verification", created_at: "2026-12-07T00:00:00Z", updated_at: "2026-12-07T00:00:00Z" }] };
        return { rows: [] };
      });
    }
  };
  return { database: db, calls };
}

test("workspace listing is scoped to the authenticated user", async () => {
  const h = harness({ workspaceRows: [{ id: "w1", name: "One", role: "owner" }] });
  const cp = createPostgresControlPlane({ database: h.database });
  assert.equal((await cp.listWorkspaces("user-a"))[0].id, "w1");
  assert.deepEqual(h.calls[0].values, ["user-a"]);
  assert.match(h.calls[0].sql, /m\.user_id = \$1/);
});

test("workspace creation adds the creator as owner and records an audit event transactionally", async () => {
  const h = harness();
  const cp = createPostgresControlPlane({ database: h.database });
  const result = await cp.createWorkspace({ userId: "user-a", name: "  My workspace  " });
  assert.equal(result.role, "owner");
  assert.equal(result.name, "My workspace");
  assert.equal(h.calls.length, 3);
  assert.ok(h.calls.every((call) => call.transaction));
  assert.match(h.calls[1].sql, /dashboard_workspace_memberships/);
  assert.deepEqual(h.calls[1].values, ["workspace-1", "user-a"]);
  assert.match(h.calls[2].sql, /dashboard_audit_events/);
});

test("workspace creation rejects empty or oversized names", async () => {
  const cp = createPostgresControlPlane({ database: harness().database });
  await assert.rejects(cp.createWorkspace({ userId: "user-a", name: " " }), /invalid_workspace_name/);
  await assert.rejects(cp.createWorkspace({ userId: "user-a", name: "x".repeat(121) }), /invalid_workspace_name/);
});

test("site listing is scoped to both user membership and workspace", async () => {
  const h = harness({ siteRows: [{ id: "s1", name: "Site", site_url: "https://example.com", domain: "example.com", status: "pending_verification" }] });
  const cp = createPostgresControlPlane({ database: h.database });
  assert.equal((await cp.listSites("user-a", "workspace-1"))[0].id, "s1");
  assert.ok(h.calls.some((call) => call.sql.includes("m.user_id = $1") && call.sql.includes("s.workspace_id = $2") &&
    JSON.stringify(call.values) === JSON.stringify(["user-a", "workspace-1"])));
});

test("site creation enforces owner/admin membership and creates an audit record", async () => {
  const h = harness({ role: "admin" });
  const cp = createPostgresControlPlane({ database: h.database });
  const site = await cp.createSite({ userId: "user-a", workspaceId: "workspace-1", name: "Portfolio", siteUrl: "https://Example.com/" });
  assert.equal(site.domain, "example.com");
  assert.equal(site.status, "pending_verification");
  assert.equal(h.calls.length, 4);
  assert.ok(h.calls.every((call) => call.transaction));
  assert.match(h.calls[1].sql, /dashboard_sites/);
  assert.match(h.calls[2].sql, /dashboard_site_memberships/);
  assert.match(h.calls[3].sql, /dashboard_audit_events/);
});

test("site creation blocks members without owner/admin privileges", async () => {
  const h = harness({ role: "editor" });
  const cp = createPostgresControlPlane({ database: h.database });
  await assert.rejects(cp.createSite({ userId: "user-a", workspaceId: "w1", name: "Site", siteUrl: "https://example.com" }), (error) => error.status === 403);
  assert.equal(h.calls.length, 1);
});

test("site creation rejects unsafe URLs and invalid names before database writes", async () => {
  const h = harness();
  const cp = createPostgresControlPlane({ database: h.database });
  for (const siteUrl of ["javascript:alert(1)", "https://user:pass@example.com", "http://example.com", "https://example.com/?token=x", "https://example.com/#hash", "http://localhost:3000"]) {
    await assert.rejects(cp.createSite({ userId: "user-a", workspaceId: "w1", name: "Site", siteUrl }), /invalid_site_url|https_required/);
  }
  await assert.rejects(cp.createSite({ userId: "user-a", workspaceId: "w1", name: "", siteUrl: "https://example.com" }), /invalid_site_name/);
  assert.equal(h.calls.length, 0);
});

test("audit actions and user identifiers are validated", async () => {
  const h = harness();
  const cp = createPostgresControlPlane({ database: h.database });
  await assert.rejects(cp.listWorkspaces(""), /valid authenticated user ID/);
  await assert.rejects(cp.recordAuditEvent({ workspaceId: "w1", action: "" }), /valid audit action/);
});

test("site listing hides sites where the member is suspended", async () => {
  const h = harness({
    role: "editor",
    siteRows: [{ id: "site-1", name: "Restricted", site_url: "https://example.com", domain: "example.com", status: "verified" }],
    siteMembershipRows: [{ role: "editor", permissions: {}, status: "suspended" }]
  });
  const cp = createPostgresControlPlane({ database: h.database });
  assert.deepEqual(await cp.listSites("user-a", "workspace-1"), []);
});

test("empty site policy inherits the workspace custom policy", async () => {
  const workspacePermissions = {
    version: 1, websites: { mode: "all", ids: [] },
    grants: { "sites.registry": ["read"], "cms.posts": ["read", "update"] }
  };
  const h = harness({
    role: "admin", workspacePermissions,
    siteRows: [{ id: "site-1", name: "Site", site_url: "https://example.com", domain: "example.com", status: "verified" }],
    siteMembershipRows: [{ role: "viewer", permissions: {}, status: "active" }]
  });
  const cp = createPostgresControlPlane({ database: h.database });
  assert.equal(await cp.can("user-a", "workspace-1", {
    siteId: "site-1", resource: "cms.posts", action: "update"
  }), true);
});

test("explicit site policy can narrow workspace grants", async () => {
  const workspacePermissions = {
    version: 1, websites: { mode: "all", ids: [] },
    grants: { "sites.registry": ["read"], "cms.posts": ["read", "update"] }
  };
  const sitePermissions = {
    version: 1, websites: { mode: "all", ids: [] },
    grants: { "cms.posts": ["read"] }
  };
  const h = harness({
    role: "admin", workspacePermissions,
    siteRows: [{ id: "site-1", name: "Site", site_url: "https://example.com", domain: "example.com", status: "verified" }],
    siteMembershipRows: [{ role: "editor", permissions: sitePermissions, status: "active" }]
  });
  const cp = createPostgresControlPlane({ database: h.database });
  assert.equal(await cp.can("user-a", "workspace-1", {
    siteId: "site-1", resource: "cms.posts", action: "update"
  }), false);
});
