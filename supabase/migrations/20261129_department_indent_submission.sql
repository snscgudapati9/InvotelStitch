-- Department indent submission: department-scoped request creation.
-- Store Manager retains the existing cross-department review permissions.
-- Department users can only create/read requests for their assigned department.

create or replace function private.current_department_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select r.department_id
  from public.app_user_roles r
  where auth.uid() is not null
    and lower(r.user_email) = lower(coalesce((select auth.jwt()->>'email'), ''))
    and upper(r.app_role) = 'DEPARTMENT_USER'
    and r.is_active = true
    and r.department_id is not null
  limit 1;
$$;

create or replace function private.department_catalogue_internal()
returns table (
  id uuid,
  item_code text,
  item_name text,
  department text,
  category text,
  unit text,
  reorder_level numeric
)
language sql
stable
security definer
set search_path = ''
as $$
  select i.id, i.item_code, i.item_name, i.department, i.category, i.unit, i.reorder_level
  from public.items i
  where auth.uid() is not null
    and i.active_status = 'ACTIVE'
    and private.current_department_id() is not null
  order by i.department, i.item_name;
$$;

create or replace function private.active_item_unit(p_item_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select i.unit
  from public.items i
  where auth.uid() is not null
    and private.current_department_id() is not null
    and i.id = p_item_id
    and i.active_status = 'ACTIVE';
$$;

grant usage on schema private to authenticated;
grant execute on function private.current_department_id() to authenticated;
grant execute on function private.department_catalogue_internal() to authenticated;
grant execute on function private.active_item_unit(uuid) to authenticated;

create or replace function public.get_my_department_id()
returns uuid
language sql
stable
security invoker
set search_path = ''
as $
  select private.current_department_id();
$;

revoke all on function public.get_my_department_id() from public, anon;
grant execute on function public.get_my_department_id() to authenticated;

create or replace function public.get_department_catalogue()
returns table (
  id uuid,
  item_code text,
  item_name text,
  department text,
  category text,
  unit text,
  reorder_level numeric
)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from private.department_catalogue_internal();
$$;

revoke all on function public.get_department_catalogue() from public, anon;
grant execute on function public.get_department_catalogue() to authenticated;

drop policy if exists indents_department_user_insert on public.indents;
create policy indents_department_user_insert
on public.indents
for insert
to authenticated
with check (
  department_id = (select private.current_department_id())
  and lower(coalesce(requested_by, '')) = lower(coalesce((select auth.jwt()->>'email'), ''))
  and status = 'SUBMITTED'
);

drop policy if exists indents_department_user_select on public.indents;
create policy indents_department_user_select
on public.indents
for select
to authenticated
using (
  department_id = (select private.current_department_id())
  and lower(coalesce(requested_by, '')) = lower(coalesce((select auth.jwt()->>'email'), ''))
);

drop policy if exists indent_lines_department_user_insert on public.indent_lines;
create policy indent_lines_department_user_insert
on public.indent_lines
for insert
to authenticated
with check (
  exists (
    select 1
    from public.indents i
    where i.id = indent_id
      and i.department_id = (select private.current_department_id())
      and lower(coalesce(i.requested_by, '')) = lower(coalesce((select auth.jwt()->>'email'), ''))
      and i.status = 'SUBMITTED'
  )
);

drop policy if exists indent_lines_department_user_select on public.indent_lines;
create policy indent_lines_department_user_select
on public.indent_lines
for select
to authenticated
using (
  exists (
    select 1
    from public.indents i
    where i.id = indent_id
      and i.department_id = (select private.current_department_id())
      and lower(coalesce(i.requested_by, '')) = lower(coalesce((select auth.jwt()->>'email'), ''))
  )
);

create or replace function public.submit_department_indent(
  p_department_id uuid,
  p_lines jsonb,
  p_notes text default null
)
returns table (indent_id uuid, indent_number text, line_count integer)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_indent_id uuid;
  v_indent_number text;
  v_line jsonb;
  v_item_id uuid;
  v_qty numeric;
  v_unit text;
  v_count integer := 0;
  v_email text := lower(coalesce((select auth.jwt()->>'email'), ''));
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if p_department_id is distinct from (select private.current_department_id()) then
    raise exception 'You can submit indents only for your assigned department';
  end if;

  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 or jsonb_array_length(p_lines) > 100 then
    raise exception 'Add between 1 and 100 item lines';
  end if;

  v_indent_number := 'IND-' || to_char(now() at time zone 'Asia/Kolkata', 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));

  insert into public.indents (indent_number, department_id, indent_date, status, requested_by, notes)
  values (v_indent_number, p_department_id, (now() at time zone 'Asia/Kolkata')::date, 'SUBMITTED', v_email, nullif(trim(coalesce(p_notes, '')), ''))
  returning id into v_indent_id;

  for v_line in select value from jsonb_array_elements(p_lines)
  loop
    v_item_id := (v_line->>'item_id')::uuid;
    v_qty := (v_line->>'quantity')::numeric;
    if v_item_id is null or v_qty is null or v_qty <= 0 then
      raise exception 'Each line requires a valid item_id and quantity greater than zero';
    end if;
    v_unit := private.active_item_unit(v_item_id);
    if v_unit is null then
      raise exception 'An item is unavailable or inactive. Refresh the catalogue and try again';
    end if;

    insert into public.indent_lines (indent_id, item_id, requested_qty, approved_qty, issued_qty, base_uom, fifo_issue_value, notes)
    values (v_indent_id, v_item_id, v_qty, null, 0, v_unit, 0, nullif(trim(coalesce(v_line->>'notes', '')), ''));
    v_count := v_count + 1;
  end loop;

  return query select v_indent_id, v_indent_number, v_count;
end;
$$;

revoke all on function public.submit_department_indent(uuid, jsonb, text) from public, anon;
grant execute on function public.submit_department_indent(uuid, jsonb, text) to authenticated;
