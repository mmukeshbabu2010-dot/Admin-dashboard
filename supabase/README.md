# Supabase backend setup

This repository now includes a **backend foundation**, not a complete live website-control service. It provides account-to-workspace bootstrap, tenant/site membership tables, row-level security, audit records, authenticated site listing, and DNS TXT domain ownership verification. It deliberately does not yet proxy arbitrary website URLs or expose write-capable site modules.

## Prerequisites

- A Supabase project (the free tier is sufficient for initial testing; limits may change).
- Supabase CLI installed locally.
- A dashboard deployment served over HTTPS.

## Configure and deploy

1. Link this repository to your Supabase project: `supabase link --project-ref YOUR_PROJECT_REF`.
2. Apply the schema: `supabase db push`.
3. Configure Edge Function secrets (never commit these values):

   ```sh
   supabase secrets set SUPABASE_URL="https://YOUR_PROJECT_REF.supabase.co"
   supabase secrets set SUPABASE_ANON_KEY="YOUR_PUBLIC_ANON_KEY"
   supabase secrets set SUPABASE_SERVICE_ROLE_KEY="YOUR_SERVICE_ROLE_KEY"
   supabase secrets set DASHBOARD_ALLOWED_ORIGINS="https://your-dashboard.example"
   ```

4. Deploy the API: `supabase functions deploy dashboard-api`.
5. Enable email confirmation and configure the Auth redirect URLs for your dashboard domain in Supabase Auth settings.
6. Use the Supabase Auth access token as `Authorization: Bearer <access_token>` when calling the function. The Supabase project URL and anon key may be used by the browser auth client; the service-role key must remain a server-side secret.

The function URL is `https://YOUR_PROJECT_REF.supabase.co/functions/v1/dashboard-api`.

## Initial API

- `GET /sites` — list sites the signed-in user has an explicit site membership for.
- `GET /organizations` — list workspaces the signed-in user belongs to.
- `POST /pairings` — create a pending site and DNS challenge. JSON: `{ "organizationId": "...", "name": "My site", "url": "https://example.com" }`.
- `POST /pairings/:pairingId/verify` — check the DNS TXT challenge and mark the domain verified.
- `GET /sites/:siteId/capabilities` — currently returns an empty capability map and `connected: false` until a signed adapter handshake is implemented.
- `GET /sites/:siteId/health` — reports verification/connection state, not upstream health.

The pairing response returns a TXT record name and value. Add that exact TXT record at your DNS provider, wait for DNS propagation, then call the verify route. Challenges expire after 15 minutes. A user may have at most five unexpired pending challenges and ten new challenges per hour. A domain can belong to only one workspace in this initial model. Only public HTTPS domains are accepted; localhost, private-style suffixes, IP addresses, URL credentials, custom ports, paths, query strings and fragments are rejected.

## Security boundaries and limitations

- Supabase Auth verifies identity; the Edge Function independently checks organization and site memberships before privileged service-role queries.
- RLS allows authenticated users to read only their own workspace/site membership scope. Client-side table writes are revoked; mutations go through the Edge Function.
- Pairing token hashes are stored in the database; the plaintext challenge is returned once.
- DNS TXT verification proves control of the domain's DNS zone. It does **not** prove that a compatible website adapter is installed.
- No adapter secret, arbitrary upstream URL, provider credential, or deployment token is stored or forwarded by this version.
- No real pages/products/orders write routes are enabled. Capability maps remain empty until an authenticated, signed adapter protocol is built and tested.
- Configure an explicit origin allowlist. Add rate limiting at the gateway before public launch. Test cross-tenant access denial and database policies in a non-production project before relying on this service.
- The existing browser demo mode remains separate and is not made production-safe by adding this backend.
