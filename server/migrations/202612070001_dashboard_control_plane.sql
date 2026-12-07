-- Provider-neutral dashboard control-plane schema.
-- User IDs are opaque identifiers from the independently selected identity provider.
-- Connected website content remains in each website's own application database.

create table if not exists dashboard_workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  created_by text not null check (char_length(created_by) between 1 and 255),
  created_at timestamptz not null default now()
);

create table if not exists dashboard_workspace_memberships (
  workspace_id uuid not null references dashboard_workspaces(id) on delete cascade,
  user_id text not null check (char_length(user_id) between 1 and 255),
  role text not null check (role in ('owner','admin','editor','viewer')),
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create table if not exists dashboard_sites (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references dashboard_workspaces(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  site_url text not null,
  domain text not null,
  status text not null default 'pending_verification'
    check (status in ('pending_verification','verified','connected','disabled')),
  created_by text not null check (char_length(created_by) between 1 and 255),
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists dashboard_sites_verified_domain_unique
  on dashboard_sites(domain) where status in ('verified','connected','disabled');
create index if not exists dashboard_sites_workspace_status_idx
  on dashboard_sites(workspace_id, status);

create table if not exists dashboard_site_memberships (
  site_id uuid not null references dashboard_sites(id) on delete cascade,
  user_id text not null check (char_length(user_id) between 1 and 255),
  role text not null check (role in ('owner','admin','editor','viewer')),
  created_at timestamptz not null default now(),
  primary key (site_id, user_id)
);
create index if not exists dashboard_site_memberships_user_idx
  on dashboard_site_memberships(user_id, site_id);

create table if not exists dashboard_audit_events (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references dashboard_workspaces(id) on delete cascade,
  site_id uuid references dashboard_sites(id) on delete set null,
  actor_id text,
  action text not null check (char_length(action) between 1 and 120),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists dashboard_audit_events_workspace_created_idx
  on dashboard_audit_events(workspace_id, created_at desc);
