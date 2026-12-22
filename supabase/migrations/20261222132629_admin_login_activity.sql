-- Keep successful authentication timestamps in a private, append-only log.
-- Existing Auth users are backfilled with their single currently retained
-- last_sign_in_at value. Full prior session history is not reconstructable.

create table if not exists private.gdr_login_activity (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  signed_in_at timestamptz not null,
  capture_type text not null default 'auth_trigger'
    check (capture_type in ('auth_trigger', 'initial_snapshot')),
  created_at timestamptz not null default now(),
  constraint gdr_login_activity_user_time_unique unique (user_id, signed_in_at)
);

create index if not exists gdr_login_activity_signed_in_at_idx
  on private.gdr_login_activity (signed_in_at desc, id desc);

create index if not exists gdr_login_activity_user_signed_in_at_idx
  on private.gdr_login_activity (user_id, signed_in_at desc, id desc);

alter table private.gdr_login_activity enable row level security;

revoke all on table private.gdr_login_activity from public;
revoke all on table private.gdr_login_activity from anon;
revoke all on table private.gdr_login_activity from authenticated;

comment on table private.gdr_login_activity is
  'Private GharDekho record of successful Supabase Auth sign-ins. Admins access it only through a guarded RPC.';

create or replace function private.gdr_capture_login_activity()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if new.last_sign_in_at is not null
     and new.last_sign_in_at is distinct from old.last_sign_in_at then
    insert into private.gdr_login_activity (user_id, signed_in_at, capture_type)
    values (new.id, new.last_sign_in_at, 'auth_trigger')
    on conflict (user_id, signed_in_at) do nothing;
  end if;

  return new;
exception
  when others then
    -- Login auditing must never prevent a valid user sign-in.
    raise warning 'GDR login activity capture failed: %', sqlerrm;
    return new;
end;
$function$;

revoke all on function private.gdr_capture_login_activity() from public;
revoke all on function private.gdr_capture_login_activity() from anon;
revoke all on function private.gdr_capture_login_activity() from authenticated;

drop trigger if exists gdr_capture_login_activity on auth.users;

create trigger gdr_capture_login_activity
after update of last_sign_in_at on auth.users
for each row
when (old.last_sign_in_at is distinct from new.last_sign_in_at)
execute function private.gdr_capture_login_activity();

-- Backfill only the one last sign-in timestamp Supabase currently retains.
insert into private.gdr_login_activity (user_id, signed_in_at, capture_type)
select u.id, u.last_sign_in_at, 'initial_snapshot'
from auth.users u
where u.last_sign_in_at is not null
on conflict (user_id, signed_in_at) do nothing;

create or replace function public.admin_get_login_activity(
  p_limit integer default 50,
  p_offset integer default 0,
  p_query text default null,
  p_role text default null
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 50), 100));
  v_offset integer := greatest(0, coalesce(p_offset, 0));
  v_query text := nullif(btrim(coalesce(p_query, '')), '');
  v_role text := nullif(btrim(coalesce(p_role, '')), '');
  v_total_rows bigint := 0;
  v_login_events_24h bigint := 0;
  v_accounts_logged_in_24h bigint := 0;
  v_accounts_never_logged_in bigint := 0;
  v_total_accounts bigint := 0;
  v_rows jsonb := '[]'::jsonb;
begin
  if not public.is_ghardekho_admin() then
    raise exception 'Admin access required';
  end if;

  if v_role is not null and v_role not in ('Admin', 'Owner', 'Renter', 'Owner + Renter', 'Account') then
    raise exception 'Invalid account role filter';
  end if;

  with account_activity as (
    select
      la.id,
      la.user_id,
      la.signed_in_at,
      la.capture_type,
      coalesce(
        nullif(btrim(u.name), ''),
        nullif(btrim(o.name), ''),
        nullif(btrim(au.raw_user_meta_data ->> 'full_name'), ''),
        nullif(btrim(au.raw_user_meta_data ->> 'name'), ''),
        'User'
      ) as display_name,
      coalesce(nullif(au.email, ''), nullif(u.email, ''), '') as email,
      case
        when exists (
          select 1 from public.admin_users adm where adm.user_id = au.id
        ) then 'Admin'
        else coalesce(
          nullif(concat_ws(
            ' + ',
            case
              when o.user_id is not null
                or lower(coalesce(u.role, '')) = 'owner'
                or coalesce(u.roles, array[]::text[]) && array['owner']::text[]
              then 'Owner'
            end,
            case
              when lower(coalesce(u.role, '')) in ('renter', 'tenant')
                or coalesce(u.roles, array[]::text[]) && array['renter', 'tenant']::text[]
              then 'Renter'
            end
          ), ''),
          'Account'
        )
      end as role_label,
      row_number() over (
        partition by la.user_id
        order by la.signed_in_at desc, la.id desc
      ) as login_rank
    from private.gdr_login_activity la
    join auth.users au on au.id = la.user_id
    left join public.users u on u.id = au.id
    left join public.owners o on o.user_id = au.id
  ),
  filtered_activity as (
    select *
    from account_activity
    where
      (v_role is null or role_label = v_role)
      and (
        v_query is null
        or concat_ws(' ', display_name, email, role_label) ilike '%' || v_query || '%'
      )
  )
  select count(*) into v_total_rows from filtered_activity;

  with account_activity as (
    select
      la.id,
      la.user_id,
      la.signed_in_at,
      la.capture_type,
      coalesce(
        nullif(btrim(u.name), ''),
        nullif(btrim(o.name), ''),
        nullif(btrim(au.raw_user_meta_data ->> 'full_name'), ''),
        nullif(btrim(au.raw_user_meta_data ->> 'name'), ''),
        'User'
      ) as display_name,
      coalesce(nullif(au.email, ''), nullif(u.email, ''), '') as email,
      case
        when exists (
          select 1 from public.admin_users adm where adm.user_id = au.id
        ) then 'Admin'
        else coalesce(
          nullif(concat_ws(
            ' + ',
            case
              when o.user_id is not null
                or lower(coalesce(u.role, '')) = 'owner'
                or coalesce(u.roles, array[]::text[]) && array['owner']::text[]
              then 'Owner'
            end,
            case
              when lower(coalesce(u.role, '')) in ('renter', 'tenant')
                or coalesce(u.roles, array[]::text[]) && array['renter', 'tenant']::text[]
              then 'Renter'
            end
          ), ''),
          'Account'
        )
      end as role_label,
      row_number() over (
        partition by la.user_id
        order by la.signed_in_at desc, la.id desc
      ) as login_rank
    from private.gdr_login_activity la
    join auth.users au on au.id = la.user_id
    left join public.users u on u.id = au.id
    left join public.owners o on o.user_id = au.id
  ),
  filtered_activity as (
    select *
    from account_activity
    where
      (v_role is null or role_label = v_role)
      and (
        v_query is null
        or concat_ws(' ', display_name, email, role_label) ilike '%' || v_query || '%'
      )
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'display_name', page.display_name,
        'email', page.email,
        'role', page.role_label,
        'signed_in_at', page.signed_in_at,
        'capture_type', page.capture_type,
        'is_latest_login', page.login_rank = 1
      )
      order by page.signed_in_at desc, page.id desc
    ),
    '[]'::jsonb
  )
  into v_rows
  from (
    select *
    from filtered_activity
    order by signed_in_at desc, id desc
    limit v_limit offset v_offset
  ) page;

  select count(*) into v_login_events_24h
  from private.gdr_login_activity
  where signed_in_at >= now() - interval '24 hours';

  select count(distinct user_id) into v_accounts_logged_in_24h
  from private.gdr_login_activity
  where signed_in_at >= now() - interval '24 hours';

  select count(*) into v_accounts_never_logged_in
  from auth.users
  where last_sign_in_at is null;

  select count(*) into v_total_accounts
  from auth.users;

  return jsonb_build_object(
    'rows', v_rows,
    'total_rows', v_total_rows,
    'login_events_24h', v_login_events_24h,
    'accounts_logged_in_24h', v_accounts_logged_in_24h,
    'accounts_never_logged_in', v_accounts_never_logged_in,
    'total_accounts', v_total_accounts
  );
end;
$function$;

revoke all on function public.admin_get_login_activity(integer, integer, text, text) from public;
revoke all on function public.admin_get_login_activity(integer, integer, text, text) from anon;
grant execute on function public.admin_get_login_activity(integer, integer, text, text) to authenticated;
