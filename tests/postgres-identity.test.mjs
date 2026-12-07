import test from "node:test";
import assert from "node:assert/strict";
import { createPostgresIdentityProvider } from "../server/providers/postgres-identity.mjs";

const TOKEN = "test-bootstrap-token-with-at-least-32-bytes";
function harness() {
  const users = [];
  const sessions = new Map();
  const calls = [];
  const database = {
    async query(sql, values = []) {
      calls.push({ sql, values });
      if (sql.includes("from dashboard_users where lower(email)")) {
        const user = users.find((entry) => entry.email === values[0]);
        return { rows: user ? [{ id: user.id, email: user.email, password_hash: user.passwordHash }] : [] };
      }
      if (sql.includes("from dashboard_sessions")) {
        const session = sessions.get(values[0]);
        const user = session && users.find((entry) => entry.id === session.userId);
        return { rows: session && !session.revoked && session.expiresAt > Date.now() / 1000 && user ? [{ userId: user.id, email: user.email, expiresAt: new Date(session.expiresAt * 1000).toISOString() }] : [] };
      }
      if (sql.startsWith("insert into dashboard_sessions")) {
        sessions.set(values[0], { userId: values[1], expiresAt: values[2] });
        return { rows: [] };
      }
      if (sql.startsWith("update dashboard_sessions")) {
        const session = sessions.get(values[0]);
        if (session) session.revoked = true;
        return { rows: [] };
      }
      return { rows: [] };
    },
    async transaction(work) {
      return work(async (sql, values = []) => {
        calls.push({ sql, values, transaction: true });
        if (sql.startsWith("select id from dashboard_users")) return { rows: users.length ? [{ id: users[0].id }] : [] };
        if (sql.startsWith("insert into dashboard_users")) {
          if (users.some((entry) => entry.email === values[1])) throw Object.assign(new Error("duplicate"), { code: "23505" });
          const user = { id: values[0], email: values[1], passwordHash: values[2] };
          users.push(user);
          return { rows: [{ id: user.id, email: user.email }] };
        }
        return { rows: [] };
      });
    }
  };
  return { database, users, sessions, calls };
}

test("one-time bootstrap creates the first owner with a password hash, never plaintext", async () => {
  const h = harness();
  const identity = createPostgresIdentityProvider({ database: h.database, bootstrapToken: TOKEN });
  const user = await identity.bootstrap({ token: TOKEN, email: " OWNER@example.com ", password: "a-long-safe-password" });
  assert.equal(user.email, "owner@example.com");
  assert.equal(h.users.length, 1);
  assert.notEqual(h.users[0].passwordHash, "a-long-safe-password");
  assert.match(h.users[0].passwordHash, /^scrypt\$32768\$8\$1\$/);
  assert.ok(h.calls.some((call) => call.sql.includes("pg_advisory_xact_lock")));
});

test("bootstrap token is required and bootstrap can only happen once", async () => {
  const h = harness();
  const identity = createPostgresIdentityProvider({ database: h.database, bootstrapToken: TOKEN });
  await assert.rejects(identity.bootstrap({ token: "wrong-token", email: "owner@example.com", password: "a-long-safe-password" }), (error) => error.status === 403);
  await identity.bootstrap({ token: TOKEN, email: "owner@example.com", password: "a-long-safe-password" });
  await assert.rejects(identity.bootstrap({ token: TOKEN, email: "second@example.com", password: "another-safe-password" }), (error) => error.status === 409);
  assert.equal(h.users.length, 1);
});

test("password validation and email normalization happen before database writes", async () => {
  const h = harness();
  const identity = createPostgresIdentityProvider({ database: h.database, bootstrapToken: TOKEN });
  await assert.rejects(identity.bootstrap({ token: TOKEN, email: "bad-email", password: "a-long-safe-password" }), /invalid_email/);
  await assert.rejects(identity.bootstrap({ token: TOKEN, email: "owner@example.com", password: "short" }), /12_to_128/);
  assert.equal(h.users.length, 0);
});

test("authentication checks the stored scrypt hash and does not reveal whether an email exists", async () => {
  const h = harness();
  const identity = createPostgresIdentityProvider({ database: h.database, bootstrapToken: TOKEN });
  await identity.bootstrap({ token: TOKEN, email: "owner@example.com", password: "a-long-safe-password" });
  assert.equal((await identity.authenticate({ email: "OWNER@example.com", password: "a-long-safe-password" })).email, "owner@example.com");
  assert.equal(await identity.authenticate({ email: "owner@example.com", password: "wrong-password" }), null);
  assert.equal(await identity.authenticate({ email: "missing@example.com", password: "wrong-password" }), null);
});

test("sessions persist, can be read and are revoked", async () => {
  const h = harness();
  const identity = createPostgresIdentityProvider({ database: h.database, bootstrapToken: TOKEN });
  const user = await identity.bootstrap({ token: TOKEN, email: "owner@example.com", password: "a-long-safe-password" });
  const id = "11111111-1111-4111-8111-111111111111";
  await identity.createSession({ id, userId: user.id, expiresAt: Math.floor(Date.now() / 1000) + 3600 });
  assert.equal((await identity.readSession(id)).userId, user.id);
  await identity.revokeSession(id);
  assert.equal(await identity.readSession(id), null);
});


test("bootstrap is disabled when the one-time token is removed after setup", async () => {
  const h = harness();
  const identity = createPostgresIdentityProvider({ database: h.database });
  await assert.rejects(identity.bootstrap({ token: "anything", email: "owner@example.com", password: "a-long-safe-password" }), (error) => error.status === 404);
  assert.equal(h.users.length, 0);
});
