const DEPLOYMENT_MODES = new Set(["hosted", "self-hosted"]);
const CONTROL_PLANE_PROVIDERS = new Set(["supabase", "custom"]);
const AUTH_PROVIDERS = new Set(["supabase", "custom", "none"]);

function value(env, key) {
  const result = String(env[key] ?? "").trim();
  return result || null;
}

function required(env, key, errors) {
  const result = value(env, key);
  if (!result) errors.push(`${key} is required`);
  return result;
}

function parseOrigin(input, label, production, errors) {
  if (!input) return null;
  let url;
  try { url = new URL(input); }
  catch { errors.push(`${label} must be a valid origin URL`); return null; }
  const localHttp = url.protocol === "http:" && ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  if (url.protocol !== "https:" && !(localHttp && !production)) {
    errors.push(`${label} must use HTTPS${production ? "" : " (except localhost during development)"}`);
  }
  if (url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    errors.push(`${label} must contain only an origin, without credentials, path, query or fragment`);
  }
  return url.origin;
}

function requiredModule(env, key, errors) {
  const moduleName = required(env, key, errors);
  if (moduleName && (moduleName.startsWith("/") || moduleName.includes("\\") || moduleName.includes(".."))) {
    errors.push(`${key} must be a package name or safe module specifier, not a filesystem path`);
  }
  return moduleName;
}

/** Server-only settings validation. This does not load providers or create sessions. */
export function loadDashboardServerConfig(env = process.env) {
  const errors = [];
  const nodeEnv = value(env, "NODE_ENV") || "development";
  const production = nodeEnv === "production";
  const deploymentMode = required(env, "DASHBOARD_DEPLOYMENT_MODE", errors);
  const controlPlaneProvider = required(env, "DASHBOARD_CONTROL_PLANE_PROVIDER", errors);
  const authProvider = required(env, "DASHBOARD_AUTH_PROVIDER", errors);

  if (deploymentMode && !DEPLOYMENT_MODES.has(deploymentMode)) errors.push("DASHBOARD_DEPLOYMENT_MODE must be hosted or self-hosted");
  if (controlPlaneProvider && !CONTROL_PLANE_PROVIDERS.has(controlPlaneProvider)) errors.push("DASHBOARD_CONTROL_PLANE_PROVIDER must be supabase or custom");
  if (authProvider && !AUTH_PROVIDERS.has(authProvider)) errors.push("DASHBOARD_AUTH_PROVIDER must be supabase, custom or none");

  const publicOrigin = parseOrigin(required(env, "DASHBOARD_PUBLIC_ORIGIN", errors), "DASHBOARD_PUBLIC_ORIGIN", production, errors);
  const allowedOriginsInput = value(env, "DASHBOARD_ALLOWED_ORIGINS");
  const allowedOrigins = (allowedOriginsInput ? allowedOriginsInput.split(",") : (publicOrigin ? [publicOrigin] : []))
    .map((origin) => parseOrigin(String(origin).trim(), "DASHBOARD_ALLOWED_ORIGINS entry", production, errors)).filter(Boolean);
  if (publicOrigin && !allowedOrigins.includes(publicOrigin)) errors.push("DASHBOARD_ALLOWED_ORIGINS must include DASHBOARD_PUBLIC_ORIGIN");

  const sessionSecret = value(env, "DASHBOARD_SESSION_SECRET");
  if (production && (!sessionSecret || Buffer.byteLength(sessionSecret, "utf8") < 32)) {
    errors.push("DASHBOARD_SESSION_SECRET must contain at least 32 bytes in production");
  } else if (sessionSecret && Buffer.byteLength(sessionSecret, "utf8") < 32) {
    errors.push("DASHBOARD_SESSION_SECRET must contain at least 32 bytes when provided");
  }

  let supabaseUrl = null;
  let supabaseAnonKey = null;
  let supabaseServiceRoleKey = null;
  if (authProvider === "supabase" || controlPlaneProvider === "supabase") {
    const rawUrl = required(env, "SUPABASE_URL", errors);
    if (rawUrl) {
      try {
        const parsed = new URL(rawUrl);
        if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && !production && parsed.hostname === "localhost")) errors.push("SUPABASE_URL must use HTTPS outside local development");
        supabaseUrl = parsed.origin;
      } catch { errors.push("SUPABASE_URL must be a valid URL"); }
    }
    supabaseAnonKey = required(env, "SUPABASE_ANON_KEY", errors);
  }
  if (controlPlaneProvider === "supabase") supabaseServiceRoleKey = required(env, "SUPABASE_SERVICE_ROLE_KEY", errors);

  const authAdapterModule = authProvider === "custom" ? requiredModule(env, "DASHBOARD_AUTH_ADAPTER_MODULE", errors) : null;
  const controlPlaneAdapterModule = controlPlaneProvider === "custom" ? requiredModule(env, "DASHBOARD_CONTROL_PLANE_ADAPTER_MODULE", errors) : null;
  if (authProvider === "none" && (production || value(env, "DASHBOARD_ALLOW_DEMO_AUTH") !== "true")) {
    errors.push("DASHBOARD_AUTH_PROVIDER=none is allowed only outside production with DASHBOARD_ALLOW_DEMO_AUTH=true");
  }

  if (errors.length) throw new Error(`Invalid dashboard server configuration:\n- ${errors.join("\n- ")}`);

  return Object.freeze({
    nodeEnv, production, deploymentMode, hosted: deploymentMode === "hosted", selfHosted: deploymentMode === "self-hosted",
    publicOrigin, allowedOrigins: Object.freeze([...new Set(allowedOrigins)]),
    session: Object.freeze({ secret: sessionSecret, cookieName: value(env, "DASHBOARD_SESSION_COOKIE") || "dashboard_session", httpOnly: true, sameSite: "Lax", secure: production }),
    identity: Object.freeze({ provider: authProvider, adapterModule: authAdapterModule, supabase: authProvider === "supabase" ? Object.freeze({ url: supabaseUrl, anonKey: supabaseAnonKey }) : null }),
    controlPlane: Object.freeze({ provider: controlPlaneProvider, adapterModule: controlPlaneAdapterModule, supabase: controlPlaneProvider === "supabase" ? Object.freeze({ url: supabaseUrl, anonKey: supabaseAnonKey, serviceRoleKey: supabaseServiceRoleKey }) : null })
  });
}
