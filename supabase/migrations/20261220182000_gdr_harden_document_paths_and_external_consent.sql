-- Bind each private document metadata record to the authenticated uploader folder.
-- Record an auditable confirmation for Owner-uploaded external/manual renter documents.
alter table public.gdr_private_documents
 drop constraint if exists gdr_private_documents_external_consent_required;
alter table public.gdr_private_documents
 add constraint gdr_private_documents_external_consent_required
 check (account_role <> 'external_renter' or consent_confirmed_at is not null);

create or replace function private.gdr_private_documents_touch()
returns trigger language plpgsql security invoker set search_path = ''
as $function$
begin
 new.updated_at := now();
 if tg_op = 'INSERT' then
   if new.share_with_owner or new.account_role = 'external_renter' then
     new.consent_confirmed_at := now();
   end if;
 elsif new.share_with_owner is distinct from old.share_with_owner then
   new.consent_confirmed_at := case when new.share_with_owner then now() else null end;
 end if;
 return new;
end;
$function$;

drop policy if exists gdr_private_documents_insert_own_or_external on public.gdr_private_documents;
create policy gdr_private_documents_insert_own_or_external
on public.gdr_private_documents for insert to authenticated
with check (
 uploaded_by = (select auth.uid())
 and split_part(storage_path, '/', 1) = (select auth.uid())::text
 and review_status = 'pending'
 and reviewed_by is null and reviewed_at is null and review_note is null
 and (
  (account_role='owner' and subject_user_id=(select auth.uid()) and occupancy_id is null and share_with_owner=false
   and exists(select 1 from public.owners o where o.user_id=(select auth.uid())))
  or
  (account_role='renter' and subject_user_id=(select auth.uid())
   and exists(select 1 from public.users u where u.id=(select auth.uid())
    and ('tenant'=any(coalesce(u.roles,array[]::text[])) or lower(coalesce(u.role,'')) in ('tenant','renter')))
   and (share_with_owner=false or exists(select 1 from public.property_occupancies po
    where po.id=gdr_private_documents.occupancy_id and po.renter_id=(select auth.uid()) and po.released_at is null)))
  or
  (account_role='external_renter' and subject_user_id is null and share_with_owner=false
   and consent_confirmed_at is not null and nullif(btrim(subject_display_name),'') is not null
   and exists(select 1 from public.property_occupancies po join public.owners o on o.id=po.owner_id
    where po.id=gdr_private_documents.occupancy_id and po.renter_id is null and po.released_at is null
      and o.user_id=(select auth.uid())))
 )
);