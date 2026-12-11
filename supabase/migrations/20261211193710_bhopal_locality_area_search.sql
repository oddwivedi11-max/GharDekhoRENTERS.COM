CREATE OR REPLACE FUNCTION public.search_public_properties_for_assistant(p_search_text text DEFAULT NULL::text, p_min_rent numeric DEFAULT NULL::numeric, p_max_rent numeric DEFAULT NULL::numeric, p_bhk integer DEFAULT NULL::integer, p_listing_type text DEFAULT NULL::text, p_property_type text DEFAULT NULL::text, p_furnishing text DEFAULT NULL::text, p_limit integer DEFAULT 100, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_search_query tsquery;
  v_region_key text;
  v_has_bhopal boolean := false;
  v_bhopal_locality text := '';
  v_limit integer := greatest(1, least(100, coalesce(p_limit,100)));
  v_offset integer := greatest(0, least(1000000, coalesce(p_offset,0)));
  v_total bigint := 0;
  v_results jsonb := '[]'::jsonb;
begin
  if length(coalesce(p_search_text,'')) > 200
    or (p_min_rent is not null and p_min_rent < 0)
    or (p_max_rent is not null and p_max_rent < 0)
    or (p_min_rent is not null and p_max_rent is not null and p_min_rent > p_max_rent)
    or (p_bhk is not null and (p_bhk < 1 or p_bhk > 20))
    or (p_listing_type is not null and p_listing_type not in ('home','pg','hostel'))
    or (p_furnishing is not null and p_furnishing not in ('Furnished','Semi-Furnished','Unfurnished'))
    or p_limit is null or p_limit < 1 or p_limit > 100
    or p_offset is null or p_offset < 0 then
    raise exception 'Invalid assistant property search filters';
  end if;

  if nullif(btrim(coalesce(p_search_text,'')),'') is not null then
    v_search_query := websearch_to_tsquery('simple'::regconfig,p_search_text);
    v_region_key := lower(regexp_replace(btrim(p_search_text),'[^a-zA-Z0-9]+',' ','g'));
    v_has_bhopal := position(' bhopal ' in ' ' || v_region_key || ' ') > 0;
    if v_has_bhopal then
      select coalesce(string_agg(part,' ' order by ord),'')
        into v_bhopal_locality
      from unnest(regexp_split_to_array(v_region_key,'[[:space:]]+')) with ordinality as parts(part,ord)
      where part <> ''
        and part not in (
          'bhopal','madhya','pradesh','india','district','mp',
          'area','locality','near','nearby','in','me','mein','ka','ki','ke'
        );
      v_bhopal_locality := regexp_replace(
        v_bhopal_locality,
        '(^|[^a-z0-9])indripuri([^a-z0-9]|$)',
        '\1indrapuri\2',
        'g'
      );
    end if;
  end if;

  with eligible as (
    select p.id
    from public.properties p
    join public.owners o on o.id = p.owner_id
    where p.deleted_at is null
      and p.status = 'verified'
      and p.verification_status = 'verified'
      and o.verification_status = 'verified'
      and not exists (
        select 1 from public.property_occupancies po
        where po.property_id = p.id and po.released_at is null
      )
      and (p.listing_type = 'home' or coalesce(p.available_beds,0) > 0)
      and (p_min_rent is null or p.rent >= p_min_rent)
      and (p_max_rent is null or p.rent <= p_max_rent)
      and (p_bhk is null or p.bhk = p_bhk)
      and (p_listing_type is null or p.listing_type = p_listing_type)
      and (p_property_type is null or lower(coalesce(p.property_type,'')) = lower(p_property_type))
      and (p_furnishing is null or lower(coalesce(p.furnishing,'')) = lower(p_furnishing))
      and (
        v_search_query is null
        or to_tsvector('simple'::regconfig,coalesce(p.area,'') || ' ' || coalesce(p.location,'') || ' ' || coalesce(p.address,'') || ' ' || coalesce(p.pincode,'')) @@ v_search_query
        or (v_region_key in ('singrauli','singrauli madhya pradesh','singrauli mp','singruali','singruali madhya pradesh')
          and lower(concat_ws(' ',p.area,p.location,p.address,p.pincode)) ~ '(singrauli|singruali|waidhan|vindhyanagar|vindhya[[:space:]]+nagar|jayant|morwa|rajmata[[:space:]]+chun[[:space:]]+kumari[[:space:]]+stadium|dav[[:space:]]+road|486[[:space:]]*[0-9]{3})')
        or (
          v_has_bhopal and v_bhopal_locality <> ''
          and position(
            ' ' || v_bhopal_locality || ' ' in
            ' ' || btrim(regexp_replace(
              regexp_replace(
                lower(concat_ws(' ',p.area,p.location,p.address,p.pincode)),
                '(^|[^a-z0-9])indripuri([^a-z0-9]|$)',
                '\1indrapuri\2',
                'g'
              ),
              '[^a-z0-9]+',' ','g'
            )) || ' '
          ) > 0
          and (
            coalesce(p.pincode,'') ~ '^462[0-9]{3}$'
            or (
              p.latitude is not null and p.longitude is not null
              and p.latitude between 22.7 and 23.8
              and p.longitude between 76.8 and 78.2
            )
          )
        )
        or (
          v_has_bhopal and v_bhopal_locality = ''
          and (
            lower(concat_ws(' ',p.area,p.location,p.address,p.pincode)) ~ '(bhopal|patel[[:space:]]+nagar|indrapuri|indripuri|chhatrasal[[:space:]]+nagar|minal[[:space:]]+residency|huzur[[:space:]]+tahsil|462[[:space:]]*[0-9]{3})'
            or (
              p.latitude is not null and p.longitude is not null
              and p.latitude between 22.7 and 23.8
              and p.longitude between 76.8 and 78.2
            )
          )
        )
      )
  )
  select count(*) into v_total from eligible;

  with page as (
    select
      p.id,p.owner_id,coalesce(p.title,p.name,'Rental property') as title,
      p.location,p.area,p.address,p.latitude,p.longitude,p.bhk,p.rent,
      p.furnishing,p.description,p.status,p.verification_status,
      coalesce(nullif(p.image_url,''),p.photo_urls[1]) as image_url,p.created_at,
      p.listing_type,p.room_type,p.gender_preference,p.food_included,
      p.total_beds,p.available_beds,(o.verification_status='verified') as owner_verified,
      p.property_type,p.configuration,p.security_deposit,p.pincode,p.photo_urls,p.nearby_places
    from public.properties p
    join public.owners o on o.id = p.owner_id
    where p.deleted_at is null
      and p.status = 'verified'
      and p.verification_status = 'verified'
      and o.verification_status = 'verified'
      and not exists (
        select 1 from public.property_occupancies po
        where po.property_id = p.id and po.released_at is null
      )
      and (p.listing_type = 'home' or coalesce(p.available_beds,0) > 0)
      and (p_min_rent is null or p.rent >= p_min_rent)
      and (p_max_rent is null or p.rent <= p_max_rent)
      and (p_bhk is null or p.bhk = p_bhk)
      and (p_listing_type is null or p.listing_type = p_listing_type)
      and (p_property_type is null or lower(coalesce(p.property_type,'')) = lower(p_property_type))
      and (p_furnishing is null or lower(coalesce(p.furnishing,'')) = lower(p_furnishing))
      and (
        v_search_query is null
        or to_tsvector('simple'::regconfig,coalesce(p.area,'') || ' ' || coalesce(p.location,'') || ' ' || coalesce(p.address,'') || ' ' || coalesce(p.pincode,'')) @@ v_search_query
        or (v_region_key in ('singrauli','singrauli madhya pradesh','singrauli mp','singruali','singruali madhya pradesh')
          and lower(concat_ws(' ',p.area,p.location,p.address,p.pincode)) ~ '(singrauli|singruali|waidhan|vindhyanagar|vindhya[[:space:]]+nagar|jayant|morwa|rajmata[[:space:]]+chun[[:space:]]+kumari[[:space:]]+stadium|dav[[:space:]]+road|486[[:space:]]*[0-9]{3})')
        or (
          v_has_bhopal and v_bhopal_locality <> ''
          and position(
            ' ' || v_bhopal_locality || ' ' in
            ' ' || btrim(regexp_replace(
              regexp_replace(
                lower(concat_ws(' ',p.area,p.location,p.address,p.pincode)),
                '(^|[^a-z0-9])indripuri([^a-z0-9]|$)',
                '\1indrapuri\2',
                'g'
              ),
              '[^a-z0-9]+',' ','g'
            )) || ' '
          ) > 0
          and (
            coalesce(p.pincode,'') ~ '^462[0-9]{3}$'
            or (
              p.latitude is not null and p.longitude is not null
              and p.latitude between 22.7 and 23.8
              and p.longitude between 76.8 and 78.2
            )
          )
        )
        or (
          v_has_bhopal and v_bhopal_locality = ''
          and (
            lower(concat_ws(' ',p.area,p.location,p.address,p.pincode)) ~ '(bhopal|patel[[:space:]]+nagar|indrapuri|indripuri|chhatrasal[[:space:]]+nagar|minal[[:space:]]+residency|huzur[[:space:]]+tahsil|462[[:space:]]*[0-9]{3})'
            or (
              p.latitude is not null and p.longitude is not null
              and p.latitude between 22.7 and 23.8
              and p.longitude between 76.8 and 78.2
            )
          )
        )
      )
    order by p.created_at desc nulls last, p.id
    limit v_limit offset v_offset
  )
  select coalesce(jsonb_agg(to_jsonb(page) order by page.created_at desc nulls last,page.id),'[]'::jsonb)
    into v_results from page;

  return jsonb_build_object(
    'total_count',v_total,'offset',v_offset,'page_size',v_limit,
    'has_more',(v_offset + jsonb_array_length(v_results)) < v_total,
    'results',v_results
  );
end;
$function$;
