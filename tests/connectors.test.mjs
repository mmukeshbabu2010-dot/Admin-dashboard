import test from "node:test";
import assert from "node:assert/strict";
import { createBackendConnector } from "../connectors/core.mjs";
import { createSupabaseConnector } from "../connectors/providers/supabase.mjs";
import { createFirebaseConnector } from "../connectors/providers/firebase-admin.mjs";
import { createCloudflareD1Connector } from "../connectors/providers/cloudflare-d1.mjs";
import { createCustomRestConnector } from "../connectors/providers/custom-rest.mjs";

const actor = { id: "user_1" };
const site = { id: "site_1" };

test("provider-neutral connector exposes only configured capabilities", () => {
  const connector = createBackendConnector({ provider: "test-provider", operations: { "pages.list": async () => [] }, authorize: async () => true });
  assert.deepEqual(connector.capabilities, ["pages.list"]);
  assert.equal(connector.supports("orders.refund"), false);
});

test("connector requires actor/site scope and denies unauthorized operations", async () => {
  const connector = createBackendConnector({ provider: "test-provider", operations: { "pages.delete": async () => true }, authorize: async () => false });
  await assert.rejects(connector.execute({ actor, site, operation: "pages.delete" }), { status: 403 });
  await assert.rejects(connector.execute({ actor, site: null, operation: "pages.delete" }), { status: 401 });
  await assert.rejects(connector.execute({ actor, site, operation: "orders.refund" }), { status: 404 });
});

test("connector audits actor, site and operation without recording payloads", async () => {
  const events = [];
  const connector = createBackendConnector({ provider: "test-provider", operations: { "pages.list": async ({ input }) => input.limit }, authorize: async () => true, audit: async (event) => events.push(event) });
  assert.equal(await connector.execute({ actor, site, operation: "pages.list", input: { limit: 12 } }), 12);
  assert.equal(events[0].actorId, actor.id);
  assert.equal(events[0].siteId, site.id);
  assert.equal(events[0].operation, "pages.list");
  assert.equal("input" in events[0], false);
});

test("connector reports audit failure without hiding a committed provider result", async () => {
  const connector = createBackendConnector({ provider: "test-provider", operations: { "pages.create": async () => ({ id: "p1" }) }, authorize: async () => true, audit: async () => { throw new Error("audit unavailable"); } });
  await assert.rejects(connector.execute({ actor, site, operation: "pages.create" }), (error) => {
    assert.equal(error.code, "AUDIT_FAILED_AFTER_OPERATION");
    assert.equal(error.operationCommitted, true);
    assert.deepEqual(error.result, { id: "p1" });
    return true;
  });
});

test("connector preserves both provider and audit failures", async () => {
  const connector = createBackendConnector({ provider: "test-provider", operations: { "pages.update": async () => { throw "provider_failed"; } }, authorize: async () => true, audit: async () => { throw new Error("audit unavailable"); } });
  await assert.rejects(connector.execute({ actor, site, operation: "pages.update" }), (error) => {
    assert.equal(error.message, "operation_and_audit_failed");
    assert.equal(error.cause, "provider_failed");
    assert.equal(error.auditError.message, "audit unavailable");
    return true;
  });
});

test("Supabase connector uses only configured table and writable fields", async () => {
  const calls = [];
  const query = {
    select(fields) { calls.push(["select", fields]); return this; },
    eq(field, value) { calls.push(["eq", field, value]); return this; },
    limit(n) { calls.push(["limit", n]); return Promise.resolve({ data: [{ id: "p1", title: "A" }], error: null }); },
    insert(data) { calls.push(["insert", data]); return this; },
    single() { return Promise.resolve({ data: { id: "p2", title: "B" }, error: null }); },
  };
  const client = { from(table) { calls.push(["from", table]); return Object.create(query); } };
  const connector = createSupabaseConnector({ client, resources: { pages: { table: "pages", fields: ["id", "title", "site_id"], writableFields: ["title"], operations: ["list", "create"] } }, authorize: async () => true });
  assert.deepEqual(await connector.execute({ actor, site, operation: "pages.list", input: { limit: 10 } }), [{ id: "p1", title: "A" }]);
  await assert.rejects(connector.execute({ actor, site, operation: "pages.create", input: { title: "B", admin: true } }), /field_not_allowed/);
  assert.equal(calls.some(([kind, value]) => kind === "from" && value === "pages"), true);
  assert.equal(calls.some(([kind, value]) => kind === "from" && value === "admin"), false);
  assert.equal(calls.some(([kind, field, value]) => kind === "eq" && field === "site_id" && value === site.id), true);
});

test("Firebase connector uses a configured Firestore collection", async () => {
  const calls = [];
  const collection = { where: (field, op, value) => { calls.push([field, op, value]); return { limit: (n) => ({ get: async () => ({ docs: [{ id: "p1", data: () => ({ title: "A", site_id: site.id, hidden: "x" }) }] }) }) }; } };
  const firestore = { collection(name) { calls.push(name); return collection; } };
  const connector = createFirebaseConnector({ firestore, resources: { pages: { collection: "pages", fields: ["title", "site_id"], operations: ["list"] } }, authorize: async () => true });
  assert.deepEqual(await connector.execute({ actor, site, operation: "pages.list", input: { limit: 5 } }), [{ id: "p1", title: "A" }]);
  assert.deepEqual(calls, ["pages", ["site_id", "==", site.id]]);
  const idCollection = {
    where: () => ({ limit: () => ({ get: async () => ({ docs: [{ id: "canonical-doc", data: () => ({ id: "spoofed-id", title: "A", site_id: site.id }) }] }) }) }),
    add: async (payload) => { assert.equal(payload.site_id, site.id); return { id: "created-doc" }; },
  };
  const idConnector = createFirebaseConnector({ firestore: { collection: () => idCollection }, resources: { pages: { collection: "pages", fields: ["id", "title", "site_id"], writableFields: ["title"], operations: ["list", "create"] } }, authorize: async () => true });
  assert.deepEqual(await idConnector.execute({ actor, site, operation: "pages.list" }), [{ id: "canonical-doc", title: "A" }]);
  assert.deepEqual(await idConnector.execute({ actor, site, operation: "pages.create", input: { title: "B" } }), { title: "B", id: "created-doc" });
  assert.throws(() => createFirebaseConnector({ firestore: { collection: () => idCollection }, resources: { pages: { collection: "pages", fields: ["title", "site_id"], writableFields: ["id"] } }, authorize: async () => true }), /id_is_reserved/);
});

test("Cloudflare D1 binds user values and restricts identifiers to configuration", async () => {
  const calls = [];
  const database = { prepare(sql) { calls.push(sql); return { bind(...values) { calls.push(values); return { all: async () => ({ results: [{ id: "p1", site_id: site.id }] }), run: async () => ({ success: true, meta: {} }) }; } }; } };
  const connector = createCloudflareD1Connector({ database, resources: { pages: { table: "pages", fields: ["id", "title", "site_id"], operations: ["list"] } }, authorize: async () => true });
  assert.deepEqual(await connector.execute({ actor, site, operation: "pages.list", input: { limit: 9 } }), [{ id: "p1", site_id: site.id }]);
  assert.equal(calls[0], 'SELECT "id", "title", "site_id" FROM "pages" WHERE "site_id" = ? LIMIT ?');
  assert.deepEqual(calls[1], [site.id, 9]);
  assert.throws(() => createCloudflareD1Connector({ database, resources: { pages: { table: "pages; DROP TABLE users", fields: ["id"] } }, authorize: async () => true }), /invalid_identifier/);
  const reserved = createCloudflareD1Connector({ database, resources: { pages: { table: "order", fields: ["id", "order", "site_id"], operations: ["list"] } }, authorize: async () => true });
  await reserved.execute({ actor, site, operation: "pages.list", input: {} });
  assert.equal(calls[2], 'SELECT "id", "order", "site_id" FROM "order" WHERE "site_id" = ? LIMIT ?');
});

test("custom REST connector uses a fixed configured HTTPS origin and route", async () => {
  const seen = [];
  const connector = createCustomRestConnector({ baseUrl: "https://api.example.test/v1", allowedHosts: ["api.example.test"], token: "server-secret", routes: { "pages.list": { method: "GET", path: "/pages", queryParams: { id: "id", page: "page" } } }, authorize: async () => true, fetchImpl: async (url, init) => { seen.push([String(url), init]); return new Response(JSON.stringify([{ id: "p1", site_id: site.id }]), { status: 200 }); } });
  assert.deepEqual(await connector.execute({ actor, site, operation: "pages.list", input: {} }), [{ id: "p1", site_id: site.id }]);
  assert.equal(seen[0][0], "https://api.example.test/v1/pages?site_id=site_1");
  await connector.execute({ actor, site, operation: "pages.list", input: { id: "p1", page: 2 } });
  assert.equal(seen[1][0], "https://api.example.test/v1/pages?site_id=site_1&id=p1&page=2");
  await assert.rejects(connector.execute({ actor, site, operation: "pages.list", input: { unexpected: "x" } }), /query_parameter_not_allowed/);
  assert.equal(seen[0][1].headers.authorization, "Bearer server-secret");
  assert.throws(() => createCustomRestConnector({ baseUrl: "https://api.example.test/v1", allowedHosts: ["api.example.test"], token: "x", routes: { "pages.list": { method: "GET", path: "/%2e%2e/admin" } }, authorize: async () => true }), /invalid_fixed_route/);
});


test("connector checks authorization before inspecting request payload", async () => {
  let validationRan = false;
  const connector = createBackendConnector({
    provider: "test-provider",
    operations: { "pages.update": { validate() { validationRan = true; }, handler: async () => true } },
    authorize: async () => false,
  });
  await assert.rejects(connector.execute({ actor, site, operation: "pages.update", input: { title: "x" } }), { status: 403 });
  assert.equal(validationRan, false);
});

test("connector rejects nested prototype keys in untrusted input", async () => {
  const connector = createBackendConnector({ provider: "test-provider", operations: { "pages.update": async () => true }, authorize: async () => true });
  const input = JSON.parse('{"metadata":{"__proto__":{"admin":true}}}');
  await assert.rejects(connector.execute({ actor, site, operation: "pages.update", input }), /invalid_input_key/);
});


test("custom REST driver refuses hosts not in the server allowlist", () => {
  assert.throws(() => createCustomRestConnector({ baseUrl: "https://untrusted.example", allowedHosts: ["api.example.test"], token: "x", routes: {}, authorize: async () => true }), /allowlisted/);
});

test("custom REST write routes enforce configured writable fields", async () => {
  assert.throws(() => createCustomRestConnector({ baseUrl: "https://api.example.test/v1", allowedHosts: ["api.example.test"], token: "x", routes: { "pages.create": { method: "POST", path: "/pages" } }, authorize: async () => true }), /write_route_requires_body_fields/);
  const seen = [];
  const connector = createCustomRestConnector({ baseUrl: "https://api.example.test/v1", allowedHosts: ["api.example.test"], token: "x", routes: { "pages.create": { method: "POST", path: "/pages", bodyFields: ["title", "slug"], siteField: "site_id" } }, authorize: async () => true, fetchImpl: async (_url, init) => { seen.push(JSON.parse(init.body)); return new Response(JSON.stringify({ ok: true }), { status: 200 }); } });
  await connector.execute({ actor, site, operation: "pages.create", input: { title: "Welcome", slug: "welcome" } });
  assert.deepEqual(seen[0], { title: "Welcome", slug: "welcome", site_id: site.id });
  await assert.rejects(connector.execute({ actor, site, operation: "pages.create", input: { title: "Welcome", isAdmin: true } }), /field_not_allowed/);
  await assert.rejects(connector.execute({ actor, site, operation: "pages.create", input: { title: "Welcome", site_id: "other-site" } }), /field_not_allowed/);
});

test("Supabase resource requires a selected scope column and rejects scope spoofing", async () => {
  const client = { from: () => ({ select() { return this; }, eq() { return this; }, limit: async () => ({ data: [], error: null }) }) };
  const connector = createSupabaseConnector({ client, resources: { pages: { table: "pages", fields: ["id", "site_id"], writableFields: ["title"], operations: ["list"] } }, authorize: async () => true });
  assert.throws(() => createSupabaseConnector({ client, resources: { pages: { table: "pages", fields: ["id"], operations: ["list"] } }, authorize: async () => true }), /site_scope_field_must_be_selected/);
  await assert.rejects(connector.execute({ actor, site, operation: "pages.list", input: { site_id: "other-site" } }), /site_scope_is_server_managed/);
});

test("Supabase list is isolated between two site contexts and create derives scope from trusted context", async () => {
  const scopedQueries = []; const inserted = [];
  const client = { from: () => ({
    select() { return this; },
    eq(field, value) { scopedQueries.push([field, value]); this.scope = value; return this; },
    limit: async () => ({ data: [{ id: `page-${scopedQueries.at(-1)[1]}`, site_id: scopedQueries.at(-1)[1] }], error: null }),
    insert(payload) { inserted.push(payload); return this; },
    single: async () => ({ data: inserted.at(-1), error: null }),
  }) };
  const connector = createSupabaseConnector({ client, resources: { pages: { table: "pages", fields: ["id", "site_id", "title"], writableFields: ["title"], operations: ["list", "create"] } }, authorize: async () => true });
  const siteA = { id: "site-a" }; const siteB = { id: "site-b" };
  const a = await connector.execute({ actor, site: siteA, operation: "pages.list" });
  const b = await connector.execute({ actor, site: siteB, operation: "pages.list" });
  assert.deepEqual(a, [{ id: "page-site-a", site_id: "site-a" }]);
  assert.deepEqual(b, [{ id: "page-site-b", site_id: "site-b" }]);
  await connector.execute({ actor, site: siteA, operation: "pages.create", input: { title: "A page" } });
  assert.deepEqual(inserted[0], { title: "A page", site_id: "site-a" });
  assert.deepEqual(scopedQueries, [["site_id", "site-a"], ["site_id", "site-b"]]);
});


test("D1 reserves SQLite scope-column aliases case-insensitively and rejects empty creates", async () => {
  const calls = [];
  const database = { prepare(sql) { calls.push(sql); return { bind() { return { run: async () => ({ success: true }) }; } }; } };
  assert.throws(() => createCloudflareD1Connector({ database, resources: { pages: { table: "pages", fields: ["id", "site_id"], writableFields: ["SITE_ID"], operations: ["create"] } }, authorize: async () => true }), /site_scope_field_is_reserved/);
  const connector = createCloudflareD1Connector({ database, resources: { pages: { table: "pages", fields: ["id", "site_id", "title"], writableFields: ["title"], operations: ["create"] } }, authorize: async () => true });
  await assert.rejects(connector.execute({ actor, site, operation: "pages.create", input: {} }), /empty_write/);
  assert.deepEqual(calls, []);
});

test("Supabase and Firestore reject empty creates before injecting trusted site scope", async () => {
  const supabase = createSupabaseConnector({ client: { from: () => ({ insert() { throw new Error("must_not_write"); } }) }, resources: { pages: { table: "pages", fields: ["id", "title", "site_id"], writableFields: ["title"], operations: ["create"] } }, authorize: async () => true });
  await assert.rejects(supabase.execute({ actor, site, operation: "pages.create", input: {} }), /empty_write/);

  let added = false;
  const collection = { add: async () => { added = true; return { id: "new" }; } };
  const firestore = createFirebaseConnector({ firestore: { collection: () => collection }, resources: { pages: { collection: "pages", fields: ["id", "title", "site_id"], writableFields: ["title"], operations: ["create"] } }, authorize: async () => true });
  await assert.rejects(firestore.execute({ actor, site, operation: "pages.create", input: {} }), /empty_write/);
  assert.equal(added, false);
});

test("Firestore scoped update/delete use transactions and never mutate missing or other-site documents", async () => {
  const cases = [
    { label: "owned", exists: true, data: { site_id: site.id }, updateResult: { title: "Changed", id: "doc-1" }, deleteResult: true, writes: 2 },
    { label: "other-site", exists: true, data: { site_id: "site_other" }, updateResult: null, deleteResult: false, writes: 0 },
    { label: "missing", exists: false, data: undefined, updateResult: null, deleteResult: false, writes: 0 },
  ];
  for (const item of cases) {
    const writes = [];
    const ref = { id: "doc-1" };
    const collection = { doc: () => ref };
    const firestore = {
      collection: () => collection,
      runTransaction: async (callback) => callback({
        get: async () => ({ exists: item.exists, data: () => item.data }),
        set: (...args) => writes.push(["set", ...args]),
        delete: (...args) => writes.push(["delete", ...args]),
      }),
    };
    const connector = createFirebaseConnector({ firestore, resources: { pages: { collection: "pages", fields: ["id", "title", "site_id"], writableFields: ["title"], operations: ["update", "delete"] } }, authorize: async () => true });
    assert.deepEqual(await connector.execute({ actor, site, operation: "pages.update", input: { id: "doc-1", title: "Changed" } }), item.updateResult, `${item.label} update`);
    assert.deepEqual(await connector.execute({ actor, site, operation: "pages.delete", input: { id: "doc-1" } }), { deleted: item.deleteResult }, `${item.label} delete`);
    assert.equal(writes.length, item.writes, `${item.label} write count`);
  }
});

test("Firestore refuses scoped update/delete connector construction without transaction support", () => {
  const firestore = { collection: () => ({ doc: () => ({}) }) };
  for (const operation of ["update", "delete"]) {
    assert.throws(() => createFirebaseConnector({ firestore, resources: { pages: { collection: "pages", fields: ["id", "site_id"], writableFields: ["title"], operations: [operation] } }, authorize: async () => true }), /firestore_transactions_required/);
  }
});

test("custom REST GET and DELETE always carry trusted per-site scope", async () => {
  const seen = [];
  const connector = createCustomRestConnector({
    baseUrl: "https://api.example.test/v1", allowedHosts: ["api.example.test"], token: "server-token",
    routes: {
      "pages.list": { method: "GET", path: "/pages", queryParams: { page: "page" } },
      "pages.delete": { method: "DELETE", path: "/pages", queryParams: { id: "id" } },
    }, authorize: async () => true,
    fetchImpl: async (url, init) => { seen.push([new URL(url), init]); return new Response(null, { status: 204 }); },
  });
  await connector.execute({ actor, site: { id: "site-a" }, operation: "pages.list", input: { page: 2 } });
  await connector.execute({ actor, site: { id: "site-b" }, operation: "pages.list", input: { page: 3 } });
  await connector.execute({ actor, site: { id: "site-a" }, operation: "pages.delete", input: { id: "p1" } });
  assert.equal(seen[0][0].searchParams.get("site_id"), "site-a");
  assert.equal(seen[1][0].searchParams.get("site_id"), "site-b");
  assert.equal(seen[2][0].searchParams.get("site_id"), "site-a");
  assert.equal(seen[2][0].searchParams.get("id"), "p1");
  await assert.rejects(connector.execute({ actor, site, operation: "pages.list", input: { site_id: "site-other" } }), /query_parameter_not_allowed/);
  assert.throws(() => createCustomRestConnector({
    baseUrl: "https://api.example.test/v1", allowedHosts: ["api.example.test"], token: "x",
    routes: { "pages.list": { method: "GET", path: "/pages", queryParams: { tenant: "site_id" } } }, authorize: async () => true,
  }), /site_scope_query_parameter_is_server_managed/);
  assert.throws(() => createCustomRestConnector({
    baseUrl: "https://api.example.test/v1", allowedHosts: ["api.example.test"], token: "x",
    routes: { "pages.list": { method: "GET", path: "/pages", queryParams: { site_id: "tenant" } } }, authorize: async () => true,
  }), /site_scope_query_parameter_is_server_managed/);
  const customScopeName = createCustomRestConnector({
    baseUrl: "https://api.example.test/v1", allowedHosts: ["api.example.test"], token: "x",
    routes: { "pages.list": { method: "GET", path: "/pages", siteQueryParam: "tenant-id" } }, authorize: async () => true,
    fetchImpl: async (url) => { assert.equal(new URL(url).searchParams.get("tenant-id"), site.id); return new Response("[]", { status: 200 }); },
  });
  await customScopeName.execute({ actor, site, operation: "pages.list" });
});

test("custom REST write routes inject a mandatory trusted scope and reject empty payloads", async () => {
  const seen = [];
  const connector = createCustomRestConnector({
    baseUrl: "https://api.example.test/v1", allowedHosts: ["api.example.test"], token: "x",
    routes: { "pages.create": { method: "POST", path: "/pages", bodyFields: ["title"] } }, authorize: async () => true,
    fetchImpl: async (_url, init) => { seen.push(JSON.parse(init.body)); return new Response("{}", { status: 200 }); },
  });
  await connector.execute({ actor, site: { id: "site-b" }, operation: "pages.create", input: { title: "Page" } });
  assert.deepEqual(seen[0], { title: "Page", site_id: "site-b" });
  await assert.rejects(connector.execute({ actor, site, operation: "pages.create", input: {} }), /empty_write/);
});


test("Supabase delete reports whether a site-scoped row was actually deleted", async () => {
  const outcomes = [[], [{ id: "p1" }]];
  const scopes = [];
  const client = {
    from: () => ({
      delete() { return this; },
      eq(field, value) { scopes.push([field, value]); return this; },
      select(field) { assert.equal(field, "id"); return Promise.resolve({ data: outcomes.shift(), error: null }); },
    }),
  };
  const connector = createSupabaseConnector({ client, resources: { pages: { table: "pages", fields: ["id", "site_id"], operations: ["delete"] } }, authorize: async () => true });
  assert.deepEqual(await connector.execute({ actor, site, operation: "pages.delete", input: { id: "missing" } }), { deleted: false });
  assert.deepEqual(await connector.execute({ actor, site, operation: "pages.delete", input: { id: "p1" } }), { deleted: true });
  assert.deepEqual(scopes, [["site_id", site.id], ["id", "missing"], ["site_id", site.id], ["id", "p1"]]);
});

test("custom REST separates the default read scope query key from a custom write scope field", async () => {
  const seen = [];
  const connector = createCustomRestConnector({
    baseUrl: "https://api.example.test/v1", allowedHosts: ["api.example.test"], token: "x",
    routes: {
      "pages.list": { method: "GET", path: "/pages", siteField: "tenant_id" },
      "pages.create": { method: "POST", path: "/pages", bodyFields: ["title"], siteField: "tenant_id" },
    }, authorize: async () => true,
    fetchImpl: async (url, init) => {
      seen.push([new URL(url), init.body ? JSON.parse(init.body) : undefined]);
      return new Response(init.body ? "{}" : "[]", { status: 200 });
    },
  });
  await connector.execute({ actor, site, operation: "pages.list" });
  await connector.execute({ actor, site, operation: "pages.create", input: { title: "Hello" } });
  assert.equal(seen[0][0].searchParams.get("site_id"), site.id);
  assert.equal(seen[0][0].searchParams.has("tenant_id"), false);
  assert.deepEqual(seen[1][1], { title: "Hello", tenant_id: site.id });
});
