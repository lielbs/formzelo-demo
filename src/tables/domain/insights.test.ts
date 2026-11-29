import { describe, expect, it } from 'vitest';
import { headline, insights, type InsightInput } from './insights';
import { emptyReport, shiftRow } from './reportFixture';
import { defaultPeriod, periodFor, summarizeReport, type Period } from './reports';
import type { ReportResult } from './reportTypes';

const today = '2026-11-29';
const week = defaultPeriod('week', today); // 22.11 (Sunday) – 28.11
const days = ['2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28'];

function input(report: ReportResult, period: Period = week, previous?: ReportResult): InsightInput {
  return { period, report, summary: summarizeReport(report), previous: previous ? { report: previous, summary: summarizeReport(previous) } : null };
}
/** A quiet, healthy week: nothing should be flagged. */
const calm = (extra: Partial<ReportResult> = {}) => emptyReport(week.from, week.to, { byShift: days.map((d) => shiftRow(d)), ...extra });
const ids = (r: ReportResult, period?: Period, previous?: ReportResult) => insights(input(r, period, previous)).map((i) => i.id);

describe('report headline', () => {
  it('says how many were seated, and the change against the week before', () => {
    const prev = emptyReport('2026-11-15', '2026-11-21', { byShift: days.map((d) => shiftRow(d, { coversServed: 20 })) });
    expect(headline(input(calm(), week, prev))).toBe('בשבוע הזה הושבו 182 סועדים מתוך 210 שהוזמנו (70 הזמנות), 30% יותר מהשבוע הקודם.');
    expect(headline(input(calm(), week, calm()))).toContain('כמו בשבוע הקודם');
  });
  it('has its own words for an empty or running period', () => {
    expect(headline(input(emptyReport(today, today), periodFor('day', today, today)))).toBe('היום עד עכשיו עוד אין הזמנות.');
    expect(headline(input(calm(), periodFor('week', today, today), calm()))).not.toContain('יותר');
  });
});

describe('report insights', () => {
  it('stay silent on a healthy week and on an empty one', () => {
    expect(ids(calm())).toEqual([]);
    expect(insights(input(emptyReport(week.from, week.to)))).toEqual([]);
  });

  it('point at a weak day (Tuesday at 40% against a 60% week)', () => {
    const r = calm({ byShift: days.map((d) => shiftRow(d, d === '2026-11-24' ? { seatMinutesUsed: 1000, seatMinutesAvailable: 4000 } : {})) });
    const [first] = insights(input(r));
    expect(first?.id).toBe('weak-day');
    expect(first?.text).toBe('ביום שלישי התפוסה הייתה 25%, לעומת 55% בממוצע. כדאי לשקול מבצע לימי שלישי או משמרת מצומצמת.');
  });
  it('need a weekday twice in a month before calling it weak', () => {
    const month = periodFor('month', '2026-10-01', today);
    const once = emptyReport(month.from, month.to, { byShift: [
      ...['2026-10-04', '2026-10-05', '2026-10-11', '2026-10-12'].map((d) => shiftRow(d)),
      shiftRow('2026-10-06', { seatMinutesUsed: 100 }),
    ] });
    expect(ids(once, month)).not.toContain('weak-day');
    const twice = emptyReport(month.from, month.to, { byShift: [...once.byShift, shiftRow('2026-10-13', { seatMinutesUsed: 100 })] });
    expect(insights(input(twice, month))[0]?.text).toMatch(/^בימי שלישי/);
  });

  it('flag a crowded peak hour next to a quiet one', () => {
    const r = calm({ halfHours: [{ slot: '18:00', bookings: 1, covers: 2 }, { slot: '19:00', bookings: 3, covers: 8 }, { slot: '20:00', bookings: 6, covers: 14 }, { slot: '20:30', bookings: 3, covers: 6 }] });
    const peak = insights(input(r)).find((i) => i.id === 'peak-hour');
    expect(peak?.text).toBe('67% מהסועדים הוזמנו ל־20:00–21:00, ול־18:00 רק 7%. כדאי לשקול לעודד הגעה מוקדמת יותר, למשל הטבה למי שמזמין ל־18:00.');
    expect(ids(calm({ halfHours: [{ slot: '19:00', bookings: 1, covers: 4 }, { slot: '20:00', bookings: 2, covers: 6 }] }))).not.toContain('peak-hour');
  });

  it('flag no-shows at 8% and more, and name large parties when they lead', () => {
    const r = calm({
      byShift: days.map((d, i) => shiftRow(d, i < 4 ? { noShows: 2, completed: 8 } : {})),
      partySizes: [
        { bucket: '1-2', reservations: 40, noShows: 1, completed: 39, seatedMinutesTotal: 0, seatedSample: 0 },
        { bucket: '5-6', reservations: 10, noShows: 3, completed: 7, seatedMinutesTotal: 0, seatedSample: 0 },
      ],
    });
    const top = insights(input(r))[0]!;
    expect(top.id).toBe('no-shows');
    expect(top.text).toBe('8 הזמנות לא הגיעו (12%), בעיקר קבוצות של 5 ומעלה. כדאי לשקול להתקשר לאשר הזמנות גדולות ביום ההגעה.');
  });
  it('flag no-shows rising three points even under 8%, and stay quiet below three of them', () => {
    const prev = emptyReport('2026-11-15', '2026-11-21', { byShift: days.map((d) => shiftRow(d, { noShows: 0, completed: 10 })) });
    const r = calm({ byShift: days.map((d, i) => shiftRow(d, i < 3 ? { noShows: 1, completed: 8 } : { completed: 10 })) });
    expect(insights(input(r, week, prev)).find((i) => i.id === 'no-shows')?.text).toContain('לעומת 0% בשבוע הקודם');
    const two = calm({ byShift: days.map((d, i) => shiftRow(d, i < 2 ? { noShows: 1, completed: 1 } : {})) });
    expect(ids(two)).not.toContain('no-shows');
  });
  it('never suggest guest reminders (hidden until the owner says go)', () => {
    const r = calm({ byShift: days.map((d) => shiftRow(d, { noShows: 3, completed: 7 })) });
    expect(insights(input(r)).map((i) => i.text).join(' ')).not.toMatch(/תזכור/);
  });

  it('flag late cancellations', () => {
    const r = calm({ cancellations: { total: 6, byGuest: 5, byStaff: 1, other: 0, under2h: 2, hours2to24: 2, over24h: 2 } });
    expect(insights(input(r)).find((i) => i.id === 'late-cancellations')?.text).toBe('2 מתוך 6 הביטולים הגיעו פחות משעתיים לפני ההגעה. כדאי לשקול להקדים את מועד הביטול האחרון במדיניות.');
    expect(ids(calm({ cancellations: { total: 4, byGuest: 4, byStaff: 0, other: 0, under2h: 4, hours2to24: 0, over24h: 0 } }))).not.toContain('late-cancellations');
  });

  it('suggest a shorter booking when guests leave well before it ends', () => {
    const r = calm({ byShift: days.map((d) => shiftRow(d, { seatedMinutesTotal: 9 * 78, seatedSample: 9 })), services: [{ key: 'dinner', name: 'ערב', durationMinutes: 120 }] });
    expect(insights(input(r)).find((i) => i.id === 'visit-short')?.text).toBe('אורחים יושבים בממוצע 78 דקות, אבל ההזמנה תופסת שולחן ל־120. כדאי לשקול לקצר ל־90 דקות ולפנות מקום לסבב נוסף.');
  });
  it('warn when visits run past the booking, and need 15 visits first', () => {
    const r = calm({ byShift: days.map((d) => shiftRow(d, { seatedMinutesTotal: 9 * 140, seatedSample: 9 })) });
    expect(ids(r)).toContain('visit-long');
    const few = calm({ byShift: days.map((d, i) => shiftRow(d, { seatedMinutesTotal: i < 2 ? 140 * 7 : 0, seatedSample: i < 2 ? 7 : 0 })) });
    expect(ids(few)).not.toContain('visit-long');
  });

  it('flag a waitlist that people leave, with the real wait against the quote', () => {
    const r = calm({ waitlist: { joined: 20, seated: 11, left: 9, waitSample: 11, avgWaitMinutes: 34, avgQuotedMinutes: 20 } });
    expect(insights(input(r)).find((i) => i.id === 'waitlist')?.text).toBe('9 מתוך 20 ממתינים עזבו לפני שהושבו. ההמתנה בפועל הייתה 34 דקות בממוצע, יותר מ־20 שנאמרו להם. כדאי לשקול לתת הערכת זמן ארוכה יותר.');
  });

  it('note a change in returning guests, with ten guests or more on both sides', () => {
    const prev = calm({ guests: { visits: 60, distinct: 50, returning: 12, unknown: 0 } });
    const r = calm({ guests: { visits: 60, distinct: 50, returning: 16, unknown: 0 } });
    const i = insights(input(r, week, prev)).find((x) => x.id === 'returning');
    expect(i).toMatchObject({ tone: 'good', text: '32% מהאורחים בשבוע הזה היו לקוחות חוזרים, לעומת 24% בשבוע הקודם.' });
    expect(ids(calm({ guests: { visits: 9, distinct: 9, returning: 5, unknown: 0 } }), week, prev)).not.toContain('returning');
  });

  it('point at a table that hardly works', () => {
    const t = (label: string, seats: number, turns: number) => ({ id: label, label, zone: 'אולם', seats, active: true, turns, covers: turns * seats, seatedMinutes: turns * 90 });
    const r = calm({ tables: [t('1', 2, 14), t('2', 4, 16), t('3', 4, 12), t('12', 8, 1)] });
    expect(insights(input(r)).find((i) => i.id === 'idle-table')?.text).toBe('שולחן 12 (8 מקומות) הושב רק 1 פעם, לעומת 11 בממוצע לשולחן. ייתכן שכדאי לפצל אותו לשולחנות קטנים יותר.');
    expect(ids(r, periodFor('day', '2026-11-24', today))).not.toContain('idle-table');
  });

  it('note last-minute bookings', () => {
    expect(ids(calm({ leadTime: { sameDay: 13, days1to2: 4, days3to7: 2, over7: 1 } }))).toContain('last-minute');
    expect(ids(calm({ leadTime: { sameDay: 8, days1to2: 2, days3to7: 1, over7: 0 } }))).not.toContain('last-minute');
  });

  it('show at most three, the most important first', () => {
    const r = calm({
      byShift: days.map((d) => shiftRow(d, { noShows: 2, completed: 8, seatedMinutesTotal: 8 * 70, seatedSample: 8 })),
      waitlist: { joined: 20, seated: 10, left: 10, waitSample: 0, avgWaitMinutes: null, avgQuotedMinutes: null },
      cancellations: { total: 6, byGuest: 6, byStaff: 0, other: 0, under2h: 3, hours2to24: 3, over24h: 0 },
      leadTime: { sameDay: 20, days1to2: 1, days3to7: 1, over7: 1 },
    });
    expect(ids(r)).toEqual(['no-shows', 'waitlist', 'visit-short']);
  });
});
