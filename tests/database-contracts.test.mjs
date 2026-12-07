import test from "node:test";
import assert from "node:assert/strict";
import { assertDashboardDatabase, dashboardDatabaseMethods } from "../server/database-contracts.mjs";

const provider = Object.fromEntries(dashboardDatabaseMethods.map((name) => [name, async () => ({ ok: true })]));

test("dashboard database contract requires health, migration, query, transaction and close", () => {
  assert.equal(assertDashboardDatabase(provider), provider);
  assert.throws(() => assertDashboardDatabase({ query() {} }), /healthCheck, migrate, transaction, close/);
});
