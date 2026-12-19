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
      coalesce((select jsonb_agg(to_jsonb(p) order by p.created_at desc)
        from public.properties p where p.owner_id = o.id), '[]'::jsonb),
    'visits',
      coalesce((select jsonb_agg(to_jsonb(v) || jsonb_build_object(
            'property_title', p.title,
            'property_location', coalesce(p.address, p.location),
            'renter_email', renter.email) order by v.created_at desc)
        from public.visit_requests v
        left join public.properties p on p.id = v.property_id
        left join public.users renter on renter.id = v.tenant_id
        where v.owner_id = o.id), '[]'::jsonb),
    'occupancies',
      coalesce((select jsonb_agg(to_jsonb(occupancy) || jsonb_build_object(
            'property_title', p.title,
            'property_location', coalesce(p.address, p.location),
            'renter_email', renter.email) order by occupancy.occupied_at desc)
        from public.property_occupancies occupancy
        left join public.properties p on p.id = occupancy.property_id
        left join public.users renter on renter.id = occupancy.renter_id
        where occupancy.owner_id = o.id), '[]'::jsonb),
    'payment_settings',
      coalesce((select jsonb_agg(to_jsonb(settings) order by settings.updated_at desc)
        from public.owner_payment_settings settings where settings.owner_id = o.id), '[]'::jsonb),
    'rent_payments',
      coalesce((select jsonb_agg(to_jsonb(payment) || jsonb_build_object(
            'property_title', p.title,
            'renter_name', coalesce(occupancy.renter_name, renter.name),
            'renter_phone', coalesce(occupancy.renter_phone, renter.phone),
            'renter_email', renter.email) order by payment.created_at desc)
        from public.rent_payment_records payment
        left join public.properties p on p.id = payment.property_id
        left join public.property_occupancies occupancy on occupancy.id = payment.occupancy_id
        left join public.users renter on renter.id = payment.renter_id
        where payment.owner_id = o.id), '[]'::jsonb),
    'ledger_entries',
      coalesce((select jsonb_agg(to_jsonb(entry) || jsonb_build_object(
            'property_title', p.title,
            'renter_name', occupancy.renter_name)
            order by entry.received_at desc nulls last, entry.created_at desc)
        from public.owner_rent_ledger_entries entry
        left join public.properties p on p.id = entry.property_id
        left join public.property_occupancies occupancy on occupancy.id = entry.occupancy_id
        where entry.owner_id = o.id), '[]'::jsonb),
    'charges',
      coalesce((select jsonb_agg(to_jsonb(charge) || jsonb_build_object(
            'property_title', p.title,
            'renter_name', occupancy.renter_name) order by charge.created_at desc)
        from public.occupancy_charges charge
        left join public.property_occupancies occupancy on occupancy.id = charge.occupancy_id
        left join public.properties p on p.id = occupancy.property_id
        where charge.owner_id = o.id), '[]'::jsonb)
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

drop policy if exists rent_payment_proofs_admin_read on storage.objects;
create policy rent_payment_proofs_admin_read
on storage.objects
for select
to authenticated
using (
  bucket_id = 'rent-payment-proofs'
  and public.is_ghardekho_admin()
);
