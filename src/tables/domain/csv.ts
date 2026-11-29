/**
 * CSV for the owner reports: UTF-8 with a BOM so Excel opens Hebrew correctly, CRLF lines, quoted
 * cells. Text that a spreadsheet would read as a formula (=, +, -, @ first) is prefixed with an
 * apostrophe. Aggregates only: no guest names or phones ever go into a report file.
 */
import { WEEKDAYS_HE, pct, rate } from './reports';
import { weekdayOf } from './time';
import type { ReportResult } from './reportTypes';

export type Cell = string | number | null | undefined;

const cell = (v: Cell): string => {
  if (v == null) return '';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
  const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\r\n']/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function toCsv(rows: Cell[][]): string {
  return '﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

/** One row per date and service: the daily, weekly and monthly figures. */
export function shiftsCsv(r: ReportResult): string {
  const head = ['תאריך', 'יום', 'משמרת', 'סגור', 'הזמנות', 'סועדים שהוזמנו', 'סועדים שהושבו', 'ביטולים', 'לא הגיעו', 'מזדמנים', 'תפוסה %', 'זמן ישיבה ממוצע (דקות)'];
  const rows = r.byShift.map((s) => [
    s.date, WEEKDAYS_HE[weekdayOf(s.date)], s.serviceName, s.closed ? 'כן' : '', s.reservations, s.coversBooked, s.coversServed,
    s.cancelled, s.noShows, s.walkIns, pct(rate(s.seatMinutesUsed, s.seatMinutesAvailable)),
    s.seatedSample ? Math.round(s.seatedMinutesTotal / s.seatedSample) : null,
  ]);
  return toCsv([head, ...rows]);
}

/** One row per table: visits seated there, covers and seated hours. */
export function tablesCsv(r: ReportResult): string {
  const head = ['שולחן', 'אזור', 'מקומות', 'פעיל', 'ביקורים', 'סועדים', 'שעות ישיבה'];
  const rows = r.tables.map((t) => [t.label, t.zone, t.seats, t.active ? 'כן' : 'לא', t.turns, t.covers, Math.round((t.seatedMinutes / 60) * 10) / 10]);
  return toCsv([head, ...rows]);
}

/** "formangle-week-2026-11-16.csv" (ASCII, safe on every device). */
export const csvName = (kind: string, from: string, part: 'shifts' | 'tables') => `formangle-${kind}-${from}${part === 'tables' ? '-tables' : ''}.csv`;
