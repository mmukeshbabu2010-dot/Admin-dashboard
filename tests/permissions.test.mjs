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
  assert.equal(canPerform({ role: "owner", permissions: {}, resource: "security.credentials", action: "rotate_secrets" }), true);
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

test("wildcard resource grants are supported for reusable permission presets", () => {
  const wildcard = validatePermissionPolicy({ version: 1, websites: { mode: "all", ids: [] }, grants: { "cms.posts": ["read", "update"] } });
  assert.equal(canPerform({ role: "viewer", permissions: wildcard, resource: "cms.posts", action: "update" }), true);
  assert.equal(canPerform({ role: "viewer", permissions: wildcard, resource: "cms.posts", action: "delete" }), false);
});
