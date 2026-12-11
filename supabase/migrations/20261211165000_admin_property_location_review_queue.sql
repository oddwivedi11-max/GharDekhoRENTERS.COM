create or replace function public.admin_get_property_location_review()
returns table (
  id uuid, title text, location text, address text, pincode text,
  latitude double precision, longitude double precision, status text,
  verification_status text, owner_name text, owner_verification_status text,
  created_at timestamptz, issue text
)
language plpgsql stable security definer set search_path = ''
as $function$
begin
  if not public.is_ghardekho_admin() then
    raise exception 'Admin access required';
  end if;
  return query
  select p.id, coalesce(p.title,p.name,'Rental property'), p.location, p.address,
    p.pincode, p.latitude, p.longitude, p.status, p.verification_status,
    o.name, o.verification_status, p.created_at,
    case
      when p.latitude is null or p.longitude is null then 'Missing GPS coordinates'
      when p.latitude < 5 or p.latitude > 38.8 or p.longitude < 67 or p.longitude > 98.2 then 'Coordinates outside India'
      when lower(concat_ws(' ',p.area,p.location,p.address,p.pincode))
        ~ '(bhopal|patel[[:space:]]+nagar|indrapuri|indripuri|chhatrasal[[:space:]]+nagar|huzur[[:space:]]+tahsil|462[[:space:]]*[0-9]{3})'
        and not (p.latitude between 22.5 and 24.0 and p.longitude between 76.8 and 78.3)
        then 'Bhopal address / GPS mismatch'
      when lower(concat_ws(' ',p.area,p.location,p.address,p.pincode))
        ~ '(singrauli|singruali|waidhan|vindhyanagar|vindhya[[:space:]]+nagar|486[[:space:]]*[0-9]{3})'
        and not (p.latitude between 23.4 and 24.8 and p.longitude between 81.8 and 83.5)
        then 'Singrauli address / GPS mismatch'
      else 'Location needs manual review'
    end
  from public.properties p
  join public.owners o on o.id=p.owner_id
  where p.deleted_at is null and (
    p.latitude is null or p.longitude is null
    or p.latitude < 5 or p.latitude > 38.8 or p.longitude < 67 or p.longitude > 98.2
    or (
      lower(concat_ws(' ',p.area,p.location,p.address,p.pincode))
        ~ '(bhopal|patel[[:space:]]+nagar|indrapuri|indripuri|chhatrasal[[:space:]]+nagar|huzur[[:space:]]+tahsil|462[[:space:]]*[0-9]{3})'
      and not (p.latitude between 22.5 and 24.0 and p.longitude between 76.8 and 78.3)
    )
    or (
      lower(concat_ws(' ',p.area,p.location,p.address,p.pincode))
        ~ '(singrauli|singruali|waidhan|vindhyanagar|vindhya[[:space:]]+nagar|486[[:space:]]*[0-9]{3})'
      and not (p.latitude between 23.4 and 24.8 and p.longitude between 81.8 and 83.5)
    )
  )
  order by p.created_at desc nulls last,p.id;
end;
$function$;
revoke all on function public.admin_get_property_location_review() from public;
grant execute on function public.admin_get_property_location_review() to authenticated;
