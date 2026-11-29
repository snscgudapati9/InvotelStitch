-- Stage 15K: Owner staff email regex regression checks.
-- Safe to run on any database: expression-only assertions; no tables or roles are changed.

do $$
begin
  if not ('staff@example.com' ~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+[.][A-Z]{2,}$') then
    raise exception 'FAIL: lowercase email should be accepted';
  end if;

  if not ('Staff.Name+Ops@Example.COM' ~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+[.][A-Z]{2,}$') then
    raise exception 'FAIL: mixed-case email should be accepted';
  end if;

  if not ('STAFF@EXAMPLE.COM' ~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+[.][A-Z]{2,}$') then
    raise exception 'FAIL: uppercase email should be accepted';
  end if;

  if 'staff.example.com' ~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+[.][A-Z]{2,}$' then
    raise exception 'FAIL: address without @ should be rejected';
  end if;

  if 'staff@' ~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+[.][A-Z]{2,}$' then
    raise exception 'FAIL: incomplete domain should be rejected';
  end if;

  if '' ~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+[.][A-Z]{2,}$' then
    raise exception 'FAIL: blank email should be rejected';
  end if;

  raise notice 'PASS: lowercase, mixed-case, uppercase and invalid/blank email regex cases';
end
$$;
