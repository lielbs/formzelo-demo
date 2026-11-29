-- Reports for the venue owner (docs/tables/REPORTS_PLAN.he.md): the daily, weekly and monthly
-- reports read everything below for one service-date range. Additive only: one new function, no
-- table or existing function changes.
--
-- Same access as tables_analytics (viewer and up; never hosts). Aggregates only: no guest names,
-- phones or emails ever leave this function (names stay in tables_analytics_more, manager+).
--
-- Definitions
--  byShift        one row per service date x service (the services of the venue version in effect
--                 that day, plus any service a reservation was booked into). seatMinutesAvailable =
--                 seats of that version's layout x minutes the service is open; 0 when closed.
--  halfHours      bookings and covers by booked local time, 30-minute slots (not cancelled).
--  partySizes     by party size 1-2 / 3-4 / 5-6 / 7+.
--  leadTime       days between booking (venue local date) and the service date; walk-ins and
--                 waitlist seatings are left out.
--  cancellations  who cancelled (the actor of the cancelling event) and how long before the start.
--  arrivals       arrived_at (or seated_at) against the booked start; booked reservations only.
--  tables         per physical table: visits seated there, covers, seated minutes.
--  guests         distinct guests with a visit; returning = a visit at this venue before p_from.
--  waitlist       entries, seated, left; actual wait against the quoted wait (seated entries).
--  approvals      manual requests, average minutes to a staff answer, requests that expired.
-- Rollback: supabase/rollback/tables-reports-down.sql

create function public.tables_report(p_venue_id uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  role text := private.tables_role(p_venue_id);
  v public.tables_venues%rowtype;
  cur_snap jsonb;
  current_seats integer;
  result jsonb;
begin
  if role is null or role = 'host' then raise exception 'Tables access denied' using errcode = '42501'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 92 then raise exception 'tables:invalid' using errcode = '22023'; end if;
  select * into v from public.tables_venues where id = p_venue_id;
  select snapshot into cur_snap from public.tables_venue_versions where id = v.current_version_id;
  select coalesce(sum(max_covers), 0) into current_seats from public.tables_physical_tables where venue_id = p_venue_id and active;

  with res as (
    select r.*, (r.status in ('seated','completed') and r.seated_at is not null) as visited,
      case when r.party_size <= 2 then '1-2' when r.party_size <= 4 then '3-4' when r.party_size <= 6 then '5-6' else '7+' end as party_bucket,
      greatest(0, extract(epoch from (coalesce(r.completed_at, least(now(), r.ends_at)) - r.seated_at)) / 60) as sat_minutes
    from public.tables_reservations r
    where r.venue_id = p_venue_id and r.service_date between p_from and p_to and r.status not in ('rejected','expired')
  ),
  versions as (
    select vv.id, vv.version_number, vv.snapshot, (vv.created_at at time zone v.timezone)::date as published_on
    from public.tables_venue_versions vv where vv.venue_id = p_venue_id
  ),
  days as (
    select d::date as day,
      coalesce((select x.id from versions x where x.published_on <= d::date order by x.version_number desc limit 1),
               (select x.id from versions x order by x.version_number limit 1)) as version_id
    from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') d
  ),
  slots as (
    select dd.day, s->>'key' as service_key, s->>'name' as service_name,
      ((extract(epoch from ((s->>'lastSeating')::time - (s->>'start')::time)) / 60)
        + case when (s->>'lastSeating') < (s->>'start') then 1440 else 0 end + (s->>'durationMinutes')::int)::int as open_minutes,
      coalesce(nullif((select sum(ls.max_covers) from public.tables_layout_table_snapshots ls where ls.version_id = dd.version_id), 0), current_seats)::int as seats,
      exists (select 1 from public.tables_service_exceptions e where e.venue_id = p_venue_id and e.service_date = dd.day
        and e.kind = 'closed' and (e.service_key is null or e.service_key = s->>'key')) as closed
    from days dd join versions x on x.id = dd.version_id
    cross join lateral jsonb_array_elements(x.snapshot->'services') s
    where s->'weekdays' @> to_jsonb(extract(dow from dd.day)::int)
  ),
  names as (
    select distinct on (s->>'key') s->>'key' as service_key, s->>'name' as service_name
    from versions x cross join lateral jsonb_array_elements(x.snapshot->'services') s
    order by s->>'key', x.version_number desc
  ),
  shift_keys as (
    select day, service_key from slots union select service_date, service_key from res
  ),
  shifts as (
    select k.day, k.service_key,
      coalesce(sl.service_name, nm.service_name, k.service_key) as service_name,
      coalesce(sl.closed, false) as closed,
      case when sl.day is null or sl.closed then 0 else sl.open_minutes end as open_minutes,
      case when sl.day is null or sl.closed then 0 else sl.open_minutes * sl.seats end as seat_minutes_available,
      count(r.id) as reservations,
      coalesce(sum(r.party_size), 0) as covers_booked,
      coalesce(sum(r.party_size) filter (where r.visited), 0) as covers_served,
      count(r.id) filter (where r.status = 'cancelled') as cancelled,
      count(r.id) filter (where r.status = 'no_show') as no_shows,
      count(r.id) filter (where r.status = 'completed') as completed,
      count(r.id) filter (where r.source = 'walk_in') as walk_ins,
      coalesce(sum(r.party_size * r.sat_minutes) filter (where r.visited), 0)::int as seat_minutes_used,
      coalesce(sum(r.sat_minutes) filter (where r.status = 'completed' and r.seated_at is not null and r.completed_at is not null), 0)::int as seated_minutes_total,
      count(r.id) filter (where r.status = 'completed' and r.seated_at is not null and r.completed_at is not null) as seated_sample
    from shift_keys k
    left join slots sl on sl.day = k.day and sl.service_key = k.service_key
    left join names nm on nm.service_key = k.service_key
    left join res r on r.service_date = k.day and r.service_key = k.service_key
    group by k.day, k.service_key, sl.day, sl.service_name, nm.service_name, sl.closed, sl.open_minutes, sl.seats
  ),
  seated_tables as (
    select a.physical_table_id, count(distinct r.id) as turns, sum(r.party_size) as covers, sum(r.sat_minutes) as seated_minutes
    from public.tables_allocations a join res r on r.id = a.reservation_id
    where a.venue_id = p_venue_id and a.state = 'seated' and r.visited
    group by a.physical_table_id
  )
  select jsonb_build_object(
    'timezone', v.timezone, 'from', p_from, 'to', p_to,
    'byShift', coalesce((select jsonb_agg(jsonb_build_object(
        'date', s.day, 'serviceKey', s.service_key, 'serviceName', s.service_name, 'closed', s.closed,
        'reservations', s.reservations, 'coversBooked', s.covers_booked, 'coversServed', s.covers_served,
        'cancelled', s.cancelled, 'noShows', s.no_shows, 'completed', s.completed, 'walkIns', s.walk_ins,
        'seatMinutesUsed', s.seat_minutes_used, 'seatMinutesAvailable', s.seat_minutes_available, 'openMinutes', s.open_minutes,
        'seatedMinutesTotal', s.seated_minutes_total, 'seatedSample', s.seated_sample)
      order by s.day, s.service_key) from shifts s), '[]'),
    'halfHours', coalesce((select jsonb_agg(jsonb_build_object('slot', h.slot, 'bookings', h.bookings, 'covers', h.covers) order by h.slot) from (
        select lpad((split_part(r.local_time, ':', 1)::int)::text, 2, '0') || ':' || case when split_part(r.local_time, ':', 2)::int < 30 then '00' else '30' end as slot,
          count(*) as bookings, sum(r.party_size)::int as covers
        from res r where r.status <> 'cancelled' group by 1) h), '[]'),
    'partySizes', coalesce((select jsonb_agg(jsonb_build_object('bucket', p.party_bucket, 'reservations', p.reservations, 'noShows', p.no_shows,
        'completed', p.completed, 'seatedMinutesTotal', p.seated_total, 'seatedSample', p.seated_sample) order by p.party_bucket) from (
        select r.party_bucket, count(*) as reservations, count(*) filter (where r.status = 'no_show') as no_shows,
          count(*) filter (where r.status = 'completed') as completed,
          coalesce(sum(r.sat_minutes) filter (where r.status = 'completed' and r.seated_at is not null and r.completed_at is not null), 0)::int as seated_total,
          count(*) filter (where r.status = 'completed' and r.seated_at is not null and r.completed_at is not null) as seated_sample
        from res r group by r.party_bucket) p), '[]'),
    'leadTime', (select jsonb_build_object(
        'sameDay', count(*) filter (where l.days <= 0), 'days1to2', count(*) filter (where l.days between 1 and 2),
        'days3to7', count(*) filter (where l.days between 3 and 7), 'over7', count(*) filter (where l.days > 7))
      from (select r.service_date - (r.created_at at time zone v.timezone)::date as days from res r where r.source not in ('walk_in','waitlist')) l),
    'cancellations', (select jsonb_build_object(
        'total', count(*),
        'byGuest', count(*) filter (where c.actor = 'guest'), 'byStaff', count(*) filter (where c.actor = 'staff'),
        'other', count(*) filter (where c.actor is null or c.actor not in ('guest','staff')),
        'under2h', count(*) filter (where c.hours < 2), 'hours2to24', count(*) filter (where c.hours >= 2 and c.hours < 24),
        'over24h', count(*) filter (where c.hours >= 24))
      from (select (select e.actor_type from public.tables_reservation_events e where e.reservation_id = r.id and e.to_status = 'cancelled' order by e.seq desc limit 1) as actor,
              extract(epoch from (r.starts_at - coalesce(r.cancelled_at, r.updated_at))) / 3600 as hours
            from res r where r.status = 'cancelled') c),
    'arrivals', (select jsonb_build_object('sample', count(*), 'onTime', count(*) filter (where a.late < 15),
        'late15to30', count(*) filter (where a.late >= 15 and a.late <= 30), 'lateOver30', count(*) filter (where a.late > 30))
      from (select extract(epoch from (coalesce(r.arrived_at, r.seated_at) - r.starts_at)) / 60 as late
            from res r where r.source not in ('walk_in','waitlist') and coalesce(r.arrived_at, r.seated_at) is not null) a),
    'tables', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'label', t.label, 'zone', z.name, 'seats', t.max_covers, 'active', t.active,
        'turns', coalesce(st.turns, 0), 'covers', coalesce(st.covers, 0), 'seatedMinutes', coalesce(round(st.seated_minutes), 0))
        order by z.sort_order, z.name, t.label)
      from public.tables_physical_tables t join public.tables_zones z on z.id = t.zone_id
      left join seated_tables st on st.physical_table_id = t.id
      where t.venue_id = p_venue_id and (t.active or st.turns is not null)), '[]'),
    'combinedVisits', (select count(*) from (select a.reservation_id from public.tables_allocations a join res r on r.id = a.reservation_id
      where a.venue_id = p_venue_id and a.state = 'seated' and r.visited group by a.reservation_id having count(*) > 1) cv),
    'guests', (select jsonb_build_object(
        'visits', count(*) filter (where g.guest_id is not null),
        'distinct', count(distinct g.guest_id),
        'returning', count(distinct g.guest_id) filter (where exists (select 1 from public.tables_reservations p
          where p.organization_id = v.organization_id and p.guest_id = g.guest_id and p.venue_id = p_venue_id
            and p.service_date < p_from and p.status in ('seated','completed'))),
        'unknown', count(*) filter (where g.guest_id is null))
      from (select r.guest_id from res r where r.visited) g),
    'waitlist', (select jsonb_build_object(
        'joined', count(*), 'seated', count(*) filter (where e.status = 'seated'),
        'left', count(*) filter (where e.status in ('departed','no_response','cancelled','expired','declined')),
        'waitSample', count(*) filter (where e.status = 'seated' and e.closed_at is not null and e.desired_time is null),
        'avgWaitMinutes', round(avg(extract(epoch from (e.closed_at - e.joined_at)) / 60) filter (where e.status = 'seated' and e.closed_at is not null and e.desired_time is null)),
        'avgQuotedMinutes', round(avg((e.quoted_min + e.quoted_max) / 2.0) filter (where e.status = 'seated' and e.closed_at is not null and e.desired_time is null
          and e.quoted_min is not null and e.quoted_max is not null)))
      from public.tables_waitlist_entries e where e.venue_id = p_venue_id and e.service_date between p_from and p_to),
    'approvals', (select jsonb_build_object(
        'manual', count(*), 'answered', count(q.answered_at), 'expired', count(*) filter (where q.status = 'expired'),
        'avgResponseMinutes', round(avg(extract(epoch from (q.answered_at - q.created_at)) / 60)))
      from (select r.status, r.created_at,
              (select e.created_at from public.tables_reservation_events e where e.reservation_id = r.id and e.event_type in ('approved','rejected') order by e.seq limit 1) as answered_at
            from public.tables_reservations r
            where r.venue_id = p_venue_id and r.service_date between p_from and p_to and r.approval = 'manual') q),
    'services', coalesce((select jsonb_agg(jsonb_build_object('key', s->>'key', 'name', s->>'name', 'durationMinutes', (s->>'durationMinutes')::int))
      from jsonb_array_elements(cur_snap->'services') s), '[]')
  ) into result;
  return result;
end;
$$;
revoke all on function public.tables_report(uuid, date, date) from public, anon, authenticated, service_role;
grant execute on function public.tables_report(uuid, date, date) to authenticated;
