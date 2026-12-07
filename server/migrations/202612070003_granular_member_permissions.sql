-- Granular workspace and per-website member authorization.
-- Empty policies preserve the existing role behavior until an owner assigns a custom policy.
alter table dashboard_workspace_memberships
  add column if not exists permissions jsonb not null default '{}'::jsonb,
  add column if not exists status text not null default 'active'
    check (status in ('active', 'suspended'));

alter table dashboard_site_memberships
  add column if not exists permissions jsonb not null default '{}'::jsonb,
  add column if not exists status text not null default 'active'
    check (status in ('active', 'suspended'));

create index if not exists dashboard_workspace_memberships_status_idx
  on dashboard_workspace_memberships(workspace_id, status);
create index if not exists dashboard_site_memberships_status_idx
  on dashboard_site_memberships(site_id, status);
