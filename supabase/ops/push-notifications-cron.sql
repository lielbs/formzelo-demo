-- Production only (not a migration: a local or CI database must never call the live function).
-- Sends the account holders' push notifications (migration 20261201120000_account_push.sql):
--   1. right away: a guest's booking or a customer's request queues a row, and this trigger asks
--      the sender to run (pg_net sends it only after the guest's transaction commits);
--   2. every five minutes: a retry for anything that failed or arrived while the sender was busy.
-- pg_cron and pg_net are included in Supabase at no extra cost. The sender needs the secrets
-- APNS_KEY_P8, APNS_KEY_ID and APNS_TEAM_ID; until they are set it sends nothing.
create extension if not exists pg_cron;
-- In the extensions schema (Supabase advisor: never public). Applied to production on 2026-12-01.
create extension if not exists pg_net schema extensions;

create or replace function private.push_wake_sender()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform net.http_post(
    url := 'https://ppgdbqhwbzlgzwsjmkor.supabase.co/functions/v1/push-notifications',
    headers := '{"content-type":"application/json"}'::jsonb,
    body := '{}'::jsonb,
    timeout_milliseconds := 20000);
  return null;
exception when others then
  return null;
end;
$$;
revoke all on function private.push_wake_sender() from public, anon, authenticated;

create trigger push_wake_sender after insert on private.push_outbox
  for each statement execute function private.push_wake_sender();

select cron.schedule(
  'push-notifications',
  '*/5 * * * *',
  $$select net.http_post(
      url := 'https://ppgdbqhwbzlgzwsjmkor.supabase.co/functions/v1/push-notifications',
      headers := '{"content-type":"application/json"}'::jsonb,
      body := '{}'::jsonb,
      timeout_milliseconds := 20000)$$
);

-- Rollback:
--   select cron.unschedule('push-notifications');
--   drop trigger if exists push_wake_sender on private.push_outbox;
--   drop function if exists private.push_wake_sender();
