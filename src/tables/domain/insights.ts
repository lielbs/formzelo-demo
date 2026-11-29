/**
 * Short Hebrew insights for the owner reports (docs/tables/REPORTS_PLAN.he.md §3). Fixed rules,
 * no AI and no outside service: the same data always gives the same words. Every rule needs a
 * minimum sample, states the numbers behind it and suggests ("כדאי לשקול"), never promises.
 * Guest reminders are not offered while they are hidden (REMINDERS_LIVE).
 */
import {
  byHour, byService, byWeekday, change, pct, periodWords, rate, tableUse, WEEKDAYS_HE,
  type Period, type ReportSummary,
} from './reports';
import type { ReportResult } from './reportTypes';

export type InsightTone = 'good' | 'warn' | 'info';
export interface Insight { id: string; tone: InsightTone; text: string; priority: number }

export interface InsightInput {
  period: Period;
  report: ReportResult;
  summary: ReportSummary;
  previous?: { report: ReportResult; summary: ReportSummary } | null;
}

const MAX_INSIGHTS = 3;
const hh = (h: number) => `${String(h).padStart(2, '0')}:00`;
const n = (v: number) => v.toLocaleString('he-IL');

/** One sentence that always opens the report. */
export function headline({ period, summary, previous }: InsightInput): string {
  const w = periodWords(period);
  if (summary.reservations === 0) return `${w.scope} עוד אין הזמנות.`;
  const base = `${w.scope} הושבו ${n(summary.coversServed)} סועדים מתוך ${n(summary.coversBooked)} שהוזמנו (${n(summary.reservations)} הזמנות)`;
  const before = previous?.summary.coversServed ?? 0;
  const diff = before >= 5 ? change(summary.coversServed, before) : null;
  if (diff == null || period.partial) return `${base}.`;
  if (diff === 0) return `${base}, כמו ${w.inPrevious}.`;
  return `${base}, ${Math.abs(diff)}% ${diff > 0 ? 'יותר' : 'פחות'} ${w.previous}.`;
}

type Rule = (i: InsightInput) => Insight | null;

/** 2. A weak open day: occupancy under 60% of the average of the open days. */
const weakDay: Rule = ({ period, report }) => {
  if (period.kind === 'day') return null;
  const days = byWeekday(report).filter((d) => d.openDays > 0);
  if (days.length < 3) return null;
  const used = days.reduce((s, d) => s + d.used, 0);
  const avail = days.reduce((s, d) => s + d.available, 0);
  const avg = avail ? used / avail : 0;
  if (avg < 0.1) return null;
  const minOccurrences = period.kind === 'week' ? 1 : 2;
  const weakest = days.filter((d) => d.openDays >= minOccurrences && d.occupancy.value != null)
    .sort((a, b) => a.occupancy.value! - b.occupancy.value!)[0];
  if (!weakest || weakest.occupancy.value! >= avg * 0.6) return null;
  const name = WEEKDAYS_HE[weakest.dow];
  const when = period.kind === 'week' ? `ביום ${name}` : `בימי ${name}`;
  return {
    id: 'weak-day', tone: 'warn', priority: 75,
    text: `${when} התפוסה הייתה ${pct(weakest.occupancy)}%, לעומת ${Math.round(avg * 100)}% בממוצע. כדאי לשקול מבצע לימי ${name} או משמרת מצומצמת.`,
  };
};

/** 3. A crowded peak: 40% or more of the covers in one hour, and a quiet hour (10% or less) beside it. */
const peakHour: Rule = ({ report }) => {
  const hours = byHour(report);
  const total = hours.reduce((s, h) => s + h.covers, 0);
  if (total < 20 || hours.length < 2) return null;
  const peak = hours.reduce((a, b) => (b.covers > a.covers ? b : a));
  if (peak.covers / total < 0.4) return null;
  const first = hours[0]!.hour;
  const last = hours[hours.length - 1]!.hour;
  const all = Array.from({ length: last - first + 1 }, (_, i) => first + i).map((h) => ({ hour: h, covers: hours.find((x) => x.hour === h)?.covers ?? 0 }));
  const quiet = all.filter((h) => h.hour !== peak.hour && h.covers / total <= 0.1).sort((a, b) => a.covers - b.covers)[0];
  if (!quiet) return null;
  const earlier = quiet.hour < peak.hour;
  return {
    id: 'peak-hour', tone: 'info', priority: 60,
    text: `${Math.round((peak.covers / total) * 100)}% מהסועדים הוזמנו ל־${hh(peak.hour)}–${hh(peak.hour + 1)}, ול־${hh(quiet.hour)} רק ${Math.round((quiet.covers / total) * 100)}%. `
      + `כדאי לשקול לעודד הגעה ${earlier ? 'מוקדמת' : 'מאוחרת'} יותר, למשל הטבה למי שמזמין ל־${hh(quiet.hour)}.`,
  };
};

/** 4. No-shows: 8% or more (and at least 3), or 3 points or more above the previous period. */
const noShows: Rule = ({ summary, report, previous, period }) => {
  const r = summary.noShowRate;
  if (r.value == null || summary.noShows < 3) return null;
  const now = pct(r)!;
  const before = previous && previous.summary.noShowRate.denominator >= 10 ? pct(previous.summary.noShowRate) : null;
  const rising = before != null && now - before >= 3;
  if (r.value < 0.08 && !rising) return null;
  const big = report.partySizes.filter((p) => p.bucket === '5-6' || p.bucket === '7+');
  const bigNoShows = big.reduce((s, p) => s + p.noShows, 0);
  const bigRate = rate(bigNoShows, big.reduce((s, p) => s + p.noShows + p.completed, 0));
  const mostlyBig = bigNoShows >= 2 && bigRate.value != null && bigRate.value >= r.value * 1.5;
  const trend = rising ? `, לעומת ${before}% ${periodWords(period).inPrevious}` : '';
  return {
    id: 'no-shows', tone: 'warn', priority: 90,
    text: `${summary.noShows} הזמנות לא הגיעו (${now}%${trend})${mostlyBig ? ', בעיקר קבוצות של 5 ומעלה' : ''}. `
      + (mostlyBig ? 'כדאי לשקול להתקשר לאשר הזמנות גדולות ביום ההגעה.' : 'כדאי לשקול להתקשר לאשר הזמנות ביום ההגעה, ולבקש טלפון בכל הזמנה.'),
  };
};

/** 5. Late cancellations: 30% or more of at least 5 cancellations came under two hours before. */
const lateCancellations: Rule = ({ report }) => {
  const c = report.cancellations;
  if (c.total < 5 || c.under2h / c.total < 0.3) return null;
  return {
    id: 'late-cancellations', tone: 'warn', priority: 65,
    text: `${c.under2h} מתוך ${c.total} הביטולים הגיעו פחות משעתיים לפני ההגעה. כדאי לשקול להקדים את מועד הביטול האחרון במדיניות.`,
  };
};

const roundTo = (v: number, step: number) => Math.round(v / step) * step;

/** 6–7. Visit length against the booked duration (at least 15 finished visits in a service). */
const visitLength: Rule = ({ report }) => {
  const services = byService(report).filter((s) => s.durationMinutes && s.avgSeated.sample >= 15 && s.avgSeated.minutes != null);
  for (const s of services) {
    const avg = s.avgSeated.minutes!;
    const booked = s.durationMinutes!;
    const where = services.length > 1 ? `במשמרת ${s.name} ` : '';
    if (avg <= booked * 0.8) {
      const suggest = Math.min(booked - 15, Math.max(30, roundTo(avg * 1.15, 15)));
      if (suggest >= booked) continue;
      return {
        id: 'visit-short', tone: 'info', priority: 70,
        text: `${where}אורחים יושבים בממוצע ${avg} דקות, אבל ההזמנה תופסת שולחן ל־${booked}. כדאי לשקול לקצר ל־${suggest} דקות ולפנות מקום לסבב נוסף.`,
      };
    }
    if (avg >= booked * 1.15) {
      return {
        id: 'visit-long', tone: 'warn', priority: 55,
        text: `${where}ביקורים נמשכים בממוצע ${avg} דקות, יותר מ־${booked} שמוגדרות להזמנה. זה עלול לעכב את ההושבה של ההזמנה הבאה. כדאי לשקול להאריך את משך ההזמנה.`,
      };
    }
  }
  return null;
};

/** 8. Waitlist: 40% or more of at least 8 closed entries left before they were seated. */
const waitlist: Rule = ({ report }) => {
  const w = report.waitlist;
  const closed = w.seated + w.left;
  if (closed < 8 || w.left / closed < 0.4) return null;
  const slow = w.avgWaitMinutes != null && w.avgQuotedMinutes != null && w.waitSample >= 3 && w.avgWaitMinutes > w.avgQuotedMinutes * 1.25;
  return {
    id: 'waitlist', tone: 'warn', priority: 80,
    text: `${w.left} מתוך ${closed} ממתינים עזבו לפני שהושבו.`
      + (slow ? ` ההמתנה בפועל הייתה ${w.avgWaitMinutes} דקות בממוצע, יותר מ־${Math.round(w.avgQuotedMinutes!)} שנאמרו להם. כדאי לשקול לתת הערכת זמן ארוכה יותר.` : ' כדאי לשקול לתת הערכת זמן מדויקת יותר, או להציע הזמנה לשעה אחרת.'),
  };
};

/** 9. Returning guests: a change of 5 points or more (10 guests or more in both periods). */
const returning: Rule = ({ summary, previous, period }) => {
  if (!previous || summary.guests.distinct < 10 || previous.summary.guests.distinct < 10) return null;
  const now = pct(summary.returningRate)!;
  const before = pct(previous.summary.returningRate)!;
  if (Math.abs(now - before) < 5) return null;
  return {
    id: 'returning', tone: now > before ? 'good' : 'info', priority: 30,
    text: `${now}% מהאורחים ${periodWords(period).scope.replace(/ עד עכשיו$/, '')} היו לקוחות חוזרים, לעומת ${before}% ${periodWords(period).inPrevious}.`,
  };
};

/** 10. A table that hardly works: under a quarter of the average turns per table. */
const idleTable: Rule = ({ period, report }) => {
  if (period.kind === 'day') return null;
  const tables = tableUse(report).filter((t) => t.active);
  if (tables.length < 3) return null;
  const avg = tables.reduce((s, t) => s + t.turns, 0) / tables.length;
  if (avg < 3) return null;
  const idle = tables.filter((t) => t.turns < avg / 4).sort((a, b) => a.turns - b.turns || b.seats - a.seats)[0];
  if (!idle) return null;
  return {
    id: 'idle-table', tone: 'info', priority: 50,
    text: `שולחן ${idle.label} (${idle.seats} מקומות) הושב רק ${idle.turns} ${idle.turns === 1 ? 'פעם' : 'פעמים'}, לעומת ${Math.round(avg)} בממוצע לשולחן. `
      + (idle.seats >= 6 ? 'ייתכן שכדאי לפצל אותו לשולחנות קטנים יותר.' : 'כדאי לבדוק אם המיקום שלו פחות נוח לאורחים.'),
  };
};

/** 11. Last-minute bookings: 60% or more of at least 15 bookings made the same day. */
const lastMinute: Rule = ({ report }) => {
  const l = report.leadTime;
  const total = l.sameDay + l.days1to2 + l.days3to7 + l.over7;
  if (total < 15 || l.sameDay / total < 0.6) return null;
  return {
    id: 'last-minute', tone: 'info', priority: 40,
    text: `רוב ההזמנות (${Math.round((l.sameDay / total) * 100)}%) נעשות באותו יום. כדאי לשקול לפרסם את קישור ההזמנה גם בבוקר, ברשתות או בוואטסאפ.`,
  };
};

/** Occupancy moved 5 points or more against the previous period. */
const occupancyChange: Rule = ({ summary, previous, period }) => {
  if (!previous || period.partial) return null;
  const now = pct(summary.occupancy);
  const before = pct(previous.summary.occupancy);
  if (now == null || before == null || summary.reservations < 10 || Math.abs(now - before) < 5) return null;
  return {
    id: 'occupancy', tone: now > before ? 'good' : 'info', priority: 35,
    text: `התפוסה ${periodWords(period).scope} הייתה ${now}%, לעומת ${before}% ${periodWords(period).inPrevious}.`,
  };
};

const RULES: Rule[] = [noShows, waitlist, weakDay, visitLength, lateCancellations, peakHour, idleTable, lastMinute, occupancyChange, returning];

/** Up to three insights, most important first. */
export function insights(input: InsightInput): Insight[] {
  if (input.summary.reservations === 0) return [];
  return RULES.map((r) => r(input)).filter((x): x is Insight => x != null)
    .sort((a, b) => b.priority - a.priority).slice(0, MAX_INSIGHTS);
}
