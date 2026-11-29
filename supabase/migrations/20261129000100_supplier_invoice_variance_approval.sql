-- Stage 14: record PO vs supplier invoice rate differences and gate FIFO posting on Owner approval.
create table public.supplier_invoice_variance_reviews (
  id uuid primary key default gen_random_uuid(),
  goods_receipt_id uuid not null references public.goods_receipts(id) on delete cascade,
  goods_receipt_line_id uuid not null references public.goods_receipt_lines(id) on delete cascade,
  purchase_order_id uuid not null references public.purchase_orders(id),
  purchase_order_line_id uuid not null references public.purchase_order_lines(id),
  item_id uuid not null references public.items(id),
  item_name_snapshot text not null,
  received_qty numeric(14,4) not null,
  po_unit_price_ex_tax numeric(14,4) not null,
  invoice_unit_price_ex_tax numeric(14,4) not null,
  variance_amount numeric(14,4) not null,
  variance_percent numeric(12,4) not null,
  status text not null default 'PENDING' check (status in ('PENDING','APPROVED')),
  reason text,
  created_at timestamptz not null default now(),
  approved_by text,
  approved_at timestamptz,
  unique(goods_receipt_line_id)
);

alter table public.supplier_invoice_variance_reviews enable row level security;
create policy "Owner reads supplier invoice variance reviews"
on public.supplier_invoice_variance_reviews for select to authenticated
using (lower(coalesce((select auth.jwt()->>'email'),''))='saichandgudapati@gmail.com');
grant select on public.supplier_invoice_variance_reviews to authenticated;

create function private.capture_supplier_invoice_variance()
returns trigger language plpgsql security definer set search_path=''
as $$
declare
  v_po public.purchase_order_lines%rowtype;
  v_item_name text;
  v_factor numeric(14,6);
  v_invoice_rate numeric(14,4);
  v_po_rate numeric(14,4);
  v_variance numeric(14,4);
begin
  if new.purchase_order_line_id is null then return new; end if;
  select * into v_po from public.purchase_order_lines where id=new.purchase_order_line_id;
  if not found then raise exception 'Linked PO line not found'; end if;
  select item_name into v_item_name from public.items where id=new.item_id;
  v_factor:=new.base_qty/nullif(new.received_qty,0);
  if v_factor is null or v_factor<=0 then raise exception 'Invalid UOM conversion for variance check'; end if;
  v_invoice_rate:=new.unit_cost_ex_tax*v_factor;
  v_po_rate:=case when v_po.gst_treatment='INCLUSIVE'
    then v_po.unit_price/(1+coalesce(v_po.gst_rate,0)/100)
    else v_po.unit_price end;
  v_variance:=v_invoice_rate-v_po_rate;
  if abs(v_variance)>0.0000 then
    insert into public.supplier_invoice_variance_reviews(
      goods_receipt_id,goods_receipt_line_id,purchase_order_id,purchase_order_line_id,item_id,item_name_snapshot,
      received_qty,po_unit_price_ex_tax,invoice_unit_price_ex_tax,variance_amount,variance_percent
    ) values (
      new.goods_receipt_id,new.id,
      (select purchase_order_id from public.goods_receipts where id=new.goods_receipt_id),
      new.purchase_order_line_id,new.item_id,coalesce(v_item_name,'Item'),new.received_qty,
      round(v_po_rate,4),round(v_invoice_rate,4),round(v_variance,4),
      case when v_po_rate=0 then 0 else round((v_variance/v_po_rate)*100,4) end
    );
  end if;
  return new;
end;
$$;
revoke all on function private.capture_supplier_invoice_variance() from public, anon, authenticated;
create trigger capture_supplier_invoice_variance
after insert on public.goods_receipt_lines
for each row execute function private.capture_supplier_invoice_variance();

create function private.approve_supplier_invoice_variance(p_receipt_id uuid,p_reason text)
returns integer language plpgsql security definer set search_path=''
as $$
declare
  v_email text:=lower(coalesce((select auth.jwt()->>'email'),''));
  v_count integer;
begin
  if auth.uid() is null or v_email<>'saichandgudapati@gmail.com' then
    raise exception 'Owner access required' using errcode='42501';
  end if;
  if nullif(trim(p_reason),'') is null then raise exception 'Approval reason is required'; end if;
  perform 1 from public.goods_receipts where id=p_receipt_id and status='DRAFT' for update;
  if not found then raise exception 'Draft goods receipt not found'; end if;
  update public.supplier_invoice_variance_reviews
    set status='APPROVED',reason=trim(p_reason),approved_by=v_email,approved_at=now()
    where goods_receipt_id=p_receipt_id and status='PENDING';
  get diagnostics v_count=row_count;
  if v_count=0 then raise exception 'No pending invoice price variance exists for this receipt'; end if;
  return v_count;
end;
$$;
revoke all on function private.approve_supplier_invoice_variance(uuid,text) from public, anon;
grant execute on function private.approve_supplier_invoice_variance(uuid,text) to authenticated;
create function public.approve_supplier_invoice_variance(p_receipt_id uuid,p_reason text)
returns integer language sql security invoker set search_path=''
as $ select private.approve_supplier_invoice_variance(p_receipt_id,p_reason) $;
revoke all on function public.approve_supplier_invoice_variance(uuid,text) from public, anon;
grant execute on function public.approve_supplier_invoice_variance(uuid,text) to authenticated;

-- Preserve the existing atomic FIFO posting implementation behind an Owner-approval gate.
alter function private.post_goods_receipt(uuid) rename to post_goods_receipt_stage13_internal;
create function private.post_goods_receipt(p_receipt_id uuid)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
  v_email text:=lower(coalesce((select auth.jwt()->>'email'),''));
begin
  if auth.uid() is null or v_email<>'saichandgudapati@gmail.com' then
    raise exception 'Owner access required' using errcode='42501';
  end if;
  if exists(select 1 from public.supplier_invoice_variance_reviews
    where goods_receipt_id=p_receipt_id and status='PENDING') then
    raise exception 'Owner approval is required for PO invoice price variance before FIFO posting';
  end if;
  return private.post_goods_receipt_stage13_internal(p_receipt_id);
end;
$$;
revoke all on function private.post_goods_receipt(uuid) from public, anon;
grant execute on function private.post_goods_receipt(uuid) to authenticated;
revoke all on function private.post_goods_receipt_stage13_internal(uuid) from public, anon, authenticated;

-- Rebind the existing public invoker wrapper to the newly guarded private function.
create or replace function public.post_goods_receipt(p_receipt_id uuid)
returns jsonb language sql security invoker set search_path=''
as $ select private.post_goods_receipt(p_receipt_id) $;
revoke all on function public.post_goods_receipt(uuid) from public, anon;
grant execute on function public.post_goods_receipt(uuid) to authenticated;
