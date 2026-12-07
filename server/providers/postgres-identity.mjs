import { randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);
const HASH_N = 32768;
const HASH_R = 8;
const HASH_P = 1;
const HASH_BYTES = 64;
const HASH_OPTIONS = { N: HASH_N, r: HASH_R, p: HASH_P, maxmem: 64 * 1024 * 1024 };
const DUMMY_SALT = Buffer.alloc(16, 7);

function authError(status, code) { const error = new Error(code); error.status = status; error.code = code; return error; }
function normalizeEmail(email) {
  if (typeof email !== "string") throw authError(400, "invalid_email");
  const value = email.trim().toLowerCase();
  if (value.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw authError(400, "invalid_email");
  return value;
}
function validatePassword(password) {
  if (typeof password !== "string" || password.length < 12 || password.length > 128) throw authError(400, "password_must_be_12_to_128_characters");
  return password;
}
async function derive(password, salt) {
  return scrypt(password, salt, HASH_BYTES, HASH_OPTIONS);
}
async function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = await derive(password, salt);
  return ["scrypt", HASH_N, HASH_R, HASH_P, salt.toString("base64url"), hash.toString("base64url")].join("$");
}
async function verifyPassword(password, encoded) {
  const parts = typeof encoded === "string" ? encoded.split("$") : [];
  if (parts.length !== 6 || parts[0] !== "scrypt" || Number(parts[1]) !== HASH_N || Number(parts[2]) !== HASH_R || Number(parts[3]) !== HASH_P) {
    await derive(password, DUMMY_SALT);
    return false;
  }
  let salt, expected;
  try { salt = Buffer.from(parts[4], "base64url"); expected = Buffer.from(parts[5], "base64url"); }
  catch { await derive(password, DUMMY_SALT); return false; }
  if (salt.length !== 16 || expected.length !== HASH_BYTES) { await derive(password, DUMMY_SALT); return false; }
  const actual = await derive(password, salt);
  return timingSafeEqual(actual, expected);
}
function compareSecret(actualValue, expectedValue) {
  const actual = Buffer.from(String(actualValue || ""), "utf8");
  const expected = Buffer.from(String(expectedValue || ""), "utf8");
  return actual.length === expected.length && actual.length > 0 && timingSafeEqual(actual, expected);
}

/**
 * First-party PostgreSQL identity provider for a self-hosted installation.
 * It supports a one-time owner bootstrap, password verification and durable sessions.
 * There is deliberately no public sign-up or password-reset route in this initial slice.
 */
export function createPostgresIdentityProvider({ database, bootstrapToken } = {}) {
  if (!database || typeof database.query !== "function" || typeof database.transaction !== "function") throw new TypeError("A dashboard database provider is required");
  if (bootstrapToken != null && (typeof bootstrapToken !== "string" || Buffer.byteLength(bootstrapToken, "utf8") < 32)) throw new TypeError("A bootstrap token must contain at least 32 bytes when provided");

  async function bootstrap({ token, email, password } = {}) {
    if (!bootstrapToken) throw authError(404, "bootstrap_disabled");
    if (!compareSecret(token, bootstrapToken)) throw authError(403, "invalid_bootstrap_token");
    const normalizedEmail = normalizeEmail(email);
    const validPassword = validatePassword(password);
    const passwordHash = await hashPassword(validPassword);
    try {
      return await database.transaction(async (query) => {
        await query("select pg_advisory_xact_lock(hashtext($1))", ["dashboard-initial-owner-bootstrap"]);
        const existing = await query("select id from dashboard_users limit 1");
        if (existing.rows?.length) throw authError(409, "owner_already_bootstrapped");
        const id = randomUUID();
        const inserted = await query(
          "insert into dashboard_users (id, email, password_hash) values ($1, $2, $3) returning id::text as id, email",
          [id, normalizedEmail, passwordHash]
        );
        const user = inserted.rows?.[0];
        if (!user) throw new Error("owner_bootstrap_failed");
        return Object.freeze({ id: user.id, email: user.email });
      });
    } catch (error) {
      if (error?.code === "23505") throw authError(409, "email_already_registered");
      throw error;
    }
  }

  async function authenticate({ email, password } = {}) {
    const normalizedEmail = normalizeEmail(email);
    if (typeof password !== "string" || !password || password.length > 128) throw authError(401, "invalid_credentials");
    const result = await database.query(
      "select id::text as id, email, password_hash from dashboard_users where lower(email) = $1 and disabled_at is null limit 1",
      [normalizedEmail]
    );
    const user = result.rows?.[0];
    if (!user) {
      await derive(password, DUMMY_SALT);
      return null;
    }
    if (!(await verifyPassword(password, user.password_hash))) return null;
    return Object.freeze({ id: user.id, email: user.email });
  }

  async function createSession({ id, userId, expiresAt } = {}) {
    const sessionId = id || randomUUID();
    if (!/^[0-9a-f-]{36}$/i.test(sessionId) || typeof userId !== "string" || !userId || !Number.isSafeInteger(Number(expiresAt))) {
      throw new TypeError("Session requires a UUID, user ID and expiry timestamp");
    }
    await database.query(
      "insert into dashboard_sessions (id, user_id, expires_at) values ($1, $2, to_timestamp($3))",
      [sessionId, userId, Number(expiresAt)]
    );
    return Object.freeze({ id: sessionId, userId, expiresAt: Number(expiresAt) });
  }

  async function readSession(id) {
    if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return null;
    const result = await database.query(
      "select u.id::text as \"userId\", u.email, s.expires_at as \"expiresAt\" from dashboard_sessions s join dashboard_users u on u.id = s.user_id where s.id = $1 and s.revoked_at is null and s.expires_at > now() and u.disabled_at is null limit 1",
      [id]
    );
    return result.rows?.[0] || null;
  }

  async function revokeSession(id) {
    if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return;
    await database.query("update dashboard_sessions set revoked_at = now() where id = $1 and revoked_at is null", [id]);
  }

  return Object.freeze({ bootstrap, authenticate, createSession, readSession, revokeSession });
}
