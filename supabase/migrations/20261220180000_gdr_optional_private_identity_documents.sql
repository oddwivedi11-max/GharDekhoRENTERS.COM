
create table if not exists public.gdr_private_documents (
  id uuid primary key default gen_random_uuid(),
  account_role text not null check (account_role in ('owner','renter','external_renter')),
  document_type text not null check (document_type in ('profile_photo','masked_aadhaar','police_verification','supporting_document')),
  subject_user_id uuid null references auth.users(id) on delete cascade,
  uploaded_by uuid not null references auth.users(id) on delete cascade,
  occupancy_id uuid null references public.property_occupancies(id) on delete cascade,
  subject_display_name text null,
  storage_path text not null unique,
  original_filename text not null check (char_length(original_filename) between 1 and 200),
  mime_type text not null check (mime_type in ('image/jpeg','image/png','image/webp','application/pdf')),
  file_size bigint not null check (file_size > 0 and file_size <= 8388608),
  review_status text not null default 'pending' check (review_status in ('pending','verified','rejected')),
  reviewed_by uuid null references auth.users(id),
  reviewed_at timestamptz null,
  review_note text null check (review_note is null or char_length(review_note) <= 500),
  share_with_owner boolean not null default false,
  consent_confirmed_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint gdr_private_documents_review_state_check check (
    (review_status = 'pending' and reviewed_by is null and reviewed_at is null)
    or (review_status in ('verified','rejected') and reviewed_by is not null and reviewed_at is not null)
  ),
  constraint gdr_private_documents_external_subject_check check (
    account_role <> 'external_renter'
    or (subject_user_id is null and occupancy_id is not null and nullif(btrim(subject_display_name),'') is not null)
  ),
  constraint gdr_private_documents_account_subject_check check (
    account_role = 'external_renter' or subject_user_id is not null
  ),
  constraint gdr_private_documents_share_check check (
    not share_with_owner or (account_role = 'renter' and occupancy_id is not null and consent_confirmed_at is not null)
  )
);
comment on table public.gdr_private_documents is 'Private optional Owner/Renter identity documents. Files are stored only in the private gdr-private-identity bucket.';
comment on column public.gdr_private_documents.share_with_owner is 'Explicit voluntary Renter consent for the Owner on the linked active occupancy to view this document.';
comment on column public.gdr_private_documents.subject_display_name is 'Name snapshot used only for external/manual renter records without a GDR user account.';
create index if not exists gdr_private_documents_subject_role_created_idx on public.gdr_private_documents (subject_user_id, account_role, created_at desc);
create index if not exists gdr_private_documents_occupancy_created_idx on public.gdr_private_documents (occupancy_id, created_at desc);
create index if not exists gdr_private_documents_uploaded_by_created_idx on public.gdr_private_documents (uploaded_by, created_at desc);
create index if not exists gdr_private_documents_review_queue_idx on public.gdr_private_documents (review_status, created_at desc);
alter table public.gdr_private_documents enable row level security;
revoke all on table public.gdr_private_documents from anon, authenticated;
grant select, insert, delete on table public.gdr_private_documents to authenticated;
grant update (share_with_owner) on table public.gdr_private_documents to authenticated;
grant update (review_status, reviewed_by, reviewed_at, review_note) on table public.gdr_private_documents to authenticated;

drop policy if exists gdr_private_documents_select_authorized on public.gdr_private_documents;
create policy gdr_private_documents_select_authorized on public.gdr_private_documents for select to authenticated using (
  public.is_ghardekho_admin()
  or (uploaded_by = (select auth.uid()) and (
    (account_role in ('owner','renter') and subject_user_id = (select auth.uid()))
    or (account_role = 'external_renter' and exists (
      select 1 from public.property_occupancies po join public.owners o on o.id=po.owner_id
      where po.id=gdr_private_documents.occupancy_id and o.user_id=(select auth.uid())
    ))
  ))
  or (account_role='renter' and share_with_owner and subject_user_id is not null and exists (
    select 1 from public.property_occupancies po join public.owners o on o.id=po.owner_id
    where po.id=gdr_private_documents.occupancy_id and po.renter_id=gdr_private_documents.subject_user_id
      and po.released_at is null and o.user_id=(select auth.uid())
  ))
);

drop policy if exists gdr_private_documents_insert_own_or_external on public.gdr_private_documents;
create policy gdr_private_documents_insert_own_or_external on public.gdr_private_documents for insert to authenticated with check (
  uploaded_by=(select auth.uid()) and review_status='pending' and reviewed_by is null and reviewed_at is null and review_note is null
  and (
    (account_role='owner' and subject_user_id=(select auth.uid()) and occupancy_id is null and share_with_owner=false
      and exists(select 1 from public.owners o where o.user_id=(select auth.uid())))
    or
    (account_role='renter' and subject_user_id=(select auth.uid())
      and exists(select 1 from public.users u where u.id=(select auth.uid()) and ('tenant'=any(coalesce(u.roles,array[]::text[])) or lower(coalesce(u.role,'')) in ('tenant','renter')))
      and (share_with_owner=false or exists(select 1 from public.property_occupancies po where po.id=gdr_private_documents.occupancy_id and po.renter_id=(select auth.uid()) and po.released_at is null)))
    or
    (account_role='external_renter' and subject_user_id is null and share_with_owner=false
      and exists(select 1 from public.property_occupancies po join public.owners o on o.id=po.owner_id
        where po.id=gdr_private_documents.occupancy_id and po.renter_id is null and po.released_at is null and o.user_id=(select auth.uid())))
  )
);

drop policy if exists gdr_private_documents_update_share_or_admin on public.gdr_private_documents;
create policy gdr_private_documents_update_share_or_admin on public.gdr_private_documents for update to authenticated
using (public.is_ghardekho_admin() or (account_role='renter' and subject_user_id=(select auth.uid()) and uploaded_by=(select auth.uid())))
with check (public.is_ghardekho_admin() or (
  account_role='renter' and subject_user_id=(select auth.uid()) and uploaded_by=(select auth.uid())
  and (share_with_owner=false or exists(select 1 from public.property_occupancies po
    where po.id=gdr_private_documents.occupancy_id and po.renter_id=(select auth.uid()) and po.released_at is null))
));

drop policy if exists gdr_private_documents_delete_uploader on public.gdr_private_documents;
create policy gdr_private_documents_delete_uploader on public.gdr_private_documents for delete to authenticated using (
  uploaded_by=(select auth.uid()) and (
    (account_role in ('owner','renter') and subject_user_id=(select auth.uid()))
    or (account_role='external_renter' and exists(select 1 from public.property_occupancies po join public.owners o on o.id=po.owner_id
      where po.id=gdr_private_documents.occupancy_id and o.user_id=(select auth.uid())))
  )
);

create schema if not exists private;
create or replace function private.gdr_private_documents_touch()
returns trigger language plpgsql security invoker set search_path=''
as $function$
begin
  new.updated_at := now();
  if tg_op='INSERT' then
    if new.share_with_owner then new.consent_confirmed_at := now(); end if;
  elsif new.share_with_owner is distinct from old.share_with_owner then
    new.consent_confirmed_at := case when new.share_with_owner then now() else null end;
  end if;
  return new;
end;
$function$;
revoke all on function private.gdr_private_documents_touch() from public, anon, authenticated;
drop trigger if exists gdr_private_documents_touch on public.gdr_private_documents;
create trigger gdr_private_documents_touch before insert or update on public.gdr_private_documents
for each row execute function private.gdr_private_documents_touch();

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('gdr-private-identity','gdr-private-identity',false,8388608,array['image/jpeg','image/png','image/webp','application/pdf']::text[])
on conflict(id) do update set name=excluded.name,public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists gdr_private_identity_upload_own_folder on storage.objects;
create policy gdr_private_identity_upload_own_folder on storage.objects for insert to authenticated with check (
  bucket_id='gdr-private-identity' and (storage.foldername(name))[1]=(select auth.uid())::text
);
drop policy if exists gdr_private_identity_read_owner_or_authorized on storage.objects;
create policy gdr_private_identity_read_owner_or_authorized on storage.objects for select to authenticated using (
  bucket_id='gdr-private-identity' and (
    (storage.foldername(name))[1]=(select auth.uid())::text
    or public.is_ghardekho_admin()
    or exists(select 1 from public.gdr_private_documents d where d.storage_path=storage.objects.name)
  )
);
drop policy if exists gdr_private_identity_delete_own_folder on storage.objects;
create policy gdr_private_identity_delete_own_folder on storage.objects for delete to authenticated using (
  bucket_id='gdr-private-identity' and (storage.foldername(name))[1]=(select auth.uid())::text
);
