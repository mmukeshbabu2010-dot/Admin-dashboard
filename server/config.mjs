const DEPLOYMENT_MODES = new Set(["hosted", "self-hosted"]);
const CONTROL_PLANE_PROVIDERS = new Set(["postgres", "supabase", "custom"]);
const AUTH_PROVIDERS = new Set(["postgres", "supabase", "custom", "none"]);
const DATABASE_PROVIDERS = new Set(["postgres", "custom", "managed"]);
function value(env, key) { const result = String(env[key] ?? "").trim(); return result || null; }
function required(env, key, errors) { const result = value(env, key); if (!result) errors.push(key + " is required"); return result; }
function parseOrigin(input, label, production, errors) {
  if (!input) return null;
  let url;
  try { url = new URL(input); } catch { errors.push(label + " must be a valid origin URL"); return null; }
  const localHttp = url.protocol === "http:" && ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  if (url.protocol !== "https:" && !(localHttp && !production)) errors.push(label + " must use HTTPS" + (production ? "" : " (except localhost during development)"));
  if (url.username || url.password || url.pathname !== "/" || url.search || url.hash) errors.push(label + " must contain only an origin, without credentials, path, query or fragment");
  return url.origin;
}
function requiredModule(env, key, errors) {
  const moduleName = required(env, key, errors);
  if (moduleName && (moduleName.startsWith("/") || moduleName.includes("\\") || moduleName.includes(".."))) errors.push(key + " must be a package name or safe module specifier, not a filesystem path");
  return moduleName;
}
export function loadDashboardServerConfig(env = process.env) {
  const errors = [];
  const nodeEnv = value(env, "NODE_ENV") || "development";
  const production = nodeEnv === "production";
  const deploymentMode = required(env, "DASHBOARD_DEPLOYMENT_MODE", errors);
  const controlPlaneProvider = required(env, "DASHBOARD_CONTROL_PLANE_PROVIDER", errors);
  const authProvider = required(env, "DASHBOARD_AUTH_PROVIDER", errors);
  const databaseProvider = required(env, "DASHBOARD_DATABASE_PROVIDER", errors);
  if (deploymentMode && !DEPLOYMENT_MODES.has(deploymentMode)) errors.push("DASHBOARD_DEPLOYMENT_MODE must be hosted or self-hosted");
  if (controlPlaneProvider && !CONTROL_PLANE_PROVIDERS.has(controlPlaneProvider)) errors.push("DASHBOARD_CONTROL_PLANE_PROVIDER must be postgres, supabase or custom");
  if (authProvider && !AUTH_PROVIDERS.has(authProvider)) errors.push("DASHBOARD_AUTH_PROVIDER must be postgres, supabase, custom or none");
  if (databaseProvider && !DATABASE_PROVIDERS.has(databaseProvider)) errors.push("DASHBOARD_DATABASE_PROVIDER must be postgres, custom or managed");
  const publicOrigin = parseOrigin(required(env, "DASHBOARD_PUBLIC_ORIGIN", errors), "DASHBOARD_PUBLIC_ORIGIN", production, errors);
  const allowedOriginsInput = value(env, "DASHBOARD_ALLOWED_ORIGINS");
  const allowedOrigins = (allowedOriginsInput ? allowedOriginsInput.split(",") : (publicOrigin ? [publicOrigin] : []))
    .map((origin) => parseOrigin(String(origin).trim(), "DASHBOARD_ALLOWED_ORIGINS entry", production, errors)).filter(Boolean);
  if (publicOrigin && !allowedOrigins.includes(publicOrigin)) errors.push("DASHBOARD_ALLOWED_ORIGINS must include DASHBOARD_PUBLIC_ORIGIN");
  const sessionSecret = value(env, "DASHBOARD_SESSION_SECRET");
  const sessionCookieName = value(env, "DASHBOARD_SESSION_COOKIE") || "dashboard_session";
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(sessionCookieName)) errors.push("DASHBOARD_SESSION_COOKIE must be 1 to 64 letters, numbers, underscores or hyphens");
  if (production && (!sessionSecret || Buffer.byteLength(sessionSecret, "utf8") < 32)) errors.push("DASHBOARD_SESSION_SECRET must contain at least 32 bytes in production");
  else if (sessionSecret && Buffer.byteLength(sessionSecret, "utf8") < 32) errors.push("DASHBOARD_SESSION_SECRET must contain at least 32 bytes when provided");
  let databaseConnectionString = null, databaseSslMode = null, databaseAdapterModule = null;
  let databasePoolMax = 10, databaseConnectionTimeoutMillis = 5000;
  if (databaseProvider === "postgres") {
    const rawDatabaseUrl = required(env, "DASHBOARD_DATABASE_URL", errors);
    let parsedDatabaseUrl = null;
    if (rawDatabaseUrl) {
      try {
        parsedDatabaseUrl = new URL(rawDatabaseUrl);
        if (!["postgres:", "postgresql:"].includes(parsedDatabaseUrl.protocol) || !parsedDatabaseUrl.hostname || !parsedDatabaseUrl.pathname || parsedDatabaseUrl.pathname === "/") errors.push("DASHBOARD_DATABASE_URL must be a PostgreSQL URL with a host and database name");
        else databaseConnectionString = rawDatabaseUrl;
      } catch { errors.push("DASHBOARD_DATABASE_URL must be a valid PostgreSQL URL"); }
    }
    const localDatabase = parsedDatabaseUrl && ["localhost", "127.0.0.1", "::1", "[::1]"].includes(parsedDatabaseUrl.hostname);
    databaseSslMode = value(env, "DASHBOARD_DATABASE_SSL") || (production && !localDatabase ? "verify-full" : "disable");
    if (!["disable", "verify-full"].includes(databaseSslMode)) errors.push("DASHBOARD_DATABASE_SSL must be disable or verify-full");
    if (production && !localDatabase && databaseSslMode !== "verify-full") errors.push("Remote production PostgreSQL connections require TLS certificate verification");
    const urlSslMode = parsedDatabaseUrl?.searchParams.get("sslmode");
    if (urlSslMode && urlSslMode !== databaseSslMode) errors.push("DASHBOARD_DATABASE_URL sslmode must match DASHBOARD_DATABASE_SSL");
    const poolMaxInput = value(env, "DASHBOARD_DATABASE_POOL_MAX");
    if (poolMaxInput) { databasePoolMax = Number(poolMaxInput); if (!Number.isInteger(databasePoolMax) || databasePoolMax < 1 || databasePoolMax > 50) errors.push("DASHBOARD_DATABASE_POOL_MAX must be an integer from 1 to 50"); }
    const timeoutInput = value(env, "DASHBOARD_DATABASE_CONNECTION_TIMEOUT_MS");
    if (timeoutInput) { databaseConnectionTimeoutMillis = Number(timeoutInput); if (!Number.isInteger(databaseConnectionTimeoutMillis) || databaseConnectionTimeoutMillis < 1000 || databaseConnectionTimeoutMillis > 30000) errors.push("DASHBOARD_DATABASE_CONNECTION_TIMEOUT_MS must be an integer from 1000 to 30000"); }
  } else if (databaseProvider === "custom") databaseAdapterModule = requiredModule(env, "DASHBOARD_DATABASE_ADAPTER_MODULE", errors);
  else if (databaseProvider === "managed" && controlPlaneProvider !== "supabase") errors.push("DASHBOARD_DATABASE_PROVIDER=managed requires DASHBOARD_CONTROL_PLANE_PROVIDER=supabase");
  if (controlPlaneProvider === "postgres" && databaseProvider !== "postgres") errors.push("DASHBOARD_CONTROL_PLANE_PROVIDER=postgres requires DASHBOARD_DATABASE_PROVIDER=postgres");
  if (controlPlaneProvider === "supabase" && databaseProvider !== "managed") errors.push("DASHBOARD_CONTROL_PLANE_PROVIDER=supabase requires DASHBOARD_DATABASE_PROVIDER=managed");
  let bootstrapToken = null;
  if (authProvider === "postgres") {
    bootstrapToken = value(env, "DASHBOARD_AUTH_BOOTSTRAP_TOKEN");
    if (bootstrapToken && Buffer.byteLength(bootstrapToken, "utf8") < 32) errors.push("DASHBOARD_AUTH_BOOTSTRAP_TOKEN must contain at least 32 bytes when provided");
    if (databaseProvider !== "postgres") errors.push("DASHBOARD_AUTH_PROVIDER=postgres requires DASHBOARD_DATABASE_PROVIDER=postgres");
  }
  let supabaseUrl = null, supabaseAnonKey = null, supabaseServiceRoleKey = null;
  if (authProvider === "supabase" || controlPlaneProvider === "supabase") {
    const rawUrl = required(env, "SUPABASE_URL", errors);
    if (rawUrl) {
      try { const parsed = new URL(rawUrl); if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && !production && parsed.hostname === "localhost")) errors.push("SUPABASE_URL must use HTTPS outside local development"); supabaseUrl = parsed.origin; }
      catch { errors.push("SUPABASE_URL must be a valid URL"); }
    }
    supabaseAnonKey = required(env, "SUPABASE_ANON_KEY", errors);
  }
  if (controlPlaneProvider === "supabase") supabaseServiceRoleKey = required(env, "SUPABASE_SERVICE_ROLE_KEY", errors);
  const authAdapterModule = authProvider === "custom" ? requiredModule(env, "DASHBOARD_AUTH_ADAPTER_MODULE", errors) : null;
  const controlPlaneAdapterModule = controlPlaneProvider === "custom" ? requiredModule(env, "DASHBOARD_CONTROL_PLANE_ADAPTER_MODULE", errors) : null;
  if (authProvider === "none" && (production || value(env, "DASHBOARD_ALLOW_DEMO_AUTH") !== "true")) errors.push("DASHBOARD_AUTH_PROVIDER=none is allowed only outside production with DASHBOARD_ALLOW_DEMO_AUTH=true");
  if (errors.length) throw new Error("Invalid dashboard server configuration:\n- " + errors.join("\n- "));
  return Object.freeze({
    nodeEnv, production, deploymentMode, hosted: deploymentMode === "hosted", selfHosted: deploymentMode === "self-hosted",
    publicOrigin, allowedOrigins: Object.freeze([...new Set(allowedOrigins)]),
    session: Object.freeze({ secret: sessionSecret, cookieName: sessionCookieName, httpOnly: true, sameSite: "Lax", secure: production }),
    identity: Object.freeze({ provider: authProvider, adapterModule: authAdapterModule, bootstrapToken, supabase: authProvider === "supabase" ? Object.freeze({ url: supabaseUrl, anonKey: supabaseAnonKey }) : null }),
    database: Object.freeze({ provider: databaseProvider, adapterModule: databaseAdapterModule, connectionString: databaseConnectionString, sslMode: databaseSslMode, poolMax: databasePoolMax, connectionTimeoutMillis: databaseConnectionTimeoutMillis }),
    controlPlane: Object.freeze({ provider: controlPlaneProvider, adapterModule: controlPlaneAdapterModule, supabase: controlPlaneProvider === "supabase" ? Object.freeze({ url: supabaseUrl, anonKey: supabaseAnonKey, serviceRoleKey: supabaseServiceRoleKey }) : null })
  });
}
