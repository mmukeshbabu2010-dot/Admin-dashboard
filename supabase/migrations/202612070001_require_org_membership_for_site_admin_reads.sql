-- Keep historical migrations immutable and apply the authorization fix as a
-- forward-only migration so already-provisioned environments receive it.
create or replace function public.is_site_admin_in_org(p_site_id uuid)
returns boolean language sql stable security definer
set search_path = public, pg_temp set row_security = off
as $$
  select exists (
    select 1
    from public.site_memberships sm
    join public.sites s on s.id = sm.site_id
    join public.organization_memberships om on om.organization_id = s.organization_id
    where sm.site_id = p_site_id
      and sm.user_id = auth.uid()
      and sm.role in ('owner','admin')
      and om.user_id = auth.uid()
  );
$$;

revoke all on function public.is_site_admin_in_org(uuid) from public, anon;
grant execute on function public.is_site_admin_in_org(uuid) to authenticated, service_role;

drop policy if exists site_memberships_read_site_admin on public.site_memberships;
create policy site_memberships_read_site_admin on public.site_memberships
for select to authenticated using (
  user_id = auth.uid() or public.is_site_admin_in_org(site_id)
);
