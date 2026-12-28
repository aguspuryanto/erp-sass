-- Sales posting. ezyerp.post_sale() turns a draft into a posted sale and, in the same
-- transaction, takes the stock, consumes FIFO layers, writes the journal and the audit log.
-- If any step fails, nothing is saved.

alter table ezyerp.sales
  add column if not exists posted_at timestamptz,
  add column if not exists posted_by uuid references auth.users(id),
  -- Cash/bank account that received the money. Null on a posted sale means it was on credit.
  add column if not exists payment_account_id uuid;

alter table ezyerp.sales drop constraint if exists sales_payment_account_fkey;
alter table ezyerp.sales add constraint sales_payment_account_fkey
  foreign key (tenant_id, payment_account_id) references ezyerp.chart_of_accounts(tenant_id, id);

-- The 0001 key left out the warehouse, so one document could not move the same product in
-- two warehouses. Its name was generated, hence the lookup by definition.
do $$
declare c text;
begin
  select conname into c from pg_constraint
  where conrelid = 'ezyerp.inventory_movements'::regclass and contype = 'u'
    and pg_get_constraintdef(oid) = 'UNIQUE (tenant_id, source_type, source_id, product_id, movement_type)';
  if c is not null then
    execute format('alter table ezyerp.inventory_movements drop constraint %I', c);
  end if;
end $$;
alter table ezyerp.inventory_movements drop constraint if exists inventory_movements_source_key;
alter table ezyerp.inventory_movements add constraint inventory_movements_source_key
  unique (tenant_id, source_type, source_id, warehouse_id, product_id, movement_type);

-- Which account each part of an automatic journal goes to.
create table if not exists ezyerp.posting_accounts (
  tenant_id uuid not null references ezyerp.tenants(id),
  purpose text not null check (purpose in ('receivable','sales_revenue','sales_tax','cogs','inventory')),
  account_id uuid not null,
  primary key (tenant_id, purpose),
  foreign key (tenant_id, account_id) references ezyerp.chart_of_accounts(tenant_id, id)
);
alter table ezyerp.posting_accounts enable row level security;
revoke all on ezyerp.posting_accounts from public, anon, authenticated;
grant select, insert, update on ezyerp.posting_accounts to authenticated;
grant all on ezyerp.posting_accounts to service_role;

drop policy if exists role_select on ezyerp.posting_accounts;
create policy role_select on ezyerp.posting_accounts for select to authenticated using (
  tenant_id = any(array(select ezyerp.tenants_with_role('owner','admin','manager','accounting')))
);
drop policy if exists role_insert on ezyerp.posting_accounts;
create policy role_insert on ezyerp.posting_accounts for insert to authenticated with check (
  tenant_id = any(array(select ezyerp.tenants_with_role('owner','admin','accounting')))
);
drop policy if exists role_update on ezyerp.posting_accounts;
create policy role_update on ezyerp.posting_accounts for update to authenticated
  using (tenant_id = any(array(select ezyerp.tenants_with_role('owner','admin','accounting'))))
  with check (tenant_id = any(array(select ezyerp.tenants_with_role('owner','admin','accounting'))));

-- Cashiers need the list of cash/bank accounts to record a payment. Balances stay hidden,
-- because journal lines remain unreadable to them.
drop policy if exists role_select_cashier on ezyerp.chart_of_accounts;
create policy role_select_cashier on ezyerp.chart_of_accounts for select to authenticated using (
  is_cash_bank and is_active and tenant_id = any(array(select ezyerp.tenants_with_role('cashier')))
);

-- RLS checks "still a draft" against the statement's snapshot, so a line saved at the very
-- moment the sale is posted could slip in. Locking the header here closes that gap.
create or replace function ezyerp.guard_sale_items()
returns trigger language plpgsql security definer set search_path = ezyerp, pg_temp
as $$
declare
  ref record;
  current_status document_status;
begin
  for ref in
    select old.tenant_id, old.sale_id where tg_op <> 'INSERT'
    union
    select new.tenant_id, new.sale_id where tg_op <> 'DELETE'
  loop
    select status into current_status from sales
    where tenant_id = ref.tenant_id and id = ref.sale_id for share;
    if current_status <> 'draft' then
      raise exception 'Item penjualan yang sudah diposting atau dibatalkan tidak dapat diubah';
    end if;
  end loop;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function ezyerp.guard_sale_items() from public, anon, authenticated;
drop trigger if exists guard_sale_items on ezyerp.sale_items;
create trigger guard_sale_items before insert or update or delete on ezyerp.sale_items
  for each row execute function ezyerp.guard_sale_items();

create or replace function ezyerp.posting_account(p_tenant uuid, p_purpose text)
returns uuid language plpgsql stable security invoker set search_path = ezyerp, pg_temp
as $$
declare account uuid;
begin
  select a.id into account
  from posting_accounts p
  join chart_of_accounts a on a.tenant_id = p.tenant_id and a.id = p.account_id and a.is_active
  where p.tenant_id = p_tenant and p.purpose = p_purpose;
  if account is null then
    raise exception 'Akun untuk "%" belum diatur atau tidak aktif', p_purpose;
  end if;
  return account;
end;
$$;
revoke all on function ezyerp.posting_account(uuid, text) from public, anon, authenticated;

-- p_payment_account: cash/bank account for a paid sale, or null for a sale on credit.
-- Totals are recalculated here; only quantity, price, discounts and tax come from the draft:
--   line_total  = quantity * unit_price - discount
--   subtotal    = sum(line_total)
--   grand_total = subtotal - discount_total + tax_total
create or replace function ezyerp.post_sale(p_sale uuid, p_payment_account uuid default null)
returns jsonb
language plpgsql security definer
set search_path = ezyerp, pg_temp
as $$
declare
  s sales%rowtype;
  item record;
  v_subtotal numeric(18,2);
  v_total numeric(18,2);
  v_cost numeric;
  v_cogs numeric := 0;
  v_date date;
  v_limit numeric;
  v_debit_account uuid;
  v_journal uuid;
begin
  -- Same rule as the sales update policy. The lock makes a second call wait, then fail.
  select * into s from sales
  where id = p_sale and (
    tenant_id in (select tenants_with_role('owner','admin','manager'))
    or (created_by = auth.uid() and tenant_id in (select tenants_with_role('cashier')))
  )
  for update;
  if not found then
    raise exception 'Penjualan tidak ditemukan atau Anda tidak berhak mempostingnya';
  end if;
  if s.status <> 'draft' then
    raise exception 'Penjualan % sudah diposting atau dibatalkan', s.invoice_no;
  end if;

  select (s.created_at at time zone t.timezone)::date into v_date from tenants t where t.id = s.tenant_id;
  if s.created_at > now() + interval '5 minutes' then
    raise exception 'Tanggal penjualan % ada di masa depan', s.invoice_no;
  end if;

  -- Totals
  perform 1 from sale_items where tenant_id = s.tenant_id and sale_id = s.id order by id for update;
  if not found then
    raise exception 'Penjualan % belum memiliki item', s.invoice_no;
  end if;
  if exists (
    select 1 from sale_items where tenant_id = s.tenant_id and sale_id = s.id
      and (unit_price < 0 or discount < 0 or discount > round(quantity * unit_price, 2))
  ) then
    raise exception 'Harga atau diskon item tidak valid';
  end if;
  update sale_items set line_total = round(quantity * unit_price, 2) - discount
  where tenant_id = s.tenant_id and sale_id = s.id
    and line_total <> round(quantity * unit_price, 2) - discount;
  select sum(line_total) into v_subtotal from sale_items where tenant_id = s.tenant_id and sale_id = s.id;
  if s.discount_total < 0 or s.discount_total > v_subtotal or s.tax_total < 0 then
    raise exception 'Diskon atau pajak penjualan tidak valid';
  end if;
  v_total := v_subtotal - s.discount_total + s.tax_total;

  -- Payment
  if p_payment_account is not null then
    select id into v_debit_account from chart_of_accounts
    where tenant_id = s.tenant_id and id = p_payment_account and is_cash_bank and is_active;
    if v_debit_account is null then
      raise exception 'Akun pembayaran harus akun kas/bank yang aktif';
    end if;
  elsif v_total > 0 then
    if s.customer_id is null then
      raise exception 'Penjualan kredit wajib memiliki pelanggan';
    end if;
    -- Checks this invoice only: outstanding balances need a payments table first.
    select credit_limit into v_limit from customers where tenant_id = s.tenant_id and id = s.customer_id;
    if v_total > v_limit then
      raise exception 'Total penjualan melebihi limit kredit pelanggan';
    end if;
    v_debit_account := posting_account(s.tenant_id, 'receivable');
  end if;

  -- Stock and FIFO cost. The fixed order keeps concurrent sales from deadlocking, and the
  -- balance row lock makes sales of the same product queue up before touching its layers.
  for item in
    select i.warehouse_id, i.product_id, p.name, sum(i.quantity) as quantity
    from sale_items i join products p on p.tenant_id = i.tenant_id and p.id = i.product_id
    where i.tenant_id = s.tenant_id and i.sale_id = s.id
      and p.track_inventory and p.product_type <> 'service'
    group by i.warehouse_id, i.product_id, p.name
    order by i.warehouse_id, i.product_id
  loop
    update inventory_balances set quantity = quantity - item.quantity, updated_at = now()
    where tenant_id = s.tenant_id and warehouse_id = item.warehouse_id
      and product_id = item.product_id and quantity >= item.quantity;
    if not found then
      raise exception 'Stok "%" tidak mencukupi', item.name;
    end if;
    v_cost := consume_fifo(s.tenant_id, item.warehouse_id, item.product_id, item.quantity);
    v_cogs := v_cogs + v_cost;
    insert into inventory_movements
      (tenant_id, warehouse_id, product_id, movement_type, source_type, source_id, quantity_delta, unit_cost)
    values
      (s.tenant_id, item.warehouse_id, item.product_id, 'sale', 'sale', s.id, -item.quantity, v_cost / item.quantity);
  end loop;
  v_cogs := round(v_cogs, 2);

  -- Journal, dated like the sale itself so it matches the dashboard.
  if v_total > 0 or v_cogs > 0 then
    insert into journal_entries
      (tenant_id, journal_no, journal_date, source_type, source_id, memo, status, created_by)
    values
      (s.tenant_id, 'SJ-' || s.invoice_no, v_date, 'sale', s.id, 'Penjualan ' || s.invoice_no, 'posted', auth.uid())
    returning id into v_journal;

    if v_total > 0 then
      insert into journal_lines (tenant_id, journal_id, account_id, debit, description)
      values (s.tenant_id, v_journal, v_debit_account, v_total,
              case when p_payment_account is null then 'Piutang' else 'Penerimaan' end);
    end if;
    if v_total - s.tax_total > 0 then
      insert into journal_lines (tenant_id, journal_id, account_id, credit, description)
      values (s.tenant_id, v_journal, posting_account(s.tenant_id, 'sales_revenue'), v_total - s.tax_total, 'Penjualan');
    end if;
    if s.tax_total > 0 then
      insert into journal_lines (tenant_id, journal_id, account_id, credit, description)
      values (s.tenant_id, v_journal, posting_account(s.tenant_id, 'sales_tax'), s.tax_total, 'Pajak penjualan');
    end if;
    if v_cogs > 0 then
      insert into journal_lines (tenant_id, journal_id, account_id, debit, credit, description)
      values (s.tenant_id, v_journal, posting_account(s.tenant_id, 'cogs'), v_cogs, 0, 'HPP'),
             (s.tenant_id, v_journal, posting_account(s.tenant_id, 'inventory'), 0, v_cogs, 'Persediaan');
    end if;
  end if;

  update sales set
    status = 'posted', subtotal = v_subtotal, grand_total = v_total,
    payment_account_id = p_payment_account, posted_at = now(), posted_by = auth.uid()
  where id = s.id;

  insert into audit_logs (tenant_id, actor_id, action, entity_type, entity_id, metadata)
  values (s.tenant_id, auth.uid(), 'post', 'sale', s.id,
          jsonb_build_object('invoice_no', s.invoice_no, 'grand_total', v_total, 'credit', p_payment_account is null));

  -- Cost is left out on purpose: cashiers may call this function.
  return jsonb_build_object('id', s.id, 'invoice_no', s.invoice_no, 'subtotal', v_subtotal,
                            'tax_total', s.tax_total, 'grand_total', v_total);
end;
$$;
revoke all on function ezyerp.post_sale(uuid, uuid) from public, anon;
grant execute on function ezyerp.post_sale(uuid, uuid) to authenticated;
