-- Role-based access. Replaces the 0001 policies, which only checked tenant membership.
--
-- Table                         Read                                      Direct write
-- memberships                   own row; owner, admin see all             - (service role)
-- branches, warehouses          every member                              owner, admin
-- categories, products, barcodes every member                             owner, admin, manager
-- customers                     owner, admin, manager, cashier, accounting owner, admin, manager;
--                                                                         cashier may add with credit limit 0
-- suppliers                     owner, admin, manager, warehouse, accounting owner, admin, manager
-- sales + items                 owner, admin, manager, accounting;        owner, admin, manager;
--                               cashier: own sales only                   cashier: own sales (drafts only)
-- purchase_orders + items       owner, admin, manager, warehouse, accounting owner, admin, manager (drafts only)
-- inventory_balances            every role except hr                      - (posting RPC)
-- inventory_movements           owner, admin, manager, warehouse, accounting - (posting RPC)
-- inventory_cost_layers         owner, admin, manager, accounting         - (posting RPC)
-- chart_of_accounts             owner, admin, manager, accounting         owner, admin, accounting
-- journal_entries + lines       owner, admin, manager, accounting         owner, admin, accounting (drafts only)
-- audit_logs                    owner, admin                              - (service role / RPC)
--
-- Posting or voiding a document must go through a trusted SECURITY DEFINER RPC, so that
-- status, stock and journals always change together. As in 0001, clients cannot delete rows.

-- Tenants in which the caller holds one of the given roles. Policies wrap it in
-- array(select ...) so it runs once per query instead of once per row.
create or replace function ezyerp.tenants_with_role(variadic roles ezyerp.app_role[])
returns setof uuid language sql stable security definer set search_path = ezyerp
as $$ select m.tenant_id from ezyerp.memberships m
      where m.user_id = auth.uid() and m.is_active and m.role = any(roles) $$;
revoke all on function ezyerp.tenants_with_role(ezyerp.app_role[]) from public, anon;
grant execute on function ezyerp.tenants_with_role(ezyerp.app_role[]) to authenticated;

do $$
declare
  t text;
  p text;
  r record;
begin
  -- Policies are combined with OR, so the broad 0001 policies have to go.
  foreach t in array array[
    'memberships','branches','warehouses','product_categories','products','product_barcodes',
    'customers','suppliers','inventory_balances','inventory_movements','inventory_cost_layers',
    'sales','sale_items','purchase_orders','purchase_items','chart_of_accounts',
    'journal_entries','journal_lines','audit_logs'
  ] loop
    foreach p in array array['tenant_select','tenant_insert','tenant_update','role_select','role_insert','role_insert_cashier','role_update'] loop
      execute format('drop policy if exists %I on ezyerp.%I', p, t);
    end loop;
  end loop;

  -- Tables whose access depends on the role alone.
  for r in select * from (values
    ('branches',             'owner,admin,manager,cashier,warehouse,hr,accounting', 'owner,admin'),
    ('warehouses',           'owner,admin,manager,cashier,warehouse,hr,accounting', 'owner,admin'),
    ('product_categories',   'owner,admin,manager,cashier,warehouse,hr,accounting', 'owner,admin,manager'),
    ('products',             'owner,admin,manager,cashier,warehouse,hr,accounting', 'owner,admin,manager'),
    ('product_barcodes',     'owner,admin,manager,cashier,warehouse,hr,accounting', 'owner,admin,manager'),
    ('customers',            'owner,admin,manager,cashier,accounting',              'owner,admin,manager'),
    ('suppliers',            'owner,admin,manager,warehouse,accounting',            'owner,admin,manager'),
    ('inventory_balances',   'owner,admin,manager,cashier,warehouse,accounting',    null),
    ('inventory_movements',  'owner,admin,manager,warehouse,accounting',            null),
    ('inventory_cost_layers','owner,admin,manager,accounting',                      null),
    ('purchase_orders',      'owner,admin,manager,warehouse,accounting',            null),
    ('chart_of_accounts',    'owner,admin,manager,accounting',                      'owner,admin,accounting'),
    ('journal_entries',      'owner,admin,manager,accounting',                      null),
    ('audit_logs',           'owner,admin',                                         null)
  ) as v(tbl, readers, writers) loop
    execute format(
      'create policy role_select on ezyerp.%I for select to authenticated
         using (tenant_id = any(array(select ezyerp.tenants_with_role(variadic %L::ezyerp.app_role[]))))',
      r.tbl, '{' || r.readers || '}');
    if r.writers is not null then
      execute format(
        'create policy role_insert on ezyerp.%I for insert to authenticated
           with check (tenant_id = any(array(select ezyerp.tenants_with_role(variadic %L::ezyerp.app_role[]))))',
        r.tbl, '{' || r.writers || '}');
      execute format(
        'create policy role_update on ezyerp.%1$I for update to authenticated
           using (tenant_id = any(array(select ezyerp.tenants_with_role(variadic %2$L::ezyerp.app_role[]))))
           with check (tenant_id = any(array(select ezyerp.tenants_with_role(variadic %2$L::ezyerp.app_role[]))))',
        r.tbl, '{' || r.writers || '}');
    end if;
  end loop;
end $$;

create policy role_select on ezyerp.memberships for select to authenticated using (
  (user_id = auth.uid() and is_active)
  or tenant_id = any(array(select ezyerp.tenants_with_role('owner','admin')))
);

-- Cashiers can register a walk-in customer, but not hand out credit.
create policy role_insert_cashier on ezyerp.customers for insert to authenticated with check (
  credit_limit = 0 and tenant_id = any(array(select ezyerp.tenants_with_role('cashier')))
);

-- Sales. The creator is always the signed-in user.
alter table ezyerp.sales alter column created_by set default auth.uid();
create policy role_select on ezyerp.sales for select to authenticated using (
  tenant_id = any(array(select ezyerp.tenants_with_role('owner','admin','manager','accounting')))
  or (created_by = auth.uid() and tenant_id = any(array(select ezyerp.tenants_with_role('cashier'))))
);
create policy role_insert on ezyerp.sales for insert to authenticated with check (
  status = 'draft' and created_by = auth.uid()
  and tenant_id = any(array(select ezyerp.tenants_with_role('owner','admin','manager','cashier')))
);
create policy role_update on ezyerp.sales for update to authenticated
  using (status = 'draft' and (
    tenant_id = any(array(select ezyerp.tenants_with_role('owner','admin','manager')))
    or (created_by = auth.uid() and tenant_id = any(array(select ezyerp.tenants_with_role('cashier'))))
  ))
  with check (status = 'draft' and (
    tenant_id = any(array(select ezyerp.tenants_with_role('owner','admin','manager')))
    or (created_by = auth.uid() and tenant_id = any(array(select ezyerp.tenants_with_role('cashier'))))
  ));

create policy role_insert on ezyerp.purchase_orders for insert to authenticated with check (
  status = 'draft' and tenant_id = any(array(select ezyerp.tenants_with_role('owner','admin','manager')))
);
create policy role_update on ezyerp.purchase_orders for update to authenticated
  using (status = 'draft' and tenant_id = any(array(select ezyerp.tenants_with_role('owner','admin','manager'))))
  with check (status = 'draft' and tenant_id = any(array(select ezyerp.tenants_with_role('owner','admin','manager'))));

alter table ezyerp.journal_entries alter column created_by set default auth.uid();
create policy role_insert on ezyerp.journal_entries for insert to authenticated with check (
  status = 'draft' and created_by = auth.uid()
  and tenant_id = any(array(select ezyerp.tenants_with_role('owner','admin','accounting')))
);
create policy role_update on ezyerp.journal_entries for update to authenticated
  using (status = 'draft' and tenant_id = any(array(select ezyerp.tenants_with_role('owner','admin','accounting'))))
  with check (status = 'draft' and tenant_id = any(array(select ezyerp.tenants_with_role('owner','admin','accounting'))));

-- Document lines follow their header: the subquery is itself limited by the header's
-- policies, so a line is readable when its document is, and writable while it is a draft.
do $$
declare r record;
begin
  for r in select * from (values
    ('sale_items',     'sales',           'sale_id',     'owner,admin,manager,cashier'),
    ('purchase_items', 'purchase_orders', 'purchase_id', 'owner,admin,manager'),
    ('journal_lines',  'journal_entries', 'journal_id',  'owner,admin,accounting')
  ) as v(tbl, header, fk, writers) loop
    execute format(
      'create policy role_select on ezyerp.%1$I for select to authenticated using (
         exists (select 1 from ezyerp.%2$I h where h.tenant_id = %1$I.tenant_id and h.id = %1$I.%3$I))',
      r.tbl, r.header, r.fk);
    execute format(
      'create policy role_insert on ezyerp.%1$I for insert to authenticated with check (
         tenant_id = any(array(select ezyerp.tenants_with_role(variadic %4$L::ezyerp.app_role[])))
         and exists (select 1 from ezyerp.%2$I h where h.tenant_id = %1$I.tenant_id and h.id = %1$I.%3$I and h.status = ''draft''))',
      r.tbl, r.header, r.fk, '{' || r.writers || '}');
    execute format(
      'create policy role_update on ezyerp.%1$I for update to authenticated
         using (tenant_id = any(array(select ezyerp.tenants_with_role(variadic %4$L::ezyerp.app_role[])))
           and exists (select 1 from ezyerp.%2$I h where h.tenant_id = %1$I.tenant_id and h.id = %1$I.%3$I and h.status = ''draft''))
         with check (tenant_id = any(array(select ezyerp.tenants_with_role(variadic %4$L::ezyerp.app_role[])))
           and exists (select 1 from ezyerp.%2$I h where h.tenant_id = %1$I.tenant_id and h.id = %1$I.%3$I and h.status = ''draft''))',
      r.tbl, r.header, r.fk, '{' || r.writers || '}');
  end loop;
end $$;

-- What the dashboard may show. RLS hides rows silently, so without this a cashier would see
-- a cost of zero and a 100% margin. Keep in step with the read policies above.
create or replace function ezyerp.dashboard_access(p_tenant uuid)
returns jsonb language sql stable security invoker set search_path = ezyerp
as $$ select jsonb_build_object(
  'sales',     p_tenant in (select tenants_with_role('owner','admin','manager','accounting','cashier')),
  'allSales',  p_tenant in (select tenants_with_role('owner','admin','manager','accounting')),
  'financials',p_tenant in (select tenants_with_role('owner','admin','manager','accounting')),
  'stock',     p_tenant in (select tenants_with_role('owner','admin','manager','cashier','warehouse','accounting')),
  'purchases', p_tenant in (select tenants_with_role('owner','admin','manager','warehouse','accounting'))
) $$;
revoke all on function ezyerp.dashboard_access(uuid) from public, anon;
grant execute on function ezyerp.dashboard_access(uuid) to authenticated;
