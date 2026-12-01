-- Rollback of 20261201120000_account_push.sql. Unschedule the sender first
-- (supabase/ops/push-notifications-cron.sql has the matching lines).
begin;
drop trigger if exists push_reservation_event on public.tables_reservation_events;
drop trigger if exists push_waitlist_entry on public.tables_waitlist_entries;
drop trigger if exists push_submission on public.submissions;
drop function if exists public.push_result(uuid, text);
drop function if exists public.push_claim(integer);
drop function if exists public.push_update_preference(text, boolean);
drop function if exists public.push_settings();
drop function if exists public.push_unregister_device(text);
drop function if exists public.push_register_device(text);
drop function if exists private.push_on_submission();
drop function if exists private.push_on_waitlist_entry();
drop function if exists private.push_on_reservation_event();
drop function if exists private.push_enqueue(uuid[], text, text, text, text, text);
drop function if exists private.push_request_recipients(uuid);
drop function if exists private.push_venue_recipients(uuid);
drop function if exists private.push_party(integer);
drop function if exists private.push_when(date, text, text);

-- Account deletion as it was before (without the push tables).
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
  return jsonb_build_object('closedOrganizations', closed);
end;
$$;
revoke all on function public.server_prepare_account_deletion(uuid) from public, anon, authenticated, service_role;
grant execute on function public.server_prepare_account_deletion(uuid) to service_role;

drop table if exists private.push_outbox;
drop table if exists private.push_preferences;
drop table if exists private.push_devices;
commit;
