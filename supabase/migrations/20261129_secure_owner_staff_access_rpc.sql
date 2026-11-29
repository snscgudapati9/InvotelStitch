create or replace function private.owner_set_department_user(
  p_email text,
  p_department_id uuid,
  p_is_active boolean default true
)
returns table(user_email text, app_role text, department_id uuid, is_active boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_owner_email text := lower(coalesce((select auth.jwt() ->> 'email'), ''));
  v_count integer;
  v_role text;
begin
  if auth.uid() is null or v_owner_email <> 'saichandgudapati@gmail.com' then
    raise exception 'Owner access required' using errcode = '42501';
  end if;
  if v_email !~ '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$' then
    raise exception 'Enter a valid staff email address' using errcode = '22023';
  end if;
  if p_department_id is null then
    raise exception 'Select a department' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.departments d
    where d.id = p_department_id and upper(d.active_status) = 'ACTIVE'
  ) then
    raise exception 'Selected department is not active' using errcode = '22023';
  end if;
  select count(*), min(r.app_role)
    into v_count, v_role
  from public.app_user_roles r
  where lower(r.user_email) = v_email;
  if v_count > 1 then
    raise exception 'Duplicate role records exist for this email; resolve them before changing access' using errcode = '23505';
  elsif v_count = 1 and upper(coalesce(v_role, '')) <> 'DEPARTMENT_USER' then
    raise exception 'This email already has a different application role. Existing role was not changed.' using errcode = '23505';
  elsif v_count = 1 then
    update public.app_user_roles
       set department_id = p_department_id,
           is_active = coalesce(p_is_active, true)
     where lower(user_email) = v_email
     returning public.app_user_roles.user_email,
               public.app_user_roles.app_role,
               public.app_user_roles.department_id,
               public.app_user_roles.is_active
          into user_email, app_role, department_id, is_active;
    return next;
  else
    insert into public.app_user_roles(user_email, app_role, department_id, is_active)
    values (v_email, 'DEPARTMENT_USER', p_department_id, coalesce(p_is_active, true))
    returning public.app_user_roles.user_email,
              public.app_user_roles.app_role,
              public.app_user_roles.department_id,
              public.app_user_roles.is_active
         into user_email, app_role, department_id, is_active;
    return next;
  end if;
end;
$$;

revoke all on function private.owner_set_department_user(text, uuid, boolean) from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.owner_set_department_user(text, uuid, boolean) to authenticated;

create or replace function public.owner_set_department_user(
  p_email text,
  p_department_id uuid,
  p_is_active boolean default true
)
returns table(user_email text, app_role text, department_id uuid, is_active boolean)
language sql
security invoker
set search_path = ''
as $$
  select * from private.owner_set_department_user(p_email, p_department_id, p_is_active);
$$;

revoke all on function public.owner_set_department_user(text, uuid, boolean) from public, anon;
grant execute on function public.owner_set_department_user(text, uuid, boolean) to authenticated;
