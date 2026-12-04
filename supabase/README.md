# Optional Supabase control-plane reference

This folder contains one optional implementation for dashboard identity and workspace/site metadata. **It is not a required backend for the Universal Admin Dashboard, and it is not the backend used by every customer website.** A website may use Supabase, Firebase, Cloudflare or any custom/self-hosted backend independently.

Use this reference only if you choose Supabase for the dashboard's own control plane. If your dashboard deployment uses another identity/database provider, implement the same workspace/site metadata and authorization contract with that provider instead.

## What this optional implementation provides

- Supabase Auth account-to-workspace bootstrap.
- Tenant/site membership tables, row-level security and audit records.
- Authenticated site listing and DNS TXT domain ownership verification.
- A control API that does not proxy arbitrary website URLs or expose write-capable site modules.

## Prerequisites

- A Supabase project (free-tier availability and limits may change).
- Supabase CLI.
- An HTTPS dashboard deployment.

## Configure and deploy (only if choosing Supabase)

1. Link this repository: `supabase link --project-ref YOUR_PROJECT_REF`.
2. Apply the schema: `supabase db push`.
3. Configure server-side secrets:

   ```sh
   supabase secrets set SUPABASE_URL="https://YOUR_PROJECT_REF.supabase.co"
   supabase secrets set SUPABASE_ANON_KEY="YOUR_PUBLIC_ANON_KEY"
   supabase secrets set SUPABASE_SERVICE_ROLE_KEY="YOUR_SERVICE_ROLE_KEY"
   supabase secrets set DASHBOARD_ALLOWED_ORIGINS="https://your-dashboard.example"
   ```

4. Deploy: `supabase functions deploy dashboard-api`.
5. Configure Auth confirmation and redirect URLs.
6. Use the Supabase Auth access token for this optional control-plane API.

Never commit the service-role key. It is not a site-provider key and must not be shared with customer websites.

## Initial API

- `GET /sites` — list sites the signed-in user has explicit membership for.
- `GET /organizations` — list workspaces.
- `POST /pairings` — create a pending site and DNS TXT challenge.
- `POST /pairings/:pairingId/verify` — verify DNS ownership.
- `GET /sites/:siteId/capabilities` — currently empty until a signed adapter handshake exists.
- `GET /sites/:siteId/health` — reports registration/verification state only.

DNS verification proves control of a DNS zone; it does not prove an adapter is installed or enable website editing. The optional control-plane API is not connected to the static dashboard UI yet.
