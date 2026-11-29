import { describe, expect, it } from 'vitest';
import { emptyReport, shiftRow } from './reportFixture';
import {
  byDate, byHour, byService, byWeekday, byZone, change, comparisonPeriod, defaultPeriod, peakSlot, periodFor, periodLabel,
  periodWords, stepPeriod, summarizeReport,
} from './reports';

// 2026-11-29 is a Sunday.
const today = '2026-11-29';

describe('report periods', () => {
  it('weeks run Sunday to Saturday', () => {
    expect(periodFor('week', '2026-11-25', today)).toEqual({ kind: 'week', from: '2026-11-22', to: '2026-11-28', partial: false });
    expect(periodFor('week', '2026-11-22', today).from).toBe('2026-11-22');
    expect(periodFor('week', '2026-11-28', today).from).toBe('2026-11-22');
  });
  it('the running week and month end today and are partial', () => {
    expect(periodFor('week', today, today)).toEqual({ kind: 'week', from: '2026-11-29', to: '2026-11-29', partial: true });
    expect(periodFor('month', '2026-11-10', today)).toEqual({ kind: 'month', from: '2026-11-01', to: '2026-11-29', partial: true });
    expect(periodFor('day', today, today).partial).toBe(true);
  });
  it('months are calendar months, leap years included', () => {
    expect(periodFor('month', '2026-02-10', today)).toMatchObject({ from: '2026-02-01', to: '2026-02-28', partial: false });
    expect(periodFor('month', '2028-02-10', '2028-12-01')).toMatchObject({ from: '2028-02-01', to: '2028-02-29' });
  });
  it('opens on today, the last finished week and the last finished month', () => {
    expect(defaultPeriod('day', today)).toMatchObject({ from: today, to: today, partial: true });
    expect(defaultPeriod('week', today)).toMatchObject({ from: '2026-11-22', to: '2026-11-28', partial: false });
    expect(defaultPeriod('month', today)).toMatchObject({ from: '2026-10-01', to: '2026-10-31', partial: false });
    expect(defaultPeriod('range', today, 30)).toMatchObject({ from: '2026-10-31', to: today });
    expect(defaultPeriod('month', '2027-01-03')).toMatchObject({ from: '2026-12-01', to: '2026-12-31' });
  });
  it('steps back and forward, never into the future', () => {
    const week = defaultPeriod('week', today);
    expect(stepPeriod(week, -1, today)).toMatchObject({ from: '2026-11-15', to: '2026-11-21' });
    expect(stepPeriod(week, 1, today)).toMatchObject({ from: '2026-11-29', to: '2026-11-29', partial: true });
    expect(stepPeriod(periodFor('week', today, today), 1, today)).toBeNull();
    expect(stepPeriod(defaultPeriod('day', today), 1, today)).toBeNull();
    expect(stepPeriod(defaultPeriod('month', today), -1, today)).toMatchObject({ from: '2026-09-01', to: '2026-09-30' });
    expect(stepPeriod(periodFor('month', '2026-01-15', today), -1, today)).toMatchObject({ from: '2025-12-01', to: '2025-12-31' });
    expect(stepPeriod(defaultPeriod('range', today, 7), -1, today, 7)).toMatchObject({ from: '2026-11-16', to: '2026-11-22' });
  });
  it('compares a day with the same weekday a week earlier', () => {
    expect(comparisonPeriod(periodFor('day', '2026-11-24', today))).toEqual({ from: '2026-11-17', to: '2026-11-17' });
  });
  it('compares a week with the week before, and a running month with the same days of the last one', () => {
    expect(comparisonPeriod(defaultPeriod('week', today))).toEqual({ from: '2026-11-15', to: '2026-11-21' });
    expect(comparisonPeriod(periodFor('month', today, today))).toEqual({ from: '2026-10-01', to: '2026-10-29' });
    expect(comparisonPeriod(defaultPeriod('month', today))).toEqual({ from: '2026-09-01', to: '2026-09-30' });
    // 31 days of March against February: February is shorter, never into March.
    expect(comparisonPeriod(periodFor('month', '2027-03-31', '2027-03-31'))).toEqual({ from: '2027-02-01', to: '2027-02-28' });
    expect(comparisonPeriod(defaultPeriod('range', today, 30))).toEqual({ from: '2026-10-01', to: '2026-10-30' });
  });
  it('labels periods in Hebrew', () => {
    expect(periodLabel(periodFor('month', '2026-10-01', today))).toBe('אוקטובר 2026');
    expect(periodLabel(defaultPeriod('week', today))).toBe('22.11–28.11.2026');
    expect(periodLabel({ kind: 'week', from: '2026-12-27', to: '2027-01-02', partial: false })).toBe('27.12.2026–2.1.2027');
    expect(periodLabel(periodFor('day', '2026-11-24', today))).toContain('שלישי');
    expect(periodWords(periodFor('day', '2026-11-24', today)).previous).toBe('מיום שלישי שבוע קודם');
    expect(periodWords(periodFor('week', today, today)).scope).toBe('השבוע עד עכשיו');
  });
});

describe('report figures', () => {
  const report = emptyReport('2026-11-22', '2026-11-28', {
    byShift: [
      shiftRow('2026-11-22'),
      shiftRow('2026-11-22', { serviceKey: 'lunch', serviceName: 'צהריים', reservations: 4, coversBooked: 8, coversServed: 6, noShows: 1, completed: 3, seatMinutesUsed: 300, seatMinutesAvailable: 2000, seatedMinutesTotal: 180, seatedSample: 3 }),
      shiftRow('2026-11-23', { closed: true, reservations: 0, coversBooked: 0, coversServed: 0, cancelled: 0, completed: 0, walkIns: 0, seatMinutesUsed: 0, seatMinutesAvailable: 0, openMinutes: 0, seatedMinutesTotal: 0, seatedSample: 0 }),
    ],
    services: [{ key: 'lunch', name: 'צהריים', durationMinutes: 75 }, { key: 'dinner', name: 'ערב', durationMinutes: 120 }],
    guests: { visits: 20, distinct: 16, returning: 4, unknown: 2 },
    halfHours: [{ slot: '19:00', bookings: 2, covers: 6 }, { slot: '19:30', bookings: 3, covers: 9 }, { slot: '20:00', bookings: 4, covers: 12 }],
    tables: [
      { id: 'a', label: '1', zone: 'אולם', seats: 2, active: true, turns: 4, covers: 8, seatedMinutes: 360 },
      { id: 'b', label: '2', zone: 'אולם', seats: 4, active: true, turns: 2, covers: 7, seatedMinutes: 200 },
      { id: 'c', label: '9', zone: 'מרפסת', seats: 6, active: true, turns: 0, covers: 0, seatedMinutes: 0 },
    ],
  });

  it('adds up every shift and guards empty denominators', () => {
    const s = summarizeReport(report);
    expect(s.reservations).toBe(14);
    expect(s.coversServed).toBe(32);
    expect(s.noShowRate).toEqual({ value: 1 / 13, numerator: 1, denominator: 13 });
    expect(s.occupancy.value).toBeCloseTo(2700 / 6000);
    expect(s.avgSeated).toEqual({ minutes: Math.round((855 + 180) / 12), sample: 12 });
    expect(s.returningRate.value).toBe(0.25);
    expect(summarizeReport(emptyReport('2026-11-22', '2026-11-22')).occupancy.value).toBeNull();
  });
  it('groups by service in the venue order and by date', () => {
    expect(byService(report).map((s) => s.name)).toEqual(['צהריים', 'ערב']);
    expect(byService(report)[0]).toMatchObject({ durationMinutes: 75, reservations: 4 });
    const days = byDate(report);
    expect(days.map((d) => [d.date, d.closed])).toEqual([['2026-11-22', false], ['2026-11-23', true]]);
  });
  it('averages occupancy per weekday over open days only', () => {
    const w = byWeekday(report);
    expect(w[0]).toMatchObject({ openDays: 1, used: 2700, available: 6000 });
    expect(w[1]!.openDays).toBe(0);
  });
  it('finds the busiest hour and half hour', () => {
    expect(byHour(report)).toEqual([{ hour: 19, covers: 15, bookings: 5 }, { hour: 20, covers: 12, bookings: 4 }]);
    expect(peakSlot(report)?.slot).toBe('20:00');
    expect(peakSlot(emptyReport('2026-11-22', '2026-11-22'))).toBeNull();
  });
  it('sums tables into zones', () => {
    const zones = byZone(report);
    expect(zones.find((z) => z.zone === 'אולם')).toMatchObject({ tables: 2, seats: 6, turns: 6, covers: 15 });
    expect(zones.find((z) => z.zone === 'מרפסת')!.occupancy.value).toBe(0);
  });
  it('changes are percent for counts and points for rates', () => {
    expect(change(110, 100)).toBe(10);
    expect(change(5, 0)).toBeNull();
    expect(change(null, 3)).toBeNull();
    expect(change(12, 9, 'points')).toBe(3);
  });
});
