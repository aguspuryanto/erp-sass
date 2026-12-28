-- Dashboard aggregates. Computed in SQL so totals are not cut off by the API row limit.

-- Marks which accounts make up the "Kas & Bank" balance.
alter table ezyerp.chart_of_accounts
  add column if not exists is_cash_bank boolean not null default false;

create index if not exists sales_tenant_created_idx on ezyerp.sales(tenant_id, created_at desc);
create index if not exists purchase_orders_tenant_created_idx on ezyerp.purchase_orders(tenant_id, created_at desc);
create index if not exists sale_movements_source_idx on ezyerp.inventory_movements(tenant_id, source_id)
  where movement_type = 'sale';

-- SECURITY INVOKER: row level security still limits every query to the caller's tenants.
-- Contract for the sales posting RPC: write one 'sale' movement per product with
-- source_id = sales.id, a negative quantity_delta, and unit_cost = the FIFO cost per unit.
-- Sales figures exclude tax so that gross profit = sales - cogs.
create or replace function ezyerp.dashboard_summary(p_tenant uuid)
returns jsonb
language sql stable security invoker
set search_path = ezyerp
as $$
with tenant as (
  select id, timezone, (now() at time zone timezone)::date as today
  from tenants where id = p_tenant and is_tenant_member(p_tenant)
),
posted as (
  select s.id, (s.created_at at time zone t.timezone)::date as day,
         s.grand_total - s.tax_total as net
  from sales s join tenant t on t.id = s.tenant_id
  where s.status = 'posted'
    and s.created_at >= ((date_trunc('month', t.today) - interval '5 months') at time zone t.timezone)
),
costs as (
  select m.source_id, sum(-m.quantity_delta * coalesce(m.unit_cost, 0)) as cogs
  from inventory_movements m
  where m.tenant_id = p_tenant and m.movement_type = 'sale'
    and m.source_id in (select id from posted)
  group by m.source_id
),
daily as (
  select p.day, count(*) as transactions, sum(p.net) as sales, coalesce(sum(c.cogs), 0) as cogs
  from posted p left join costs c on c.source_id = p.id
  group by p.day
),
layers as (
  select count(*) as total, coalesce(sum(remaining_qty * unit_cost), 0) as value
  from inventory_cost_layers where tenant_id = p_tenant and remaining_qty > 0
),
stock as (
  select product_id, sum(quantity) as qty
  from inventory_balances where tenant_id = p_tenant group by product_id
),
items as (
  select count(*) as active,
         count(*) filter (where p.track_inventory and p.product_type <> 'service'
                            and coalesce(s.qty, 0) = 0) as out_of_stock
  from products p left join stock s on s.product_id = p.id
  where p.tenant_id = p_tenant and p.is_active
),
cash as (
  select (select count(*) from chart_of_accounts
          where tenant_id = p_tenant and is_cash_bank and is_active) as accounts,
         (select coalesce(sum(l.debit - l.credit), 0)
          from journal_lines l
          join journal_entries e on e.tenant_id = l.tenant_id and e.id = l.journal_id
          join chart_of_accounts a on a.tenant_id = l.tenant_id and a.id = l.account_id
          where l.tenant_id = p_tenant and e.status = 'posted' and a.is_cash_bank) as balance
),
recent as (
  select * from (
    (select s.id, 'sale' as kind, s.invoice_no as doc_no, c.name as partner,
            s.status::text as status, s.grand_total as total, s.created_at
     from sales s left join customers c on c.tenant_id = s.tenant_id and c.id = s.customer_id
     where s.tenant_id = p_tenant order by s.created_at desc limit 8)
    union all
    (select o.id, 'purchase', o.po_no, v.name, o.status::text, o.grand_total, o.created_at
     from purchase_orders o left join suppliers v on v.tenant_id = o.tenant_id and v.id = o.supplier_id
     where o.tenant_id = p_tenant order by o.created_at desc limit 8)
  ) docs order by created_at desc limit 8
)
select jsonb_build_object(
  'today', t.today,
  'timezone', t.timezone,
  'daily', coalesce((select jsonb_agg(to_jsonb(d) order by d.day) from daily d), '[]'::jsonb),
  'inventory', jsonb_build_object(
    'value', (select value from layers),
    'layers', (select total from layers),
    'activeProducts', (select active from items),
    'outOfStock', (select out_of_stock from items),
    'warehouses', (select count(*) from warehouses where tenant_id = p_tenant and is_active),
    'branches', (select count(*) from branches where tenant_id = p_tenant and is_active)
  ),
  'cash', (select to_jsonb(cash) from cash),
  'recent', coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at desc) from recent r), '[]'::jsonb)
)
from tenant t;
$$;
revoke all on function ezyerp.dashboard_summary(uuid) from public, anon;
grant execute on function ezyerp.dashboard_summary(uuid) to authenticated;
