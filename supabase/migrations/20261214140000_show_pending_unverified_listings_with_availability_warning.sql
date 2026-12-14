-- Keep unverified, newly submitted PG/hostel listings discoverable.
-- A zero/unknown bed count is displayed as "availability unconfirmed" for pending
-- listings only. Verified listings must still have at least one available bed.
-- Occupancy, deletion and verification rules remain unchanged.
do $migration$
declare
  v_signature text;
  v_definition text;
  v_old text := 'and (p.listing_type = ''home'' or coalesce(p.available_beds,0) > 0)';
  v_new text := 'and (p.listing_type = ''home'' or coalesce(p.available_beds,0) > 0 or (p.status = ''pending'' and p.verification_status = ''pending''))';
begin
  foreach v_signature in array array[
    'public.search_public_properties_for_assistant(text,numeric,numeric,integer,text,text,text,integer,integer)',
    'public.get_available_map_properties_in_bounds(double precision,double precision,double precision,double precision,double precision,double precision,double precision,numeric,numeric,integer,text,text,text,integer)'
  ] loop
    select pg_get_functiondef(v_signature::regprocedure) into v_definition;
    if position(v_old in v_definition) = 0 then
      raise exception 'Could not find the expected bed-availability filter in %', v_signature;
    end if;
    v_definition := replace(v_definition, v_old, v_new);
    execute v_definition;
  end loop;
end;
$migration$;
