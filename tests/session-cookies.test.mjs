import test from "node:test";
import assert from "node:assert/strict";
import {
  ACCESS_COOKIE, REFRESH_COOKIE, clearSessionCookieHeaders, createCsrfToken,
  readCookie, sessionSetCookieHeaders, verifyCsrfToken,
} from "../supabase/functions/_shared/session-cookies.mjs";

const secret = "a-test-only-secret-with-at-least-32-bytes";

test("session cookies are host-only, Secure, HttpOnly and scoped to the host", () => {
  const cookies = sessionSetCookieHeaders({ access_token: "access.jwt.token", refresh_token: "refresh_token_123", expires_in: 3600 });
  assert.equal(cookies.length, 2);
  assert.ok(cookies[0].startsWith(ACCESS_COOKIE + "="));
  assert.ok(cookies[1].startsWith(REFRESH_COOKIE + "="));
  for (const cookie of cookies) {
    assert.match(cookie, /; Path=\//);
    assert.match(cookie, /; Secure/);
    assert.match(cookie, /; HttpOnly/);
    assert.match(cookie, /; SameSite=Lax/);
    assert.doesNotMatch(cookie, /; Domain=/i);
    assert.doesNotMatch(cookie, /; Partitioned/);
  }
  const crossSiteCookies = sessionSetCookieHeaders({ access_token: "access.jwt.token", refresh_token: "refresh_token_123", expires_in: 3600 }, "None");
  assert.ok(crossSiteCookies.every((cookie) => cookie.includes("SameSite=None") && cookie.includes("; Partitioned")));
});

test("session cookie reader accepts only the named, syntactically safe cookie", () => {
  const request = new Request("https://api.example.test", { headers: { cookie: "other=x; " + ACCESS_COOKIE + "=access.jwt.token; " + REFRESH_COOKIE + "=refresh_123" } });
  assert.equal(readCookie(request, ACCESS_COOKIE), "access.jwt.token");
  assert.equal(readCookie(request, REFRESH_COOKIE), "refresh_123");
  assert.equal(readCookie(request, "missing"), null);
});

test("logout clears both session cookies using matching attributes", () => {
  const cookies = clearSessionCookieHeaders();
  assert.equal(cookies.length, 2);
  assert.ok(cookies.every((cookie) => cookie.includes("Max-Age=0") && cookie.includes("Secure") && cookie.includes("HttpOnly") && cookie.includes("SameSite=Lax")));
  const crossSiteCookies = clearSessionCookieHeaders("None");
  assert.ok(crossSiteCookies.every((cookie) => cookie.includes("SameSite=None") && cookie.includes("Partitioned")));
});

test("CSRF token is session-bound and verified without storing it server-side", async () => {
  const token = await createCsrfToken("access-token-one", secret);
  assert.equal(await verifyCsrfToken("access-token-one", token, secret), true);
  assert.equal(await verifyCsrfToken("access-token-two", token, secret), false);
  assert.equal(await verifyCsrfToken("access-token-one", token + "x", secret), false);
  assert.equal(await verifyCsrfToken("access-token-one", "", secret), false);
});

test("CSRF secret must contain at least 32 UTF-8 bytes", async () => {
  await assert.rejects(createCsrfToken("access", "too-short"), /at_least_32_bytes/);
});
