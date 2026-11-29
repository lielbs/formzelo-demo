-- Owner reports (docs/tables/REPORTS_PLAN.he.md): tables_report for viewers and up, never hosts
-- or outsiders; counts by shift, lead time, cancellations, arrivals, tables and returning guests;
-- aggregates only (no guest names or phones).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions, pg_catalog;
select no_plan();

insert into auth.users(id,email,email_confirmed_at) values
 ('a3000000-0000-4000-8000-000000000001','rp-owner@example.invalid',clock_timestamp()),
 ('a3000000-0000-4000-8000-000000000002','rp-host@example.invalid',clock_timestamp()),
 ('a3000000-0000-4000-8000-000000000003','rp-viewer@example.invalid',clock_timestamp()),
 ('a3000000-0000-4000-8000-000000000004','rp-outsider@example.invalid',clock_timestamp());
insert into public.organizations(id,slug,name,status) values ('b3000000-0000-4000-8000-000000000001','rep-a','Rep A','active');
insert into public.organization_memberships(organization_id,user_id,role) values
 ('b3000000-0000-4000-8000-000000000001','a3000000-0000-4000-8000-000000000001','owner'),
 ('b3000000-0000-4000-8000-000000000001','a3000000-0000-4000-8000-000000000002','staff'),
 ('b3000000-0000-4000-8000-000000000001','a3000000-0000-4000-8000-000000000003','staff');
insert into public.tables_organization_features(organization_id, enabled) values ('b3000000-0000-4000-8000-000000000001', true);

-- One dinner service every day, 18:00-22:00 last seating, 90 minutes: open 330 minutes; 14 seats.
create function pg_temp.draft() returns jsonb language sql as $$
  select jsonb_build_object(
    'schema', 1,
    'basics', jsonb_build_object('name','מסעדת דוחות','timezone','Asia/Jerusalem'),
    'services', jsonb_build_array(jsonb_build_object('key','dinner','name','ערב','weekdays','[0,1,2,3,4,5,6]'::jsonb,'start','18:00','lastSeating','22:00','durationMinutes',90)),
    'zones', '[{"id":"c3000000-0000-4000-8000-000000000001","name":"אולם"}]'::jsonb,
    'tables', '[{"id":"d3000000-0000-4000-8000-000000000001","label":"10","zoneId":"c3000000-0000-4000-8000-000000000001","minCovers":1,"maxCovers":2,"shape":"square","x":0,"y":0,"w":60,"h":60},
                {"id":"d3000000-0000-4000-8000-000000000002","label":"11","zoneId":"c3000000-0000-4000-8000-000000000001","minCovers":1,"maxCovers":4,"shape":"square","x":80,"y":0,"w":60,"h":60},
                {"id":"d3000000-0000-4000-8000-000000000003","label":"12","zoneId":"c3000000-0000-4000-8000-000000000001","minCovers":4,"maxCovers":8,"shape":"rect","x":160,"y":0,"w":120,"h":60}]'::jsonb,
    'combinations', '[]'::jsonb,
    'policy', jsonb_build_object('slotMinutes',30,'leadMinutes',0,'horizonDays',30,'minParty',1,'maxParty',8,'bufferMinutes',0,
      'approvalMode','auto','pendingMode','unallocated','pendingHoldMinutes',15,'cancelCutoffMinutes',240,'modifyCutoffMinutes',240,
      'allowGuestModify',true,'rules','[]'::jsonb,'waitlist',jsonb_build_object('publicEnabled',true,'offerMinutes',10)),
    'guest', jsonb_build_object('terms','תנאים'))
$$;
create temp table ctx(k text primary key, v text);
grant all on ctx to anon, authenticated;
insert into ctx values ('day', ((clock_timestamp() at time zone 'Asia/Jerusalem')::date + 3)::text);

create function pg_temp.book(p_key text, p_party int, p_time text, p_phone text) returns jsonb language sql as $$
  select public.tables_public_book('rep-venue', jsonb_build_object('serviceKey','dinner','date',(select v from ctx where k='day'),'time',p_time,'party',p_party,
    'name','אורחת בדיקה','phone',p_phone,'email','guest@example.invalid','termsAccepted',true), p_key::uuid, p_key::uuid)
$$;
grant execute on function pg_temp.book(text,int,text,text) to anon;

set local role authenticated;
set local request.jwt.claim.sub = 'a3000000-0000-4000-8000-000000000001';
insert into ctx select 'venue', public.tables_create_venue('b3000000-0000-4000-8000-000000000001','מסעדת דוחות','rep-venue')->>'id';
do $$
declare vid uuid := (select v::uuid from ctx where k='venue'); lv bigint;
begin
  lv := (public.tables_get_venue(vid)->>'lockVersion')::bigint;
  lv := (public.tables_save_draft(vid, pg_temp.draft(), lv)->>'lockVersion')::bigint;
  perform public.tables_publish_venue(vid, lv);
end $$;
select lives_ok($$select public.tables_assign_staff((select v::uuid from ctx where k='venue'),'a3000000-0000-4000-8000-000000000002','host')$$, 'host assigned');
select lives_ok($$select public.tables_assign_staff((select v::uuid from ctx where k='venue'),'a3000000-0000-4000-8000-000000000003','viewer')$$, 'viewer assigned');
reset role;

set local role anon;
select pg_temp.book('f9400000-0000-4000-8000-000000000001', 2, '19:00', '050-4000001'); -- A: completed, 20 minutes late
select pg_temp.book('f9400000-0000-4000-8000-000000000002', 4, '20:00', '050-4000001'); -- A again: becomes the visit before the range
select pg_temp.book('f9400000-0000-4000-8000-000000000003', 4, '20:00', '050-4000002'); -- B: no-show
select pg_temp.book('f9400000-0000-4000-8000-000000000004', 2, '20:30', '050-4000003'); -- C: cancelled by the guest an hour before
select pg_temp.book('f9400000-0000-4000-8000-000000000005', 2, '21:30', '050-4000004'); -- D: seated on time, booked the same day
reset role;
select is((select count(*)::int from public.tables_reservations where venue_id = (select v::uuid from ctx where k='venue') and status = 'confirmed'), 5, 'five bookings confirmed');

create function pg_temp.rid(p_key text) returns uuid language sql as $$
  select id from public.tables_reservations where idempotency_key = p_key::uuid
$$;
update public.tables_reservations set status = 'completed', seated_at = starts_at + interval '20 minutes', completed_at = starts_at + interval '80 minutes'
  where id = pg_temp.rid('f9400000-0000-4000-8000-000000000001');
update public.tables_reservations set status = 'completed', service_date = service_date - 1, seated_at = starts_at - interval '1 day', completed_at = starts_at - interval '1 day' + interval '1 hour'
  where id = pg_temp.rid('f9400000-0000-4000-8000-000000000002');
update public.tables_reservations set status = 'no_show' where id = pg_temp.rid('f9400000-0000-4000-8000-000000000003');
update public.tables_reservations set status = 'cancelled', cancelled_at = starts_at - interval '1 hour' where id = pg_temp.rid('f9400000-0000-4000-8000-000000000004');
insert into public.tables_reservation_events(organization_id, venue_id, reservation_id, seq, event_type, from_status, to_status, actor_type)
  select organization_id, venue_id, id, 1000, 'cancelled', 'confirmed', 'cancelled', 'guest' from public.tables_reservations where id = pg_temp.rid('f9400000-0000-4000-8000-000000000004');
update public.tables_reservations set status = 'seated', seated_at = starts_at, created_at = starts_at - interval '2 hours' where id = pg_temp.rid('f9400000-0000-4000-8000-000000000005');
update public.tables_allocations set state = 'seated' where reservation_id in (pg_temp.rid('f9400000-0000-4000-8000-000000000001'), pg_temp.rid('f9400000-0000-4000-8000-000000000005'));

create function pg_temp.report() returns jsonb language sql as $$
  select public.tables_report((select v::uuid from ctx where k='venue'), (select v::date from ctx where k='day'), (select v::date from ctx where k='day'))
$$;
grant execute on function pg_temp.report() to authenticated, anon;

-- Access
set local role authenticated;
set local request.jwt.claim.sub = 'a3000000-0000-4000-8000-000000000002';
select throws_ok($$select pg_temp.report()$$, '42501', null, 'a host cannot read reports');
set local request.jwt.claim.sub = 'a3000000-0000-4000-8000-000000000004';
select throws_ok($$select pg_temp.report()$$, '42501', null, 'an outsider cannot read reports');
set local request.jwt.claim.sub = 'a3000000-0000-4000-8000-000000000003';
select lives_ok($$select pg_temp.report()$$, 'a viewer reads reports');
select ok(pg_temp.report()::text !~ '(050-|\+972|guest@|אורחת)', 'no guest names, phones or emails');
set local request.jwt.claim.sub = 'a3000000-0000-4000-8000-000000000001';
select throws_ok($$select public.tables_report((select v::uuid from ctx where k='venue'), current_date, current_date + 200)$$, '22023', null, 'ranges are limited');
select throws_ok($$select public.tables_report((select v::uuid from ctx where k='venue'), current_date, current_date - 1)$$, '22023', null, 'reversed ranges are refused');
reset role;
set local role anon;
select throws_ok($$select public.tables_report((select v::uuid from ctx where k='venue'), current_date, current_date)$$, '42501', null, 'anonymous callers are refused');
reset role;

-- Figures (as the owner)
set local role authenticated;
set local request.jwt.claim.sub = 'a3000000-0000-4000-8000-000000000001';
select is(jsonb_array_length(pg_temp.report()->'byShift'), 1, 'one shift row for the one dinner');
select is(pg_temp.report()->'byShift'->0->>'serviceName', 'ערב', 'named after the service');
select is((pg_temp.report()->'byShift'->0->>'reservations')::int, 4, 'four reservations on the day (the earlier visit is outside the range)');
select is((pg_temp.report()->'byShift'->0->>'coversBooked')::int, 10, 'ten covers booked');
select is((pg_temp.report()->'byShift'->0->>'coversServed')::int, 4, 'four covers seated (completed and still seated)');
select is((pg_temp.report()->'byShift'->0->>'cancelled')::int, 1, 'one cancellation');
select is((pg_temp.report()->'byShift'->0->>'noShows')::int, 1, 'one no-show');
select is((pg_temp.report()->'byShift'->0->>'seatedSample')::int, 1, 'one finished visit');
select is((pg_temp.report()->'byShift'->0->>'seatedMinutesTotal')::int, 60, 'that sat for an hour');
select is((pg_temp.report()->'byShift'->0->>'seatMinutesAvailable')::int, 14 * 330, 'seats x open minutes available');
select is((pg_temp.report()->'leadTime'->>'sameDay')::int, 1, 'one booking made the same day');
select is((pg_temp.report()->'leadTime'->>'days3to7')::int, 3, 'three booked three days ahead');
select is((pg_temp.report()->'cancellations'->>'byGuest')::int, 1, 'the guest cancelled');
select is((pg_temp.report()->'cancellations'->>'under2h')::int, 1, 'less than two hours before');
select is((pg_temp.report()->'arrivals'->>'sample')::int, 2, 'two arrivals measured');
select is((pg_temp.report()->'arrivals'->>'late15to30')::int, 1, 'one 20 minutes late');
select is((pg_temp.report()->'arrivals'->>'onTime')::int, 1, 'one on time');
select is(jsonb_array_length(pg_temp.report()->'tables'), 3, 'every active table is listed');
select is((select sum((t->>'turns')::int) from jsonb_array_elements(pg_temp.report()->'tables') t)::int, 2, 'two visits seated at tables');
select is((pg_temp.report()->'guests'->>'distinct')::int, 2, 'two guests visited');
select is((pg_temp.report()->'guests'->>'returning')::int, 1, 'one of them had been before');
select is((select (p->>'noShows')::int from jsonb_array_elements(pg_temp.report()->'partySizes') p where p->>'bucket' = '3-4'), 1, 'the no-show was a party of four');
select is((select (h->>'covers')::int from jsonb_array_elements(pg_temp.report()->'halfHours') h where h->>'slot' = '20:00'), 4, 'four covers booked at 20:00');
select is((select count(*) from jsonb_array_elements(pg_temp.report()->'halfHours') h where h->>'slot' = '20:30')::int, 0, 'cancelled bookings leave the busy hours');
select is((pg_temp.report()->'services'->0->>'durationMinutes')::int, 90, 'the configured visit length');

-- A closed day has no seats available and is marked closed.
select lives_ok($$select public.tables_set_exception((select v::uuid from ctx where k='venue'), (select v::date from ctx where k='day'), 'closed', 'אירוע פרטי', null)$$, 'day closed');
select is((pg_temp.report()->'byShift'->0->>'seatMinutesAvailable')::int, 0, 'a closed day offers no seats');
select is((pg_temp.report()->'byShift'->0->>'closed')::boolean, true, 'and is marked closed');
reset role;

select * from finish();
rollback;
