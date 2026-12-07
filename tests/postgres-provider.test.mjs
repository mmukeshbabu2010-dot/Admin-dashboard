import test from "node:test";
import assert from "node:assert/strict";
import { createPostgresDatabase } from "../server/providers/postgres.mjs";

function createPoolHarness() {
  const applied = new Set();
  const calls = [];
  let ended = false;
  class Pool {
    constructor(options) { this.options = options; }
    async query(text, values = []) {
      calls.push([text, values]);
      if (text.startsWith("SELECT 1")) return { rows: [{ ok: 1 }] };
      return { rows: [] };
    }
    async connect() {
      return {
        async query(text, values = []) {
          calls.push([text, values]);
          if (text.startsWith("SELECT id FROM dashboard_schema_migrations")) {
            return { rows: applied.has(values[0]) ? [{ id: values[0] }] : [] };
          }
          if (text.startsWith("INSERT INTO dashboard_schema_migrations")) applied.add(values[0]);
          return { rows: [] };
        },
        release() { calls.push(["RELEASE", []]); },
      };
    }
    async end() { ended = true; }
  }
  return { Pool, applied, calls, ended: () => ended };
}

const connectionString = "postgres://dashboard:secret@localhost:5432/dashboard";

test("PostgreSQL adapter uses local development without TLS by default", async () => {
  const harness = createPoolHarness();
  const db = createPostgresDatabase({ Pool: harness.Pool, connectionString });
  assert.equal(db.provider, "postgres");
  assert.equal(db.sslMode, "disable");
  assert.equal(await db.healthCheck(), true);
  await db.close();
  assert.equal(harness.ended(), true);
});

test("remote production PostgreSQL requires verified TLS", () => {
  const harness = createPoolHarness();
  const remote = "postgres://dashboard:secret@db.example.com:5432/dashboard";
  assert.throws(() => createPostgresDatabase({ Pool: harness.Pool, connectionString: remote, production: true, sslMode: "disable" }), /require TLS certificate verification/);
  const db = createPostgresDatabase({ Pool: harness.Pool, connectionString: remote, production: true, sslMode: "verify-full" });
  assert.equal(db.sslMode, "verify-full");
  assert.throws(() => createPostgresDatabase({ Pool: harness.Pool, connectionString: remote + "?sslmode=require", production: true, sslMode: "verify-full" }), /sslmode conflicts/);
});

test("migration runner applies each migration once and records it transactionally", async () => {
  const harness = createPoolHarness();
  const db = createPostgresDatabase({ Pool: harness.Pool, connectionString });
  const migrations = [{ id: "202612070001_control_plane", sql: "CREATE TABLE example (id integer)" }];
  assert.deepEqual(await db.migrate(migrations), { applied: ["202612070001_control_plane"], count: 1 });
  assert.deepEqual(await db.migrate(migrations), { applied: [], count: 0 });
  assert.equal(harness.applied.size, 1);
  assert.ok(harness.calls.some(([sql]) => sql === "COMMIT"));
});

test("migration runner rejects duplicate or malformed migration identifiers", async () => {
  const harness = createPoolHarness();
  const db = createPostgresDatabase({ Pool: harness.Pool, connectionString });
  await assert.rejects(db.migrate([{ id: "bad", sql: "SELECT 1" }]), /unique date-prefixed id/);
  await assert.rejects(db.migrate([
    { id: "202612070001_one", sql: "SELECT 1" },
    { id: "202612070001_one", sql: "SELECT 2" },
  ]), /unique date-prefixed id/);
});

test("transaction commits successful work and rolls back failures", async () => {
  const harness = createPoolHarness();
  const db = createPostgresDatabase({ Pool: harness.Pool, connectionString });
  assert.equal(await db.transaction(async (query) => { await query("SELECT 1"); return "ok"; }), "ok");
  await assert.rejects(db.transaction(async () => { throw new Error("failed"); }), /failed/);
  const sql = harness.calls.map(([statement]) => statement);
  assert.equal(sql.filter((statement) => statement === "BEGIN").length, 2);
  assert.equal(sql.filter((statement) => statement === "COMMIT").length, 1);
  assert.equal(sql.filter((statement) => statement === "ROLLBACK").length, 1);
});

test("PostgreSQL adapter rejects unsafe connection strings and use after close", async () => {
  const harness = createPoolHarness();
  assert.throws(() => createPostgresDatabase({ Pool: harness.Pool, connectionString: "https://db.example.com" }), /must use postgres/);
  const db = createPostgresDatabase({ Pool: harness.Pool, connectionString });
  await db.close();
  await assert.rejects(db.healthCheck(), /database_closed/);
});
