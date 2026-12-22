-- GDR renter property-query system.
-- Queries are tied to the caller's verified active occupancy; owners only see their own property queries.
-- Attachments are stored in a private image-only bucket and opened through short-lived signed URLs.

create table if not exists public.gdr_renter_queries (
  id uuid primary key default gen_random_uuid(),
  ticket_code text not null unique default ('GDRQ-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))),
  occupancy_id uuid not null references public.property_occupancies(id) on delete restrict,
  property_id uuid not null references public.properties(id) on delete restrict,
  owner_id uuid not null references public.owners(id) on delete restrict,
  renter_id uuid not null references auth.users(id) on delete restrict,
  category text not null check (category = any(array[
    'Plumbing Issues','Electrical Problems','Water Supply','Cleaning & Maintenance',
    'Internet / Wi-Fi','Furniture / Appliances','Security Issues','Property Damage',
    'Rent / Payment Related','Other'
  ]::text[])),
  description text not null check (char_length(btrim(description)) between 10 and 5000),
  priority text not null default 'medium' check (priority = any(array['low','medium','high','urgent']::text[])),
  status text not null default 'new' check (status = any(array['new','acknowledged','in_progress','resolved','closed']::text[])),
  owner_resolution_note text check (owner_resolution_note is null or char_length(owner_resolution_note) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz
);
alter table public.gdr_renter_queries
  add column if not exists renter_name text not null default 'Renter';

create index if not exists gdr_renter_queries_renter_created_idx
  on public.gdr_renter_queries (renter_id, created_at desc);
create index if not exists gdr_renter_queries_owner_status_created_idx
  on public.gdr_renter_queries (owner_id, status, created_at desc);
create index if not exists gdr_renter_queries_property_created_idx
  on public.gdr_renter_queries (property_id, created_at desc);

create table if not exists public.gdr_renter_query_attachments (
  id uuid primary key default gen_random_uuid(),
  query_id uuid not null references public.gdr_renter_queries(id) on delete cascade,
  uploaded_by uuid not null references auth.users(id) on delete restrict,
  file_path text not null unique,
  file_name text not null check (char_length(file_name) between 1 and 200),
  mime_type text not null check (mime_type = any(array['image/jpeg','image/png','image/webp']::text[])),
  file_size bigint not null check (file_size > 0 and file_size <= 8388608),
  created_at timestamptz not null default now()
);
create index if not exists gdr_renter_query_attachments_query_idx
  on public.gdr_renter_query_attachments (query_id, created_at);

create table if not exists public.gdr_renter_query_messages (
  id uuid primary key default gen_random_uuid(),
  query_id uuid not null references public.gdr_renter_queries(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete restrict default auth.uid(),
  message text not null check (char_length(btrim(message)) between 1 and 2500),
  created_at timestamptz not null default now()
);
create index if not exists gdr_renter_query_messages_query_created_idx
  on public.gdr_renter_query_messages (query_id, created_at);

create table if not exists public.gdr_renter_query_events (
  id uuid primary key default gen_random_uuid(),
  query_id uuid not null references public.gdr_renter_queries(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  actor_role text not null check (actor_role = any(array['renter','owner','system']::text[])),
  event_type text not null check (event_type = any(array['query_submitted','owner_notified','status_changed','message_sent']::text[])),
  old_status text,
  new_status text,
  note text check (note is null or char_length(note) <= 2000),
  created_at timestamptz not null default now()
);
create index if not exists gdr_renter_query_events_query_created_idx
  on public.gdr_renter_query_events (query_id, created_at);

create table if not exists public.gdr_user_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users(id) on delete cascade,
  query_id uuid references public.gdr_renter_queries(id) on delete cascade,
  kind text not null check (kind = any(array['renter_query_created','renter_query_message','renter_query_status']::text[])),
  source_id uuid not null,
  title text not null check (char_length(title) between 1 and 120),
  message text not null check (char_length(message) between 1 and 500),
  is_read boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  constraint gdr_user_notifications_unique_source unique (recipient_id, kind, source_id)
);
create index if not exists gdr_user_notifications_recipient_unread_idx
  on public.gdr_user_notifications (recipient_id, is_read, created_at desc);
create index if not exists gdr_user_notifications_query_idx
  on public.gdr_user_notifications (query_id, created_at desc);

alter table public.gdr_renter_queries enable row level security;
alter table public.gdr_renter_query_attachments enable row level security;
alter table public.gdr_renter_query_messages enable row level security;
alter table public.gdr_renter_query_events enable row level security;
alter table public.gdr_user_notifications enable row level security;

drop policy if exists gdr_renter_queries_participant_select on public.gdr_renter_queries;
create policy gdr_renter_queries_participant_select on public.gdr_renter_queries
for select to authenticated
using (
  renter_id = (select auth.uid())
  or exists (
    select 1 from public.owners o
    where o.id = gdr_renter_queries.owner_id and o.user_id = (select auth.uid())
  )
);

drop policy if exists gdr_renter_query_attachments_participant_select on public.gdr_renter_query_attachments;
create policy gdr_renter_query_attachments_participant_select on public.gdr_renter_query_attachments
for select to authenticated
using (
  exists (
    select 1 from public.gdr_renter_queries q
    where q.id = gdr_renter_query_attachments.query_id
      and (
        q.renter_id = (select auth.uid())
        or exists (select 1 from public.owners o where o.id=q.owner_id and o.user_id=(select auth.uid()))
      )
  )
);

drop policy if exists gdr_renter_query_attachments_renter_insert on public.gdr_renter_query_attachments;
create policy gdr_renter_query_attachments_renter_insert on public.gdr_renter_query_attachments
for insert to authenticated
with check (
  uploaded_by = (select auth.uid())
  and file_path like (select auth.uid())::text || '/' || query_id::text || '/%'
  and exists (
    select 1 from public.gdr_renter_queries q where q.id=query_id and q.renter_id=(select auth.uid())
  )
);

drop policy if exists gdr_renter_query_messages_participant_select on public.gdr_renter_query_messages;
create policy gdr_renter_query_messages_participant_select on public.gdr_renter_query_messages
for select to authenticated
using (
  exists (
    select 1 from public.gdr_renter_queries q
    where q.id = gdr_renter_query_messages.query_id
      and (
        q.renter_id = (select auth.uid())
        or exists (select 1 from public.owners o where o.id=q.owner_id and o.user_id=(select auth.uid()))
      )
  )
);

drop policy if exists gdr_renter_query_messages_participant_insert on public.gdr_renter_query_messages;
create policy gdr_renter_query_messages_participant_insert on public.gdr_renter_query_messages
for insert to authenticated
with check (
  sender_id = (select auth.uid())
  and exists (
    select 1 from public.gdr_renter_queries q
    where q.id = gdr_renter_query_messages.query_id
      and (
        q.renter_id = (select auth.uid())
        or exists (select 1 from public.owners o where o.id=q.owner_id and o.user_id=(select auth.uid()))
      )
  )
);

drop policy if exists gdr_renter_query_events_participant_select on public.gdr_renter_query_events;
create policy gdr_renter_query_events_participant_select on public.gdr_renter_query_events
for select to authenticated
using (
  exists (
    select 1 from public.gdr_renter_queries q
    where q.id = gdr_renter_query_events.query_id
      and (
        q.renter_id = (select auth.uid())
        or exists (select 1 from public.owners o where o.id=q.owner_id and o.user_id=(select auth.uid()))
      )
  )
);

drop policy if exists gdr_user_notifications_recipient_select on public.gdr_user_notifications;
create policy gdr_user_notifications_recipient_select on public.gdr_user_notifications
for select to authenticated
using (recipient_id = (select auth.uid()));

drop policy if exists gdr_user_notifications_recipient_update on public.gdr_user_notifications;
create policy gdr_user_notifications_recipient_update on public.gdr_user_notifications
for update to authenticated
using (recipient_id = (select auth.uid()))
with check (recipient_id = (select auth.uid()));

revoke all on public.gdr_renter_queries from public, anon, authenticated;
revoke all on public.gdr_renter_query_attachments from public, anon, authenticated;
revoke all on public.gdr_renter_query_messages from public, anon, authenticated;
revoke all on public.gdr_renter_query_events from public, anon, authenticated;
revoke all on public.gdr_user_notifications from public, anon, authenticated;

grant select on public.gdr_renter_queries to authenticated;
grant select, insert on public.gdr_renter_query_attachments to authenticated;
grant select, insert on public.gdr_renter_query_messages to authenticated;
grant select on public.gdr_renter_query_events to authenticated;
grant select on public.gdr_user_notifications to authenticated;
grant update (is_read, read_at) on public.gdr_user_notifications to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gdr-renter-query-attachments','gdr-renter-query-attachments',false,8388608,array['image/jpeg','image/png','image/webp']::text[])
on conflict (id) do update set
  public=false,
  file_size_limit=8388608,
  allowed_mime_types=array['image/jpeg','image/png','image/webp']::text[];

drop policy if exists gdr_renter_query_attachments_storage_upload on storage.objects;
create policy gdr_renter_query_attachments_storage_upload on storage.objects
for insert to authenticated
with check (
  bucket_id='gdr-renter-query-attachments'
  and (storage.foldername(name))[1]=(select auth.uid())::text
  and exists (
    select 1 from public.gdr_renter_queries q
    where q.id::text=(storage.foldername(name))[2]
      and q.renter_id=(select auth.uid())
  )
);

drop policy if exists gdr_renter_query_attachments_storage_read on storage.objects;
create policy gdr_renter_query_attachments_storage_read on storage.objects
for select to authenticated
using (
  bucket_id='gdr-renter-query-attachments'
  and exists (
    select 1 from public.gdr_renter_queries q
    where q.id::text=(storage.foldername(name))[2]
      and (
        q.renter_id=(select auth.uid())
        or exists (select 1 from public.owners o where o.id=q.owner_id and o.user_id=(select auth.uid()))
      )
  )
);

create or replace function private.gdr_renter_query_created()
returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
  insert into public.gdr_renter_query_events(query_id,actor_id,actor_role,event_type,new_status,note)
  values (new.id,new.renter_id,'renter','query_submitted','new','Query submitted by renter.');
  return new;
end;
$function$;

create or replace function private.gdr_renter_query_message_created()
returns trigger language plpgsql security definer set search_path to ''
as $function$
declare
  v_renter_id uuid;
  v_owner_user_id uuid;
  v_property_name text;
  v_recipient_id uuid;
  v_sender_role text;
  v_sender_name text;
begin
  select q.renter_id,ou.user_id,
         coalesce(nullif(p.title,''),nullif(p.name,''),'your property'),
         coalesce(nullif(u.name,''),nullif(au.raw_user_meta_data->>'full_name',''),'A GharDekho user')
    into v_renter_id,v_owner_user_id,v_property_name,v_sender_name
  from public.gdr_renter_queries q
  join public.owners ou on ou.id=q.owner_id
  join public.properties p on p.id=q.property_id
  left join public.users u on u.id=new.sender_id
  left join auth.users au on au.id=new.sender_id
  where q.id=new.query_id;

  if not found then return new; end if;
  if new.sender_id=v_renter_id then
    v_recipient_id:=v_owner_user_id; v_sender_role:='renter';
  elsif new.sender_id=v_owner_user_id then
    v_recipient_id:=v_renter_id; v_sender_role:='owner';
  else
    raise exception 'Query participant required';
  end if;

  insert into public.gdr_renter_query_events(query_id,actor_id,actor_role,event_type,note)
  values (new.query_id,new.sender_id,v_sender_role,'message_sent',left(new.message,500));

  if v_recipient_id is not null then
    insert into public.gdr_user_notifications(recipient_id,query_id,kind,source_id,title,message)
    values (
      v_recipient_id,new.query_id,'renter_query_message',new.id,
      case when v_sender_role='owner' then 'OWNER REPLIED TO YOUR QUERY' else 'NEW RENTER QUERY MESSAGE' end,
      v_sender_name || ' sent a message about ' || v_property_name || '.'
    )
    on conflict (recipient_id,kind,source_id) do nothing;
  end if;
  return new;
end;
$function$;

create or replace function private.gdr_renter_query_status_changed()
returns trigger language plpgsql security definer set search_path to ''
as $function$
declare
  v_owner_user_id uuid;
begin
  if new.status is not distinct from old.status then return new; end if;
  select o.user_id into v_owner_user_id from public.owners o where o.id=new.owner_id;
  insert into public.gdr_renter_query_events(query_id,actor_id,actor_role,event_type,old_status,new_status,note)
  values (
    new.id,auth.uid(),
    case when auth.uid()=new.renter_id then 'renter' when auth.uid()=v_owner_user_id then 'owner' else 'system' end,
    'status_changed',old.status,new.status,new.owner_resolution_note
  );
  insert into public.gdr_user_notifications(recipient_id,query_id,kind,source_id,title,message)
  values (
    new.renter_id,new.id,'renter_query_status',gen_random_uuid(),
    'YOUR QUERY STATUS UPDATED',
    'Your query ' || new.ticket_code || ' is now ' || upper(replace(new.status,'_',' ')) || '.'
  );
  return new;
end;
$function$;

revoke all on function private.gdr_renter_query_created() from public,anon,authenticated;
revoke all on function private.gdr_renter_query_message_created() from public,anon,authenticated;
revoke all on function private.gdr_renter_query_status_changed() from public,anon,authenticated;

drop trigger if exists gdr_renter_query_created on public.gdr_renter_queries;
create trigger gdr_renter_query_created after insert on public.gdr_renter_queries
for each row execute function private.gdr_renter_query_created();

drop trigger if exists gdr_renter_query_message_created on public.gdr_renter_query_messages;
create trigger gdr_renter_query_message_created after insert on public.gdr_renter_query_messages
for each row execute function private.gdr_renter_query_message_created();

drop trigger if exists gdr_renter_query_status_changed on public.gdr_renter_queries;
create trigger gdr_renter_query_status_changed after update of status on public.gdr_renter_queries
for each row execute function private.gdr_renter_query_status_changed();

create or replace function public.renter_create_property_query(
  p_occupancy_id uuid,p_category text,p_description text,p_priority text default 'medium'
)
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_property_id uuid;
  v_owner_id uuid;
  v_name text;
  v_query public.gdr_renter_queries%rowtype;
  v_category text := btrim(coalesce(p_category,''));
  v_description text := btrim(coalesce(p_description,''));
  v_priority text := lower(btrim(coalesce(p_priority,'medium')));
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if v_category not in (
    'Plumbing Issues','Electrical Problems','Water Supply','Cleaning & Maintenance',
    'Internet / Wi-Fi','Furniture / Appliances','Security Issues','Property Damage',
    'Rent / Payment Related','Other'
  ) then raise exception 'Select a valid problem category'; end if;
  if char_length(v_description)<10 or char_length(v_description)>5000 then
    raise exception 'Describe the problem in 10 to 5000 characters';
  end if;
  if v_priority not in ('low','medium','high','urgent') then
    raise exception 'Select a valid priority';
  end if;

  select po.property_id,po.owner_id into v_property_id,v_owner_id
  from public.property_occupancies po
  join public.properties p on p.id=po.property_id and p.owner_id=po.owner_id and p.deleted_at is null
  where po.id=p_occupancy_id and po.renter_id=v_user_id and po.released_at is null
  for update of po;

  if v_property_id is null or v_owner_id is null then
    raise exception 'An active GharDekho rental is required to report a property issue';
  end if;

  select coalesce(nullif(btrim(u.name),''),nullif(btrim(au.raw_user_meta_data->>'full_name'),''),nullif(btrim(au.raw_user_meta_data->>'name'),''),'Renter')
    into v_name
  from auth.users au left join public.users u on u.id=au.id
  where au.id=v_user_id;

  insert into public.gdr_renter_queries(
    occupancy_id,property_id,owner_id,renter_id,renter_name,category,description,priority
  ) values (
    p_occupancy_id,v_property_id,v_owner_id,v_user_id,coalesce(v_name,'Renter'),v_category,v_description,v_priority
  )
  returning * into v_query;

  return jsonb_build_object(
    'id',v_query.id,'ticket_code',v_query.ticket_code,
    'property_id',v_query.property_id,'status',v_query.status,'created_at',v_query.created_at
  );
end;
$function$;

create or replace function public.owner_update_property_query(
  p_query_id uuid,p_status text,p_resolution_note text default null
)
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_query public.gdr_renter_queries%rowtype;
  v_note text := nullif(btrim(coalesce(p_resolution_note,'')),'');
  v_owner_profile_id uuid;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_status not in ('acknowledged','in_progress','resolved','closed') then raise exception 'Invalid query status'; end if;
  if v_note is not null and char_length(v_note)>2000 then raise exception 'Resolution note must be 2000 characters or less'; end if;

  select o.id into v_owner_profile_id from public.owners o where o.user_id=v_user_id;
  if v_owner_profile_id is null then raise exception 'Owner profile not found'; end if;

  update public.gdr_renter_queries q
    set status=p_status,
        owner_resolution_note=coalesce(v_note,q.owner_resolution_note),
        resolved_at=case when p_status in ('resolved','closed') then coalesce(q.resolved_at,now()) else null end,
        updated_at=now()
    where q.id=p_query_id and q.owner_id=v_owner_profile_id
    returning q.* into v_query;
  if not found then raise exception 'Query not found in your Owner account'; end if;

  return jsonb_build_object('id',v_query.id,'ticket_code',v_query.ticket_code,'status',v_query.status,'updated_at',v_query.updated_at);
end;
$function$;

create or replace function public.renter_finalize_property_query(p_query_id uuid)
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_query public.gdr_renter_queries%rowtype;
  v_owner_user_id uuid;
  v_property_name text;
  v_inserted_rows integer := 0;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  select q.* into v_query
  from public.gdr_renter_queries q
  where q.id=p_query_id and q.renter_id=v_user_id
  for update;
  if not found then raise exception 'Query not found in your renter account'; end if;

  select o.user_id,coalesce(nullif(p.title,''),nullif(p.name,''),'your property')
    into v_owner_user_id,v_property_name
  from public.owners o join public.properties p on p.owner_id=o.id
  where o.id=v_query.owner_id and p.id=v_query.property_id;
  if v_owner_user_id is null then raise exception 'The property owner account could not be found'; end if;

  insert into public.gdr_user_notifications(recipient_id,query_id,kind,source_id,title,message)
  values (
    v_owner_user_id,v_query.id,'renter_query_created',v_query.id,'NEW RENTER QUERY!',
    v_query.renter_name || ' reported ' || v_query.category || ' at ' || v_property_name || '. Priority: ' || upper(v_query.priority) || '.'
  )
  on conflict (recipient_id,kind,source_id) do nothing;
  get diagnostics v_inserted_rows = row_count;

  if not exists (
    select 1 from public.gdr_renter_query_events e
    where e.query_id=v_query.id and e.event_type='owner_notified'
  ) then
    insert into public.gdr_renter_query_events(query_id,actor_id,actor_role,event_type,note)
    values (v_query.id,null,'system','owner_notified','A notification was queued for the property owner.');
  end if;

  return jsonb_build_object(
    'success',true,'notified',true,'already_notified',v_inserted_rows=0,'ticket_code',v_query.ticket_code
  );
end;
$function$;

revoke all on function public.renter_create_property_query(uuid,text,text,text) from public,anon;
revoke all on function public.owner_update_property_query(uuid,text,text) from public,anon;
revoke all on function public.renter_finalize_property_query(uuid) from public,anon;
grant execute on function public.renter_create_property_query(uuid,text,text,text) to authenticated;
grant execute on function public.owner_update_property_query(uuid,text,text) to authenticated;
grant execute on function public.renter_finalize_property_query(uuid) to authenticated;

do $function$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname='supabase_realtime' and schemaname='public' and tablename='gdr_user_notifications'
  ) then
    alter publication supabase_realtime add table public.gdr_user_notifications;
  end if;
end
$function$;
