import test from "node:test";
import assert from "node:assert/strict";
import { assertIdentityProvider, assertControlPlaneProvider, createDashboardProviderSet, providerContractMethods } from "../server/provider-contracts.mjs";

const provider = (methods) => Object.fromEntries(methods.map((name) => [name, async () => ({ ok: true })]));

test("identity provider must implement the full session contract", () => {
  const identity = provider(providerContractMethods.identity);
  assert.equal(assertIdentityProvider(identity), identity);
  assert.throws(() => assertIdentityProvider({ authenticate() {} }), /createSession, readSession, revokeSession/);
});

test("control-plane provider must implement workspace and site isolation methods", () => {
  assert.doesNotThrow(() => assertControlPlaneProvider(provider(providerContractMethods.controlPlane)));
  assert.throws(() => assertControlPlaneProvider({ listWorkspaces() {} }), /listSites, getSiteMembership, recordAuditEvent/);
});

test("provider set validates both independent adapters", () => {
  const identity = provider(providerContractMethods.identity); const controlPlane = provider(providerContractMethods.controlPlane);
  const set = createDashboardProviderSet({ identity, controlPlane });
  assert.equal(set.identity, identity); assert.equal(set.controlPlane, controlPlane); assert.equal(Object.isFrozen(set), true);
});
