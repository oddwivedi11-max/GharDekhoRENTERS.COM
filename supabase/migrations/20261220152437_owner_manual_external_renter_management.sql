-- Allow Owners to manage ordinary/offline renters who do not have GDR accounts.
-- Existing occupancy records are retained. A manual renter is stored with renter_id
-- and visit_id both NULL; no auth.users or public.users row is created.

alter table public.property_occupancies
  alter column renter_id drop not null,
  alter column visit_id drop not null;

create or replace function public.owner_add_manual_renter(
  p_property_id uuid,
  p_renter_name text,
  p_renter_phone text default null,
  p_move_in_date date default current_date,
  p_expected_move_out_at date default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_owner_id uuid;
  v_listing_type text;
  v_available_beds integer;
  v_name text := nullif(btrim(p_renter_name), '');
  v_phone text := nullif(regexp_replace(coalesce(p_renter_phone, ''), '[^0-9]', '', 'g'), '');
  v_move_in_date date := coalesce(p_move_in_date, current_date);
  v_occupancy_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  select o.id into v_owner_id
  from public.owners o
  where o.user_id = v_user_id;

  if v_owner_id is null then
    raise exception 'Owner profile not found';
  end if;

  if v_name is null or length(v_name) < 2 or length(v_name) > 120 then
    raise exception 'Enter a renter name between 2 and 120 characters';
  end if;

  if length(coalesce(v_phone, '')) = 12 and left(v_phone, 2) = '91' then
    v_phone := right(v_phone, 10);
  end if;

  if v_phone is not null and v_phone !~ '^[6-9][0-9]{9}$' then
    raise exception 'Enter a valid 10-digit Indian mobile number, or leave it blank';
  end if;

  if v_move_in_date > current_date then
    raise exception 'Move-in date cannot be in the future for an active renter';
  end if;

  if p_expected_move_out_at is not null and p_expected_move_out_at < v_move_in_date then
    raise exception 'Expected move-out date cannot be earlier than the move-in date';
  end if;

  if p_expected_move_out_at is not null and p_expected_move_out_at < current_date then
    raise exception 'Expected move-out date must be today or in the future';
  end if;

  select p.listing_type, p.available_beds
    into v_listing_type, v_available_beds
  from public.properties p
  where p.id = p_property_id
    and p.owner_id = v_owner_id
    and p.deleted_at is null
  for update;

  if not found then
    raise exception 'Property not found in your active Owner inventory';
  end if;

  if v_listing_type = 'home' then
    if exists (
      select 1
      from public.property_occupancies po
      where po.property_id = p_property_id
        and po.owner_id = v_owner_id
        and po.released_at is null
    ) then
      raise exception 'This home already has an active renter. Release the current renter first.';
    end if;
  else
    if v_available_beds is null or v_available_beds < 1 then
      raise exception 'No vacant bed is available in this PG/Hostel';
    end if;
  end if;

  insert into public.property_occupancies (
    property_id,
    owner_id,
    renter_id,
    visit_id,
    renter_name,
    renter_phone,
    occupied_at,
    expected_move_out_at
  )
  values (
    p_property_id,
    v_owner_id,
    null,
    null,
    v_name,
    v_phone,
    (v_move_in_date::timestamp without time zone at time zone 'Asia/Kolkata'),
    p_expected_move_out_at
  )
  returning id into v_occupancy_id;

  if v_listing_type in ('pg', 'hostel') then
    update public.properties
    set available_beds = greatest(coalesce(available_beds, 0) - 1, 0)
    where id = p_property_id
      and owner_id = v_owner_id;
  end if;

  return v_occupancy_id;
end;
$function$;

revoke all on function public.owner_add_manual_renter(uuid, text, text, date, date)
  from public, anon;
grant execute on function public.owner_add_manual_renter(uuid, text, text, date, date)
  to authenticated;

create or replace function public.owner_release_current_renter(
  p_occupancy_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_owner_id uuid;
  v_property_id uuid;
  v_listing_type text;
  v_total_beds integer;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  select o.id into v_owner_id
  from public.owners o
  where o.user_id = v_user_id;

  if v_owner_id is null then
    raise exception 'Owner profile not found';
  end if;

  select po.property_id, p.listing_type, p.total_beds
    into v_property_id, v_listing_type, v_total_beds
  from public.property_occupancies po
  join public.properties p on p.id = po.property_id
  where po.id = p_occupancy_id
    and po.owner_id = v_owner_id
    and po.released_at is null
    and p.owner_id = v_owner_id
    and p.deleted_at is null
  for update of po, p;

  if not found then
    raise exception 'Active renter not found in your Owner account';
  end if;

  if v_listing_type in ('pg', 'hostel') then
    update public.properties
    set available_beds = least(
      coalesce(available_beds, 0) + 1,
      coalesce(v_total_beds, 1)
    )
    where id = v_property_id
      and owner_id = v_owner_id;
  end if;

  update public.property_occupancies
  set released_at = now()
  where id = p_occupancy_id
    and owner_id = v_owner_id
    and released_at is null;
end;
$function$;

revoke all on function public.owner_release_current_renter(uuid)
  from public, anon;
grant execute on function public.owner_release_current_renter(uuid)
  to authenticated;
