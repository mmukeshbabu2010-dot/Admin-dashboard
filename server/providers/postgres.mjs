const MIGRATION_ID = /^[0-9]{8,}_[a-z0-9_]+$/;
const LOCK_NAME = "universal-admin-dashboard-control-plane";

function parseConnectionString(connectionString) {
  if (typeof connectionString !== "string" || !connectionString.trim()) {
    throw new TypeError("A server-side PostgreSQL connection string is required");
  }
  let url;
  try { url = new URL(connectionString); }
  catch { throw new TypeError("Invalid PostgreSQL connection string"); }
  if (!["postgres:", "postgresql:"].includes(url.protocol)) {
    throw new TypeError("PostgreSQL connection string must use postgres:// or postgresql://");
  }
  if (!url.hostname || !url.pathname || url.pathname === "/") {
    throw new TypeError("PostgreSQL connection string must include a host and database name");
  }
  return url;
}

function isLocalHost(hostname) {
  return ["localhost", "127.0.0.1", "::1"].includes(hostname);
}

/**
 * Create a server-only PostgreSQL adapter.
 * Pass the Pool class from the owner's installed pg package; this keeps the
 * core package free of a mandatory database dependency.
 */
export function createPostgresDatabase({
  Pool,
  connectionString,
  production = false,
  sslMode,
  max = 10,
  connectionTimeoutMillis = 5000,
} = {}) {
  if (typeof Pool !== "function") throw new TypeError("A PostgreSQL Pool constructor is required");
  const url = parseConnectionString(connectionString);
  const mode = sslMode || (production && !isLocalHost(url.hostname) ? "verify-full" : "disable");
  if (!["disable", "verify-full"].includes(mode)) throw new TypeError("DASHBOARD_DATABASE_SSL must be disable or verify-full");
  if (production && !isLocalHost(url.hostname) && mode !== "verify-full") {
    throw new Error("Remote production PostgreSQL connections require TLS certificate verification");
  }
  const querySslMode = url.searchParams.get("sslmode");
  if (querySslMode && querySslMode !== mode && !(querySslMode === "require" && mode === "verify-full")) {
    throw new Error("PostgreSQL URL sslmode conflicts with DASHBOARD_DATABASE_SSL");
  }

  const pool = new Pool({
    connectionString,
    max,
    connectionTimeoutMillis,
    ssl: mode === "verify-full" ? { rejectUnauthorized: true } : false,
  });
  let closed = false;

  function assertOpen() {
    if (closed) throw new Error("database_closed");
  }

  async function query(text, values = []) {
    assertOpen();
    if (typeof text !== "string" || !text.trim() || !Array.isArray(values)) {
      throw new TypeError("query requires SQL text and a values array");
    }
    return pool.query(text, values);
  }

  async function transaction(work) {
    assertOpen();
    if (typeof work !== "function") throw new TypeError("transaction requires a callback");
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await work((text, values = []) => {
        if (typeof text !== "string" || !text.trim() || !Array.isArray(values)) {
          throw new TypeError("query requires SQL text and a values array");
        }
        return client.query(text, values);
      });
      await client.query("COMMIT");
      return result;
    } catch (error) {
      try { await client.query("ROLLBACK"); } catch { /* preserve the original failure */ }
      throw error;
    } finally {
      client.release();
    }
  }

  async function migrate(migrations = []) {
    assertOpen();
    if (!Array.isArray(migrations)) throw new TypeError("migrations must be an array");
    const ids = new Set();
    for (const migration of migrations) {
      if (!migration || typeof migration.id !== "string" || !MIGRATION_ID.test(migration.id) ||
          typeof migration.sql !== "string" || !migration.sql.trim() || ids.has(migration.id)) {
        throw new TypeError("Each migration requires a unique date-prefixed id and SQL text");
      }
      ids.add(migration.id);
    }

    const client = await pool.connect();
    let locked = false;
    try {
      await client.query("CREATE TABLE IF NOT EXISTS dashboard_schema_migrations (id text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())");
      await client.query("SELECT pg_advisory_lock(hashtext($1))", [LOCK_NAME]);
      locked = true;
      const applied = [];
      for (const migration of migrations) {
        const existing = await client.query("SELECT id FROM dashboard_schema_migrations WHERE id = $1", [migration.id]);
        if (existing.rows?.length) continue;
        await client.query("BEGIN");
        try {
          await client.query(migration.sql);
          await client.query("INSERT INTO dashboard_schema_migrations (id) VALUES ($1)", [migration.id]);
          await client.query("COMMIT");
          applied.push(migration.id);
        } catch (error) {
          try { await client.query("ROLLBACK"); } catch { /* preserve migration failure */ }
          throw error;
        }
      }
      return Object.freeze({ applied: Object.freeze(applied), count: applied.length });
    } finally {
      if (locked) {
        try { await client.query("SELECT pg_advisory_unlock(hashtext($1))", [LOCK_NAME]); }
        catch { /* connection release also releases session advisory locks */ }
      }
      client.release();
    }
  }

  async function healthCheck() {
    const result = await query("SELECT 1 AS ok");
    return result.rows?.[0]?.ok === 1;
  }

  async function close() {
    if (closed) return;
    closed = true;
    await pool.end();
  }

  return Object.freeze({ provider: "postgres", sslMode: mode, healthCheck, migrate, query, transaction, close });
}
