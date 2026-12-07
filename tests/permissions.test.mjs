import test from "node:test";
import assert from "node:assert/strict";
import { canPerform, validatePermissionPolicy } from "../server/permissions.mjs";

const policy = {
  version: 1,
  websites: { mode: "selected", ids: ["site-a"] },
  grants: {
    "dashboard.overview": ["read"],
    "cms.posts": ["read", "create", "update", "publish"],
    "team.members": ["read"]
  }
};

test("custom policies allow only explicitly granted resource actions", () => {
  assert.equal(canPerform({ role: "viewer", permissions: policy, siteId: "site-a", resource: "cms.posts", action: "publish" }), true);
  assert.equal(canPerform({ role: "viewer", permissions: policy, siteId: "site-a", resource: "cms.posts", action: "delete" }), false);
  assert.equal(canPerform({ role: "viewer", permissions: policy, siteId: "site-a", resource: "orders", action: "read" }), false);
});

test("selected website scope blocks otherwise granted actions on other sites", () => {
  assert.equal(canPerform({ role: "admin", permissions: policy, siteId: "site-b", resource: "cms.posts", action: "read" }), false);
  assert.equal(canPerform({ role: "admin", permissions: policy, siteId: "site-a", resource: "cms.posts", action: "read" }), true);
});

test("empty policies preserve legacy role presets for existing memberships", () => {
  assert.equal(canPerform({ role: "editor", permissions: {}, resource: "cms.posts", action: "update" }), true);
  assert.equal(canPerform({ role: "editor", permissions: {}, resource: "cms.posts", action: "delete" }), false);
  assert.equal(canPerform({ role: "viewer", permissions: {}, resource: "cms.posts", action: "read" }), true);
  assert.equal(canPerform({ role: "unknown", permissions: {}, resource: "cms.posts", action: "read" }), false);
});

test("owner retains full control while suspended members are denied", () => {
  assert.equal(canPerform({ role: "owner", permissions: {}, resource: "security.credentials", action: "manage" }), true);
  assert.equal(canPerform({ role: "owner", status: "suspended", resource: "dashboard.overview", action: "read" }), false);
});

test("expired custom policies deny access", () => {
  assert.equal(canPerform({ role: "admin", permissions: { ...policy, expiresAt: "2020-01-01T00:00:00.000Z" }, siteId: "site-a", resource: "cms.posts", action: "read" }), false);
});

test("permission policy validation rejects malformed scopes, duplicate grants and unknown actions", () => {
  assert.throws(() => validatePermissionPolicy({ ...policy, websites: { mode: "all", ids: ["site-a"] } }), /website scope/i);
  assert.throws(() => validatePermissionPolicy({ ...policy, grants: { "cms.posts": ["read", "read"] } }), /duplicate/i);
  assert.throws(() => validatePermissionPolicy({ ...policy, grants: { "cms.posts": ["root_access"] } }), /unknown/i);
  assert.throws(() => validatePermissionPolicy({ ...policy, version: 2 }), /version/i);
});

test("wildcard grants cannot delegate owner-only security or ownership operations", () => {
  const broad = validatePermissionPolicy({ version: 1, websites: { mode: "all", ids: [] }, grants: { "*": ["*"] } });
  assert.equal(canPerform({ role: "admin", permissions: broad, resource: "cms.posts", action: "delete" }), true);
  assert.equal(canPerform({ role: "admin", permissions: broad, resource: "security.credentials", action: "manage" }), false);
  assert.equal(canPerform({ role: "admin", permissions: broad, resource: "workspace.ownership", action: "transfer" }), false);
  assert.equal(canPerform({ role: "admin", permissions: broad, resource: "identity.bootstrap", action: "manage" }), false);
});

test("custom policy action vocabulary rejects secret-management operations", () => {
  assert.throws(() => validatePermissionPolicy({ ...policy, grants: { "security.credentials": ["rotate_secrets"] } }), /unknown/i);
});

test("wildcard grants cannot authorize actions outside the supported action catalog", () => {
  const broad = {
    version: 1, websites: { mode: "all", ids: [] }, grants: { "*": ["*"] }
  };
  assert.equal(canPerform({ role: "admin", permissions: broad, resource: "cms.posts", action: "read" }), true);
  assert.equal(canPerform({ role: "admin", permissions: broad, resource: "cms.posts", action: "rotate_secrets" }), false);
  assert.equal(canPerform({ role: "owner", resource: "cms.posts", action: "transfer_ownership" }), false);
});

test("malformed stored permission values fail closed instead of falling back to role presets", () => {
  assert.equal(canPerform({ role: "admin", permissions: [], resource: "cms.posts", action: "delete" }), false);
  assert.equal(canPerform({ role: "admin", permissions: "invalid", resource: "cms.posts", action: "delete" }), false);
});
