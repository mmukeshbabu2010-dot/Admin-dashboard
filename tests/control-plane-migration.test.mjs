import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const sql = fs.readFileSync(new URL("../supabase/migrations/202612040001_initial_control_plane.sql", import.meta.url), "utf8");
const edge = fs.readFileSync(new URL("../supabase/functions/dashboard-api/index.ts", import.meta.url), "utf8");

test("pending DNS challenges do not reserve a domain globally", () => {
  assert.match(sql, /sites_verified_domain_unique[\s\S]*?where status in \('verified','connected','disabled'\)/i);
  assert.doesNotMatch(sql, /domain text not null,[\s\S]{0,120}unique \(domain\)/i);
});

test("existing Auth users without a workspace are backfilled", () => {
  assert.match(sql, /users_without_workspace[\s\S]*?from auth\.users[\s\S]*?created_workspaces/i);
});

test("pairing creation and verification commit audit events transactionally", () => {
  assert.match(sql, /create or replace function public\.create_site_pairing/i);
  assert.match(sql, /create or replace function public\.verify_site_pairing/i);
  assert.match(sql, /site\.pairing_started/);
  assert.match(sql, /site\.domain_verified/);
  assert.match(edge, /service\.rpc\("create_site_pairing"/);
  assert.match(edge, /service\.rpc\("verify_site_pairing"/);
  assert.match(edge, /recoverVerifiedPairing/);
  assert.match(sql, /domain_verification_recovered/);
});

test("site audit rows require site membership and owner offboarding is privileged", () => {
  assert.match(sql, /site_id is null or public\.is_site_member\(site_id\)/);
  assert.match(sql, /prepare_user_offboarding/);
  assert.match(sql, /grant execute on function public\.prepare_user_offboarding\(uuid,uuid\) to service_role/i);
  assert.match(edge, /if \(origin && !ALLOWED_ORIGINS\.includes\(origin\)\)/);
});
