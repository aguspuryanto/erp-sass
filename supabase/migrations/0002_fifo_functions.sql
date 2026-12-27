-- FIFO cost consumption primitive. Invoke only inside a trusted, atomic posting RPC.
-- Locks layers to avoid two concurrent sales consuming the same remaining quantity.
create or replace function ezyerp.consume_fifo(
  p_tenant uuid, p_warehouse uuid, p_product uuid, p_quantity numeric
) returns numeric
language plpgsql security invoker
set search_path = ezyerp
as $$
declare
  layer record;
  remaining numeric(18,4) := p_quantity;
  take_qty numeric(18,4);
  total_cost numeric(18,4) := 0;
begin
  if p_quantity <= 0 then raise exception 'Quantity must be positive'; end if;

  for layer in
    select id, remaining_qty, unit_cost
    from ezyerp.inventory_cost_layers
    where tenant_id = p_tenant and warehouse_id = p_warehouse
      and product_id = p_product and remaining_qty > 0
    order by received_at asc, id asc
    for update
  loop
    exit when remaining <= 0;
    take_qty := least(layer.remaining_qty, remaining);
    update ezyerp.inventory_cost_layers
      set remaining_qty = remaining_qty - take_qty where id = layer.id;
    total_cost := total_cost + (take_qty * layer.unit_cost);
    remaining := remaining - take_qty;
  end loop;

  if remaining > 0 then
    raise exception 'Insufficient FIFO stock. Short by %', remaining;
  end if;
  return total_cost;
end;
$$;
revoke all on function ezyerp.consume_fifo(uuid,uuid,uuid,numeric) from public, anon, authenticated;
-- Grant only to a future SECURITY DEFINER posting RPC owner; do not expose direct client calls.
