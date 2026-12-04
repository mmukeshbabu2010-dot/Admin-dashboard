import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY");
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !SERVICE_ROLE_KEY) {
  throw new Error("Missing required Supabase Edge Function secrets");
}
const ALLOWED_ORIGINS = (Deno.env.get("DASHBOARD_ALLOWED_ORIGINS") || "")
  .split(",").map((value) => value.trim()).filter(Boolean);
const service = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const authClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

class HttpError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}
function json(status: number, body: unknown, origin: string | null = null) {
  const headers = new Headers({
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store, max-age=0",
    "x-content-type-options": "nosniff",
    "vary": "Origin",
  });
  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    headers.set("access-control-allow-origin", origin);
    headers.set("access-control-allow-headers", "authorization, apikey, content-type, x-client-info");
    headers.set("access-control-allow-methods", "GET, POST, OPTIONS");
  }
  return new Response(status === 204 ? null : JSON.stringify(body), { status, headers });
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
  const length = Number(request.headers.get("content-length") || "0");
  if (length > 8192) throw new HttpError(413, "request_too_large");
  const raw = await request.text();
  if (raw.length > 8192) throw new HttpError(413, "request_too_large");
  try { return raw ? JSON.parse(raw) : {}; } catch { throw new HttpError(400, "invalid_json"); }
}
async function authenticate(request: Request) {
  const header = request.headers.get("authorization") || "";
  const match = header.match(/^Bearer\s+([A-Za-z0-9._~-]+)$/i);
  if (!match) throw new HttpError(401, "unauthenticated");
  const { data, error } = await authClient.auth.getUser(match[1]);
  if (error || !data.user) throw new HttpError(401, "unauthenticated");
  return data.user;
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
async function audit(organizationId: string, siteId: string | null, actorId: string, action: string, metadata: Record<string, unknown> = {}) {
  const { error } = await service.from("audit_logs").insert({
    organization_id: organizationId, site_id: siteId, actor_id: actorId, action, metadata,
  });
  if (error) console.error("audit_write_failed", error.code);
}

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("origin");
  if (origin && ALLOWED_ORIGINS.length && !ALLOWED_ORIGINS.includes(origin)) return json(403, { error: "origin_not_allowed" });
  if (request.method === "OPTIONS") return json(204, {}, origin);
  try {
    const user = await authenticate(request);
    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/functions\/v1\/dashboard-api/, "") || "/";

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
      const { count: pendingCount, error: pendingError } = await service.from("site_pairings")
        .select("id", { count: "exact", head: true }).eq("created_by", user.id).eq("status", "pending")
        .gt("expires_at", new Date().toISOString());
      if (pendingError) throw new HttpError(500, "pairing_limit_check_failed");
      if ((pendingCount || 0) >= 5) throw new HttpError(429, "too_many_pending_pairings");
      const { count: recentCount, error: recentError } = await service.from("site_pairings")
        .select("id", { count: "exact", head: true }).eq("created_by", user.id)
        .gte("created_at", new Date(Date.now() - 60 * 60 * 1000).toISOString());
      if (recentError) throw new HttpError(500, "pairing_limit_check_failed");
      if ((recentCount || 0) >= 10) throw new HttpError(429, "pairing_rate_limit_exceeded");
      const { data: existing, error: duplicateError } = await service.from("sites")
        .select("id").eq("domain", domain).maybeSingle();
      if (duplicateError) throw new HttpError(500, "site_lookup_failed");
      if (existing) throw new HttpError(409, "site_already_registered");

      const tokenBytes = crypto.getRandomValues(new Uint8Array(24));
      const token = base64url(tokenBytes);
      const expectedTxt = `admin-dashboard-verification=${token}`;
      const tokenHash = await sha256(expectedTxt);
      const { data: site, error: siteError } = await service.from("sites").insert({
        organization_id: organizationId, name, site_url: siteUrl, domain,
        status: "pending_verification", created_by: user.id,
      }).select("id,organization_id,name,site_url,domain,status,created_at").single();
      if (siteError?.code === "23505") throw new HttpError(409, "site_already_registered");
      if (siteError || !site) throw new HttpError(500, "site_create_failed");
      const { data: pairing, error: pairingError } = await service.from("site_pairings").insert({
        site_id: site.id, created_by: user.id, token_hash: tokenHash,
        expires_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      }).select("id,expires_at").single();
      if (pairingError || !pairing) {
        await service.from("sites").delete().eq("id", site.id);
        throw new HttpError(500, "pairing_create_failed");
      }
      const { error: siteMemberError } = await service.from("site_memberships").insert({ site_id: site.id, user_id: user.id, role: "owner" });
      if (siteMemberError) {
        await service.from("site_pairings").delete().eq("id", pairing.id);
        await service.from("sites").delete().eq("id", site.id);
        throw new HttpError(500, "site_membership_create_failed");
      }
      await audit(site.organization_id, site.id, user.id, "site.pairing_started", { domain });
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
      if (pairing.status !== "pending" || new Date(pairing.expires_at).getTime() < Date.now()) {
        throw new HttpError(410, "pairing_expired");
      }
      const site = await requireSite(user.id, pairing.site_id);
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
      const now = new Date().toISOString();
      const { error: pairingUpdateError } = await service.from("site_pairings")
        .update({ status: "verified", verified_at: now }).eq("id", pairing.id).eq("status", "pending");
      if (pairingUpdateError) throw new HttpError(500, "pairing_update_failed");
      const { error: siteUpdateError } = await service.from("sites")
        .update({ status: "verified", verified_at: now, updated_at: now }).eq("id", site.id);
      if (siteUpdateError) throw new HttpError(500, "site_update_failed");
      await audit(site.organization_id, site.id, user.id, "site.domain_verified", { domain: site.domain });
      return json(200, { verified: true, site: { id: site.id, domain: site.domain, status: "verified" } }, origin);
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
