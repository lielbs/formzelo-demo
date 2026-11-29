/**
 * Owner reports (docs/tables/REPORTS_PLAN.he.md): periods, comparison periods and the figures
 * every report shows. Pure functions over tables_report; dates are venue service dates.
 */
import { addDays, formatDate, weekdayOf } from './time';
import type { PartyBucket, ReportResult, ReportShiftRow, ReportTable } from './reportTypes';

export type ReportKind = 'day' | 'week' | 'month' | 'range';
export const RANGE_DAYS = [7, 30, 90] as const;
export type RangeDays = (typeof RANGE_DAYS)[number];

export interface Period {
  kind: ReportKind;
  from: string;
  to: string;
  /** The period is still running: it ends today ("עד עכשיו"). */
  partial: boolean;
}

export const WEEKDAYS_HE = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'] as const;
const MONTHS_HE = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'] as const;

const monthStart = (date: string) => `${date.slice(0, 8)}01`;
const monthEnd = (date: string) => {
  const [y, m] = date.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};
const minDate = (a: string, b: string) => (a < b ? a : b);
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** The period of a kind that contains `anchor` (weeks run Sunday to Saturday), cut at today. */
export function periodFor(kind: ReportKind, anchor: string, today: string, rangeDays: RangeDays = 30): Period {
  let from: string;
  let to: string;
  if (kind === 'day') { from = anchor; to = anchor; }
  else if (kind === 'week') { from = addDays(anchor, -weekdayOf(anchor)); to = addDays(from, 6); }
  else if (kind === 'month') { from = monthStart(anchor); to = monthEnd(anchor); }
  else { to = minDate(anchor, today); from = addDays(to, -(rangeDays - 1)); }
  const partial = to >= today && from <= today;
  return { kind, from, to: minDate(to, today), partial };
}

/** Where a report opens: today, the last finished week, the last finished month, the last N days. */
export function defaultPeriod(kind: ReportKind, today: string, rangeDays: RangeDays = 30): Period {
  if (kind === 'week') return periodFor('week', addDays(today, -7), today);
  if (kind === 'month') return periodFor('month', addDays(monthStart(today), -1), today);
  return periodFor(kind, today, today, rangeDays);
}

/** The period before or after; null when it would start after today. */
export function stepPeriod(p: Period, dir: -1 | 1, today: string, rangeDays: RangeDays = 30): Period | null {
  let anchor: string;
  if (p.kind === 'day') anchor = addDays(p.from, dir);
  else if (p.kind === 'week') anchor = addDays(p.from, 7 * dir);
  else if (p.kind === 'month') anchor = dir < 0 ? addDays(p.from, -1) : addDays(monthEnd(p.from), 1);
  else anchor = addDays(p.to, rangeDays * dir);
  const next = periodFor(p.kind, anchor, today, rangeDays);
  return next.from > today ? null : next;
}

/**
 * What a report is compared with: a day with the same weekday a week earlier (Tuesday against
 * Tuesday), a week with the week before, a month with the month before (the same number of days
 * when this month is still running), a range with the same length just before.
 */
export function comparisonPeriod(p: Period): { from: string; to: string } {
  if (p.kind === 'day' || p.kind === 'week') return { from: addDays(p.from, -7), to: addDays(p.to, -7) };
  if (p.kind === 'month') {
    const from = monthStart(addDays(p.from, -1));
    if (!p.partial) return { from, to: monthEnd(from) };
    return { from, to: minDate(addDays(from, daysBetween(p.from, p.to)), monthEnd(from)) };
  }
  const len = daysBetween(p.from, p.to) + 1;
  return { from: addDays(p.from, -len), to: addDays(p.from, -1) };
}

const shortDate = (date: string) => `${Number(date.slice(8))}.${Number(date.slice(5, 7))}`;

/** "יום שלישי, 24 בנובמבר 2026" · "16–22.11.2026" · "נובמבר 2026" · "30.10–28.11.2026". */
export function periodLabel(p: Period): string {
  if (p.kind === 'day') return formatDate(p.from);
  if (p.kind === 'month') return `${MONTHS_HE[Number(p.from.slice(5, 7)) - 1]} ${p.from.slice(0, 4)}`;
  const sameYear = p.from.slice(0, 4) === p.to.slice(0, 4);
  return `${shortDate(p.from)}${sameYear ? '' : `.${p.from.slice(0, 4)}`}–${shortDate(p.to)}.${p.to.slice(0, 4)}`;
}

/** Words for sentences: "בשבוע הזה" · "8% יותר מהשבוע הקודם" · "לעומת 60% בשבוע הקודם". */
export function periodWords(p: Period) {
  const day = WEEKDAYS_HE[weekdayOf(p.from)];
  switch (p.kind) {
    case 'day': return { scope: p.partial ? 'היום עד עכשיו' : 'ביום הזה', previous: `מיום ${day} שבוע קודם`, inPrevious: `ביום ${day} שבוע קודם` };
    case 'week': return { scope: p.partial ? 'השבוע עד עכשיו' : 'בשבוע הזה', previous: 'מהשבוע הקודם', inPrevious: 'בשבוע הקודם' };
    case 'month': return { scope: p.partial ? 'החודש עד עכשיו' : 'בחודש הזה', previous: 'מהחודש הקודם', inPrevious: 'בחודש הקודם' };
    default: return { scope: 'בתקופה הזו', previous: 'מהתקופה הקודמת', inPrevious: 'בתקופה הקודמת' };
  }
}

// ---------- Figures ----------

/** A rate with its denominator; null when the denominator is zero ("not enough data"). */
export interface Rate { value: number | null; numerator: number; denominator: number }
export const rate = (n: number, d: number): Rate => ({ value: d > 0 ? n / d : null, numerator: n, denominator: d });
/** Whole percent, or null. */
export const pct = (r: Rate) => (r.value == null ? null : Math.round(r.value * 100));

export interface ShiftTotals {
  reservations: number; coversBooked: number; coversServed: number; cancelled: number; noShows: number;
  completed: number; walkIns: number; seatMinutesUsed: number; seatMinutesAvailable: number;
  seatedMinutesTotal: number; seatedSample: number;
}
const ZERO: ShiftTotals = { reservations: 0, coversBooked: 0, coversServed: 0, cancelled: 0, noShows: 0, completed: 0, walkIns: 0, seatMinutesUsed: 0, seatMinutesAvailable: 0, seatedMinutesTotal: 0, seatedSample: 0 };
const KEYS = Object.keys(ZERO) as (keyof ShiftTotals)[];

export function totals(rows: ReportShiftRow[]): ShiftTotals {
  const t = { ...ZERO };
  for (const r of rows) for (const k of KEYS) t[k] += r[k];
  return t;
}

export interface Figures extends ShiftTotals {
  noShowRate: Rate;
  cancellationRate: Rate;
  occupancy: Rate;
  walkInShare: Rate;
  avgSeated: { minutes: number | null; sample: number };
}
export function figures(t: ShiftTotals): Figures {
  return {
    ...t,
    noShowRate: rate(t.noShows, t.completed + t.noShows),
    cancellationRate: rate(t.cancelled, t.reservations),
    occupancy: rate(t.seatMinutesUsed, t.seatMinutesAvailable),
    walkInShare: rate(t.walkIns, t.reservations),
    avgSeated: { minutes: t.seatedSample ? Math.round(t.seatedMinutesTotal / t.seatedSample) : null, sample: t.seatedSample },
  };
}

export interface ReportSummary extends Figures {
  returningRate: Rate;
  guests: ReportResult['guests'];
}
export function summarizeReport(r: ReportResult): ReportSummary {
  return { ...figures(totals(r.byShift)), returningRate: rate(r.guests.returning, r.guests.distinct), guests: r.guests };
}

/** One row per service over the whole period, in the order the venue defines its services. */
export function byService(r: ReportResult): (Figures & { key: string; name: string; durationMinutes: number | null })[] {
  const order = new Map(r.services.map((s, i) => [s.key, i]));
  const groups = new Map<string, ReportShiftRow[]>();
  for (const row of r.byShift) groups.set(row.serviceKey, [...(groups.get(row.serviceKey) ?? []), row]);
  return [...groups.entries()]
    .map(([key, rows]) => ({
      key,
      name: rows[rows.length - 1]!.serviceName,
      durationMinutes: r.services.find((s) => s.key === key)?.durationMinutes ?? null,
      ...figures(totals(rows)),
    }))
    .filter((s) => s.reservations > 0 || s.seatMinutesAvailable > 0)
    .sort((a, b) => (order.get(a.key) ?? 99) - (order.get(b.key) ?? 99) || a.name.localeCompare(b.name, 'he'));
}

/** One row per date (all services together). */
export function byDate(r: ReportResult): (Figures & { date: string; weekday: number; closed: boolean })[] {
  const groups = new Map<string, ReportShiftRow[]>();
  for (const row of r.byShift) groups.set(row.date, [...(groups.get(row.date) ?? []), row]);
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, rows]) => ({
    date, weekday: weekdayOf(date), closed: rows.every((x) => x.closed || x.seatMinutesAvailable === 0) && rows.some((x) => x.closed),
    ...figures(totals(rows)),
  }));
}

/** Occupancy by weekday over the open days of the period (days with seats available). */
export function byWeekday(r: ReportResult) {
  const out = WEEKDAYS_HE.map((name, dow) => ({ dow, name, openDays: 0, used: 0, available: 0, covers: 0 }));
  for (const d of byDate(r)) {
    if (d.seatMinutesAvailable <= 0) continue;
    const w = out[d.weekday]!;
    w.openDays += 1; w.used += d.seatMinutesUsed; w.available += d.seatMinutesAvailable; w.covers += d.coversServed;
  }
  return out.map((w) => ({ ...w, occupancy: rate(w.used, w.available) }));
}

/** Covers by booked hour ("20" = 20:00–20:59), from the half-hour slots. */
export function byHour(r: ReportResult): { hour: number; covers: number; bookings: number }[] {
  const m = new Map<number, { covers: number; bookings: number }>();
  for (const s of r.halfHours) {
    const h = Number(s.slot.slice(0, 2));
    const cur = m.get(h) ?? { covers: 0, bookings: 0 };
    m.set(h, { covers: cur.covers + s.covers, bookings: cur.bookings + s.bookings });
  }
  return [...m.entries()].sort(([a], [b]) => a - b).map(([hour, v]) => ({ hour, ...v }));
}

/** The busiest half hour (most covers). */
export function peakSlot(r: ReportResult) {
  return r.halfHours.reduce<ReportResult['halfHours'][number] | null>((best, s) => (!best || s.covers > best.covers ? s : best), null);
}

export const PARTY_LABEL_HE: Record<PartyBucket, string> = { '1-2': '1–2', '3-4': '3–4', '5-6': '5–6', '7+': '7 ומעלה' };

/** Zones from the tables: turns, covers and seated hours; occupancy = seated minutes ÷ (tables × open minutes). */
export function byZone(r: ReportResult) {
  const open = r.byShift.reduce((s, x) => s + x.openMinutes, 0);
  const zones = new Map<string, { zone: string; tables: number; seats: number; turns: number; covers: number; seatedMinutes: number }>();
  for (const t of r.tables) {
    const z = zones.get(t.zone) ?? { zone: t.zone, tables: 0, seats: 0, turns: 0, covers: 0, seatedMinutes: 0 };
    if (t.active) { z.tables += 1; z.seats += t.seats; }
    z.turns += t.turns; z.covers += t.covers; z.seatedMinutes += t.seatedMinutes;
    zones.set(t.zone, z);
  }
  return [...zones.values()].map((z) => ({ ...z, occupancy: rate(z.seatedMinutes, z.tables * open) }));
}

/** Table time in use: seated minutes ÷ open minutes of the period. */
export function tableUse(r: ReportResult): (ReportTable & { use: Rate })[] {
  const open = r.byShift.reduce((s, x) => s + x.openMinutes, 0);
  return r.tables.map((t) => ({ ...t, use: rate(t.seatedMinutes, open) }));
}

/** Change against the comparison: percent for counts, points for rates. Null when not comparable. */
export function change(now: number | null, before: number | null, kind: 'percent' | 'points' = 'percent'): number | null {
  if (now == null || before == null) return null;
  if (kind === 'points') return Math.round(now - before);
  if (before === 0) return null;
  return Math.round(((now - before) / before) * 100);
}
