
revoke update (share_with_owner) on public.gdr_private_documents from authenticated;
drop policy if exists gdr_private_documents_update_share_or_admin on public.gdr_private_documents;
create policy gdr_private_documents_update_admin_only on public.gdr_private_documents
for update to authenticated using (public.is_ghardekho_admin()) with check (public.is_ghardekho_admin());
create or replace function public.renter_set_document_owner_sharing(p_document_id uuid,p_share_with_owner boolean)
returns boolean language plpgsql security definer set search_path=''
as $function$
declare v_user_id uuid:=auth.uid(); v_updated boolean:=false;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_share_with_owner then
    update public.gdr_private_documents d set share_with_owner=true
    where d.id=p_document_id and d.account_role='renter' and d.subject_user_id=v_user_id and d.uploaded_by=v_user_id
      and d.occupancy_id is not null and exists(select 1 from public.property_occupancies po
        where po.id=d.occupancy_id and po.renter_id=v_user_id and po.released_at is null);
  else
    update public.gdr_private_documents d set share_with_owner=false
    where d.id=p_document_id and d.account_role='renter' and d.subject_user_id=v_user_id and d.uploaded_by=v_user_id;
  end if;
  v_updated:=found; return v_updated;
end;
$function$;
revoke all on function public.renter_set_document_owner_sharing(uuid,boolean) from public,anon;
grant execute on function public.renter_set_document_owner_sharing(uuid,boolean) to authenticated;
