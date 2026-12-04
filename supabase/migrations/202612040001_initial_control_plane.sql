-- Universal Admin Dashboard: tenant and site control plane.
-- Apply with: supabase db push. No provider credentials are stored in this schema.
create extension if not exists pgcrypto;

create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);

create table if not exists public.organization_memberships (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','admin','editor','viewer')),
  created_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);

create table if not exists public.sites (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  site_url text not null,
  domain text not null,
  status text not null default 'pending_verification' check (status in ('pending_verification','verified','connected','disabled')),
  created_by uuid not null references auth.users(id) on delete restrict,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (domain),
  unique (id, organization_id)
);

create table if not exists public.site_memberships (
  site_id uuid not null references public.sites(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','admin','editor','viewer')),
  created_at timestamptz not null default now(),
  primary key (site_id, user_id)
);

-- Pairing secrets are hashes only and are never exposed through client-side RLS.
create table if not exists public.site_pairings (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.sites(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade,
  token_hash text not null,
  status text not null default 'pending' check (status in ('pending','verified','expired','cancelled')),
  expires_at timestamptz not null,
  verified_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  site_id uuid references public.sites(id) on delete set null,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null check (char_length(action) between 1 and 120),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists organization_memberships_user_idx on public.organization_memberships(user_id, organization_id);
create index if not exists site_memberships_user_idx on public.site_memberships(user_id, site_id);
create index if not exists sites_org_status_idx on public.sites(organization_id, status);
create index if not exists site_pairings_pending_idx on public.site_pairings(site_id, expires_at) where status='pending';
create index if not exists audit_logs_org_created_idx on public.audit_logs(organization_id, created_at desc);

-- Every new account receives a private starter organization. The user can later
-- invite others through a separately authorized invitation workflow.
create or replace function public.bootstrap_new_user_organization()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare org_id uuid;
begin
  insert into public.organizations(name, created_by)
  values (coalesce(nullif(trim(new.raw_user_meta_data->>'organization_name'), ''), 'My workspace'), new.id)
  returning id into org_id;
  insert into public.organization_memberships(organization_id, user_id, role)
  values (org_id, new.id, 'owner');
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_create_org on auth.users;
create trigger on_auth_user_created_create_org
after insert on auth.users
for each row execute procedure public.bootstrap_new_user_organization();
revoke all on function public.bootstrap_new_user_organization() from public, anon, authenticated;

alter table public.organizations enable row level security;
alter table public.organization_memberships enable row level security;
alter table public.sites enable row level security;
alter table public.site_memberships enable row level security;
alter table public.site_pairings enable row level security;
alter table public.audit_logs enable row level security;

-- SECURITY DEFINER predicates avoid recursive RLS evaluation when one
-- membership policy needs to inspect another membership row.
create or replace function public.is_org_member(p_org_id uuid)
returns boolean language sql stable security definer
set search_path = public, pg_temp set row_security = off
as $$ select exists (select 1 from public.organization_memberships m where m.organization_id=p_org_id and m.user_id=auth.uid()); $$;

create or replace function public.is_org_admin(p_org_id uuid)
returns boolean language sql stable security definer
set search_path = public, pg_temp set row_security = off
as $$ select exists (select 1 from public.organization_memberships m where m.organization_id=p_org_id and m.user_id=auth.uid() and m.role in ('owner','admin')); $$;

create or replace function public.is_site_member(p_site_id uuid)
returns boolean language sql stable security definer
set search_path = public, pg_temp set row_security = off
as $$ select exists (select 1 from public.site_memberships m where m.site_id=p_site_id and m.user_id=auth.uid()); $$;

create or replace function public.is_site_admin(p_site_id uuid)
returns boolean language sql stable security definer
set search_path = public, pg_temp set row_security = off
as $$ select exists (select 1 from public.site_memberships m where m.site_id=p_site_id and m.user_id=auth.uid() and m.role in ('owner','admin')); $$;

revoke all on function public.is_org_member(uuid), public.is_org_admin(uuid),
  public.is_site_member(uuid), public.is_site_admin(uuid) from public, anon;
grant execute on function public.is_org_member(uuid), public.is_org_admin(uuid),
  public.is_site_member(uuid), public.is_site_admin(uuid) to authenticated, service_role;

create policy organizations_read_member on public.organizations
for select to authenticated using (public.is_org_member(id));
create policy organization_memberships_read_member on public.organization_memberships
for select to authenticated using (user_id=auth.uid() or public.is_org_admin(organization_id));
create policy sites_read_site_member on public.sites
for select to authenticated using (
  public.is_site_member(id) and public.is_org_member(organization_id)
);
create policy site_memberships_read_site_admin on public.site_memberships
for select to authenticated using (user_id=auth.uid() or public.is_site_admin(site_id));
create policy audit_logs_read_org_member on public.audit_logs
for select to authenticated using (public.is_org_member(organization_id));

-- No authenticated-client INSERT/UPDATE/DELETE policies are intentionally
-- provided. Mutations go through the Edge Function after explicit checks.
revoke all on public.site_pairings from anon, authenticated;
revoke insert, update, delete on public.organizations, public.organization_memberships,
  public.sites, public.site_memberships, public.audit_logs from anon, authenticated;
grant select on public.organizations, public.organization_memberships,
  public.sites, public.site_memberships, public.audit_logs to authenticated;
