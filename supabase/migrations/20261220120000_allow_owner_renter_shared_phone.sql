-- Allow one Renter profile and one Owner profile to share an Indian mobile number.
-- Email remains unique. The primary role determines the account type for signup.
-- Existing legacy duplicate phone rows are not deleted or reassigned.

create or replace function public.enforce_user_phone_rules()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_phone text := nullif(trim(coalesce(new.phone, '')), '');
  v_primary_role text := lower(coalesce(new.role::text, ''));
  v_role_label text;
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

  if v_primary_role not in ('tenant', 'owner') then
    raise exception 'Select a valid Renter or Owner account type before saving a phone number.';
  end if;

  v_role_label := case when v_primary_role = 'owner' then 'Owner' else 'Renter' end;

  -- Serialize claims for this mobile number, while allowing one profile of
  -- each primary type to use it.
  perform pg_advisory_xact_lock(hashtextextended(v_phone, 0));

  if exists (
    select 1
    from public.users u
    where u.phone = v_phone
      and u.id <> new.id
      and lower(coalesce(u.role::text, '')) = v_primary_role
  ) then
    raise exception 'This phone number is already registered for another % account. The same phone may be used once for an Owner account and once for a Renter account.', v_role_label;
  end if;

  return new;
end;
$function$;

revoke all on function public.enforce_user_phone_rules() from public, anon, authenticated;
