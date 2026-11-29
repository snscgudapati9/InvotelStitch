-- Stage 7: Purchase Order approval and linked GRN receiving.
-- Existing purchase-order and goods-receipt tables are extended; stock is still posted only by the GRN posting RPC.

alter table public.purchase_order_lines
  add column if not exists received_qty numeric(14,4) not null default 0;

alter table public.purchase_order_lines
  drop constraint if exists purchase_order_lines_received_qty_check;
alter table public.purchase_order_lines
  add constraint purchase_order_lines_received_qty_check
  check (received_qty >= 0 and received_qty <= ordered_qty);

alter table public.purchase_orders
  drop constraint if exists purchase_orders_status_check;
alter table public.purchase_orders
  add constraint purchase_orders_status_check
  check (status = any (array['DRAFT','SUBMITTED','APPROVED','PARTIALLY_RECEIVED','RECEIVED','CANCELLED']));

create or replace function private.create_purchase_order(p_header jsonb, p_lines jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_email text := lower(coalesce((select auth.jwt()->>'email'), ''));
  v_vendor_id uuid;
  v_order_id uuid;
  v_po_number text;
  v_line jsonb;
  v_item_id uuid;
  v_qty numeric(14,4);
  v_price numeric(14,4);
  v_gst numeric(7,3);
  v_treatment text;
  v_subtotal numeric(14,2) := 0;
  v_tax numeric(14,2) := 0;
  v_line_base numeric(14,2);
  v_line_tax numeric(14,2);
  v_count integer := 0;
begin
  if auth.uid() is null or v_email <> 'saichandgudapati@gmail.com' then
    raise exception 'Owner access required' using errcode='42501';
  end if;
  if jsonb_typeof(p_header) <> 'object' then raise exception 'Purchase order header is required'; end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines)<1 or jsonb_array_length(p_lines)>200 then
    raise exception 'Add between 1 and 200 purchase order lines';
  end if;

  v_vendor_id := nullif(p_header->>'vendor_id','')::uuid;
  if v_vendor_id is null or not exists(select 1 from public.vendors where id=v_vendor_id and active_status='ACTIVE') then
    raise exception 'Select an active supplier';
  end if;

  for v_line in select value from jsonb_array_elements(p_lines) loop
    v_item_id := nullif(v_line->>'item_id','')::uuid;
    v_qty := nullif(v_line->>'ordered_qty','')::numeric;
    v_price := nullif(v_line->>'unit_price','')::numeric;
    v_gst := coalesce(nullif(v_line->>'gst_rate','')::numeric,0);
    v_treatment := upper(coalesce(nullif(v_line->>'gst_treatment',''),'EXCLUSIVE'));
    if v_item_id is null or v_qty is null or v_price is null then raise exception 'Every PO line needs item, quantity and unit price'; end if;
    if v_qty<=0 or v_price<0 then raise exception 'PO quantities must be positive and unit prices cannot be negative'; end if;
    if v_gst<0 or v_gst>100 then raise exception 'GST rate must be between 0 and 100'; end if;
    if v_treatment not in ('INCLUSIVE','EXCLUSIVE','EXEMPT','NIL') then raise exception 'Invalid GST treatment'; end if;
    if not exists(select 1 from public.items where id=v_item_id and active_status='ACTIVE') then raise exception 'One or more PO items are inactive or unavailable'; end if;

    if v_treatment='EXCLUSIVE' then
      v_line_base := round(v_qty*v_price,2);
      v_line_tax := round(v_line_base*v_gst/100,2);
    elsif v_treatment='INCLUSIVE' then
      v_line_base := case when v_gst=0 then round(v_qty*v_price,2) else round(v_qty*v_price/(1+v_gst/100),2) end;
      v_line_tax := round(v_qty*v_price,2)-v_line_base;
    else
      v_line_base := round(v_qty*v_price,2);
      v_line_tax := 0;
    end if;
    v_subtotal := v_subtotal+v_line_base;
    v_tax := v_tax+v_line_tax;
    v_count := v_count+1;
  end loop;

  v_po_number := 'PO-'||to_char(clock_timestamp(),'YYYYMMDD-HH24MISS')||'-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,6));
  insert into public.purchase_orders(
    po_number,vendor_id,order_date,expected_delivery_date,status,subtotal,tax_total,grand_total,notes,created_by
  ) values (
    v_po_number,v_vendor_id,
    coalesce(nullif(p_header->>'order_date','')::date,current_date),
    nullif(p_header->>'expected_delivery_date','')::date,
    'DRAFT',round(v_subtotal,2),round(v_tax,2),round(v_subtotal+v_tax,2),
    nullif(trim(p_header->>'notes'),''),v_email
  ) returning id into v_order_id;

  for v_line in select value from jsonb_array_elements(p_lines) loop
    v_item_id := (v_line->>'item_id')::uuid;
    v_qty := (v_line->>'ordered_qty')::numeric;
    v_price := (v_line->>'unit_price')::numeric;
    v_gst := coalesce(nullif(v_line->>'gst_rate','')::numeric,0);
    v_treatment := upper(coalesce(nullif(v_line->>'gst_treatment',''),'EXCLUSIVE'));
    if v_treatment='EXCLUSIVE' then
      v_line_base := round(v_qty*v_price,2);
      v_line_tax := round(v_line_base*v_gst/100,2);
    elsif v_treatment='INCLUSIVE' then
      v_line_base := case when v_gst=0 then round(v_qty*v_price,2) else round(v_qty*v_price/(1+v_gst/100),2) end;
      v_line_tax := round(v_qty*v_price,2)-v_line_base;
    else
      v_line_base := round(v_qty*v_price,2);
      v_line_tax := 0;
    end if;
    insert into public.purchase_order_lines(
      purchase_order_id,item_id,vendor_item_price_id,ordered_qty,purchase_uom,unit_price,gst_rate,gst_treatment,line_total,notes
    ) values (
      v_order_id,v_item_id,nullif(v_line->>'vendor_item_price_id','')::uuid,v_qty,
      coalesce(nullif(trim(v_line->>'purchase_uom'),''),(select unit from public.items where id=v_item_id)),
      v_price,v_gst,v_treatment,round(v_line_base+v_line_tax,2),nullif(trim(v_line->>'notes'),'')
    );
  end loop;
  return v_order_id;
end;
$function$;

create or replace function private.transition_purchase_order(p_order_id uuid,p_action text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_email text := lower(coalesce((select auth.jwt()->>'email'), ''));
  v_order public.purchase_orders%rowtype;
  v_next text;
begin
  if auth.uid() is null or v_email <> 'saichandgudapati@gmail.com' then
    raise exception 'Owner access required' using errcode='42501';
  end if;
  select * into v_order from public.purchase_orders where id=p_order_id for update;
  if not found then raise exception 'Purchase order not found'; end if;

  if p_action='SUBMIT' and v_order.status='DRAFT' then
    v_next:='SUBMITTED';
  elsif p_action='APPROVE' and v_order.status='SUBMITTED' then
    v_next:='APPROVED';
  elsif p_action='CANCEL' and v_order.status in ('DRAFT','SUBMITTED','APPROVED') then
    if exists(select 1 from public.purchase_order_lines where purchase_order_id=p_order_id and received_qty>0)
       or exists(select 1 from public.goods_receipts where purchase_order_id=p_order_id and status='POSTED') then
      raise exception 'A PO with received goods cannot be cancelled';
    end if;
    v_next:='CANCELLED';
  else
    raise exception 'Invalid purchase order transition from % for action %',v_order.status,p_action;
  end if;

  update public.purchase_orders
  set status=v_next,
      approved_by=case when p_action='APPROVE' then v_email else approved_by end,
      approved_at=case when p_action='APPROVE' then now() else approved_at end,
      updated_at=now()
  where id=p_order_id;
  return jsonb_build_object('purchase_order_id',p_order_id,'status',v_next);
end;
$function$;

revoke all on function private.create_purchase_order(jsonb,jsonb) from public,anon,authenticated;
revoke all on function private.transition_purchase_order(uuid,text) from public,anon,authenticated;
grant execute on function private.create_purchase_order(jsonb,jsonb) to postgres,authenticated;
grant execute on function private.transition_purchase_order(uuid,text) to postgres,authenticated;
grant usage on schema private to authenticated;

create or replace function public.create_purchase_order(p_header jsonb,p_lines jsonb)
returns uuid language sql security invoker set search_path=''
as $function$ select private.create_purchase_order(p_header,p_lines) $function$;
create or replace function public.transition_purchase_order(p_order_id uuid,p_action text)
returns jsonb language sql security invoker set search_path=''
as $function$ select private.transition_purchase_order(p_order_id,p_action) $function$;
revoke all on function public.create_purchase_order(jsonb,jsonb) from public,anon;
revoke all on function public.transition_purchase_order(uuid,text) from public,anon;
grant execute on function public.create_purchase_order(jsonb,jsonb) to authenticated;
grant execute on function public.transition_purchase_order(uuid,text) to authenticated;

-- Replace GRN draft creation to optionally attach receipt lines to an approved PO.
create or replace function private.create_goods_receipt(p_header jsonb, p_lines jsonb)
returns uuid language plpgsql security definer set search_path=''
as $function$
declare
  v_email text := lower(coalesce((select auth.jwt()->>'email'), ''));
  v_vendor_id uuid;
  v_po_id uuid := nullif(p_header->>'purchase_order_id','')::uuid;
  v_invoice_number text;
  v_invoice_total numeric(14,2);
  v_expected_total numeric(14,2):=0;
  v_receipt_id uuid;
  v_grn_number text;
  v_line jsonb;
  v_item public.items%rowtype;
  v_po public.purchase_orders%rowtype;
  v_po_line public.purchase_order_lines%rowtype;
  v_received_qty numeric(14,4);
  v_base_qty numeric(14,4);
  v_ex_cost numeric(14,4);
  v_inc_cost numeric(14,4);
  v_gst_rate numeric(7,3);
  v_gst_treatment text;
  v_purchase_uom text;
  v_base_uom text;
  v_po_line_id uuid;
  v_count integer:=0;
begin
  perform pg_advisory_xact_lock(771234567890);
  if auth.uid() is null or v_email<>'saichandgudapati@gmail.com' then raise exception 'Owner access required' using errcode='42501'; end if;
  if jsonb_typeof(p_header)<>'object' then raise exception 'Receipt header is required'; end if;
  if jsonb_typeof(p_lines)<>'array' or jsonb_array_length(p_lines)<1 or jsonb_array_length(p_lines)>200 then raise exception 'Add between 1 and 200 goods receipt lines'; end if;

  v_vendor_id:=nullif(p_header->>'vendor_id','')::uuid;
  v_invoice_number:=nullif(trim(p_header->>'invoice_number'),'');
  v_invoice_total:=nullif(p_header->>'invoice_total','')::numeric;
  if v_vendor_id is null or not exists(select 1 from public.vendors where id=v_vendor_id and active_status='ACTIVE') then raise exception 'Select an active supplier'; end if;
  if v_invoice_number is null then raise exception 'Supplier invoice number is required'; end if;
  if v_invoice_total is null or v_invoice_total<=0 then raise exception 'Enter a positive supplier invoice total'; end if;
  if exists(select 1 from public.goods_receipts gr where gr.vendor_id=v_vendor_id and lower(trim(gr.invoice_number))=lower(v_invoice_number) and gr.status<>'REVERSED') then raise exception 'This supplier invoice number already exists'; end if;

  if v_po_id is not null then
    select * into v_po from public.purchase_orders where id=v_po_id for update;
    if not found or v_po.vendor_id<>v_vendor_id then raise exception 'Selected PO does not belong to this supplier'; end if;
    if v_po.status not in ('APPROVED','PARTIALLY_RECEIVED') then raise exception 'Only approved, open purchase orders can receive goods'; end if;
  end if;

  for v_line in select value from jsonb_array_elements(p_lines) loop
    if nullif(v_line->>'item_id','') is null or nullif(v_line->>'received_qty','') is null or nullif(v_line->>'base_qty','') is null or nullif(v_line->>'unit_cost_ex_tax','') is null or nullif(v_line->>'unit_cost_inc_tax','') is null then raise exception 'Every line needs item, received quantity, base quantity and both unit costs'; end if;
    v_received_qty:=(v_line->>'received_qty')::numeric; v_base_qty:=(v_line->>'base_qty')::numeric;
    v_ex_cost:=(v_line->>'unit_cost_ex_tax')::numeric; v_inc_cost:=(v_line->>'unit_cost_inc_tax')::numeric;
    v_gst_rate:=coalesce(nullif(v_line->>'gst_rate','')::numeric,0);
    v_gst_treatment:=upper(coalesce(nullif(v_line->>'gst_treatment',''),'EXCLUSIVE'));
    v_purchase_uom:=nullif(trim(v_line->>'purchase_uom'),''); v_base_uom:=nullif(trim(v_line->>'base_uom'),'');
    v_po_line_id:=nullif(v_line->>'purchase_order_line_id','')::uuid;
    if v_received_qty<=0 or v_base_qty<=0 then raise exception 'Received and base quantities must be positive'; end if;
    if v_ex_cost<0 or v_inc_cost<0 then raise exception 'Unit costs cannot be negative'; end if;
    if v_gst_rate<0 or v_gst_rate>100 then raise exception 'GST rate must be between 0 and 100'; end if;
    if v_gst_treatment not in ('INCLUSIVE','EXCLUSIVE','EXEMPT','NIL') then raise exception 'Invalid GST treatment'; end if;
    if v_purchase_uom is null or v_base_uom is null then raise exception 'Purchase UOM and base UOM are required'; end if;
    select * into v_item from public.items where id=(v_line->>'item_id')::uuid and active_status='ACTIVE';
    if not found then raise exception 'One or more selected inventory items are inactive or unavailable'; end if;
    if lower(trim(v_item.unit))<>lower(trim(v_base_uom)) then raise exception 'Base UOM must match inventory master unit for item %',v_item.item_name; end if;

    if v_po_id is not null then
      if v_po_line_id is null then raise exception 'Every received line must map to a PO line'; end if;
      select * into v_po_line from public.purchase_order_lines where id=v_po_line_id and purchase_order_id=v_po_id for update;
      if not found or v_po_line.item_id<>v_item.id then raise exception 'PO line does not match selected item'; end if;
      if lower(trim(v_po_line.purchase_uom))<>lower(trim(v_purchase_uom)) then raise exception 'Purchase UOM does not match PO line for %',v_item.item_name; end if;
      if v_received_qty > v_po_line.ordered_qty-v_po_line.received_qty then raise exception 'Received quantity exceeds open PO quantity for %',v_item.item_name; end if;
    elsif v_po_line_id is not null then
      raise exception 'A PO line cannot be attached without a PO header';
    end if;

    v_expected_total:=v_expected_total+(v_base_qty*v_inc_cost);
    v_count:=v_count+1;
  end loop;
  if abs(round(v_expected_total,2)-round(v_invoice_total,2))>0.05 then raise exception 'Invoice total does not match line total. Calculated: %, entered: %',round(v_expected_total,2),round(v_invoice_total,2); end if;

  v_grn_number:='GRN-'||to_char(clock_timestamp(),'YYYYMMDD-HH24MISS')||'-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,6));
  insert into public.goods_receipts(grn_number,purchase_order_id,vendor_id,received_at,invoice_number,invoice_date,invoice_total,status,received_by,notes,due_date,payment_reminder_date)
  values(v_grn_number,v_po_id,v_vendor_id,coalesce(nullif(p_header->>'received_at','')::timestamptz,now()),v_invoice_number,nullif(p_header->>'invoice_date','')::date,round(v_invoice_total,2),'DRAFT',v_email,nullif(trim(p_header->>'notes'),''),nullif(p_header->>'due_date','')::date,nullif(p_header->>'payment_reminder_date','')::date)
  returning id into v_receipt_id;

  for v_line in select value from jsonb_array_elements(p_lines) loop
    insert into public.goods_receipt_lines(goods_receipt_id,purchase_order_line_id,item_id,received_qty,purchase_uom,base_qty,base_uom,unit_cost_ex_tax,gst_rate,gst_treatment,unit_cost_inc_tax,expiry_date,batch_number)
    values(v_receipt_id,nullif(v_line->>'purchase_order_line_id','')::uuid,(v_line->>'item_id')::uuid,(v_line->>'received_qty')::numeric,trim(v_line->>'purchase_uom'),(v_line->>'base_qty')::numeric,trim(v_line->>'base_uom'),(v_line->>'unit_cost_ex_tax')::numeric,coalesce(nullif(v_line->>'gst_rate','')::numeric,0),upper(coalesce(nullif(v_line->>'gst_treatment',''),'EXCLUSIVE')),(v_line->>'unit_cost_inc_tax')::numeric,nullif(v_line->>'expiry_date','')::date,nullif(trim(v_line->>'batch_number'),''));
  end loop;
  return v_receipt_id;
end;
$function$;

-- Posting a PO-linked GRN advances received quantities and PO status atomically with FIFO stock.
create or replace function private.post_goods_receipt(p_receipt_id uuid)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare
  v_receipt public.goods_receipts%rowtype;
  v_line public.goods_receipt_lines%rowtype;
  v_po public.purchase_orders%rowtype;
  v_count integer:=0;
  v_total numeric(14,2):=0;
  v_movement_type text;
  v_all_received boolean;
  v_any_received boolean;
begin
  perform pg_advisory_xact_lock(771234567890);
  if auth.uid() is null or lower(coalesce((select auth.jwt()->>'email'),''))<>'saichandgudapati@gmail.com' then raise exception 'Not authorised'; end if;
  select * into v_receipt from public.goods_receipts where id=p_receipt_id for update;
  if not found then raise exception 'Goods receipt not found'; end if;
  if v_receipt.status<>'DRAFT' then raise exception 'Only draft receipts can be posted'; end if;

  if v_receipt.purchase_order_id is not null then
    select * into v_po from public.purchase_orders where id=v_receipt.purchase_order_id for update;
    if not found or v_po.vendor_id<>v_receipt.vendor_id or v_po.status not in ('APPROVED','PARTIALLY_RECEIVED') then raise exception 'Linked PO is no longer open for receiving'; end if;
  end if;

  v_movement_type:=case when v_receipt.grn_number like 'OPENING-%' then 'OPENING' else 'PURCHASE_RECEIPT' end;
  for v_line in select * from public.goods_receipt_lines where goods_receipt_id=p_receipt_id order by created_at,id loop
    if v_receipt.purchase_order_id is not null then
      if v_line.purchase_order_line_id is null then raise exception 'PO-linked GRN contains an unmapped line'; end if;
      update public.purchase_order_lines
      set received_qty=received_qty+v_line.received_qty
      where id=v_line.purchase_order_line_id
        and purchase_order_id=v_receipt.purchase_order_id
        and item_id=v_line.item_id
        and lower(trim(purchase_uom))=lower(trim(v_line.purchase_uom))
        and received_qty+v_line.received_qty<=ordered_qty;
      if not found then raise exception 'PO quantity changed or line is no longer eligible for receipt'; end if;
    end if;

    insert into public.stock_batches(goods_receipt_line_id,item_id,received_at,expiry_date,batch_number,original_qty,remaining_qty,base_uom,unit_cost)
    values(v_line.id,v_line.item_id,v_receipt.received_at,v_line.expiry_date,v_line.batch_number,v_line.base_qty,v_line.base_qty,v_line.base_uom,v_line.unit_cost_inc_tax);
    insert into public.stock_movements(item_id,movement_type,movement_date,quantity_in,unit_cost,reference_type,reference_id,created_by,notes)
    values(v_line.item_id,v_movement_type,v_receipt.received_at,v_line.base_qty,v_line.unit_cost_inc_tax,'GOODS_RECEIPT',p_receipt_id,lower((select auth.jwt()->>'email')),'Goods receipt posted');
    v_count:=v_count+1;
    v_total:=v_total+(v_line.base_qty*v_line.unit_cost_inc_tax);
  end loop;
  if v_count=0 then raise exception 'Cannot post an empty goods receipt'; end if;
  update public.goods_receipts set status='POSTED' where id=p_receipt_id;

  if v_receipt.purchase_order_id is not null then
    select not exists(select 1 from public.purchase_order_lines where purchase_order_id=v_receipt.purchase_order_id and received_qty<ordered_qty),
           exists(select 1 from public.purchase_order_lines where purchase_order_id=v_receipt.purchase_order_id and received_qty>0)
      into v_all_received,v_any_received;
    update public.purchase_orders
    set status=case when v_all_received then 'RECEIVED' when v_any_received then 'PARTIALLY_RECEIVED' else 'APPROVED' end,
        updated_at=now()
    where id=v_receipt.purchase_order_id;
  end if;

  return jsonb_build_object('receipt_id',p_receipt_id,'posted_lines',v_count,'stock_value',round(v_total,2),'movement_type',v_movement_type,'purchase_order_id',v_receipt.purchase_order_id);
end;
$function$;

-- Keep exposed wrappers SECURITY INVOKER and limit execution to authenticated sessions.
create or replace function public.post_goods_receipt(p_receipt_id uuid)
returns jsonb language sql security invoker set search_path=''
as $function$ select private.post_goods_receipt(p_receipt_id) $function$;
revoke all on function public.post_goods_receipt(uuid) from public,anon;
grant execute on function public.post_goods_receipt(uuid) to authenticated;

grant execute on function private.post_goods_receipt(uuid) to authenticated;
grant execute on function private.create_goods_receipt(jsonb,jsonb) to authenticated;
