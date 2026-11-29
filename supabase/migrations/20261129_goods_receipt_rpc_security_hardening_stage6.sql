-- Stage 6 security hardening: keep exposed RPC SECURITY INVOKER.
-- The private implementation performs the explicit Owner check under SECURITY DEFINER.
grant usage on schema private to authenticated;
grant execute on function private.create_goods_receipt(jsonb,jsonb) to authenticated;

create or replace function public.create_goods_receipt(p_header jsonb, p_lines jsonb)
returns uuid
language sql
security invoker
set search_path = ''
as $function$
  select private.create_goods_receipt(p_header,p_lines)
$function$;

revoke all on function public.create_goods_receipt(jsonb,jsonb) from public, anon;
grant execute on function public.create_goods_receipt(jsonb,jsonb) to authenticated;