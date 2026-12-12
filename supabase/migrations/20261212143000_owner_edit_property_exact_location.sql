-- Let owners update the exact address and map point on an existing listing.
-- Preserve the legacy 14-argument client call shape via defaults on the new fields.
drop function if exists public.owner_update_property(
  uuid, text, text, text, boolean, integer, integer,
  text, text, numeric, integer, text, text, text
);

create function public.owner_update_property(
  p_property_id uuid,
  p_listing_type text,
  p_room_type text,
  p_gender_preference text,
  p_food_included boolean,
  p_total_beds integer,
  p_available_beds integer,
  p_title text,
  p_location text,
  p_rent numeric,
  p_bhk integer,
  p_furnishing text,
  p_description text,
  p_image_url text,
  p_address text default null,
  p_pincode text default null,
  p_latitude double precision default null,
  p_longitude double precision default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_owner_id uuid;
  v_property public.properties;
  v_image_prefix text;
  v_image_value text := nullif(btrim(coalesce(p_image_url, '')), '');
  v_new_location text;
  v_new_address text;
  v_new_pincode text;
  v_new_latitude double precision;
  v_new_longitude double precision;
  v_requires_reverification boolean := false;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  select o.id into v_owner_id
  from public.owners o
  where o.user_id = v_user_id
  limit 1;

  if v_owner_id is null then
    raise exception 'Owner profile not found';
  end if;

  select p.* into v_property
  from public.properties p
  where p.id = p_property_id
    and p.owner_id = v_owner_id
    and p.deleted_at is null
  for update;

  if not found then
    raise exception 'Property not found or access denied';
  end if;

  v_new_location := btrim(coalesce(p_location, ''));

  if p_address is not null then
    v_new_address := nullif(btrim(p_address), '');
  elsif v_new_location is distinct from btrim(coalesce(v_property.location, '')) then
    v_new_address := v_new_location;
  else
    v_new_address := coalesce(nullif(btrim(v_property.address), ''), v_new_location);
  end if;

  if p_pincode is null then
    v_new_pincode := v_property.pincode;
  else
    v_new_pincode := nullif(regexp_replace(btrim(p_pincode), '[^0-9]', '', 'g'), '');
  end if;

  v_new_latitude := coalesce(p_latitude, v_property.latitude);
  v_new_longitude := coalesce(p_longitude, v_property.longitude);

  if v_new_pincode is not null and v_new_pincode !~ '^[0-9]{6}$' then
    raise exception 'PIN code must contain exactly six digits';
  end if;

  if (v_new_latitude is null) <> (v_new_longitude is null) then
    raise exception 'Both latitude and longitude are required for an exact map point';
  end if;

  if v_new_latitude is not null and (
    v_new_latitude < 6 or v_new_latitude > 38.5
    or v_new_longitude < 68 or v_new_longitude > 98.5
  ) then
    raise exception 'Choose a valid property location within India';
  end if;

  v_requires_reverification :=
    p_listing_type is distinct from v_property.listing_type
    or v_new_location is distinct from btrim(coalesce(v_property.location, ''))
    or v_new_address is distinct from nullif(btrim(v_property.address), '')
    or v_new_pincode is distinct from nullif(btrim(v_property.pincode), '')
    or v_new_latitude is distinct from v_property.latitude
    or v_new_longitude is distinct from v_property.longitude;

  if v_property.status = 'occupied' and v_requires_reverification then
    raise exception 'Release current occupancy before changing the address or listing type';
  end if;

  if p_listing_type not in ('home', 'pg', 'hostel') then
    raise exception 'Invalid property type';
  end if;

  if nullif(btrim(coalesce(p_title, '')), '') is null or length(btrim(p_title)) > 120 then
    raise exception 'Property title is required and must be 120 characters or fewer';
  end if;

  if v_new_location = '' or length(v_new_location) > 300 then
    raise exception 'Property location is required and must be 300 characters or fewer';
  end if;

  if v_new_address is null or length(v_new_address) > 300 then
    raise exception 'Property address is required and must be 300 characters or fewer';
  end if;

  if p_rent is null or p_rent < 1 or p_rent > 10000000 then
    raise exception 'Monthly rent must be between 1 and 10000000';
  end if;

  if p_description is not null and length(p_description) > 2000 then
    raise exception 'Description must be 2000 characters or fewer';
  end if;

  if p_furnishing is not null and p_furnishing not in ('Furnished', 'Semi-Furnished', 'Unfurnished') then
    raise exception 'Invalid furnishing option';
  end if;

  if p_listing_type = 'home' then
    if p_bhk is null or p_bhk < 1 or p_bhk > 20 then
      raise exception 'Valid BHK is required for a home';
    end if;
  else
    if nullif(btrim(coalesce(p_room_type, '')), '') is null
       or nullif(btrim(coalesce(p_gender_preference, '')), '') is null
       or p_total_beds is null or p_total_beds < 1
       or p_available_beds is null or p_available_beds < 0
       or p_available_beds > p_total_beds then
      raise exception 'Valid PG/hostel room and bed details are required';
    end if;
  end if;

  -- Existing legacy URLs may remain unchanged while other fields are edited.
  -- A new/replaced photo must be in this owner's own public storage folder.
  v_image_prefix := 'https://gktmaiwqvtusnegevdle.supabase.co/storage/v1/object/public/property-images/' || v_user_id::text || '/';

  if v_image_value is not null
     and v_image_value is distinct from v_property.image_url
     and left(v_image_value, length(v_image_prefix)) <> v_image_prefix then
    raise exception 'Property image must be uploaded to this account''s property-images folder';
  end if;

  update public.properties
  set title = btrim(p_title),
      name = btrim(p_title),
      location = v_new_location,
      address = v_new_address,
      area = nullif(btrim(split_part(v_new_location, ',', 1)), ''),
      pincode = v_new_pincode,
      latitude = v_new_latitude,
      longitude = v_new_longitude,
      verification_status = case
        when v_requires_reverification then 'pending'
        else v_property.verification_status
      end,
      status = case
        when v_requires_reverification then 'pending'
        else v_property.status
      end,
      rent = p_rent,
      bhk = case when p_listing_type = 'home' then p_bhk else null end,
      furnishing = p_furnishing,
      listing_type = p_listing_type,
      room_type = case when p_listing_type = 'home' then null else nullif(btrim(p_room_type), '') end,
      gender_preference = case when p_listing_type = 'home' then null else nullif(btrim(p_gender_preference), '') end,
      total_beds = case when p_listing_type = 'home' then null else p_total_beds end,
      available_beds = case when p_listing_type = 'home' then null else p_available_beds end,
      food_included = case when p_listing_type = 'home' then null else p_food_included end,
      description = nullif(btrim(coalesce(p_description, '')), ''),
      image_url = v_image_value
  where id = p_property_id
    and owner_id = v_owner_id;

  return jsonb_build_object(
    'success', true,
    'id', p_property_id,
    'requires_reverification', v_requires_reverification,
    'location_saved', true
  );
end
$function$;

revoke all on function public.owner_update_property(
  uuid, text, text, text, boolean, integer, integer,
  text, text, numeric, integer, text, text, text,
  text, text, double precision, double precision
) from public, anon;

grant execute on function public.owner_update_property(
  uuid, text, text, text, boolean, integer, integer,
  text, text, numeric, integer, text, text, text,
  text, text, double precision, double precision
) to authenticated;
