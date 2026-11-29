-- Stage 6: controlled Goods Receipt draft creation feeding the existing FIFO posting function.
-- GRN creation does not change stock. Existing post_goods_receipt remains the single stock-posting path.

create or replace function private.create_goods_receipt(p_header jsonb, p_lines jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_email text := lower(coalesce((select auth.jwt()->>'email'), ''));
  v_vendor_id uuid;
  v_vendor_name text;
  v_invoice_number text;
  v_invoice_total numeric(14,2);
  v_expected_total numeric(14,2) := 0;
  v_receipt_id uuid;
  v_grn_number text;
  v_line jsonb;
  v_item public.items%rowtype;
  v_received_qty numeric(14,4);
  v_base_qty numeric(14,4);
  v_ex_cost numeric(14,4);
  v_inc_cost numeric(14,4);
  v_gst_rate numeric(7,3);
  v_gst_treatment text;
  v_purchase_uom text;
  v_base_uom text;
  v_count integer := 0;
begin
  perform pg_advisory_xact_lock(771234567890);

  if auth.uid() is null or v_email <> 'saichandgudapati@gmail.com' then
    raise exception 'Owner access required' using errcode = '42501';
  end if;
  if jsonb_typeof(p_header) <> 'object' then raise exception 'Receipt header is required'; end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) < 1 or jsonb_array_length(p_lines) > 200 then
    raise exception 'Add between 1 and 200 goods receipt lines';
  end if;

  v_vendor_id := nullif(p_header->>'vendor_id','')::uuid;
  v_invoice_number := nullif(trim(p_header->>'invoice_number'),'');
  v_invoice_total := nullif(p_header->>'invoice_total','')::numeric;
  if v_vendor_id is null then raise exception 'Select a supplier'; end if;
  select vendor_name into v_vendor_name from public.vendors where id=v_vendor_id and active_status='ACTIVE';
  if not found then raise exception 'Selected supplier is inactive or unavailable'; end if;
  if v_invoice_number is null then raise exception 'Supplier invoice number is required'; end if;
  if v_invoice_total is null or v_invoice_total <= 0 then raise exception 'Enter a positive supplier invoice total'; end if;

  if exists (
    select 1 from public.goods_receipts gr
    where gr.vendor_id=v_vendor_id
      and lower(trim(gr.invoice_number))=lower(v_invoice_number)
      and gr.status <> 'REVERSED'
  ) then raise exception 'This supplier invoice number already exists'; end if;

  for v_line in select value from jsonb_array_elements(p_lines) loop
    if nullif(v_line->>'item_id','') is null
       or nullif(v_line->>'received_qty','') is null
       or nullif(v_line->>'base_qty','') is null
       or nullif(v_line->>'unit_cost_ex_tax','') is null
       or nullif(v_line->>'unit_cost_inc_tax','') is null then
      raise exception 'Every line needs an item, received quantity, base quantity and both unit costs';
    end if;

    v_received_qty := (v_line->>'received_qty')::numeric;
    v_base_qty := (v_line->>'base_qty')::numeric;
    v_ex_cost := (v_line->>'unit_cost_ex_tax')::numeric;
    v_inc_cost := (v_line->>'unit_cost_inc_tax')::numeric;
    v_gst_rate := coalesce(nullif(v_line->>'gst_rate','')::numeric,0);
    v_gst_treatment := upper(coalesce(nullif(v_line->>'gst_treatment',''),'EXCLUSIVE'));
    v_purchase_uom := nullif(trim(v_line->>'purchase_uom'),'');
    v_base_uom := nullif(trim(v_line->>'base_uom'),'');

    if v_received_qty <= 0 or v_base_qty <= 0 then raise exception 'Received and base quantities must be positive'; end if;
    if v_ex_cost < 0 or v_inc_cost < 0 then raise exception 'Unit costs cannot be negative'; end if;
    if v_gst_rate < 0 or v_gst_rate > 100 then raise exception 'GST rate must be between 0 and 100'; end if;
    if v_gst_treatment not in ('INCLUSIVE','EXCLUSIVE','EXEMPT','NIL') then raise exception 'Invalid GST treatment'; end if;
    if v_purchase_uom is null or v_base_uom is null then raise exception 'Purchase UOM and base UOM are required'; end if;

    select * into v_item from public.items where id=(v_line->>'item_id')::uuid and active_status='ACTIVE';
    if not found then raise exception 'One or more selected inventory items are inactive or unavailable'; end if;
    if lower(trim(v_item.unit)) <> lower(trim(v_base_uom)) then
      raise exception 'Base UOM must match the inventory master unit for item %', v_item.item_name;
    end if;

    v_expected_total := v_expected_total + (v_base_qty * v_inc_cost);
    v_count := v_count + 1;
  end loop;

  if abs(round(v_expected_total,2)-round(v_invoice_total,2)) > 0.05 then
    raise exception 'Invoice total does not match line total. Calculated line total: %, entered invoice total: %',
      round(v_expected_total,2), round(v_invoice_total,2);
  end if;

  v_grn_number := 'GRN-' || to_char(clock_timestamp(),'YYYYMMDD-HH24MISS') || '-' ||
    upper(substr(replace(gen_random_uuid()::text,'-',''),1,6));

  insert into public.goods_receipts(
    grn_number, purchase_order_id, vendor_id, received_at, invoice_number, invoice_date,
    invoice_total, status, received_by, notes, due_date, payment_reminder_date
  ) values (
    v_grn_number, null, v_vendor_id,
    coalesce(nullif(p_header->>'received_at','')::timestamptz,now()),
    v_invoice_number,
    nullif(p_header->>'invoice_date','')::date,
    round(v_invoice_total,2), 'DRAFT', v_email,
    nullif(trim(p_header->>'notes'), ''),
    nullif(p_header->>'due_date','')::date,
    nullif(p_header->>'payment_reminder_date','')::date
  ) returning id into v_receipt_id;

  for v_line in select value from jsonb_array_elements(p_lines) loop
    insert into public.goods_receipt_lines(
      goods_receipt_id, purchase_order_line_id, item_id, received_qty, purchase_uom,
      base_qty, base_uom, unit_cost_ex_tax, gst_rate, gst_treatment, unit_cost_inc_tax,
      expiry_date, batch_number
    ) values (
      v_receipt_id, null, (v_line->>'item_id')::uuid,
      (v_line->>'received_qty')::numeric, trim(v_line->>'purchase_uom'),
      (v_line->>'base_qty')::numeric, trim(v_line->>'base_uom'),
      (v_line->>'unit_cost_ex_tax')::numeric,
      coalesce(nullif(v_line->>'gst_rate','')::numeric,0),
      upper(coalesce(nullif(v_line->>'gst_treatment',''),'EXCLUSIVE')),
      (v_line->>'unit_cost_inc_tax')::numeric,
      nullif(v_line->>'expiry_date','')::date,
      nullif(trim(v_line->>'batch_number'),'')
    );
  end loop;

  return v_receipt_id;
end;
$function$;

revoke all on function private.create_goods_receipt(jsonb,jsonb) from public, anon, authenticated;
grant execute on function private.create_goods_receipt(jsonb,jsonb) to postgres;

create or replace function public.create_goods_receipt(p_header jsonb, p_lines jsonb)
returns uuid
language sql
security definer
set search_path = ''
as $function$
  select private.create_goods_receipt(p_header,p_lines)
$function$;

revoke all on function public.create_goods_receipt(jsonb,jsonb) from public, anon;
grant execute on function public.create_goods_receipt(jsonb,jsonb) to authenticated;
