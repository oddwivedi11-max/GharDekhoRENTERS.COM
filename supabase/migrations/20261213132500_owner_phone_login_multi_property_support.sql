-- Phone remains an account-level identifier. Properties continue to reference
-- owners.id, so one owner identity can own many property rows.
-- Existing duplicate phone rows are deliberately left untouched; the phone-login
-- resolver rejects ambiguous matches until the user authorizes account cleanup.

create index if not exists users_phone_lookup_idx
  on public.users (phone)
  where phone is not null;

create or replace function public.enforce_user_phone_rules()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_phone text := nullif(trim(coalesce(new.phone, '')), '');
begin
  if v_phone is null then
    return new;
  end if;

  if v_phone !~ '^\+91[6-9][0-9]{9}$' then
    raise exception 'Invalid phone number. Enter a valid 10-digit Indian mobile number starting with 6, 7, 8 or 9.';
  end if;

  if right(v_phone, 10) ~ '^([0-9])\1{9}$' then
    raise exception 'Repeated or dummy numbers are not allowed.';
  end if;

  -- Prevent two concurrent signup/profile-update transactions from claiming
  -- the same number before either transaction can see the other's row.
  perform pg_advisory_xact_lock(hashtextextended(v_phone, 0));

  if exists (
    select 1
    from public.users u
    where u.phone = v_phone
      and u.id <> new.id
  ) then
    raise exception 'This phone number is already registered with another GharDekho account.';
  end if;

  return new;
end;
$function$;

revoke all on function public.enforce_user_phone_rules() from public, anon, authenticated;
