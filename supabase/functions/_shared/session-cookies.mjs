const encoder = new TextEncoder();

export const ACCESS_COOKIE = "__Host-dashboard-access";
export const REFRESH_COOKIE = "__Host-dashboard-refresh";
export const REFRESH_COOKIE_MAX_AGE = 60 * 60 * 24 * 30;

function base64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(
    /=+$/g,
    "",
  );
}

function cookieSameSite(value) {
  const normalized = String(value || "None");
  if (!["None", "Lax", "Strict"].includes(normalized)) {
    throw new TypeError("invalid_cookie_same_site");
  }
  return normalized;
}

function cookieLine(name, value, maxAge, sameSite) {
  const sameSiteValue = cookieSameSite(sameSite);
  const partitioned = sameSiteValue === "None" ? "; Partitioned" : "";
  return name + "=" + encodeURIComponent(value) +
    "; Max-Age=" + Math.max(0, Math.floor(maxAge)) +
    "; Path=/; Secure; HttpOnly; SameSite=" + sameSiteValue + partitioned;
}

export function readCookie(request, name) {
  const raw = request.headers.get("cookie") || "";
  for (const part of raw.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0 || part.slice(0, separator).trim() !== name) continue;
    try {
      const value = decodeURIComponent(part.slice(separator + 1).trim());
      return /^[A-Za-z0-9._~-]{1,4096}$/.test(value) ? value : null;
    } catch {
      return null;
    }
  }
  return null;
}

export function sessionSetCookieHeaders(session, sameSite = "Lax") {
  if (
    !session || typeof session.access_token !== "string" ||
    typeof session.refresh_token !== "string"
  ) {
    throw new TypeError("invalid_auth_session");
  }
  const accessAge = Number.isFinite(session.expires_in)
    ? Math.min(Math.max(Math.floor(session.expires_in), 1), 86400)
    : 3600;
  return [
    cookieLine(ACCESS_COOKIE, session.access_token, accessAge, sameSite),
    cookieLine(
      REFRESH_COOKIE,
      session.refresh_token,
      REFRESH_COOKIE_MAX_AGE,
      sameSite,
    ),
  ];
}

export function clearSessionCookieHeaders(sameSite = "Lax") {
  return [
    cookieLine(ACCESS_COOKIE, "", 0, sameSite),
    cookieLine(REFRESH_COOKIE, "", 0, sameSite),
  ];
}

export async function createCsrfToken(accessToken, secret) {
  if (typeof secret !== "string" || encoder.encode(secret).byteLength < 32) {
    throw new TypeError("dashboard_session_secret_must_be_at_least_32_bytes");
  }
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(accessToken),
  );
  return base64Url(new Uint8Array(signature));
}

export async function verifyCsrfToken(accessToken, suppliedToken, secret) {
  if (typeof suppliedToken !== "string" || suppliedToken.length > 128) {
    return false;
  }
  const expected = await createCsrfToken(accessToken, secret);
  let difference = expected.length ^ suppliedToken.length;
  const length = Math.max(expected.length, suppliedToken.length);
  for (let index = 0; index < length; index += 1) {
    difference |= (expected.charCodeAt(index) || 0) ^
      (suppliedToken.charCodeAt(index) || 0);
  }
  return difference === 0;
}
