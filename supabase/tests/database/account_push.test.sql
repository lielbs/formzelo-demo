-- Account holders' push notifications (migration 20261201120000_account_push.sql):
-- devices register only for oneself; a guest's booking, cancellation and online waitlist join, and
-- a customer's request, queue one row per device of exactly the people who can open it; staff
-- actions queue nothing; each kind can be turned off; nothing personal reaches the text; the sender
-- is service-role only; a dead device is removed; deleting the account forgets its devices.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions, pg_catalog;
select no_plan();

create function pg_temp.valid_design() returns jsonb language sql immutable as $$
  select '{"themeVersion":1,"presetId":"modern_minimal","source":"manual","palette":{"primary":"#EA580C","secondary":"#0F172A","accent":"#14B8A6","background":"#F8FAFC","surface":"#FFFFFF","surfaceAlt":"#F1F5F9","text":"#0F172A","muted":"#64748B"},"typography":"neutral","hero":{"layout":"compact"},"composition":"centered","decoration":"minimal","components":{"card":"soft","input":"outlined","option":"tile","button":"solid"},"radius":"lg","shadow":"soft","density":"comfortable","progress":"bar","motion":"subtle","optionArt":false,"mobile":{"compactHero":true,"stickySummary":false},"logo":{"showName":true}}'::jsonb
$$;

insert into auth.users(id,email,email_confirmed_at) values
 ('a7000000-0000-4000-8000-000000000001','push-owner@example.invalid',clock_timestamp()),
 ('a7000000-0000-4000-8000-000000000002','push-host@example.invalid',clock_timestamp()),
 ('a7000000-0000-4000-8000-000000000003','push-forms@example.invalid',clock_timestamp()),
 ('a7000000-0000-4000-8000-000000000004','push-outsider@example.invalid',clock_timestamp());
insert into public.organizations(id,slug,name,status) values
 ('b7000000-0000-4000-8000-000000000001','push-biz','עסק התראות','active'),
 ('b7000000-0000-4000-8000-000000000002','push-other','עסק אחר','active');
insert into public.organization_memberships(organization_id,user_id,role,access) values
 ('b7000000-0000-4000-8000-000000000001','a7000000-0000-4000-8000-000000000001','owner','all'),
 ('b7000000-0000-4000-8000-000000000001','a7000000-0000-4000-8000-000000000002','staff','tables'),
 ('b7000000-0000-4000-8000-000000000001','a7000000-0000-4000-8000-000000000003','staff','formangle'),
 ('b7000000-0000-4000-8000-000000000002','a7000000-0000-4000-8000-000000000004','owner','all');
insert into public.tables_organization_features(organization_id, enabled) values ('b7000000-0000-4000-8000-000000000001', true);

create temp table ctx(k text primary key, v text);
grant all on ctx to anon, authenticated, service_role;
insert into ctx values ('day', ((clock_timestamp() at time zone 'Asia/Jerusalem')::date + 3)::text);

create function pg_temp.draft() returns jsonb language sql as $$
  select jsonb_build_object(
    'schema', 1,
    'basics', jsonb_build_object('name','מסעדת התראות','timezone','Asia/Jerusalem'),
    'services', jsonb_build_array(jsonb_build_object('key','dinner','name','ערב','weekdays','[0,1,2,3,4,5,6]'::jsonb,'start','00:00','lastSeating','23:00','durationMinutes',60)),
    'zones', '[{"id":"c7000000-0000-4000-8000-000000000001","name":"אולם"}]'::jsonb,
    'tables', (select jsonb_agg(jsonb_build_object('id', format('d7000000-0000-4000-8000-%s', lpad(n::text, 12, '0')), 'label', n::text,
        'zoneId','c7000000-0000-4000-8000-000000000001','minCovers',1,'maxCovers',4,'shape','square','x',n*80,'y',0,'w',60,'h',60))
      from generate_series(1, 6) n),
    'combinations', '[]'::jsonb,
    'policy', jsonb_build_object('slotMinutes',30,'leadMinutes',0,'horizonDays',30,'minParty',1,'maxParty',8,'bufferMinutes',0,
      'approvalMode','auto','pendingMode','unallocated','pendingHoldMinutes',15,'cancelCutoffMinutes',0,'modifyCutoffMinutes',0,
      'allowGuestModify',true,'rules','[]'::jsonb,'waitlist',jsonb_build_object('publicEnabled',true,'offerMinutes',10)),
    'guest', jsonb_build_object('terms','תנאים'))
$$;

set local role authenticated;
set local request.jwt.claim.sub = 'a7000000-0000-4000-8000-000000000001';
insert into ctx select 'venue', public.tables_create_venue('b7000000-0000-4000-8000-000000000001','מסעדת התראות','push-notify-venue')->>'id';
select lives_ok($$
  select public.tables_publish_venue((select v::uuid from ctx where k='venue'),
    (public.tables_save_draft((select v::uuid from ctx where k='venue'), pg_temp.draft(),
      (public.tables_get_venue((select v::uuid from ctx where k='venue'))->>'lockVersion')::bigint)->>'lockVersion')::bigint)
$$, 'venue published');
reset role;
insert into public.tables_venue_staff(organization_id, venue_id, user_id, role)
select 'b7000000-0000-4000-8000-000000000001', v::uuid, 'a7000000-0000-4000-8000-000000000002', 'host' from ctx where k='venue';

insert into public.workflows(id,organization_id,public_slug,status,draft_config,draft_design,schema_version,created_by,template_key)
values ('e7000000-0000-4000-8000-000000000001','b7000000-0000-4000-8000-000000000001','push-order','draft',
 '{"title":"הזמנה","description":"","mode":"public","caseFields":[],"steps":[{"id":"step","title":"פרטים","fields":[{"id":"name","key":"full_name","label":"שם","type":"text","required":true,"role":"customer_name","max":80},{"id":"email","key":"email","label":"אימייל","type":"email","required":true,"role":"customer_email"},{"id":"service","key":"service","label":"שירות","type":"select","required":true,"options":[{"id":"basic","label":"בסיסי","value":"basic","price":100},{"id":"premium","label":"פרימיום","value":"premium","price":250}]},{"id":"addon","key":"addon","label":"תוספת","type":"checkbox","required":false,"price":20},{"id":"quantity","key":"quantity","label":"כמות","type":"number","required":true,"min":1,"max":5,"price":10}]}],"pricing":{"enabled":true,"currency":"ILS","fees":[{"id":"fee","label":"דמי טיפול","amount":5}],"depositPercent":0,"totalLabel":"סה״כ"},"branding":{"primaryColor":"#EA580C","logoText":"עסק"},"consent":{"required":true,"text":"מאשר"},"successMessage":"התקבל"}',
 pg_temp.valid_design(),8,'a7000000-0000-4000-8000-000000000001','blank');
insert into public.workflow_versions(id,organization_id,workflow_id,version_number,schema_version,engine_version,config,design,published_by)
select 'e7100000-0000-4000-8000-000000000001',organization_id,id,1,schema_version,'test',draft_config,draft_design,'a7000000-0000-4000-8000-000000000001'
from public.workflows where id='e7000000-0000-4000-8000-000000000001';
update public.workflows set status='published',published_version_id='e7100000-0000-4000-8000-000000000001'
where id='e7000000-0000-4000-8000-000000000001';

-- ---------- Registering ----------
set local role anon;
select throws_ok($$select public.push_register_device(repeat('a', 64))$$, '42501', null, 'a guest cannot register a device');
select throws_ok($$select public.push_settings()$$, '42501', null, 'or read notification settings');
reset role;

set local role authenticated;
set local request.jwt.claim.sub = 'a7000000-0000-4000-8000-000000000001';
select is(public.push_register_device(upper(repeat('a1', 32)))->>'registered', 'true', 'the owner registers their iPhone');
select lives_ok($$select public.push_register_device(repeat('a1', 32))$$, 'registering again is harmless');
select throws_ok($$select public.push_register_device('not-a-token')$$, '22023', 'push:invalid_token', 'only an APNs token is accepted');
select throws_ok($$select public.push_register_device(repeat('a', 63))$$, '22023', 'push:invalid_token', 'too short is refused');
select is((public.push_settings()->>'devices')::int, 1, 'one device, stored once');
select is(public.push_settings()->'preferences', '{"booking_new":true,"booking_changed":true,"waitlist":true,"requests":true}'::jsonb, 'everything is on until changed');
select is((public.push_settings()->>'tables')::boolean and (public.push_settings()->>'requests')::boolean, true, 'the owner gets both bookings and requests');
select throws_ok($$select public.push_claim(10)$$, '42501', null, 'a signed-in user cannot claim pushes');
select throws_ok($$select public.push_result(gen_random_uuid(), 'sent')$$, '42501', null, 'or report them');
select throws_ok($$select public.push_update_preference('everything', false)$$, '22023', 'push:invalid', 'only known kinds can be changed');

set local request.jwt.claim.sub = 'a7000000-0000-4000-8000-000000000002';
select lives_ok($$select public.push_register_device(repeat('b2', 32))$$, 'the host registers');
select is(public.push_settings()->>'tables', 'true', 'a Tables host gets bookings');
select is(public.push_settings()->>'requests', 'false', 'but not requests');
set local request.jwt.claim.sub = 'a7000000-0000-4000-8000-000000000003';
select lives_ok($$select public.push_register_device(repeat('c3', 32))$$, 'the forms-only staff member registers');
select is(public.push_settings()->>'tables', 'false', 'forms-only staff get no bookings');
select is(public.push_settings()->>'requests', 'true', 'but do get requests');
set local request.jwt.claim.sub = 'a7000000-0000-4000-8000-000000000004';
select lives_ok($$select public.push_register_device(repeat('d4', 32))$$, 'someone from another business registers');
reset role;
select is((select count(*) from private.push_devices)::int, 4, 'four devices');
select is((select count(*) from private.push_outbox)::int, 0, 'nothing queued yet');

-- ---------- A guest books online ----------
set local role anon;
insert into ctx select 'token', public.tables_public_book('push-notify-venue', jsonb_build_object('serviceKey','dinner','date',(select v from ctx where k='day'),'time','19:30','party',4,
  'name','דנה ישראלי','phone','050-7000001','termsAccepted',true), 'f7000000-0000-4000-8000-000000000001', 'f7100000-0000-4000-8000-000000000001')->>'token';
reset role;
select isnt((select v from ctx where k='token'), null, 'the guest booking is saved');
select is((select array_agg(d.user_id order by d.user_id)::text from private.push_outbox o join private.push_devices d on d.id = o.device_id),
  '{a7000000-0000-4000-8000-000000000001,a7000000-0000-4000-8000-000000000002}', 'the owner and the venue''s host are told; forms-only staff and other businesses are not');
select is((select string_agg(distinct kind, ',') from private.push_outbox), 'booking_new', 'as a new booking');
select is((select string_agg(distinct title, ',') from private.push_outbox), 'מסעדת התראות', 'titled with the venue');
select ok((select bool_and(body like 'הזמנה חדשה · % · 19:30 · 4 סועדים') from private.push_outbox), 'the text is the day, time and party size');
select ok((select bool_and(position('דנה' in body || title) = 0 and position('7000001' in body || title) = 0) from private.push_outbox),
  'no guest name or phone on the lock screen');
select ok((select bool_and(o.path = '/app/tables/' || (select v from ctx where k='venue') || '/live?date=' || (select v from ctx where k='day') || '&r=' || r.id)
             from private.push_outbox o join public.tables_reservations r on 'r:' || r.id = o.collapse_id),
  'a tap opens the booking in the shift');
delete from private.push_outbox;

-- Staff actions queue nothing (the person did it themselves).
set local role authenticated;
set local request.jwt.claim.sub = 'a7000000-0000-4000-8000-000000000001';
select lives_ok($$select public.tables_staff_create_reservation((select v::uuid from ctx where k='venue'),
  jsonb_build_object('source','phone','serviceKey','dinner','date',(select v from ctx where k='day'),'time','20:00','party',2,'name','טלפון'),
  'f7000000-0000-4000-8000-000000000002')$$, 'staff take a phone booking');
reset role;
select is((select count(*) from private.push_outbox)::int, 0, 'staff bookings are not pushed');

-- ---------- Preferences, then the guest cancels ----------
set local role authenticated;
set local request.jwt.claim.sub = 'a7000000-0000-4000-8000-000000000001';
select is(public.push_update_preference('booking_changed', false)->'preferences'->>'booking_changed', 'false', 'the owner turns off changes and cancellations');
select is(public.push_settings()->'preferences'->>'booking_new', 'true', 'and the rest stay on');
reset role;
set local role anon;
select lives_ok($$select public.tables_public_cancel((select v from ctx where k='token'), 'f7100000-0000-4000-8000-000000000001')$$, 'the guest cancels');
reset role;
select is((select array_agg(d.user_id)::text from private.push_outbox o join private.push_devices d on d.id = o.device_id),
  '{a7000000-0000-4000-8000-000000000002}', 'only the host, who still wants cancellations, is told');
select ok((select bool_and(kind = 'booking_changed' and body like 'הזמנה בוטלה · %') from private.push_outbox), 'as a cancellation');
delete from private.push_outbox;

-- ---------- Waitlist, online ----------
set local role anon;
select lives_ok($$select public.tables_public_waitlist_join('push-notify-venue','{"name":"משפחת לוי","phone":"054-7000002","party":2,"consent":true}',
  'f7000000-0000-4000-8000-000000000003','f7100000-0000-4000-8000-000000000003')$$, 'a guest joins the waitlist online');
reset role;
select is((select count(*) from private.push_outbox where kind = 'waitlist')::int, 2, 'the owner and the host are told');
select ok((select bool_and(body = 'רשימת המתנה · היום · 2 סועדים' and path like '%&view=waitlist') from private.push_outbox),
  'today, the party size, and a tap opens the waitlist');
delete from private.push_outbox;

-- ---------- A customer sends a request ----------
set local role anon;
select lives_ok($$select public.submit_public_workflow('push-order','{"full_name":"ישראל","email":"test@example.com","service":"premium","addon":true,"quantity":2}',true,
  'e7200000-0000-4000-8000-000000000001','e7300000-0000-4000-8000-000000000001')$$, 'a customer sends a request');
reset role;
select is((select array_agg(d.user_id order by d.user_id)::text from private.push_outbox o join private.push_devices d on d.id = o.device_id),
  '{a7000000-0000-4000-8000-000000000001,a7000000-0000-4000-8000-000000000003}', 'the owner and forms staff are told; the Tables-only host is not');
select ok((select bool_and(kind = 'requests' and title = 'עסק התראות' and body = 'בקשה חדשה · הזמנה' and path like '/app/requests/%'
             and position('ישראל' in body) = 0 and position('test@' in body) = 0) from private.push_outbox),
  'titled with the business and the process name, with no customer details');

-- ---------- The sender ----------
set local role service_role;
insert into ctx select 'row', public.push_claim(10)->0->>'id';
select is(jsonb_array_length(public.push_claim(10)), 0, 'claimed once only');
reset role;
select is((select count(*) from private.push_outbox where claimed_at is not null)::int, 2, 'both rows were claimed together');
set local role service_role;
select lives_ok($$select public.push_result((select v::uuid from ctx where k='row'), 'failed')$$, 'a failure is reported');
select is(jsonb_array_length(public.push_claim(10)), 1, 'and tried again on the next run');
select is(public.push_claim(10), '[]'::jsonb, 'nothing else is due');
select lives_ok($$select public.push_result((select v::uuid from ctx where k='row'), 'sent')$$, 'a sent push is reported');
reset role;
select is((select count(*) from private.push_outbox where id = (select v::uuid from ctx where k='row'))::int, 0, 'and removed from the queue');
insert into ctx select 'gone', id::text from private.push_outbox limit 1;
insert into ctx select 'gone_device', device_id::text from private.push_outbox where id = (select v::uuid from ctx where k='gone');
set local role service_role;
select lives_ok($$select public.push_result((select v::uuid from ctx where k='gone'), 'gone')$$, 'Apple says the app was removed');
select throws_ok($$select public.push_result(gen_random_uuid(), 'maybe')$$, '22023', 'push:invalid', 'unknown outcomes are refused');
reset role;
select is((select count(*) from private.push_devices where id = (select v::uuid from ctx where k='gone_device'))::int, 0, 'the dead device is forgotten');

-- Old unsent rows are dropped (a late alert is noise).
insert into private.push_outbox(device_id, kind, title, body, path, created_at)
select id, 'booking_new', 'x', 'y', '/app', clock_timestamp() - interval '2 hours' from private.push_devices limit 1;
set local role service_role;
select is(public.push_claim(10), '[]'::jsonb, 'an hour-old alert is not sent');
reset role;
select is((select count(*) from private.push_outbox)::int, 0, 'and is removed');

-- ---------- Same iPhone, another person; signing out ----------
set local role authenticated;
set local request.jwt.claim.sub = 'a7000000-0000-4000-8000-000000000004';
select lives_ok($$select public.push_register_device(repeat('a1', 32))$$, 'someone else signs in on the owner''s iPhone');
reset role;
select is((select user_id from private.push_devices where token = repeat('a1', 32)), 'a7000000-0000-4000-8000-000000000004'::uuid,
  'the device moves to them: the owner no longer gets its alerts');
set local role authenticated;
set local request.jwt.claim.sub = 'a7000000-0000-4000-8000-000000000001';
select lives_ok($$select public.push_unregister_device(repeat('d4', 32))$$, 'unregistering someone else''s device is a no-op');
reset role;
select is((select count(*) from private.push_devices where token = repeat('d4', 32))::int, 1, 'it stays');
set local role authenticated;
set local request.jwt.claim.sub = 'a7000000-0000-4000-8000-000000000004';
select lives_ok($$select public.push_unregister_device(repeat('d4', 32))$$, 'signing out unregisters one''s own device');
reset role;
select is((select count(*) from private.push_devices where token = repeat('d4', 32))::int, 0, 'and it is gone');

-- ---------- Deleting the account forgets the devices ----------
set local role service_role;
select lives_ok($$select public.server_prepare_account_deletion('a7000000-0000-4000-8000-000000000003')$$, 'forms staff delete their account');
reset role;
select is((select count(*) from private.push_devices where user_id = 'a7000000-0000-4000-8000-000000000003')::int, 0, 'their devices are gone');

-- Ten devices at most per person.
set local role authenticated;
set local request.jwt.claim.sub = 'a7000000-0000-4000-8000-000000000001';
select lives_ok($$select public.push_register_device(lpad(to_hex(n), 64, 'e')) from generate_series(1, 12) n$$, 'twelve registrations');
reset role;
select is((select count(*) from private.push_devices where user_id = 'a7000000-0000-4000-8000-000000000001')::int, 10, 'only the ten most recent are kept');

select * from finish();
rollback;
