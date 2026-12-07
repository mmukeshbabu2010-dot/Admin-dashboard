import { readLimitedBody } from "../_shared/read-limited-body.mjs";
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  clearSessionCookieHeaders,
  createCsrfToken,
  readCookie,
  sessionSetCookieHeaders,
  verifyCsrfToken,
} from "../_shared/session-cookies.mjs";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") || "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const SESSION_SECRET = Deno.env.get("DASHBOARD_SESSION_SECRET") || "";
const COOKIE_SAME_SITE = Deno.env.get("DASHBOARD_COOKIE_SAME_SITE") || "Lax";
if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !SERVICE_ROLE_KEY) {
  throw new Error("Missing required Supabase Edge Function secrets");
}
if (new TextEncoder().encode(SESSION_SECRET).byteLength < 32) {
  throw new Error("DASHBOARD_SESSION_SECRET must contain at least 32 bytes");
}
if (!["None", "Lax", "Strict"].includes(COOKIE_SAME_SITE)) {
  throw new Error("DASHBOARD_COOKIE_SAME_SITE must be None, Lax or Strict");
}
const ALLOWED_ORIGINS = (Deno.env.get("DASHBOARD_ALLOWED_ORIGINS") || "")
  .split(",").map((value) => value.trim()).filter(Boolean);
if (!ALLOWED_ORIGINS.length || ALLOWED_ORIGINS.some((value) => {
  try {
    const parsed = new URL(value);
    return parsed.origin !== value || parsed.protocol !== "https:" || parsed.username || parsed.password;
  } catch { return true; }
})) {
  throw new Error("DASHBOARD_ALLOWED_ORIGINS must contain exact HTTPS origins");
}
const service = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const authClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});
function createRequestAuthClient() {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

class HttpError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}
function mapAuthError(error: unknown, invalidCode: string) {
  const status = Number((error as { status?: number } | null)?.status || 0);
  if ([400, 401, 403].includes(status)) return new HttpError(401, invalidCode);
  if (status === 429) return new HttpError(429, "auth_rate_limited");
  return new HttpError(503, "auth_service_unavailable");
}
function json(
  status: number,
  body: unknown,
  origin: string | null = null,
  options: { cookies?: string[]; csrfToken?: string } = {},
) {
  const headers = new Headers({
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store, max-age=0",
    "pragma": "no-cache",
    "x-content-type-options": "nosniff",
    "vary": "Origin",
  });
  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    headers.set("access-control-allow-origin", origin);
    headers.set("access-control-allow-credentials", "true");
    headers.set("access-control-allow-headers", "content-type, x-csrf-token");
    headers.set("access-control-allow-methods", "GET, POST, OPTIONS");
    headers.set("access-control-expose-headers", "x-csrf-token");
  }
  if (options.csrfToken) headers.set("x-csrf-token", options.csrfToken);
  for (const cookie of options.cookies || []) headers.append("set-cookie", cookie);
  return new Response(status === 204 ? null : JSON.stringify(body), { status, headers });
}
function requireAllowedBrowserOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || !ALLOWED_ORIGINS.includes(origin)) throw new HttpError(403, "origin_not_allowed");
}
async function requireCsrf(request: Request, accessToken: string) {
  requireAllowedBrowserOrigin(request);
  const supplied = request.headers.get("x-csrf-token") || "";
  if (!await verifyCsrfToken(accessToken, supplied, SESSION_SECRET)) {
    throw new HttpError(403, "csrf_validation_failed");
  }
}
async function cookieSession(request: Request, allowRefresh = false) {
  const accessToken = readCookie(request, ACCESS_COOKIE);
  const refreshToken = readCookie(request, REFRESH_COOKIE);
  if (accessToken) {
    try {
      const { data, error } = await authClient.auth.getUser(accessToken);
      if (!error && data.user) {
        return { user: data.user, accessToken, cookies: [] as string[] };
      }
      if (error && ![400, 401, 403].includes(Number(error.status))) {
        throw mapAuthError(error, "unauthenticated");
      }
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw mapAuthError(error, "unauthenticated");
    }
  }
  if (!allowRefresh || !refreshToken) throw new HttpError(401, "unauthenticated");
  const requestAuth = createRequestAuthClient();
  let refreshResult;
  try {
    refreshResult = await requestAuth.auth.refreshSession({ refresh_token: refreshToken });
  } catch (error) {
    throw mapAuthError(error, "unauthenticated");
  }
  const { data, error } = refreshResult;
  if (error) throw mapAuthError(error, "unauthenticated");
  if (!data.session || !data.user) throw new HttpError(401, "unauthenticated");
  return {
    user: data.user,
    accessToken: data.session.access_token,
    cookies: sessionSetCookieHeaders(data.session, COOKIE_SAME_SITE),
  };
}
async function authenticate(request: Request) {
  return await cookieSession(request, false);
}
function canonicalSiteUrl(input: unknown): { url: string; domain: string } {
  if (typeof input !== "string" || input.length > 2048) throw new HttpError(400, "invalid_site_url");
  let url: URL;
  try { url = new URL(input.trim()); } catch { throw new HttpError(400, "invalid_site_url"); }
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  const isIpv4 = /^(?:\d{1,3}\.){3}\d{1,3}$/.test(host);
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.search || url.hash ||
      (url.pathname !== "/" && url.pathname !== "") || host.length > 253 || host.split(".").length < 2 ||
      isIpv4 || host.includes(":") || host === "localhost" ||
      /\.(local|internal|localhost|test|invalid)$/.test(host)) {
    throw new HttpError(400, "https_public_domain_required");
  }
  return { url: `https://${host}`, domain: host };
}
function base64url(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((v) => v.toString(16).padStart(2, "0")).join("");
}
function parseTxt(data: string): string {
  const parts = data.match(/"(?:\\.|[^"\\])*"/g);
  if (!parts) return data.trim();
  return parts.map((part) => part.slice(1, -1).replace(/\\(["\\])/g, "$1")).join("");
}
async function readBody(request: Request) {
  let raw: string;
  try { raw = await readLimitedBody(request, 8192); }
  catch (error) {
    if (error instanceof RangeError && error.message === "request_too_large") throw new HttpError(413, "request_too_large");
    throw new HttpError(400, "invalid_body_encoding");
  }
  try { return raw ? JSON.parse(raw) : {}; } catch { throw new HttpError(400, "invalid_json"); }
}
async function requireOrgRole(userId: string, organizationId: string, roles: string[]) {
  const { data, error } = await service.from("organization_memberships")
    .select("role").eq("organization_id", organizationId).eq("user_id", userId).maybeSingle();
  if (error) throw new HttpError(500, "membership_lookup_failed");
  if (!data || !roles.includes(data.role)) throw new HttpError(403, "organization_access_denied");
  return data.role as string;
}
async function requireSite(userId: string, siteId: string) {
  const { data: membership, error: membershipError } = await service.from("site_memberships")
    .select("role").eq("site_id", siteId).eq("user_id", userId).maybeSingle();
  if (membershipError) throw new HttpError(500, "site_access_lookup_failed");
  if (!membership) throw new HttpError(404, "site_not_found");
  const { data: site, error } = await service.from("sites").select("id,organization_id,name,site_url,domain,status,verified_at,created_at")
    .eq("id", siteId).maybeSingle();
  if (error) throw new HttpError(500, "site_lookup_failed");
  if (!site) throw new HttpError(404, "site_not_found");
  await requireOrgRole(userId, site.organization_id, ["owner", "admin", "editor", "viewer"]);
  return { ...site, role: membership.role };
}

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("origin");
  if (origin && !ALLOWED_ORIGINS.includes(origin)) return json(403, { error: "origin_not_allowed" });
  if (request.method === "OPTIONS") return json(204, {}, origin);
  if (!["GET", "POST"].includes(request.method)) return json(405, { error: "method_not_allowed" }, origin);
  try {
    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/functions\/v1\/dashboard-api/, "") || "/";

    // Gateway JWT verification is disabled so cookie-only login can reach this
    // function. Every non-login route is authenticated here before dispatch.
    if (request.method === "POST" && path === "/auth/login") {
      requireAllowedBrowserOrigin(request);
      const body = await readBody(request);
      const email = typeof body?.email === "string" ? body.email.trim() : "";
      const password = typeof body?.password === "string" ? body.password : "";
      if (!email || email.length > 320 || !password || password.length > 1024) {
        throw new HttpError(400, "invalid_credentials");
      }
      const requestAuth = createRequestAuthClient();
      let signInResult;
      try {
        signInResult = await requestAuth.auth.signInWithPassword({ email, password });
      } catch (error) {
        throw mapAuthError(error, "invalid_credentials");
      }
      const { data, error } = signInResult;
      if (error) throw mapAuthError(error, "invalid_credentials");
      if (!data.session || !data.user) throw new HttpError(401, "invalid_credentials");
      const csrfToken = await createCsrfToken(data.session.access_token, SESSION_SECRET);
      return json(200, {
        authenticated: true,
        user: { id: data.user.id, email: data.user.email || null },
        csrfToken,
      }, origin, {
        cookies: sessionSetCookieHeaders(data.session, COOKIE_SAME_SITE),
        csrfToken,
      });
    }

    if (request.method === "GET" && path === "/auth/session") {
      try {
        const session = await cookieSession(request, true);
        const csrfToken = await createCsrfToken(session.accessToken, SESSION_SECRET);
        return json(200, {
          authenticated: true,
          user: { id: session.user.id, email: session.user.email || null },
          csrfToken,
        }, origin, { cookies: session.cookies, csrfToken });
      } catch (error) {
        if (error instanceof HttpError && error.status === 401) {
          return json(401, { error: "unauthenticated" }, origin, {
            cookies: clearSessionCookieHeaders(COOKIE_SAME_SITE),
          });
        }
        throw error;
      }
    }

    const session = await authenticate(request);
    if (request.method !== "GET") await requireCsrf(request, session.accessToken);
    const user = session.user;

    if (request.method === "POST" && path === "/auth/logout") {
      const { error } = await service.auth.admin.signOut(session.accessToken, "local");
      if (error) {
        console.error("dashboard_auth_logout_revoke_failed", error.name || "AuthError");
        return json(502, { error: "logout_revoke_failed" }, origin);
      }
      return json(200, { loggedOut: true }, origin, {
        cookies: clearSessionCookieHeaders(COOKIE_SAME_SITE),
      });
    }

    if (request.method === "GET" && path === "/organizations") {
      const { data: memberships, error: membershipError } = await service.from("organization_memberships")
        .select("organization_id,role").eq("user_id", user.id);
      if (membershipError) throw new HttpError(500, "organization_list_failed");
      const ids = (memberships || []).map((row) => row.organization_id);
      if (!ids.length) return json(200, { organizations: [] }, origin);
      const { data: organizations, error } = await service.from("organizations")
        .select("id,name,created_at").in("id", ids).order("created_at", { ascending: true });
      if (error) throw new HttpError(500, "organization_list_failed");
      const roles = new Map((memberships || []).map((row) => [row.organization_id, row.role]));
      return json(200, { organizations: (organizations || []).map((org) => ({ ...org, role: roles.get(org.id) })) }, origin);
    }

    if (request.method === "GET" && path === "/sites") {
      const { data: memberships, error: membershipError } = await service.from("site_memberships")
        .select("site_id,role").eq("user_id", user.id);
      if (membershipError) throw new HttpError(500, "site_list_failed");
      const ids = (memberships || []).map((row) => row.site_id);
      if (!ids.length) return json(200, { sites: [] }, origin);
      const { data: sites, error } = await service.from("sites")
        .select("id,organization_id,name,site_url,domain,status,verified_at,created_at")
        .in("id", ids).order("created_at", { ascending: false });
      if (error) throw new HttpError(500, "site_list_failed");
      const { data: orgMemberships, error: orgError } = await service.from("organization_memberships")
        .select("organization_id").eq("user_id", user.id);
      if (orgError) throw new HttpError(500, "organization_lookup_failed");
      const orgIds = new Set((orgMemberships || []).map((row) => row.organization_id));
      const roles = new Map((memberships || []).map((row) => [row.site_id, row.role]));
      return json(200, { sites: (sites || []).filter((site) => orgIds.has(site.organization_id))
        .map((site) => ({ ...site, role: roles.get(site.id) })) }, origin);
    }

    if (request.method === "POST" && path === "/pairings") {
      const body = await readBody(request);
      if (!body || typeof body !== "object" || Array.isArray(body)) throw new HttpError(400, "invalid_body");
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (!name || name.length > 120) throw new HttpError(400, "invalid_pairing_details");
      let organizationId = body.organizationId;
      if (organizationId !== undefined && (typeof organizationId !== "string" || !/^[0-9a-f-]{36}$/i.test(organizationId))) {
        throw new HttpError(400, "invalid_organization_id");
      }
      if (!organizationId) {
        const { data: workspaces, error: workspaceError } = await service.from("organization_memberships")
          .select("organization_id,role").eq("user_id", user.id).in("role", ["owner", "admin"]);
        if (workspaceError) throw new HttpError(500, "organization_lookup_failed");
        if (!workspaces?.length) throw new HttpError(403, "organization_access_denied");
        if (workspaces.length > 1) throw new HttpError(400, "organization_id_required");
        organizationId = workspaces[0].organization_id;
      }
      await requireOrgRole(user.id, organizationId, ["owner", "admin"]);
      const { url: siteUrl, domain } = canonicalSiteUrl(body.url);
      const tokenBytes = crypto.getRandomValues(new Uint8Array(24));
      const token = base64url(tokenBytes);
      const expectedTxt = `admin-dashboard-verification=${token}`;
      const tokenHash = await sha256(expectedTxt);
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      const { data: created, error: createError } = await service.rpc("create_site_pairing", {
        p_user_id: user.id,
        p_organization_id: organizationId,
        p_name: name,
        p_site_url: siteUrl,
        p_domain: domain,
        p_token_hash: tokenHash,
        p_expires_at: expiresAt,
      });
      if (createError) {
        if (createError.code === "23505" || createError.message?.includes("site_already_registered")) throw new HttpError(409, "site_already_registered");
        if (createError.message?.includes("too_many_pending_pairings")) throw new HttpError(429, "too_many_pending_pairings");
        if (createError.message?.includes("pairing_rate_limit_exceeded")) throw new HttpError(429, "pairing_rate_limit_exceeded");
        if (createError.code === "42501") throw new HttpError(403, "organization_access_denied");
        throw new HttpError(500, "pairing_create_failed");
      }
      const site = created?.site;
      const pairing = created?.pairing;
      if (!site?.id || !pairing?.id || !pairing?.expires_at) throw new HttpError(500, "pairing_create_failed");
      return json(201, {
        site, pairing: { id: pairing.id, expiresAt: pairing.expires_at,
          dnsRecord: { type: "TXT", name: `_admin-dashboard-challenge.${domain}`, value: expectedTxt } },
      }, origin);
    }

    const verifyMatch = path.match(/^\/pairings\/([0-9a-f-]{36})\/verify$/i);
    if (request.method === "POST" && verifyMatch) {
      const pairingId = verifyMatch[1];
      const { data: pairing, error: pairingError } = await service.from("site_pairings")
        .select("id,site_id,created_by,token_hash,status,expires_at")
        .eq("id", pairingId).eq("created_by", user.id).maybeSingle();
      if (pairingError) throw new HttpError(500, "pairing_lookup_failed");
      if (!pairing) throw new HttpError(404, "pairing_not_found");
      const site = await requireSite(user.id, pairing.site_id);
      if (pairing.status === "verified" && ["verified", "connected"].includes(site.status)) {
        return json(200, { verified: true, site: { id: site.id, domain: site.domain, status: site.status } }, origin);
      }
      const recoverVerifiedPairing = pairing.status === "verified" && site.status === "pending_verification";
      if ((!recoverVerifiedPairing && pairing.status !== "pending") ||
          (!recoverVerifiedPairing && new Date(pairing.expires_at).getTime() <= Date.now())) {
        throw new HttpError(410, "pairing_expired");
      }
      if (!["owner", "admin"].includes(site.role)) throw new HttpError(403, "pairing_authority_revoked");
      await requireOrgRole(user.id, site.organization_id, ["owner", "admin"]);
      if (recoverVerifiedPairing) {
        const { data: recovery, error: recoveryError } = await service.rpc("verify_site_pairing", { p_user_id: user.id, p_pairing_id: pairing.id });
        if (recoveryError || !recovery?.verified) throw new HttpError(500, "pairing_recovery_failed");
        return json(200, recovery, origin);
      }
      const dnsUrl = `https://dns.google/resolve?name=${encodeURIComponent(`_admin-dashboard-challenge.${site.domain}`)}&type=TXT`;
      const dnsResponse = await fetch(dnsUrl, { headers: { accept: "application/dns-json" }, signal: AbortSignal.timeout(5000) });
      if (!dnsResponse.ok) throw new HttpError(502, "dns_verification_unavailable");
      const dns = await dnsResponse.json();
      const answers = Array.isArray(dns.Answer) ? dns.Answer : [];
      let verified = false;
      for (const answer of answers) {
        if (answer.type === 16 && typeof answer.data === "string") {
          const value = parseTxt(answer.data);
          if (await sha256(value) === pairing.token_hash) { verified = true; break; }
        }
      }
      if (!verified) throw new HttpError(409, "dns_challenge_not_found");
      const { data: verification, error: verifyError } = await service.rpc("verify_site_pairing", {
        p_user_id: user.id,
        p_pairing_id: pairing.id,
      });
      if (verifyError) {
        if (verifyError.code === "42501") throw new HttpError(403, "pairing_authority_revoked");
        if (verifyError.code === "P0002") throw new HttpError(404, "pairing_not_found");
        if (verifyError.code === "23505") throw new HttpError(409, "site_already_registered");
        if (verifyError.message?.includes("pairing_expired")) throw new HttpError(410, "pairing_expired");
        throw new HttpError(500, "pairing_update_failed");
      }
      if (!verification?.verified || !verification?.site) throw new HttpError(500, "pairing_update_failed");
      return json(200, verification, origin);
    }

    const siteRoute = path.match(/^\/sites\/([0-9a-f-]{36})\/(capabilities|health)$/i);
    if (request.method === "GET" && siteRoute) {
      const site = await requireSite(user.id, siteRoute[1]);
      if (site.status === "disabled") throw new HttpError(403, "site_disabled");
      if (siteRoute[2] === "capabilities") {
        // Ownership verification is not the same as adapter connectivity.
        // No write-capable module is advertised until a signed adapter handshake exists.
        return json(200, { apiVersion: "1", siteId: site.id,
          connected: false, adapterConfigured: false, capabilities: {} }, origin);
      }
      return json(200, { siteId: site.id, status: site.status,
        adapterConfigured: false, health: "not_connected" }, origin);
    }

    return json(404, { error: "not_found" }, origin);
  } catch (error) {
    if (error instanceof HttpError) return json(error.status, { error: error.code }, origin);
    console.error("dashboard_api_unhandled_error", error instanceof Error ? error.name : "unknown");
    return json(500, { error: "internal_error" }, origin);
  }
});
