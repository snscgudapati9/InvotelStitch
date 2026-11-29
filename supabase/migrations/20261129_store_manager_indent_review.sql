create or replace function private.review_department_indent(
  p_indent_id uuid,
  p_decision text,
  p_lines jsonb default '[]'::jsonb
)
returns table(indent_id uuid, indent_number text, status text, reviewed_line_count integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(coalesce((select auth.jwt() ->> 'email'), ''));
  v_role_ok boolean;
  v_status text;
  v_indent_number text;
  v_line_count integer;
  v_payload_count integer;
  v_updated_count integer;
  v_decision text := upper(trim(coalesce(p_decision, '')));
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  select (v_email = 'saichandgudapati@gmail.com') or exists (
    select 1 from public.app_user_roles r
    where lower(r.user_email) = v_email
      and upper(r.app_role) = 'STORE_MANAGER'
      and r.is_active = true
  ) into v_role_ok;
  if not coalesce(v_role_ok, false) then
    raise exception 'Store Manager or Owner access required' using errcode = '42501';
  end if;
  if v_decision not in ('ACCEPTED', 'REJECTED') then
    raise exception 'Decision must be ACCEPTED or REJECTED' using errcode = '22023';
  end if;
  select i.status, i.indent_number into v_status, v_indent_number
  from public.indents i where i.id = p_indent_id for update;
  if not found then
    raise exception 'Indent not found' using errcode = 'P0002';
  end if;
  if v_status <> 'SUBMITTED' then
    raise exception 'Only SUBMITTED indents can be reviewed' using errcode = '55000';
  end if;
  select count(*) into v_line_count from public.indent_lines l where l.indent_id = p_indent_id;
  if v_decision = 'REJECTED' then
    update public.indent_lines set approved_qty = 0 where indent_id = p_indent_id;
  else
    if jsonb_typeof(p_lines) <> 'array' then
      raise exception 'Approved quantities must be supplied as an array' using errcode = '22023';
    end if;
    select count(*) into v_payload_count from jsonb_array_elements(p_lines);
    if v_payload_count <> v_line_count then
      raise exception 'Provide one approved quantity for every indent line' using errcode = '22023';
    end if;
    update public.indent_lines l
       set approved_qty = (x.value ->> 'approved_qty')::numeric
    from jsonb_array_elements(p_lines) x(value)
    where l.indent_id = p_indent_id
      and l.id = (x.value ->> 'line_id')::uuid
      and (x.value ->> 'approved_qty')::numeric >= 0
      and (x.value ->> 'approved_qty')::numeric <= l.requested_qty;
    get diagnostics v_updated_count = row_count;
    if v_updated_count <> v_line_count then
      raise exception 'Invalid line IDs or approved quantities. Values must be between zero and requested quantity.' using errcode = '22023';
    end if;
    if not exists (
      select 1 from public.indent_lines l
      where l.indent_id = p_indent_id and coalesce(l.approved_qty, 0) > 0
    ) then
      raise exception 'At least one line must have an approved quantity greater than zero' using errcode = '22023';
    end if;
  end if;
  update public.indents
     set status = v_decision, approved_by = v_email, approved_at = now()
   where id = p_indent_id;
  return query select p_indent_id, v_indent_number, v_decision, v_line_count;
end;
$$;
revoke all on function private.review_department_indent(uuid, text, jsonb) from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.review_department_indent(uuid, text, jsonb) to authenticated;

create or replace function public.review_department_indent(
  p_indent_id uuid,
  p_decision text,
  p_lines jsonb default '[]'::jsonb
)
returns table(indent_id uuid, indent_number text, status text, reviewed_line_count integer)
language sql
security invoker
set search_path = ''
as $$ select * from private.review_department_indent(p_indent_id, p_decision, p_lines); $$;
revoke all on function public.review_department_indent(uuid, text, jsonb) from public, anon;
grant execute on function public.review_department_indent(uuid, text, jsonb) to authenticated;
