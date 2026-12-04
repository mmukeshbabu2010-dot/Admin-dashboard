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

-- Only a domain whose DNS ownership has been verified is globally reserved.
-- Pending challenges are temporary and cannot block the real domain owner.
create unique index if not exists sites_verified_domain_unique
  on public.sites(domain) where status in ('verified','connected','disabled');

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

-- Existing Auth users do not fire the AFTER INSERT trigger retroactively.
-- Give every user without any workspace membership a starter workspace.
with users_without_workspace as (
  select u.id,
    coalesce(nullif(trim(u.raw_user_meta_data->>'organization_name'), ''), 'My workspace') as workspace_name
  from auth.users u
  where not exists (
    select 1 from public.organization_memberships m where m.user_id = u.id
  )
), created_workspaces as (
  insert into public.organizations(name, created_by)
  select workspace_name, id from users_without_workspace
  returning id, created_by
)
insert into public.organization_memberships(organization_id, user_id, role)
select id, created_by, 'owner' from created_workspaces
on conflict (organization_id, user_id) do nothing;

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
drop policy if exists audit_logs_read_org_member on public.audit_logs;
create policy audit_logs_read_org_member on public.audit_logs
for select to authenticated using (
  public.is_org_member(organization_id)
  and (site_id is null or public.is_site_member(site_id))
);

-- No authenticated-client INSERT/UPDATE/DELETE policies are intentionally
-- provided. Mutations go through the Edge Function after explicit checks.
revoke all on public.site_pairings from anon, authenticated;
revoke insert, update, delete on public.organizations, public.organization_memberships,
  public.sites, public.site_memberships, public.audit_logs from anon, authenticated;
grant select on public.organizations, public.organization_memberships,
  public.sites, public.site_memberships, public.audit_logs to authenticated;


-- Pairing creation is one transaction. The per-user advisory lock makes rate
-- limits reliable under concurrent requests; pending domains are not exclusive.
create or replace function public.create_site_pairing(
  p_user_id uuid,
  p_organization_id uuid,
  p_name text,
  p_site_url text,
  p_domain text,
  p_token_hash text,
  p_expires_at timestamptz
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_site public.sites%rowtype;
  v_pairing public.site_pairings%rowtype;
  v_pending_count integer;
  v_recent_count integer;
begin
  if p_user_id is null or p_organization_id is null or p_token_hash !~ '^[a-f0-9]{64}$'
     or p_expires_at <= now() or p_expires_at > now() + interval '20 minutes' then
    raise exception 'invalid_pairing_request' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.organization_memberships
    where organization_id = p_organization_id and user_id = p_user_id and role in ('owner','admin')
  ) then raise exception 'organization_access_denied' using errcode = '42501'; end if;

  perform pg_advisory_xact_lock(hashtextextended('site-pairing:' || p_user_id::text, 0));
  update public.site_pairings set status = 'expired'
    where created_by = p_user_id and status = 'pending' and expires_at <= now();

  select count(*) into v_pending_count from public.site_pairings
    where created_by = p_user_id and status = 'pending' and expires_at > now();
  if v_pending_count >= 5 then raise exception 'too_many_pending_pairings' using errcode = 'P0001'; end if;
  select count(*) into v_recent_count from public.site_pairings
    where created_by = p_user_id and created_at >= now() - interval '1 hour';
  if v_recent_count >= 10 then raise exception 'pairing_rate_limit_exceeded' using errcode = 'P0001'; end if;

  if exists (select 1 from public.sites where domain = p_domain and status in ('verified','connected','disabled')) then
    raise exception 'site_already_registered' using errcode = '23505';
  end if;

  select * into v_site from public.sites
    where domain = p_domain and organization_id = p_organization_id
      and created_by = p_user_id and status = 'pending_verification'
    order by created_at desc limit 1 for update;

  if v_site.id is null then
    insert into public.sites(organization_id, name, site_url, domain, status, created_by)
    values (p_organization_id, p_name, p_site_url, p_domain, 'pending_verification', p_user_id)
    returning * into v_site;
  else
    update public.sites set name = p_name, site_url = p_site_url, updated_at = now()
      where id = v_site.id returning * into v_site;
    update public.site_pairings set status = 'cancelled'
      where site_id = v_site.id and status = 'pending';
  end if;

  insert into public.site_memberships(site_id, user_id, role)
  values (v_site.id, p_user_id, 'owner')
  on conflict (site_id, user_id) do update set role = 'owner';

  insert into public.site_pairings(site_id, created_by, token_hash, expires_at)
  values (v_site.id, p_user_id, p_token_hash, p_expires_at)
  returning * into v_pairing;

  insert into public.audit_logs(organization_id, site_id, actor_id, action, metadata)
  values (p_organization_id, v_site.id, p_user_id, 'site.pairing_started', jsonb_build_object('domain', p_domain));

  return jsonb_build_object(
    'site', jsonb_build_object('id', v_site.id, 'organization_id', v_site.organization_id,
      'name', v_site.name, 'site_url', v_site.site_url, 'domain', v_site.domain,
      'status', v_site.status, 'created_at', v_site.created_at),
    'pairing', jsonb_build_object('id', v_pairing.id, 'expires_at', v_pairing.expires_at)
  );
end;
$$;

-- DNS is checked by the Edge Function. This RPC rechecks current authority and
-- atomically commits pairing status, site status and the audit event.
create or replace function public.verify_site_pairing(p_user_id uuid, p_pairing_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_pairing public.site_pairings%rowtype;
  v_site public.sites%rowtype;
begin
  select p.* into v_pairing from public.site_pairings p
    where p.id = p_pairing_id and p.created_by = p_user_id for update;
  if v_pairing.id is null then raise exception 'pairing_not_found' using errcode = 'P0002'; end if;
  select * into v_site from public.sites where id = v_pairing.site_id for update;
  if v_site.id is null then raise exception 'site_not_found' using errcode = 'P0002'; end if;

  if v_pairing.status = 'verified' and v_site.status in ('verified','connected') then
    return jsonb_build_object('verified', true, 'site', jsonb_build_object('id', v_site.id, 'domain', v_site.domain, 'status', v_site.status));
  end if;
  if v_pairing.status not in ('pending','verified') or
     (v_pairing.status = 'pending' and v_pairing.expires_at <= now()) then
    raise exception 'pairing_expired' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.organization_memberships
      where organization_id = v_site.organization_id and user_id = p_user_id and role in ('owner','admin'))
     or not exists (select 1 from public.site_memberships
      where site_id = v_site.id and user_id = p_user_id and role in ('owner','admin')) then
    raise exception 'pairing_authority_revoked' using errcode = '42501';
  end if;
  if v_site.status <> 'pending_verification' then
    raise exception 'site_not_pending_verification' using errcode = 'P0001';
  end if;

  -- A previously verified challenge with a still-pending site is a recoverable
  -- legacy partial state. Its DNS proof was accepted before this RPC.
  if v_pairing.status = 'pending' then
    update public.site_pairings set status = 'verified', verified_at = now()
      where id = v_pairing.id and status = 'pending';
  end if;
  update public.sites set status = 'verified', verified_at = now(), updated_at = now()
    where id = v_site.id and status = 'pending_verification';
  insert into public.audit_logs(organization_id, site_id, actor_id, action, metadata)
  values (v_site.organization_id, v_site.id, p_user_id,
    case when v_pairing.status = 'verified' then 'site.domain_verification_recovered' else 'site.domain_verified' end,
    jsonb_build_object('domain', v_site.domain));

  return jsonb_build_object('verified', true, 'site', jsonb_build_object('id', v_site.id, 'domain', v_site.domain, 'status', 'verified'));
end;
$$;

-- Call with service_role before deleting an Auth user. The replacement must
-- already be an admin of every affected workspace; ownership is transferred
-- before Auth's cascading membership deletion can remove the old owner.
create or replace function public.prepare_user_offboarding(p_user_id uuid, p_transfer_to uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_org record;
  v_site record;
  v_count integer := 0;
begin
  if current_setting('request.jwt.claim.role', true) is distinct from 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;
  if p_user_id is null or p_transfer_to is null or p_user_id = p_transfer_to then
    raise exception 'invalid_offboarding_transfer' using errcode = '22023';
  end if;

  for v_org in
    select distinct o.id, o.created_by from public.organizations o
    left join public.organization_memberships m on m.organization_id = o.id
    where o.created_by = p_user_id or (m.user_id = p_user_id and m.role = 'owner')
  loop
    if not exists (select 1 from public.organization_memberships
      where organization_id = v_org.id and user_id = p_transfer_to and role in ('owner','admin')) then
      raise exception 'replacement_workspace_admin_required' using errcode = '42501';
    end if;
    update public.organizations set created_by = p_transfer_to where id = v_org.id and created_by = p_user_id;
    update public.organization_memberships set role = 'admin'
      where organization_id = v_org.id and user_id = p_user_id and role = 'owner';
    update public.organization_memberships set role = 'owner'
      where organization_id = v_org.id and user_id = p_transfer_to;
    insert into public.audit_logs(organization_id, actor_id, action, metadata)
      values (v_org.id, null, 'account.ownership_transferred', jsonb_build_object('from_user_id', p_user_id, 'to_user_id', p_transfer_to));
    v_count := v_count + 1;
  end loop;

  for v_site in
    select distinct s.id, s.organization_id from public.sites s
    left join public.site_memberships m on m.site_id = s.id
    where s.created_by = p_user_id or (m.user_id = p_user_id and m.role = 'owner')
  loop
    if not exists (select 1 from public.organization_memberships
      where organization_id = v_site.organization_id and user_id = p_transfer_to and role in ('owner','admin')) then
      raise exception 'replacement_workspace_admin_required' using errcode = '42501';
    end if;
    update public.sites set created_by = p_transfer_to where id = v_site.id and created_by = p_user_id;
    update public.site_memberships set role = 'admin'
      where site_id = v_site.id and user_id = p_user_id and role = 'owner';
    insert into public.site_memberships(site_id, user_id, role)
      values (v_site.id, p_transfer_to, 'owner')
      on conflict (site_id, user_id) do update set role = 'owner';
    v_count := v_count + 1;
  end loop;

  return jsonb_build_object('prepared', true, 'transferred_records', v_count);
end;
$$;

revoke all on function public.create_site_pairing(uuid,uuid,text,text,text,text,timestamptz) from public, anon, authenticated;
revoke all on function public.verify_site_pairing(uuid,uuid) from public, anon, authenticated;
revoke all on function public.prepare_user_offboarding(uuid,uuid) from public, anon, authenticated;
grant execute on function public.create_site_pairing(uuid,uuid,text,text,text,text,timestamptz) to service_role;
grant execute on function public.verify_site_pairing(uuid,uuid) to service_role;
grant execute on function public.prepare_user_offboarding(uuid,uuid) to service_role;