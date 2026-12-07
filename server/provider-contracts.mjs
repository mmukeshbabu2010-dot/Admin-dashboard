const IDENTITY_METHODS = Object.freeze(["authenticate", "createSession", "readSession", "revokeSession"]);
const CONTROL_PLANE_METHODS = Object.freeze(["listWorkspaces", "listSites", "getSiteMembership", "recordAuditEvent"]);

function assertMethods(label, provider, methods) {
  if (!provider || typeof provider !== "object") throw new TypeError(`${label} provider must be an object`);
  const missing = methods.filter((method) => typeof provider[method] !== "function");
  if (missing.length) throw new TypeError(`${label} provider is missing methods: ${missing.join(", ")}`);
  return provider;
}

export function assertIdentityProvider(provider) { return assertMethods("Identity", provider, IDENTITY_METHODS); }
export function assertControlPlaneProvider(provider) { return assertMethods("Control-plane", provider, CONTROL_PLANE_METHODS); }

export function createDashboardProviderSet({ identity, controlPlane } = {}) {
  return Object.freeze({ identity: assertIdentityProvider(identity), controlPlane: assertControlPlaneProvider(controlPlane) });
}

export const providerContractMethods = Object.freeze({ identity: IDENTITY_METHODS, controlPlane: CONTROL_PLANE_METHODS });
