-- e-ERP SaaS core schema. Run in Supabase SQL Editor or Supabase CLI.
create extension if not exists pgcrypto;
create schema if not exists ezyerp;

create type ezyerp.app_role as enum ('owner','admin','manager','cashier','warehouse','hr','accounting');
create type ezyerp.document_status as enum ('draft','posted','void');
create type ezyerp.stock_movement_type as enum ('purchase_receipt','sale','sale_return','purchase_return','transfer_in','transfer_out','adjustment','production_in','production_out');

create table ezyerp.tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  legal_name text,
  tax_number text,
  currency char(3) not null default 'IDR',
  timezone text not null default 'Asia/Jakarta',
  created_at timestamptz not null default now()
);
create table ezyerp.memberships (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references ezyerp.tenants(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role ezyerp.app_role not null default 'cashier',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique(tenant_id,user_id)
);
create index memberships_user_idx on ezyerp.memberships(user_id, is_active);

create table ezyerp.branches (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references ezyerp.tenants(id),
  code text not null, name text not null, address text, is_active boolean not null default true,
  unique(tenant_id,code), unique(tenant_id,id)
);
create table ezyerp.warehouses (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references ezyerp.tenants(id),
  branch_id uuid, code text not null, name text not null, is_active boolean not null default true,
  unique(tenant_id,code), unique(tenant_id,id),
  foreign key(tenant_id,branch_id) references ezyerp.branches(tenant_id,id)
);
create table ezyerp.product_categories (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references ezyerp.tenants(id),
  parent_id uuid, name text not null,
  unique(tenant_id,id), foreign key(tenant_id,parent_id) references ezyerp.product_categories(tenant_id,id)
);
create table ezyerp.products (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references ezyerp.tenants(id),
  sku text not null, name text not null, category_id uuid,
  product_type text not null default 'goods' check (product_type in ('goods','raw_material','finished_good','service')),
  base_unit text not null default 'pcs', is_active boolean not null default true,
  track_inventory boolean not null default true, created_at timestamptz not null default now(),
  unique(tenant_id,sku), unique(tenant_id,id),
  foreign key(tenant_id,category_id) references ezyerp.product_categories(tenant_id,id)
);
create table ezyerp.product_barcodes (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references ezyerp.tenants(id),
  product_id uuid not null, barcode text not null, unit text not null default 'pcs',
  unique(tenant_id,barcode), foreign key(tenant_id,product_id) references ezyerp.products(tenant_id,id)
);
create table ezyerp.customers (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references ezyerp.tenants(id),
  code text not null, name text not null, phone text, email text, credit_limit numeric(18,2) not null default 0,
  unique(tenant_id,code), unique(tenant_id,id)
);
create table ezyerp.suppliers (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references ezyerp.tenants(id),
  code text not null, name text not null, phone text, email text,
  unique(tenant_id,code), unique(tenant_id,id)
);

-- Stock ledger and FIFO valuation. Cost layers are consumed in chronological order.
create table ezyerp.inventory_balances (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references ezyerp.tenants(id),
  warehouse_id uuid not null, product_id uuid not null,
  quantity numeric(18,4) not null default 0 check(quantity >= 0),
  updated_at timestamptz not null default now(),
  unique(tenant_id,warehouse_id,product_id),
  foreign key(tenant_id,warehouse_id) references ezyerp.warehouses(tenant_id,id),
  foreign key(tenant_id,product_id) references ezyerp.products(tenant_id,id)
);
create table ezyerp.inventory_movements (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references ezyerp.tenants(id),
  warehouse_id uuid not null, product_id uuid not null, movement_type ezyerp.stock_movement_type not null,
  source_type text not null, source_id uuid not null, quantity_delta numeric(18,4) not null,
  unit_cost numeric(18,4), created_at timestamptz not null default now(),
  foreign key(tenant_id,warehouse_id) references ezyerp.warehouses(tenant_id,id),
  foreign key(tenant_id,product_id) references ezyerp.products(tenant_id,id),
  unique(tenant_id,source_type,source_id,product_id,movement_type)
);
create table ezyerp.inventory_cost_layers (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references ezyerp.tenants(id),
  warehouse_id uuid not null, product_id uuid not null, source_movement_id uuid not null references ezyerp.inventory_movements(id),
  received_qty numeric(18,4) not null check(received_qty > 0),
  remaining_qty numeric(18,4) not null check(remaining_qty >= 0),
  unit_cost numeric(18,4) not null check(unit_cost >= 0),
  received_at timestamptz not null default now(),
  foreign key(tenant_id,warehouse_id) references ezyerp.warehouses(tenant_id,id),
  foreign key(tenant_id,product_id) references ezyerp.products(tenant_id,id)
);
create index fifo_layers_idx on ezyerp.inventory_cost_layers(tenant_id,warehouse_id,product_id,received_at,id) where remaining_qty > 0;

-- Sales and purchasing document headers. Lines/posting RPCs are added in later migrations.
create table ezyerp.sales (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references ezyerp.tenants(id),
  branch_id uuid not null, customer_id uuid, invoice_no text not null,
  status ezyerp.document_status not null default 'draft',
  subtotal numeric(18,2) not null default 0, discount_total numeric(18,2) not null default 0,
  tax_total numeric(18,2) not null default 0, grand_total numeric(18,2) not null default 0,
  created_by uuid references auth.users(id), created_at timestamptz not null default now(),
  unique(tenant_id,invoice_no), unique(tenant_id,id),
  foreign key(tenant_id,branch_id) references ezyerp.branches(tenant_id,id),
  foreign key(tenant_id,customer_id) references ezyerp.customers(tenant_id,id)
);
create table ezyerp.sale_items (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references ezyerp.tenants(id),
  sale_id uuid not null, product_id uuid not null, warehouse_id uuid not null,
  quantity numeric(18,4) not null check(quantity > 0), unit_price numeric(18,2) not null,
  discount numeric(18,2) not null default 0, line_total numeric(18,2) not null,
  foreign key(tenant_id,sale_id) references ezyerp.sales(tenant_id,id) on delete cascade,
  foreign key(tenant_id,product_id) references ezyerp.products(tenant_id,id),
  foreign key(tenant_id,warehouse_id) references ezyerp.warehouses(tenant_id,id)
);
create table ezyerp.purchase_orders (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references ezyerp.tenants(id),
  supplier_id uuid not null, warehouse_id uuid not null, po_no text not null,
  status ezyerp.document_status not null default 'draft', grand_total numeric(18,2) not null default 0,
  created_at timestamptz not null default now(), unique(tenant_id,po_no), unique(tenant_id,id),
  foreign key(tenant_id,supplier_id) references ezyerp.suppliers(tenant_id,id),
  foreign key(tenant_id,warehouse_id) references ezyerp.warehouses(tenant_id,id)
);
create table ezyerp.purchase_items (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references ezyerp.tenants(id),
  purchase_id uuid not null, product_id uuid not null, quantity numeric(18,4) not null check(quantity > 0),
  unit_cost numeric(18,4) not null check(unit_cost >= 0),
  foreign key(tenant_id,purchase_id) references ezyerp.purchase_orders(tenant_id,id) on delete cascade,
  foreign key(tenant_id,product_id) references ezyerp.products(tenant_id,id)
);

-- Accounting foundation: balanced journal lines are enforced by posting RPC in phase 2.
create table ezyerp.chart_of_accounts (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references ezyerp.tenants(id),
  account_code text not null, account_name text not null,
  account_type text not null check(account_type in ('asset','liability','equity','revenue','expense')),
  normal_balance text not null check(normal_balance in ('debit','credit')),
  is_system boolean not null default false, is_active boolean not null default true,
  unique(tenant_id,account_code), unique(tenant_id,id)
);
create table ezyerp.journal_entries (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references ezyerp.tenants(id),
  journal_no text not null, journal_date date not null default current_date,
  source_type text, source_id uuid, memo text, status ezyerp.document_status not null default 'draft',
  created_by uuid references auth.users(id), created_at timestamptz not null default now(),
  unique(tenant_id,journal_no), unique(tenant_id,id)
);
create table ezyerp.journal_lines (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references ezyerp.tenants(id),
  journal_id uuid not null, account_id uuid not null,
  debit numeric(18,2) not null default 0 check(debit >= 0),
  credit numeric(18,2) not null default 0 check(credit >= 0), description text,
  check(not (debit > 0 and credit > 0)),
  foreign key(tenant_id,journal_id) references ezyerp.journal_entries(tenant_id,id) on delete cascade,
  foreign key(tenant_id,account_id) references ezyerp.chart_of_accounts(tenant_id,id)
);
create table ezyerp.audit_logs (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references ezyerp.tenants(id),
  actor_id uuid references auth.users(id), action text not null, entity_type text not null,
  entity_id uuid, metadata jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);

-- Membership-based tenant isolation. No client-side tenant_id is trusted on its own.
create or replace function ezyerp.is_tenant_member(target_tenant uuid)
returns boolean language sql stable security definer set search_path = ezyerp
as $$ select exists(select 1 from ezyerp.memberships m where m.tenant_id = target_tenant and m.user_id = auth.uid() and m.is_active) $$;
revoke all on function ezyerp.is_tenant_member(uuid) from public;
grant execute on function ezyerp.is_tenant_member(uuid) to authenticated;

do $$
declare t text;
begin
  foreach t in array array[
    'memberships','branches','warehouses','product_categories','products','product_barcodes',
    'customers','suppliers','inventory_balances','inventory_movements','inventory_cost_layers',
    'sales','sale_items','purchase_orders','purchase_items','chart_of_accounts',
    'journal_entries','journal_lines','audit_logs'
  ] loop
    execute format('alter table ezyerp.%I enable row level security', t);
    execute format('create policy tenant_select on ezyerp.%I for select to authenticated using (ezyerp.is_tenant_member(tenant_id))', t);
    execute format('create policy tenant_insert on ezyerp.%I for insert to authenticated with check (ezyerp.is_tenant_member(tenant_id))', t);
    execute format('create policy tenant_update on ezyerp.%I for update to authenticated using (ezyerp.is_tenant_member(tenant_id)) with check (ezyerp.is_tenant_member(tenant_id))', t);
  end loop;
end $$;

-- Schema & table grants for Supabase roles
grant usage on schema ezyerp to anon, authenticated, service_role;
grant all on all tables in schema ezyerp to service_role;
grant all on all routines in schema ezyerp to service_role;
grant all on all sequences in schema ezyerp to service_role;
grant select, insert, update, delete on all tables in schema ezyerp to authenticated;

-- Membership rows are intentionally not self-insertable. Provision tenants/memberships
-- through a trusted server-side onboarding workflow using the service role key.
revoke insert, update, delete on ezyerp.memberships from authenticated;
grant select on ezyerp.memberships to authenticated;
