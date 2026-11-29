-- Stage 5: issue approved department quantities from FIFO at Store Manager hand-off.
-- Department collection only confirms receipt; it must never deduct stock a second time.

create or replace function private.store_mark_indent_ready(p_indent_id uuid, p_quantities jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_indent public.indents%rowtype;
  v_line public.indent_lines%rowtype;
  v_batch public.stock_batches%rowtype;
  v_qty numeric(14,3);
  v_need numeric(14,3);
  v_take numeric(14,3);
  v_available numeric(14,3);
  v_line_value numeric(14,2);
  v_total_value numeric(14,2) := 0;
  v_pin text;
  v_old_status text;
  v_line_count integer;
  v_payload_count integer;
  v_updated_count integer := 0;
  v_email text := lower(coalesce((select auth.jwt()->>'email'), ''));
begin
  perform pg_advisory_xact_lock(771234567890);

  if not private.app_can_manage_indent(p_indent_id) then
    raise exception 'Store Manager or Owner access required' using errcode = '42501';
  end if;

  select * into v_indent
  from public.indents
  where id = p_indent_id
  for update;

  if not found then raise exception 'Indent not found'; end if;
  if v_indent.status not in ('ACCEPTED','PICKING') then
    raise exception 'Only accepted indents can be issued';
  end if;

  if jsonb_typeof(p_quantities) <> 'array' then
    raise exception 'Actual issue quantities must be supplied as an array';
  end if;

  select count(*) into v_line_count
  from public.indent_lines where indent_id = p_indent_id;

  select count(*) into v_payload_count
  from jsonb_array_elements(p_quantities);

  if v_payload_count <> v_line_count then
    raise exception 'Provide one actual issue quantity for every indent line';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_quantities) q(value)
    group by q.value->>'line_id'
    having count(*) > 1
  ) then
    raise exception 'Duplicate indent line in issue quantities';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_quantities) q(value)
    where nullif(q.value->>'line_id','') is null
       or nullif(q.value->>'quantity','') is null
       or (q.value->>'quantity') !~ '^([0-9]+)([.][0-9]+)?$'
  ) then
    raise exception 'Each issue line needs a valid line ID and non-negative quantity';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_quantities) q(value)
    left join public.indent_lines l
      on l.id = (q.value->>'line_id')::uuid
     and l.indent_id = p_indent_id
    where l.id is null
       or (q.value->>'quantity')::numeric < 0
       or (q.value->>'quantity')::numeric > coalesce(l.approved_qty,0)
  ) then
    raise exception 'Actual issue quantity cannot exceed the approved quantity';
  end if;

  if not exists (
    select 1 from jsonb_array_elements(p_quantities) q(value)
    where (q.value->>'quantity')::numeric > 0
  ) then
    raise exception 'Issue at least one positive quantity';
  end if;

  if exists (
    select 1 from public.indent_lines l
    where l.indent_id = p_indent_id and coalesce(l.issued_qty,0) > 0
  ) or exists (
    select 1 from public.fifo_issue_allocations a
    join public.indent_lines l on l.id = a.indent_line_id
    where l.indent_id = p_indent_id
  ) or exists (
    select 1 from public.stock_movements m
    where m.reference_type = 'INDENT'
      and m.reference_id = p_indent_id
      and m.movement_type = 'DEPARTMENT_ISSUE'
  ) then
    raise exception 'This indent already has a stock issue. Duplicate issue blocked.';
  end if;

  for v_line in
    select * from public.indent_lines
    where indent_id = p_indent_id
    order by item_id, id
    for update
  loop
    select (q.value->>'quantity')::numeric
      into v_qty
    from jsonb_array_elements(p_quantities) q(value)
    where q.value->>'line_id' = v_line.id::text;

    v_qty := coalesce(v_qty,0);
    if v_qty = 0 then
      update public.indent_lines set issued_qty = 0, fifo_issue_value = 0 where id = v_line.id;
      v_updated_count := v_updated_count + 1;
      continue;
    end if;

    select greatest(
      coalesce((select sum(b.remaining_qty) from public.stock_batches b where b.item_id = v_line.item_id),0)
      - coalesce((
          select sum(r.reserved_qty)
          from public.indent_reservations r
          join public.indent_lines rl on rl.id = r.indent_line_id
          where r.item_id = v_line.item_id
            and r.status = 'ACTIVE'
            and rl.indent_id <> p_indent_id
        ),0),
      0
    ) into v_available;

    if v_qty > v_available then
      raise exception 'Insufficient unreserved stock for item %. Available %, issue requested %',
        v_line.item_id, v_available, v_qty;
    end if;

    v_need := v_qty;
    v_line_value := 0;

    for v_batch in
      select * from public.stock_batches
      where item_id = v_line.item_id and remaining_qty > 0
      order by received_at, id
      for update
    loop
      exit when v_need <= 0;
      v_take := least(v_need, v_batch.remaining_qty);
      update public.stock_batches
      set remaining_qty = remaining_qty - v_take
      where id = v_batch.id;

      insert into public.fifo_issue_allocations(
        indent_line_id, stock_batch_id, allocated_qty, unit_cost, extended_cost
      ) values (
        v_line.id, v_batch.id, v_take, v_batch.unit_cost,
        round(v_take * v_batch.unit_cost, 2)
      );

      v_need := v_need - v_take;
      v_line_value := v_line_value + round(v_take * v_batch.unit_cost, 2);
    end loop;

    if v_need > 0 then
      raise exception 'FIFO stock changed during issue for item %. Shortage % %',
        v_line.item_id, v_need, v_line.base_uom;
    end if;

    update public.indent_lines
    set issued_qty = v_qty, fifo_issue_value = round(v_line_value,2)
    where id = v_line.id;

    insert into public.stock_movements(
      item_id, movement_type, movement_date, quantity_out, unit_cost,
      reference_type, reference_id, notes, created_by
    ) values (
      v_line.item_id, 'DEPARTMENT_ISSUE', now(), v_qty,
      case when v_qty > 0 then round(v_line_value / v_qty, 4) end,
      'INDENT', p_indent_id, 'FIFO issue to department for ' || v_indent.indent_number, v_email
    );

    update public.indent_reservations
    set status = 'CONSUMED', released_at = now()
    where indent_line_id = v_line.id and status = 'ACTIVE';

    v_total_value := v_total_value + v_line_value;
    v_updated_count := v_updated_count + 1;
  end loop;

  if v_updated_count <> v_line_count then
    raise exception 'Not all indent lines were processed';
  end if;

  v_pin := lpad(
    ((('x' || substr(encode(extensions.gen_random_bytes(4),'hex'),1,8))::bit(32)::bigint % 1000000)::text),
    6, '0'
  );

  insert into public.indent_collections(
    indent_id, pin_hash, pin_expires_at, fifo_issue_value, pin_attempts, pin_consumed_at
  ) values (
    p_indent_id, encode(extensions.digest(v_pin,'sha256'),'hex'),
    now() + interval '30 minutes', round(v_total_value,2), 0, null
  )
  on conflict (indent_id) do update
    set pin_hash = excluded.pin_hash,
        pin_expires_at = excluded.pin_expires_at,
        fifo_issue_value = excluded.fifo_issue_value,
        pin_attempts = 0,
        pin_consumed_at = null,
        receiver_name = null,
        collected_at = null,
        collected_by = null;

  v_old_status := v_indent.status;
  update public.indents
  set status = 'READY_FOR_COLLECTION',
      issued_by = v_email,
      issued_at = now()
  where id = p_indent_id;

  insert into public.indent_status_history(
    indent_id, from_status, to_status, changed_by, note
  ) values (
    p_indent_id, v_old_status, 'READY_FOR_COLLECTION', v_email,
    'Actual quantities issued from FIFO; collection PIN generated'
  );

  return v_pin;
end;
$function$;

create or replace function private.department_collect_indent(
  p_indent_id uuid, p_pin text, p_receiver_name text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_c public.indent_collections%rowtype;
  v_i public.indents%rowtype;
  v_email text := lower(coalesce((select auth.jwt()->>'email'), ''));
  v_department_user boolean;
  v_total_value numeric(14,2);
begin
  perform pg_advisory_xact_lock(771234567890);

  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_pin is null or p_pin !~ '^[0-9]{6}
    raise exception 'Enter the 6-digit collection PIN';
  end if;
  if nullif(trim(p_receiver_name),'') is null then
    raise exception 'Receiver name is required';
  end if;

  select * into v_i
  from public.indents
  where id = p_indent_id
  for update;

  if not found or v_i.status <> 'READY_FOR_COLLECTION' then
    raise exception 'Indent is not ready for collection';
  end if;

  select exists (
    select 1 from public.app_user_roles r
    where lower(r.user_email) = v_email
      and upper(r.app_role) = 'DEPARTMENT_USER'
      and r.is_active = true
      and r.department_id = v_i.department_id
  ) into v_department_user;

  if v_email <> 'saichandgudapati@gmail.com' and not coalesce(v_department_user,false) then
    raise exception 'Only assigned department staff can confirm collection' using errcode = '42501';
  end if;

  select * into v_c
  from public.indent_collections
  where indent_id = p_indent_id
  for update;

  if not found or v_c.pin_consumed_at is not null then
    raise exception 'PIN is invalid or already used';
  end if;
  if v_c.pin_expires_at < now() then
    raise exception 'PIN expired. Ask Store Manager to regenerate it';
  end if;
  if v_c.pin_attempts >= 5 then
    raise exception 'Too many incorrect attempts. Ask Store Manager to regenerate the PIN';
  end if;

  if v_c.pin_hash <> encode(extensions.digest(p_pin,'sha256'),'hex') then
    update public.indent_collections
    set pin_attempts = pin_attempts + 1
    where id = v_c.id;
    return jsonb_build_object(
      'success', false,
      'message', 'Incorrect PIN. Attempts remaining: ' || (4-v_c.pin_attempts)
    );
  end if;

  select coalesce(sum(l.fifo_issue_value),0)
    into v_total_value
  from public.indent_lines l
  where l.indent_id = p_indent_id;

  if not exists (
    select 1 from public.indent_lines l
    where l.indent_id = p_indent_id and coalesce(l.issued_qty,0) > 0
  ) then
    raise exception 'No issued quantities exist for this indent';
  end if;

  -- FIFO and stock movement were committed at Store Manager issue time.
  -- Collection confirmation must not touch stock_batches or stock_movements.
  update public.indent_collections
  set pin_consumed_at = now(),
      receiver_name = trim(p_receiver_name),
      collected_at = now(),
      collected_by = v_email,
      fifo_issue_value = round(v_total_value,2)
  where id = v_c.id;

  update public.indents
  set status = 'COLLECTED'
  where id = p_indent_id;

  insert into public.indent_status_history(
    indent_id, from_status, to_status, changed_by, note
  ) values (
    p_indent_id, 'READY_FOR_COLLECTION', 'COLLECTED', v_email,
    'PIN verified; received by ' || trim(p_receiver_name)
  );

  return jsonb_build_object(
    'success', true,
    'indent_id', p_indent_id,
    'indent_number', v_i.indent_number,
    'receiver', trim(p_receiver_name),
    'fifo_issue_value', round(v_total_value,2),
    'collected_at', now()
  );
end;
$function$;

revoke all on function private.store_mark_indent_ready(uuid,jsonb) from public, anon;
revoke all on function private.department_collect_indent(uuid,text,text) from public, anon;
grant execute on function private.store_mark_indent_ready(uuid,jsonb) to authenticated;
grant execute on function private.department_collect_indent(uuid,text,text) to authenticated;

revoke all on function public.store_mark_indent_ready(uuid,jsonb) from public, anon;
revoke all on function public.department_collect_indent(uuid,text,text) from public, anon;
grant execute on function public.store_mark_indent_ready(uuid,jsonb) to authenticated;
grant execute on function public.department_collect_indent(uuid,text,text) to authenticated;
 then
    raise exception 'Enter the 6-digit collection PIN';
  end if;
  if nullif(trim(p_receiver_name),'') is null then
    raise exception 'Receiver name is required';
  end if;

  select * into v_i
  from public.indents
  where id = p_indent_id
  for update;

  if not found or v_i.status <> 'READY_FOR_COLLECTION' then
    raise exception 'Indent is not ready for collection';
  end if;

  select exists (
    select 1 from public.app_user_roles r
    where lower(r.user_email) = v_email
      and upper(r.app_role) = 'DEPARTMENT_USER'
      and r.is_active = true
      and r.department_id = v_i.department_id
  ) into v_department_user;

  if v_email <> 'saichandgudapati@gmail.com' and not coalesce(v_department_user,false) then
    raise exception 'Only assigned department staff can confirm collection' using errcode = '42501';
  end if;

  select * into v_c
  from public.indent_collections
  where indent_id = p_indent_id
  for update;

  if not found or v_c.pin_consumed_at is not null then
    raise exception 'PIN is invalid or already used';
  end if;
  if v_c.pin_expires_at < now() then
    raise exception 'PIN expired. Ask Store Manager to regenerate it';
  end if;
  if v_c.pin_attempts >= 5 then
    raise exception 'Too many incorrect attempts. Ask Store Manager to regenerate the PIN';
  end if;

  if v_c.pin_hash <> encode(extensions.digest(p_pin,'sha256'),'hex') then
    update public.indent_collections
    set pin_attempts = pin_attempts + 1
    where id = v_c.id;
    return jsonb_build_object(
      'success', false,
      'message', 'Incorrect PIN. Attempts remaining: ' || (4-v_c.pin_attempts)
    );
  end if;

  select coalesce(sum(l.fifo_issue_value),0)
    into v_total_value
  from public.indent_lines l
  where l.indent_id = p_indent_id;

  if not exists (
    select 1 from public.indent_lines l
    where l.indent_id = p_indent_id and coalesce(l.issued_qty,0) > 0
  ) then
    raise exception 'No issued quantities exist for this indent';
  end if;

  -- FIFO and stock movement were committed at Store Manager issue time.
  -- Collection confirmation must not touch stock_batches or stock_movements.
  update public.indent_collections
  set pin_consumed_at = now(),
      receiver_name = trim(p_receiver_name),
      collected_at = now(),
      collected_by = v_email,
      fifo_issue_value = round(v_total_value,2)
  where id = v_c.id;

  update public.indents
  set status = 'COLLECTED'
  where id = p_indent_id;

  insert into public.indent_status_history(
    indent_id, from_status, to_status, changed_by, note
  ) values (
    p_indent_id, 'READY_FOR_COLLECTION', 'COLLECTED', v_email,
    'PIN verified; received by ' || trim(p_receiver_name)
  );

  return jsonb_build_object(
    'success', true,
    'indent_id', p_indent_id,
    'indent_number', v_i.indent_number,
    'receiver', trim(p_receiver_name),
    'fifo_issue_value', round(v_total_value,2),
    'collected_at', now()
  );
end;
$function$;

revoke all on function private.store_mark_indent_ready(uuid,jsonb) from public, anon;
revoke all on function private.department_collect_indent(uuid,text,text) from public, anon;
grant execute on function private.store_mark_indent_ready(uuid,jsonb) to authenticated;
grant execute on function private.department_collect_indent(uuid,text,text) to authenticated;

revoke all on function public.store_mark_indent_ready(uuid,jsonb) from public, anon;
revoke all on function public.department_collect_indent(uuid,text,text) from public, anon;
grant execute on function public.store_mark_indent_ready(uuid,jsonb) to authenticated;
grant execute on function public.department_collect_indent(uuid,text,text) to authenticated;
