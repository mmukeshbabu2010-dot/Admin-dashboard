const ACTIONS = new Set([
  "read", "create", "update", "delete", "publish", "unpublish", "approve",
  "export", "import", "manage", "manage_permissions", "invite", "revoke",
  "configure", "connect", "disconnect"
]);
const RESOURCE = /^(?:\*|[a-z][a-z0-9_-]*(?:\.[a-z][a-z0-9_-]*){0,3})$/;
const MAX_POLICY_BYTES = 32 * 1024;
const OWNER_ONLY_RESOURCES = ["workspace.ownership", "security.credentials", "identity.bootstrap"];

function fail(message) { throw Object.assign(new TypeError(message), { code: "invalid_permission_policy" }); }
function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

export function validatePermissionPolicy(input) {
  if (!isRecord(input) || Buffer.byteLength(JSON.stringify(input), "utf8") > MAX_POLICY_BYTES) fail("Permission policy must be a small JSON object");
  if (input.version !== 1) fail("Unsupported permission policy version");
  const sites = input.websites;
  if (!isRecord(sites) || !["all", "selected"].includes(sites.mode) || !Array.isArray(sites.ids)) fail("Invalid website scope");
  if (sites.ids.length > 1000 || sites.ids.some((id) => typeof id !== "string" || !id.trim() || id.length > 128)) fail("Invalid website IDs");
  if (new Set(sites.ids).size !== sites.ids.length) fail("Duplicate website IDs");
  if (sites.mode === "all" && sites.ids.length) fail("All-website scope cannot include selected IDs");
  const grants = input.grants;
  if (!isRecord(grants) || Object.keys(grants).length > 300) fail("Invalid permission grants");
  const cleanGrants = Object.create(null);
  for (const [resource, actions] of Object.entries(grants)) {
    if (!RESOURCE.test(resource) || !Array.isArray(actions) || actions.length > ACTIONS.size) fail("Invalid resource grant");
    if (actions.some((action) => typeof action !== "string" || !ACTIONS.has(action) && action !== "*")) fail("Unknown permission action");
    if (new Set(actions).size !== actions.length) fail("Duplicate permission action");
    cleanGrants[resource] = Object.freeze([...actions]);
  }
  const result = {
    version: 1,
    websites: Object.freeze({ mode: sites.mode, ids: Object.freeze([...sites.ids]) }),
    grants: Object.freeze(cleanGrants)
  };
  if (input.expiresAt !== undefined) {
    if (typeof input.expiresAt !== "string" || !Number.isFinite(Date.parse(input.expiresAt))) fail("Invalid permission expiry");
    result.expiresAt = new Date(input.expiresAt).toISOString();
  }
  return Object.freeze(result);
}

const LEGACY_ROLE_ACTIONS = Object.freeze({
  owner: new Set(["*"]),
  admin: new Set(["read", "create", "update", "delete", "publish", "unpublish", "approve", "export", "import", "manage", "manage_permissions", "invite", "revoke", "configure", "connect", "disconnect"]),
  editor: new Set(["read", "create", "update"]),
  viewer: new Set(["read"])
});

export function canPerform({ role, permissions, status = "active", siteId = null, resource, action, now = Date.now() } = {}) {
  if (status !== "active" || typeof resource !== "string" || !RESOURCE.test(resource) || !ACTIONS.has(action)) return false;
  if (role === "owner") return true;
  if (OWNER_ONLY_RESOURCES.some((protectedResource) => resource === protectedResource || resource.startsWith(protectedResource + "."))) return false;
  if (permissions !== undefined && permissions !== null) {
    if (!isRecord(permissions)) return false;
    if (!Object.keys(permissions).length) {
      const allowed = LEGACY_ROLE_ACTIONS[role];
      return Boolean(allowed && (allowed.has("*") || allowed.has(action)));
    }
    let policy;
    try { policy = validatePermissionPolicy(permissions); } catch { return false; }
    if (policy.expiresAt && Date.parse(policy.expiresAt) <= now) return false;
    if (siteId && policy.websites.mode === "selected" && !policy.websites.ids.includes(siteId)) return false;
    const actions = policy.grants[resource] || policy.grants["*"] || [];
    return actions.includes("*") || actions.includes(action);
  }
  const allowed = LEGACY_ROLE_ACTIONS[role];
  if (!allowed) return false;
  return allowed.has("*") || allowed.has(action);
}
