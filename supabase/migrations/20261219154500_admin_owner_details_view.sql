create or replace function public.admin_get_owner_detail(p_owner_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_result jsonb;
begin
  if auth.uid() is null
     or not exists (
       select 1
       from public.admin_users a
       where a.user_id = auth.uid()
     ) then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'owner',
      to_jsonb(o) || jsonb_build_object(
        'email', u.email,
        'user_profile',
          case when u.id is null then null else jsonb_build_object(
            'id', u.id,
            'name', u.name,
            'email', u.email,
            'phone', u.phone,
            'role', u.role,
            'roles', u.roles,
            'created_at', u.created_at
          ) end
      ),
    'properties',
      coalesce((
        select jsonb_agg(to_jsonb(p) order by p.created_at desc)
        from public.properties p
        where p.owner_id = o.id
      ), '[]'::jsonb),
    'visits',
      coalesce((
        select jsonb_agg(
          to_jsonb(v) || jsonb_build_object(
            'property_title', p.title,
            'property_location', coalesce(p.address, p.location),
            'renter_email', renter.email
          )
          order by v.created_at desc
        )
        from public.visit_requests v
        left join public.properties p on p.id = v.property_id
        left join public.users renter on renter.id = v.tenant_id
        where v.owner_id = o.id
      ), '[]'::jsonb),
    'occupancies',
      coalesce((
        select jsonb_agg(
          to_jsonb(occupancy) || jsonb_build_object(
            'property_title', p.title,
            'property_location', coalesce(p.address, p.location),
            'renter_email', renter.email
          )
          order by occupancy.occupied_at desc
        )
        from public.property_occupancies occupancy
        left join public.properties p on p.id = occupancy.property_id
        left join public.users renter on renter.id = occupancy.renter_id
        where occupancy.owner_id = o.id
      ), '[]'::jsonb),
    'payment_settings',
      coalesce((
        select jsonb_agg(to_jsonb(settings) order by settings.updated_at desc)
        from public.owner_payment_settings settings
        where settings.owner_id = o.id
      ), '[]'::jsonb)
  )
  into v_result
  from public.owners o
  left join public.users u on u.id = o.user_id
  where o.id = p_owner_id;

  if v_result is null then
    raise exception 'Owner not found' using errcode = 'P0002';
  end if;

  return v_result;
end;
$function$;

revoke all on function public.admin_get_owner_detail(uuid) from public;
revoke all on function public.admin_get_owner_detail(uuid) from anon;
grant execute on function public.admin_get_owner_detail(uuid) to authenticated;

drop policy if exists owner_docs_admin_read on storage.objects;
create policy owner_docs_admin_read
on storage.objects
for select
to authenticated
using (
  bucket_id = 'owner-documents'
  and public.is_ghardekho_admin()
);
