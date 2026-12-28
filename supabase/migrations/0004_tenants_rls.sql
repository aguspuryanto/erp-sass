-- 0001 left ezyerp.tenants without row level security while granting full access to
-- authenticated, so any signed-in user could read, change or delete every tenant.
-- Members may now read their own tenant only. Creating and changing tenants stays with
-- trusted server-side code using the service role key, which bypasses RLS.
alter table ezyerp.tenants enable row level security;

drop policy if exists tenant_select on ezyerp.tenants;
create policy tenant_select on ezyerp.tenants
  for select to authenticated using (ezyerp.is_tenant_member(id));

revoke all on ezyerp.tenants from public, anon, authenticated;
grant select on ezyerp.tenants to authenticated;
