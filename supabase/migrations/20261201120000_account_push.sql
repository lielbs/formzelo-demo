-- Push notifications for account holders in the iOS app (docs/IOS_APP_STORE_PLAN_2026-12.he.md, 5.2).
--
-- Who: a signed-in team member whose iPhone registered for notifications. What: a guest booked,
-- cancelled or changed a table, joined the waitlist online, or a customer sent a request. Each kind
-- can be turned off per person. Guests get nothing here (their reminders are Web Push, hidden).
--
-- How: a trigger writes one row per device to an outbox, inside the guest's own transaction but
-- never able to fail it; the push-notifications Edge Function claims rows and sends them to Apple
-- (APNs) directly, signed with the team's .p8 key (a Supabase secret, never in the database).
--
-- Privacy: the lock screen shows the venue or business name, the day, time and party size, never
-- a guest's name, phone or answers. A device's push token is the only new identifier kept; it is
-- removed when the person signs out, deletes the account, or Apple says the app was removed.
-- Unsent rows are dropped after an hour (a late "new booking" alert is noise).
-- Rollback: supabase/rollback/account-push-down.sql
begin;

create table private.push_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  -- APNs device token: hex, 32 bytes today; Apple says not to assume the length.
  token text not null unique check (token ~ '^[0-9a-f]{64,200}$'),
  created_at timestamptz not null default clock_timestamp(),
  last_seen_at timestamptz not null default clock_timestamp()
);
create index push_devices_user on private.push_devices(user_id, last_seen_at desc);

-- One row per person once they change something; no row = everything on.
create table private.push_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  booking_new boolean not null default true,
  booking_changed boolean not null default true,
  waitlist boolean not null default true,
  requests boolean not null default true,
  updated_at timestamptz not null default clock_timestamp()
);

create table private.push_outbox (
  id uuid primary key default gen_random_uuid(),
  device_id uuid not null references private.push_devices(id) on delete cascade,
  kind text not null check (kind in ('booking_new','booking_changed','waitlist','requests')),
  title text not null check (length(title) between 1 and 200),
  body text not null check (length(body) between 1 and 300),
  path text not null check (path ~ '^/app(/[A-Za-z0-9/_?&=.:-]*)?$' and length(path) <= 300),
  collapse_id text check (length(collapse_id) <= 64),
  created_at timestamptz not null default clock_timestamp(),
  claimed_at timestamptz,
  attempts integer not null default 0
);
create index push_outbox_due on private.push_outbox(created_at) where claimed_at is null;
create index push_outbox_device on private.push_outbox(device_id);

alter table private.push_devices enable row level security;
alter table private.push_preferences enable row level security;
alter table private.push_outbox enable row level security;
revoke all on private.push_devices, private.push_preferences, private.push_outbox from public, anon, authenticated;

-- ---------- Wording (Hebrew, nothing personal) ----------

-- "היום 20:30", "מחר 20:30", or "שישי 13.12 · 20:30", in the venue's own calendar.
create function private.push_when(p_date date, p_time text, p_tz text)
returns text
language sql
volatile
set search_path = ''
as $$
  select case
    when p_date = (clock_timestamp() at time zone coalesce(p_tz, 'Asia/Jerusalem'))::date then 'היום' || coalesce(' ' || p_time, '')
    when p_date = (clock_timestamp() at time zone coalesce(p_tz, 'Asia/Jerusalem'))::date + 1 then 'מחר' || coalesce(' ' || p_time, '')
    else (array['ראשון','שני','שלישי','רביעי','חמישי','שישי','שבת'])[extract(dow from p_date)::int + 1] || ' ' || to_char(p_date, 'DD.MM')
      || coalesce(' · ' || p_time, '')
  end
$$;

create function private.push_party(p_size integer)
returns text
language sql
immutable
set search_path = ''
as $$ select case when p_size = 1 then 'סועד אחד' else p_size || ' סועדים' end $$;

-- ---------- Who receives ----------

-- Everyone who can open the venue's shift: owners, and assigned staff whose access includes Tables
-- (the same rule as private.tables_role).
create function private.push_venue_recipients(p_venue uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.user_id from public.tables_venues v
    join public.organizations o on o.id = v.organization_id and o.status = 'active'
    join public.tables_organization_features f on f.organization_id = v.organization_id and f.enabled
    join public.organization_memberships m on m.organization_id = v.organization_id and m.status = 'active' and m.role = 'owner'
   where v.id = p_venue and v.status <> 'archived'
  union
  select s.user_id from public.tables_venue_staff s
    join public.tables_venues v on v.id = s.venue_id and v.status <> 'archived'
    join public.organizations o on o.id = v.organization_id and o.status = 'active'
    join public.tables_organization_features f on f.organization_id = v.organization_id and f.enabled
    join public.organization_memberships m on m.organization_id = v.organization_id and m.user_id = s.user_id
      and m.status = 'active' and m.access <> 'formangle'
   where s.venue_id = p_venue and s.status = 'active'
$$;

-- Everyone who can open the business's requests (owners, and staff whose access is not Tables only).
create function private.push_request_recipients(p_org uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.user_id from public.organization_memberships m
    join public.organizations o on o.id = m.organization_id and o.status = 'active'
   where m.organization_id = p_org and m.status = 'active' and (m.role = 'owner' or m.access <> 'tables')
$$;

-- One outbox row per registered device of each recipient who has this kind on.
create function private.push_enqueue(p_users uuid[], p_kind text, p_title text, p_body text, p_path text, p_collapse text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into private.push_outbox(device_id, kind, title, body, path, collapse_id)
  select d.id, p_kind, left(p_title, 200), left(p_body, 300), p_path, p_collapse
    from private.push_devices d
    left join private.push_preferences p on p.user_id = d.user_id
   where d.user_id = any(p_users)
     and case p_kind
           when 'booking_new' then coalesce(p.booking_new, true)
           when 'booking_changed' then coalesce(p.booking_changed, true)
           when 'waitlist' then coalesce(p.waitlist, true)
           when 'requests' then coalesce(p.requests, true)
           else false
         end
$$;

-- ---------- Triggers (a failure here never fails the guest's booking or request) ----------

create function private.push_on_reservation_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  res public.tables_reservations%rowtype;
  v public.tables_venues%rowtype;
  head text;
begin
  if new.actor_type <> 'guest' or new.event_type not in ('created','cancelled','modified') then return null; end if;
  if not exists (select 1 from private.push_devices) then return null; end if;
  begin
    select * into res from public.tables_reservations where id = new.reservation_id;
    select * into v from public.tables_venues where id = new.venue_id;
    head := case
      when new.event_type = 'cancelled' then 'הזמנה בוטלה'
      when new.event_type = 'modified' then 'הזמנה שונתה'
      when res.status = 'pending_approval' then 'הזמנה ממתינה לאישור'
      else 'הזמנה חדשה' end;
    perform private.push_enqueue(
      array(select private.push_venue_recipients(v.id)),
      case when new.event_type = 'created' then 'booking_new' else 'booking_changed' end,
      v.name,
      head || ' · ' || private.push_when(res.service_date, res.local_time, v.timezone) || ' · ' || private.push_party(res.party_size),
      '/app/tables/' || v.id || '/live?date=' || res.service_date || '&r=' || res.id,
      'r:' || res.id);
  exception when others then
    raise warning 'push notification skipped (%)', sqlstate;
  end;
  return null;
end;
$$;

create function private.push_on_waitlist_entry()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.tables_venues%rowtype;
begin
  if not exists (select 1 from private.push_devices) then return null; end if;
  begin
    select * into v from public.tables_venues where id = new.venue_id;
    perform private.push_enqueue(
      array(select private.push_venue_recipients(v.id)),
      'waitlist',
      v.name,
      'רשימת המתנה · ' || private.push_when(new.service_date, null, v.timezone) || ' · ' || private.push_party(new.party_size),
      '/app/tables/' || v.id || '/live?date=' || new.service_date || '&view=waitlist',
      'w:' || new.id);
  exception when others then
    raise warning 'push notification skipped (%)', sqlstate;
  end;
  return null;
end;
$$;

create function private.push_on_submission()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  org_name text;
  flow_title text;
begin
  if not exists (select 1 from private.push_devices) then return null; end if;
  begin
    select name into org_name from public.organizations where id = new.organization_id;
    select nullif(btrim(config->>'title'), '') into flow_title from public.workflow_versions where id = new.workflow_version_id;
    perform private.push_enqueue(
      array(select private.push_request_recipients(new.organization_id)),
      'requests',
      org_name,
      'בקשה חדשה' || coalesce(' · ' || left(flow_title, 120), ''),
      '/app/requests/' || new.id,
      's:' || new.id);
  exception when others then
    raise warning 'push notification skipped (%)', sqlstate;
  end;
  return null;
end;
$$;

create trigger push_reservation_event after insert on public.tables_reservation_events
  for each row when (new.actor_type = 'guest') execute function private.push_on_reservation_event();
create trigger push_waitlist_entry after insert on public.tables_waitlist_entries
  for each row when (new.source = 'public') execute function private.push_on_waitlist_entry();
create trigger push_submission after insert on public.submissions
  for each row execute function private.push_on_submission();

-- ---------- The app: register, unregister, preferences ----------

create function public.push_register_device(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  t text := lower(btrim(coalesce(p_token, '')));
begin
  if me is null then raise exception 'push:not_signed_in' using errcode = '42501'; end if;
  if t !~ '^[0-9a-f]{64,200}$' then raise exception 'push:invalid_token' using errcode = '22023'; end if;
  -- One phone, one person: signing in as someone else on the same iPhone moves the device.
  insert into private.push_devices(user_id, token) values (me, t)
  on conflict (token) do update set user_id = excluded.user_id, last_seen_at = clock_timestamp();
  -- At most ten devices per person; the oldest go first.
  delete from private.push_devices d
   where d.user_id = me and d.id not in (
     select d2.id from private.push_devices d2 where d2.user_id = me order by d2.last_seen_at desc limit 10);
  return jsonb_build_object('registered', true);
end;
$$;

create function public.push_unregister_device(p_token text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.push_devices
   where user_id = auth.uid() and token = lower(btrim(coalesce(p_token, '')))
$$;

-- What the notifications screen shows: the person's choices, and which kinds apply to them at all.
create function public.push_settings()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  p private.push_preferences%rowtype;
begin
  if me is null then raise exception 'push:not_signed_in' using errcode = '42501'; end if;
  select * into p from private.push_preferences where user_id = me;
  return jsonb_build_object(
    'devices', (select count(*) from private.push_devices where user_id = me),
    'preferences', jsonb_build_object(
      'booking_new', coalesce(p.booking_new, true),
      'booking_changed', coalesce(p.booking_changed, true),
      'waitlist', coalesce(p.waitlist, true),
      'requests', coalesce(p.requests, true)),
    'tables', exists (
      select 1 from public.organization_memberships m
        join public.organizations o on o.id = m.organization_id and o.status = 'active'
        join public.tables_organization_features f on f.organization_id = m.organization_id and f.enabled
       where m.user_id = me and m.status = 'active'
         and (m.role = 'owner' or exists (select 1 from public.tables_venue_staff s
               where s.user_id = me and s.organization_id = m.organization_id and s.status = 'active' and m.access <> 'formangle'))),
    'requests', exists (
      select 1 from public.organization_memberships m
        join public.organizations o on o.id = m.organization_id and o.status = 'active'
       where m.user_id = me and m.status = 'active' and (m.role = 'owner' or m.access <> 'tables')));
end;
$$;

create function public.push_update_preference(p_kind text, p_enabled boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'push:not_signed_in' using errcode = '42501'; end if;
  if p_kind is null or p_kind not in ('booking_new','booking_changed','waitlist','requests') or p_enabled is null then
    raise exception 'push:invalid' using errcode = '22023';
  end if;
  insert into private.push_preferences(user_id) values (me) on conflict (user_id) do nothing;
  update private.push_preferences set
    booking_new = case when p_kind = 'booking_new' then p_enabled else booking_new end,
    booking_changed = case when p_kind = 'booking_changed' then p_enabled else booking_changed end,
    waitlist = case when p_kind = 'waitlist' then p_enabled else waitlist end,
    requests = case when p_kind = 'requests' then p_enabled else requests end,
    updated_at = clock_timestamp()
   where user_id = me;
  return public.push_settings();
end;
$$;

-- ---------- The sender (service role only) ----------

-- Claims what is due; a claim older than two minutes (a sender that died) is claimable again.
create function public.push_claim(p_limit integer default 100)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_out jsonb;
begin
  delete from private.push_outbox where created_at < clock_timestamp() - interval '1 hour' or attempts >= 3;
  with claimed as (
    update private.push_outbox o set claimed_at = clock_timestamp()
     where o.id in (
       select o2.id from private.push_outbox o2
        where o2.claimed_at is null or o2.claimed_at < clock_timestamp() - interval '2 minutes'
        order by o2.created_at
        limit least(greatest(coalesce(p_limit, 100), 1), 500)
        for update skip locked)
    returning o.id, o.device_id, o.kind, o.title, o.body, o.path, o.collapse_id, o.created_at)
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id, 'token', d.token, 'kind', c.kind, 'title', c.title, 'body', c.body,
      'path', c.path, 'collapseId', c.collapse_id) order by c.created_at), '[]'::jsonb)
    into v_out
    from claimed c join private.push_devices d on d.id = c.device_id;
  return v_out;
end;
$$;

-- The outcome of one push: sent removes it; gone (Apple: app removed / token invalid) removes the
-- device and all it still had queued; failed releases it for the next run (three tries at most).
create function public.push_result(p_id uuid, p_outcome text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_outcome = 'sent' then
    delete from private.push_outbox where id = p_id;
  elsif p_outcome = 'gone' then
    delete from private.push_devices where id = (select device_id from private.push_outbox where id = p_id);
  elsif p_outcome = 'failed' then
    update private.push_outbox set claimed_at = null, attempts = attempts + 1 where id = p_id;
  else
    raise exception 'push:invalid' using errcode = '22023';
  end if;
end;
$$;

-- ---------- Deleting an account forgets its devices too ----------
-- (The auth user is soft-deleted, so the cascade above does not fire: remove them here.)
create or replace function public.server_prepare_account_deletion(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  others integer;
  other_owners integer;
  closed integer := 0;
begin
  if p_user_id is null then raise exception 'invalid_request' using errcode = '22023'; end if;
  perform 1 from public.organization_memberships m
   where m.organization_id in (select organization_id from public.organization_memberships where user_id = p_user_id and status = 'active')
     and m.status = 'active' for update;

  for r in select m.organization_id, m.role from public.organization_memberships m
            where m.user_id = p_user_id and m.status = 'active' loop
    select count(*) filter (where m.user_id <> p_user_id),
           count(*) filter (where m.user_id <> p_user_id and m.role = 'owner')
      into others, other_owners
      from public.organization_memberships m
     where m.organization_id = r.organization_id and m.status = 'active';
    if r.role = 'owner' and other_owners = 0 and others > 0 then
      raise exception 'team_needs_owner' using errcode = '55000';
    end if;
  end loop;

  for r in select m.organization_id from public.organization_memberships m
            where m.user_id = p_user_id and m.status = 'active' and m.role = 'owner'
              and not exists (select 1 from public.organization_memberships o
                               where o.organization_id = m.organization_id and o.status = 'active' and o.user_id <> p_user_id) loop
    update public.organizations set status = 'suspended' where id = r.organization_id;
    closed := closed + 1;
  end loop;

  update public.tables_venue_staff set status = 'revoked' where user_id = p_user_id and status = 'active';
  update public.organization_memberships set status = 'suspended' where user_id = p_user_id and status = 'active';
  update public.profiles set display_name = 'משתמש שנמחק' where user_id = p_user_id;
  delete from private.push_devices where user_id = p_user_id;
  delete from private.push_preferences where user_id = p_user_id;
  return jsonb_build_object('closedOrganizations', closed);
end;
$$;
revoke all on function public.server_prepare_account_deletion(uuid) from public, anon, authenticated, service_role;
grant execute on function public.server_prepare_account_deletion(uuid) to service_role;

-- ---------- Grants ----------
revoke all on function private.push_when(date, text, text) from public, anon, authenticated;
revoke all on function private.push_party(integer) from public, anon, authenticated;
revoke all on function private.push_venue_recipients(uuid) from public, anon, authenticated;
revoke all on function private.push_request_recipients(uuid) from public, anon, authenticated;
revoke all on function private.push_enqueue(uuid[], text, text, text, text, text) from public, anon, authenticated;
revoke all on function private.push_on_reservation_event() from public, anon, authenticated;
revoke all on function private.push_on_waitlist_entry() from public, anon, authenticated;
revoke all on function private.push_on_submission() from public, anon, authenticated;
revoke all on function public.push_register_device(text) from public, anon;
revoke all on function public.push_unregister_device(text) from public, anon;
revoke all on function public.push_settings() from public, anon;
revoke all on function public.push_update_preference(text, boolean) from public, anon;
revoke all on function public.push_claim(integer) from public, anon, authenticated;
revoke all on function public.push_result(uuid, text) from public, anon, authenticated;
grant execute on function public.push_register_device(text) to authenticated;
grant execute on function public.push_unregister_device(text) to authenticated;
grant execute on function public.push_settings() to authenticated;
grant execute on function public.push_update_preference(text, boolean) to authenticated;
grant execute on function public.push_claim(integer) to service_role;
grant execute on function public.push_result(uuid, text) to service_role;

commit;
