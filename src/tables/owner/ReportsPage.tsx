/**
 * Owner reports (docs/tables/REPORTS_PLAN.he.md): daily, weekly, monthly and a free range, each
 * with Hebrew insights, figures against the comparison period, shifts, busy hours, booking
 * behaviour, tables, guests and the waitlist. Export: print to PDF and CSV (owners and managers).
 */
import { ChevronLeft, ChevronRight, Download, FileText, Lightbulb, Printer } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { GroupedBars, HeatGrid } from '../../components/charts/Bars';
import { useNavBack } from '../../components/NavBar';
import { Button, Card, ErrorState, Spinner, cx } from '../../components/ui';
import { analytics, analyticsMore, getVenue, report } from '../data/client';
import { csvName, shiftsCsv, tablesCsv } from '../domain/csv';
import { headline, insights } from '../domain/insights';
import {
  PARTY_LABEL_HE, RANGE_DAYS, WEEKDAYS_HE, byDate, byService, byZone, change, comparisonPeriod, defaultPeriod, pct,
  peakSlot, periodFor, periodLabel, periodWords, rate, stepPeriod, summarizeReport, tableUse,
  type Period, type RangeDays, type ReportKind, type ReportSummary,
} from '../domain/reports';
import type { ReportResult } from '../domain/reportTypes';
import { dateInTz, formatDate, weekdayOf } from '../domain/time';
import { Segmented, useLoad } from '../ui';
import { BarList, Delta, NO_DATA, Section, Stat, Tile, num, pctText } from './reports/parts';

const KINDS: { value: ReportKind; label: string }[] = [
  { value: 'day', label: 'יום' }, { value: 'week', label: 'שבוע' }, { value: 'month', label: 'חודש' }, { value: 'range', label: 'טווח' },
];
const KIND_TITLE: Record<ReportKind, string> = { day: 'דוח יומי', week: 'דוח שבועי', month: 'דוח חודשי', range: 'דוח לטווח' };
const SOURCE_HE: Record<string, string> = { online: 'באתר', phone: 'טלפון', walk_in: 'מזדמנים', staff: 'צוות', waitlist: 'רשימת המתנה' };
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const DEFS = {
  reservations: 'הזמנות לתאריכי השירות בתקופה, בלי בקשות שנדחו או שפג תוקפן.',
  coversServed: 'סועדים בהזמנות שהושבו בפועל (יושבים עכשיו או שסיימו).',
  noShowRate: 'הזמנות שסומנו "לא הגיעו" ÷ (ביקורים שהסתיימו + "לא הגיעו").',
  cancellationRate: 'הזמנות שבוטלו ÷ כל ההזמנות בתקופה.',
  occupancy: 'דקות־כיסא שבהן ישבו אורחים ÷ דקות־כיסא זמינות: מקומות בשולחנות × שעות הפתיחה של כל משמרת, לפי הפריסה שהייתה בתוקף באותו יום. ימים ומשמרות סגורים לא נספרים.',
  avgSeated: 'ממוצע הזמן מההושבה ועד הסיום, רק בביקורים שהסתיימו.',
  returning: 'אורחים שהיה להם ביקור במקום לפני התקופה ÷ כל האורחים שביקרו בה. ביקורים בלי פרטי אורח לא נספרים.',
  walkIns: 'הזמנות שנרשמו כמזדמנים (בלי הזמנה מראש) ÷ כל ההזמנות.',
} as const;

/**
 * While printing: light colours (the PDF looks the same on every device and theme) and every
 * folded part open; both are put back afterwards.
 */
function usePrintLayout() {
  useEffect(() => {
    const html = document.documentElement;
    let wasDark = false;
    let opened: HTMLDetailsElement[] = [];
    const before = () => {
      wasDark = html.classList.contains('fz-dark');
      html.classList.remove('fz-dark');
      opened = [...document.querySelectorAll<HTMLDetailsElement>('.fz-report details:not([open])')];
      for (const d of opened) d.open = true;
    };
    const after = () => {
      if (wasDark) html.classList.add('fz-dark');
      for (const d of opened) d.open = false;
      opened = [];
    };
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => { window.removeEventListener('beforeprint', before); window.removeEventListener('afterprint', after); };
  }, []);
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function ExportMenu({ period, data }: { period: Period; data: ReportResult }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [open]);
  const item = 'flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-start text-sm hover:bg-cloud-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange';
  return (
    <div ref={box} className="relative print:hidden">
      <Button variant="secondary" icon={Download} aria-expanded={open} aria-haspopup="true" onClick={() => setOpen((o) => !o)}>ייצוא</Button>
      {open && (
        <div className="absolute end-0 z-30 mt-2 w-60 rounded-xl bg-white p-1.5 shadow-lg ring-1 ring-ink/[0.08]" role="group" aria-label="ייצוא הדוח">
          <button type="button" className={item} onClick={() => { setOpen(false); setTimeout(() => window.print(), 50); }}>
            <Printer className="h-4 w-4 text-ink-muted" aria-hidden /> שמירה כ־PDF או הדפסה
          </button>
          <button type="button" className={item} onClick={() => { setOpen(false); download(csvName(period.kind, period.from, 'shifts'), shiftsCsv(data)); }}>
            <FileText className="h-4 w-4 text-ink-muted" aria-hidden /> CSV לפי יום ומשמרת
          </button>
          {period.kind !== 'day' && (
            <button type="button" className={item} onClick={() => { setOpen(false); download(csvName(period.kind, period.from, 'tables'), tablesCsv(data)); }}>
              <FileText className="h-4 w-4 text-ink-muted" aria-hidden /> CSV שולחנות
            </button>
          )}
          <p className="px-3 pb-1.5 pt-1 text-xs text-ink-muted">בלי שמות או טלפונים של אורחים.</p>
        </div>
      )}
    </div>
  );
}

export function ReportsPage() {
  const { venueId = '' } = useParams();
  const [params, setParams] = useSearchParams();
  usePrintLayout();
  const venue = useLoad(() => getVenue(venueId), [venueId], 'venue');
  useNavBack(venue.data ? { label: venue.data.name } : null);
  const tz = venue.data?.timezone ?? 'Asia/Jerusalem';
  const today = dateInTz(new Date(), tz);
  const kindParam = params.get('kind');
  const kind: ReportKind = KINDS.some((k) => k.value === kindParam) ? (kindParam as ReportKind) : 'week';
  const daysParam = Number(params.get('days'));
  const days: RangeDays = (RANGE_DAYS as readonly number[]).includes(daysParam) ? (daysParam as RangeDays) : 30;
  const at = params.get('date');
  const period = at && DATE_RE.test(at) && at <= today ? periodFor(kind, at, today, days) : defaultPeriod(kind, today, days);
  const prev = comparisonPeriod(period);

  const cur = useLoad(() => report(venueId, period.from, period.to), [venueId, period.from, period.to]);
  const before = useLoad(() => report(venueId, prev.from, prev.to).catch(() => null), [venueId, prev.from, prev.to]);
  const base = useLoad(() => analytics(venueId, period.from, period.to).catch(() => null), [venueId, period.from, period.to]);
  const more = useLoad(() => analyticsMore(venueId, period.from, period.to).catch(() => null), [venueId, period.from, period.to]);

  // While a new period loads, the last one stays in state: only use results of the period shown.
  const prevData = before.data && before.data.from === prev.from && before.data.to === prev.to ? before.data : null;
  const baseData = base.data && base.data.from === period.from && base.data.to === period.to ? base.data : null;
  const sum = useMemo(() => (cur.data ? summarizeReport(cur.data) : null), [cur.data]);
  const prevSum = useMemo(() => (prevData ? summarizeReport(prevData) : null), [prevData]);
  const role = venue.data?.role;
  const canExport = role === 'owner' || role === 'manager';

  const go = (next: Partial<{ kind: ReportKind; date: string | null; days: RangeDays }>) => {
    const p = new URLSearchParams(params);
    if (next.kind) { p.set('kind', next.kind); p.delete('date'); }
    if (next.date !== undefined) { if (next.date) p.set('date', next.date); else p.delete('date'); }
    if (next.days) p.set('days', String(next.days));
    setParams(p, { replace: true });
  };
  const older = stepPeriod(period, -1, today, days);
  const newer = stepPeriod(period, 1, today, days);
  const anchorOf = (p: Period) => (p.kind === 'range' ? p.to : p.from);

  if (venue.error) return <ErrorState error={venue.error} onRetry={venue.reload} />;
  const label = periodLabel(period);
  return (
    <div className="fz-report mx-auto max-w-6xl">
      <Link to={`/app/tables/${venueId}`} className="fz-crumb text-sm text-ink-muted hover:text-ink print:hidden">← {venue.data?.name ?? ''}</Link>

      {/* Printed header: venue, report, period and when it was made (no <h1>: the nav bar follows the screen's). */}
      <div className="hidden print:block">
        <p className="text-sm text-ink-muted">{venue.data?.name} · Formangle Tables</p>
        <p className="text-2xl font-semibold">{KIND_TITLE[kind]} · {label}</p>
        <p className="text-xs text-ink-muted">הופק ב־{formatDate(today)} · מושווה ל־{periodLabel({ ...period, from: prev.from, to: prev.to, partial: false })}</p>
      </div>

      <div className="rp-bar mb-4 mt-1 pb-1 print:hidden">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">דוחות</h1>
            <p className="text-sm text-ink-muted">לפי תאריך המשמרת ושעון המקום. בלי הכנסות — המערכת לא מחוברת לקופה.</p>
          </div>
          <div className="flex items-center gap-2">
            <Segmented label="סוג הדוח" value={kind} onChange={(k) => go({ kind: k })} options={KINDS} />
            {canExport && cur.data && <ExportMenu period={period} data={cur.data} />}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" aria-label="התקופה הקודמת" disabled={!older} onClick={() => older && go({ date: anchorOf(older) })}
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-cloud-300 bg-white text-ink-muted hover:text-ink disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange">
            <ChevronRight className="h-5 w-5" aria-hidden />
          </button>
          <p className="min-w-0 px-1 text-[15px] font-semibold" aria-live="polite" data-testid="report-period">
            {label}
            {period.partial && <span className="ms-2 rounded-full bg-orange-50 px-2 py-0.5 text-xs font-medium text-orange-800">עד עכשיו</span>}
          </p>
          <button type="button" aria-label="התקופה הבאה" disabled={!newer} onClick={() => newer && go({ date: anchorOf(newer) })}
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-cloud-300 bg-white text-ink-muted hover:text-ink disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange">
            <ChevronLeft className="h-5 w-5" aria-hidden />
          </button>
          {kind === 'range' && <Segmented label="אורך הטווח" value={String(days) as `${RangeDays}`} onChange={(d) => go({ days: Number(d) as RangeDays, date: null })}
            options={RANGE_DAYS.map((d) => ({ value: String(d) as `${RangeDays}`, label: `${d} ימים` }))} />}
          {at && <button type="button" onClick={() => go({ date: null })} className="inline-flex min-h-11 items-center px-1 text-sm font-medium text-orange-800 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange">
            {kind === 'day' ? 'להיום' : kind === 'week' ? 'לשבוע האחרון' : kind === 'month' ? 'לחודש האחרון' : 'לטווח האחרון'}
          </button>}
        </div>
      </div>

      {cur.error ? <ErrorState error={cur.error} onRetry={cur.reload} /> : !cur.data || !sum || cur.data.from !== period.from || cur.data.to !== period.to ? <Spinner label="מכין את הדוח…" /> : (
        <ReportBody period={period} data={cur.data} sum={sum} prevData={prevData} prevSum={prevSum}
          sources={baseData?.sources ?? null} daysSeries={baseData?.days ?? null} more={more.loading ? null : more.data} />
      )}
    </div>
  );
}

function ReportBody({ period, data, sum, prevData, prevSum, sources, daysSeries, more }: {
  period: Period; data: ReportResult; sum: ReportSummary; prevData: ReportResult | null; prevSum: ReportSummary | null;
  sources: Record<string, number> | null;
  daysSeries: { date: string; coversBooked: number; coversServed: number }[] | null;
  more: Awaited<ReturnType<typeof analyticsMore>> | null;
}) {
  const words = periodWords(period);
  const input = { period, report: data, summary: sum, previous: prevData && prevSum ? { report: prevData, summary: prevSum } : null };
  const top = headline(input);
  const list = insights(input);
  const d = (now: number, was: number | undefined) => (prevSum && !period.partial ? change(now, was ?? null) : null);
  const p = (now: ReturnType<typeof pct>, was: ReturnType<typeof pct> | undefined) => (prevSum && !period.partial ? change(now, was ?? null, 'points') : null);
  const services = byService(data);
  const empty = sum.reservations === 0 && data.byShift.every((s) => s.seatMinutesAvailable === 0);

  return (
    <div className="grid gap-4" data-testid="report-body">
      <Card as="section" className="rp-insights overflow-hidden p-0">
        <div className="flex items-start gap-3 bg-gradient-to-l from-orange-50 to-transparent px-4 py-4 sm:px-5">
          <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-orange-800 shadow-sm" aria-hidden><Lightbulb className="h-5 w-5" /></span>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-orange-800">תובנות</h2>
            <p className="mt-0.5 text-[17px] font-semibold leading-snug [text-wrap:pretty]" data-testid="report-headline">{top}</p>
          </div>
        </div>
        {list.length > 0 ? (
          <ul className="grid gap-px bg-ink/[0.06]" data-testid="report-insights">
            {list.map((i) => (
              <li key={i.id} data-insight={i.id} className="flex gap-3 bg-white px-4 py-3 sm:px-5">
                <span className={cx('mt-2 h-2 w-2 shrink-0 rounded-full', i.tone === 'warn' ? 'bg-orange-700' : i.tone === 'good' ? 'bg-teal-600' : 'bg-[#64748B]')} aria-hidden />
                <p className="text-[15px] leading-relaxed [text-wrap:pretty]">{i.text}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="border-t border-ink/[0.06] px-4 py-3 text-sm text-ink-muted sm:px-5">
            {sum.reservations === 0 ? 'כשיהיו הזמנות בתקופה, יופיעו כאן תובנות והמלצות.' : 'אין כרגע משהו חריג שדורש תשומת לב. המספרים למטה.'}
          </p>
        )}
      </Card>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="הזמנות" value={num(sum.reservations)} def={DEFS.reservations} sample={`${num(sum.coversBooked)} סועדים הוזמנו`} delta={<Delta diff={d(sum.reservations, prevSum?.reservations)} previous={words.previous} same={words.inPrevious} />} />
        <Tile label="סועדים שהושבו" value={num(sum.coversServed)} def={DEFS.coversServed} delta={<Delta diff={d(sum.coversServed, prevSum?.coversServed)} previous={words.previous} same={words.inPrevious} />} />
        <Tile label="לא הגיעו" value={pctText(sum.noShowRate)} def={DEFS.noShowRate} sample={`${sum.noShowRate.numerator} מתוך ${sum.noShowRate.denominator}`}
          delta={<Delta diff={p(pct(sum.noShowRate), prevSum ? pct(prevSum.noShowRate) : undefined)} previous={words.previous} same={words.inPrevious} lowerIsBetter points />} />
        <Tile label="ביטולים" value={pctText(sum.cancellationRate)} def={DEFS.cancellationRate} sample={`${sum.cancellationRate.numerator} מתוך ${sum.cancellationRate.denominator}`}
          delta={<Delta diff={p(pct(sum.cancellationRate), prevSum ? pct(prevSum.cancellationRate) : undefined)} previous={words.previous} same={words.inPrevious} lowerIsBetter points />} />
        <Tile label="תפוסה" value={pctText(sum.occupancy)} def={DEFS.occupancy}
          delta={<Delta diff={p(pct(sum.occupancy), prevSum ? pct(prevSum.occupancy) : undefined)} previous={words.previous} same={words.inPrevious} points />} />
        <Tile label="זמן ישיבה ממוצע" value={sum.avgSeated.minutes == null ? NO_DATA : `${sum.avgSeated.minutes} דק׳`} def={DEFS.avgSeated} sample={`מתוך ${sum.avgSeated.sample} ביקורים`} />
        <Tile label="לקוחות חוזרים" value={pctText(sum.returningRate)} def={DEFS.returning} sample={`${sum.guests.returning} מתוך ${sum.guests.distinct} אורחים`}
          delta={<Delta diff={p(pct(sum.returningRate), prevSum ? pct(prevSum.returningRate) : undefined)} previous={words.previous} same={words.inPrevious} points />} />
        <Tile label="מזדמנים" value={num(sum.walkIns)} def={DEFS.walkIns} sample={sum.walkInShare.value == null ? undefined : `${pct(sum.walkInShare)}% מההזמנות`} />
      </div>

      {empty ? (
        <Card className="p-6 text-center text-ink-muted">אין משמרות פתוחות או הזמנות בתקופה הזו.</Card>
      ) : (
        <>
          <ShiftsSection period={period} data={data} services={services} />
          <HoursSection period={period} data={data} daysSeries={daysSeries} heat={more?.heat ?? null} />
          <BehaviourSection data={data} sources={sources} />
          {period.kind !== 'day' && <TablesSection data={data} />}
          <GuestsSection sum={sum} more={more} />
          {data.waitlist.joined > 0 && <WaitlistSection data={data} />}
        </>
      )}
      <p className="text-xs text-ink-muted">
        מושווה ל־{periodLabel({ ...period, from: comparisonPeriod(period).from, to: comparisonPeriod(period).to, partial: false })}
        {period.partial ? '. בתקופה שעוד לא הסתיימה מוצגת השוואה רק בתובנות שאינן תלויות באורך התקופה.' : '.'}
      </p>
    </div>
  );
}

const th = 'py-2 pe-3 text-start font-medium text-ink-muted';
const td = 'py-2 pe-3 tabular-nums';

function ShiftsSection({ period, data, services }: { period: Period; data: ReportResult; services: ReturnType<typeof byService> }) {
  const dates = byDate(data);
  return (
    <Section title="לפי משמרת" subtitle={period.kind === 'day' ? 'כל משמרת של היום' : 'סיכום כל משמרת לאורך התקופה'} defaultOpen testId="section-shifts">
      {/* Phones: a list; from 640 px: a table. */}
      <ul className="grid gap-2 sm:hidden">
        {services.map((s) => (
          <li key={s.key} className="rounded-xl bg-cloud-100 px-3 py-2.5">
            <p className="flex items-baseline justify-between gap-2"><span className="font-semibold">{s.name}</span><span className="text-sm tabular-nums">{pctText(s.occupancy)} תפוסה</span></p>
            <p className="mt-0.5 text-sm text-ink-muted tabular-nums">{num(s.coversServed)} סועדים · {s.reservations} הזמנות · {s.noShows} לא הגיעו · {s.cancelled} ביטולים{s.walkIns ? ` · ${s.walkIns} מזדמנים` : ''}</p>
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto sm:block print:block">
        <table className="w-full text-sm">
          <caption className="sr-only">נתונים לפי משמרת</caption>
          <thead><tr className="border-b border-cloud-200">
            <th scope="col" className={th}>משמרת</th><th scope="col" className={th}>הזמנות</th><th scope="col" className={th}>סועדים</th>
            <th scope="col" className={th}>לא הגיעו</th><th scope="col" className={th}>ביטולים</th><th scope="col" className={th}>מזדמנים</th>
            <th scope="col" className={th}>תפוסה</th><th scope="col" className={th}>זמן ישיבה</th>
          </tr></thead>
          <tbody>{services.map((s) => (
            <tr key={s.key} className="border-b border-cloud-200 last:border-0">
              <th scope="row" className="py-2 pe-3 text-start font-semibold">{s.name}</th>
              <td className={td}>{s.reservations}</td><td className={td}>{num(s.coversServed)}</td><td className={td}>{s.noShows}</td><td className={td}>{s.cancelled}</td>
              <td className={td}>{s.walkIns}</td><td className={td}>{pctText(s.occupancy)}</td>
              <td className={td}>{s.avgSeated.minutes == null ? '—' : `${s.avgSeated.minutes} דק׳`}{s.durationMinutes ? <span className="text-ink-muted"> / {s.durationMinutes}</span> : null}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      {period.kind !== 'day' && dates.length > 1 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-sm font-medium">יום × משמרת</summary>
          <div className="mt-2 max-h-96 overflow-auto print:max-h-none">
            <table className="w-full text-sm">
              <caption className="sr-only">נתונים לפי יום ומשמרת</caption>
              <thead><tr className="border-b border-cloud-200"><th scope="col" className={th}>תאריך</th><th scope="col" className={th}>משמרת</th><th scope="col" className={th}>הזמנות</th><th scope="col" className={th}>סועדים</th><th scope="col" className={th}>לא הגיעו</th><th scope="col" className={th}>ביטולים</th><th scope="col" className={th}>תפוסה</th></tr></thead>
              <tbody>{data.byShift.filter((s) => s.reservations > 0 || s.seatMinutesAvailable > 0 || s.closed).map((s) => (
                <tr key={s.date + s.serviceKey} className="border-b border-cloud-200 last:border-0">
                  <th scope="row" className="py-1.5 pe-3 text-start font-normal"><span className="text-ink-muted">{WEEKDAYS_HE[weekdayOf(s.date)]}</span> <bdi dir="ltr">{Number(s.date.slice(8))}.{Number(s.date.slice(5, 7))}</bdi></th>
                  <td className="py-1.5 pe-3">{s.serviceName}</td>
                  {s.closed ? <td colSpan={5} className="py-1.5 text-ink-muted">סגור</td> : <>
                    <td className={td}>{s.reservations}</td><td className={td}>{s.coversServed}</td><td className={td}>{s.noShows}</td><td className={td}>{s.cancelled}</td>
                    <td className={td}>{pctText(rate(s.seatMinutesUsed, s.seatMinutesAvailable))}</td>
                  </>}
                </tr>
              ))}</tbody>
            </table>
          </div>
        </details>
      )}
      {dates.length === 0 && <p className="text-sm text-ink-muted">אין משמרות בתקופה.</p>}
    </Section>
  );
}

function HoursSection({ period, data, daysSeries, heat }: {
  period: Period; data: ReportResult; daysSeries: { date: string; coversBooked: number; coversServed: number }[] | null;
  heat: { dow: number; hour: number; covers: number }[] | null;
}) {
  const peak = peakSlot(data);
  return (
    <Section title="שעות עומס" subtitle={peak ? `השעה העמוסה: ${peak.slot} (${peak.covers} סועדים)` : undefined} testId="section-hours">
      {period.kind === 'day' ? (
        data.halfHours.length === 0 ? <p className="text-sm text-ink-muted">אין עדיין הזמנות ביום הזה.</p> : (
          <>
            <GroupedBars height={220} data={data.halfHours.map((h) => ({ slot: h.slot, covers: h.covers }))} labelOf={(r) => String(r.slot)}
              series={[{ key: 'covers', label: 'סועדים לפי שעת ההזמנה', color: '#2F7263' }]} />
            <details className="mt-2"><summary className="cursor-pointer text-sm font-medium">הנתונים כטבלה</summary>
              <table className="mt-2 w-full text-sm"><caption className="sr-only">סועדים לפי חצי שעה</caption>
                <thead><tr><th scope="col" className={th}>שעה</th><th scope="col" className={th}>הזמנות</th><th scope="col" className={th}>סועדים</th></tr></thead>
                <tbody>{data.halfHours.map((h) => <tr key={h.slot} className="border-t border-cloud-200"><th scope="row" className="py-1 text-start font-normal"><bdi dir="ltr">{h.slot}</bdi></th><td className={td}>{h.bookings}</td><td className={td}>{h.covers}</td></tr>)}</tbody>
              </table>
            </details>
          </>
        )
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          {daysSeries && daysSeries.length > 1 && (
            <div>
              <h3 className="mb-2 text-sm font-semibold">סועדים לפי יום</h3>
              <GroupedBars height={240} data={daysSeries.map((x) => ({ date: `${Number(x.date.slice(8))}.${Number(x.date.slice(5, 7))}`, booked: x.coversBooked, served: x.coversServed }))}
                labelOf={(r) => String(r.date)} series={[{ key: 'booked', label: 'הוזמנו', color: '#94A3B8' }, { key: 'served', label: 'הושבו', color: '#2F7263' }]} />
            </div>
          )}
          {heat && heat.length > 0 && (
            <div>
              <h3 className="mb-2 text-sm font-semibold">יום בשבוע × שעה</h3>
              <HeatGrid valueLabel="סועדים" days={['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳']}
                hours={[...new Set(heat.map((h) => h.hour))].sort((a, b) => a - b)}
                cells={heat.map((h) => ({ dow: h.dow, hour: h.hour, value: h.covers }))} />
            </div>
          )}
          {(!daysSeries || daysSeries.length <= 1) && (!heat || heat.length === 0) && <p className="text-sm text-ink-muted">אין עדיין הזמנות בתקופה.</p>}
        </div>
      )}
    </Section>
  );
}

function BehaviourSection({ data, sources }: { data: ReportResult; sources: Record<string, number> | null }) {
  const c = data.cancellations;
  const a = data.arrivals;
  const l = data.leadTime;
  const ap = data.approvals;
  return (
    <Section title="התנהגות הזמנות" subtitle="מאיפה מזמינים, כמה זמן מראש, מי מבטל ומי מאחר" testId="section-behaviour">
      <div className="grid gap-5 md:grid-cols-2">
        {sources && <BarList title="מקורות הזמנה" rows={Object.entries(sources).sort(([, x], [, y]) => y - x).map(([k, v]) => ({ label: SOURCE_HE[k] ?? k, value: v }))} />}
        <BarList title="כמה זמן מראש מזמינים" note="בלי מזדמנים ובלי הושבות מרשימת ההמתנה."
          rows={[{ label: 'באותו יום', value: l.sameDay }, { label: '1–2 ימים', value: l.days1to2 }, { label: '3–7 ימים', value: l.days3to7 }, { label: 'יותר משבוע', value: l.over7 }]} />
        <div className="grid gap-4">
          <BarList title={`ביטולים (${c.total})`} rows={[{ label: 'ביטל האורח', value: c.byGuest }, { label: 'ביטל הצוות', value: c.byStaff }, ...(c.other ? [{ label: 'אחר', value: c.other }] : [])]} />
          {c.total > 0 && <BarList title="כמה זמן לפני ההגעה בוטל" rows={[{ label: 'פחות משעתיים', value: c.under2h, tone: 'warn' as const }, { label: '2–24 שעות', value: c.hours2to24 }, { label: 'יותר מיממה', value: c.over24h }]} />}
        </div>
        <div className="grid gap-4">
          {a.sample >= 10
            ? <BarList title="הגעה בזמן" note="לפי שעת ההגעה (או ההושבה) מול השעה שהוזמנה; הזמנות מראש בלבד."
                rows={[{ label: 'בזמן', value: a.onTime, tone: 'good' as const }, { label: 'איחור 15–30 דק׳', value: a.late15to30 }, { label: 'איחור 30+ דק׳', value: a.lateOver30, tone: 'warn' as const }]} />
            : <div><h3 className="text-sm font-semibold">הגעה בזמן</h3><p className="mt-1 text-sm text-ink-muted">צריך לפחות 10 הגעות כדי להציג את זה ({a.sample} עד עכשיו).</p></div>}
          <PartyTable data={data} />
        </div>
        {ap.manual > 0 && (
          <div className="grid grid-cols-3 gap-2 md:col-span-2">
            <Stat label="בקשות לאישור ידני" value={num(ap.manual)} />
            <Stat label="זמן תגובה ממוצע" value={ap.avgResponseMinutes == null ? '—' : `${ap.avgResponseMinutes} דק׳`} hint={`${ap.answered} נענו`} />
            <Stat label="פגו בלי מענה" value={num(ap.expired)} />
          </div>
        )}
      </div>
    </Section>
  );
}

function PartyTable({ data }: { data: ReportResult }) {
  if (data.partySizes.length === 0) return null;
  return (
    <div>
      <h3 className="text-sm font-semibold">גודל קבוצה</h3>
      <table className="mt-1 w-full text-sm">
        <caption className="sr-only">הזמנות, אי־הגעות וזמן ישיבה לפי גודל קבוצה</caption>
        <thead><tr><th scope="col" className={th}>סועדים</th><th scope="col" className={th}>הזמנות</th><th scope="col" className={th}>לא הגיעו</th><th scope="col" className={th}>זמן ישיבה</th></tr></thead>
        <tbody>{data.partySizes.map((p) => (
          <tr key={p.bucket} className="border-t border-cloud-200">
            <th scope="row" className="py-1.5 pe-3 text-start font-normal">{PARTY_LABEL_HE[p.bucket]}</th>
            <td className={td}>{p.reservations}</td>
            <td className={td}>{pctText(rate(p.noShows, p.noShows + p.completed))}</td>
            <td className={td}>{p.seatedSample ? `${Math.round(p.seatedMinutesTotal / p.seatedSample)} דק׳` : '—'}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

function TablesSection({ data }: { data: ReportResult }) {
  const zones = byZone(data);
  const tables = tableUse(data).filter((t) => t.active);
  const sorted = [...tables].sort((a, b) => b.turns - a.turns || b.seatedMinutes - a.seatedMinutes);
  const topN = sorted.slice(0, 3);
  const bottomN = sorted.length > 3 ? sorted.slice(-3).reverse() : [];
  const row = (t: (typeof tables)[number]) => (
    <li key={t.id} className="flex items-baseline justify-between gap-2 text-sm">
      <span>שולחן <bdi>{t.label}</bdi> <span className="text-ink-muted">· {t.zone} · {t.seats} מק׳</span></span>
      <span className="tabular-nums">{t.turns} ביקורים</span>
    </li>
  );
  return (
    <Section title="שולחנות ואזורים" subtitle={data.combinedVisits ? `${data.combinedVisits} ביקורים על שולחנות מחוברים` : undefined} testId="section-tables">
      <div className="grid gap-5 md:grid-cols-3">
        <div>
          <h3 className="text-sm font-semibold">אזורים</h3>
          <ul className="mt-2 grid gap-1.5">{zones.map((z) => (
            <li key={z.zone} className="flex items-baseline justify-between gap-2 text-sm">
              <span>{z.zone} <span className="text-ink-muted">· {z.tables} שולחנות</span></span>
              <span className="tabular-nums">{pctText(z.occupancy)} בשימוש · {z.turns} ביקורים</span>
            </li>
          ))}</ul>
        </div>
        <div><h3 className="text-sm font-semibold">הכי בשימוש</h3><ul className="mt-2 grid gap-1.5">{topN.map(row)}</ul></div>
        {bottomN.length > 0 && <div><h3 className="text-sm font-semibold">הכי פחות בשימוש</h3><ul className="mt-2 grid gap-1.5">{bottomN.map(row)}</ul></div>}
      </div>
      <details className="mt-3">
        <summary className="cursor-pointer text-sm font-medium">כל השולחנות</summary>
        <div className="mt-2 max-h-96 overflow-auto print:max-h-none">
          <table className="w-full text-sm">
            <caption className="sr-only">ביקורים ושעות ישיבה לפי שולחן</caption>
            <thead><tr className="border-b border-cloud-200"><th scope="col" className={th}>שולחן</th><th scope="col" className={th}>אזור</th><th scope="col" className={th}>מקומות</th><th scope="col" className={th}>ביקורים</th><th scope="col" className={th}>סועדים</th><th scope="col" className={th}>בשימוש</th></tr></thead>
            <tbody>{tables.map((t) => (
              <tr key={t.id} className="border-b border-cloud-200 last:border-0">
                <th scope="row" className="py-1.5 pe-3 text-start font-normal"><bdi>{t.label}</bdi></th><td className="py-1.5 pe-3">{t.zone}</td>
                <td className={td}>{t.seats}</td><td className={td}>{t.turns}</td><td className={td}>{t.covers}</td><td className={td}>{pctText(t.use)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </details>
    </Section>
  );
}

function GuestsSection({ sum, more }: { sum: ReportSummary; more: Awaited<ReturnType<typeof analyticsMore>> | null }) {
  const g = sum.guests;
  const fresh = Math.max(0, g.distinct - g.returning);
  return (
    <Section title="אורחים" subtitle="חדשים מול חוזרים" testId="section-guests">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="אורחים שביקרו" value={num(g.distinct)} />
        <Stat label="חדשים" value={num(fresh)} />
        <Stat label="חוזרים" value={num(g.returning)} hint={pct(sum.returningRate) == null ? undefined : `${pct(sum.returningRate)}%`} />
        <Stat label="ביקורים בלי פרטי אורח" value={num(g.unknown)} />
      </div>
      {/* Names: managers and owners only (the server sends none to viewers); never printed or exported. */}
      {more?.regulars && (
        <div className="mt-4 grid gap-4 sm:grid-cols-2 print:hidden">
          <div>
            <h3 className="text-sm font-semibold">אורחים קבועים</h3>
            {more.regulars.length ? (
              <ul className="mt-2 grid gap-1 text-sm">{more.regulars.map((x) => <li key={x.name + x.last} className="flex justify-between gap-3"><span className="truncate">{x.name}</span><span className="shrink-0 tabular-nums text-ink-muted">{x.visits} ביקורים</span></li>)}</ul>
            ) : <p className="mt-1 text-sm text-ink-muted">עוד אין אורחים שחזרו בתקופה הזו.</p>}
          </div>
          <div>
            <h3 className="text-sm font-semibold">לא הגיעו יותר מפעם אחת</h3>
            {more.noShows?.length ? (
              <ul className="mt-2 grid gap-1 text-sm">{more.noShows.map((x) => <li key={x.name + x.last} className="flex justify-between gap-3"><span className="truncate">{x.name}</span><span className="shrink-0 tabular-nums text-ink-muted">{x.count} פעמים</span></li>)}</ul>
            ) : <p className="mt-1 text-sm text-ink-muted">אין.</p>}
          </div>
          <p className="text-xs text-ink-muted sm:col-span-2">השמות מוצגים רק לבעלים ולמנהלים, ולא נכללים בהדפסה או בייצוא.</p>
        </div>
      )}
    </Section>
  );
}

function WaitlistSection({ data }: { data: ReportResult }) {
  const w = data.waitlist;
  return (
    <Section title="רשימת המתנה" testId="section-waitlist">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="נרשמו" value={num(w.joined)} />
        <Stat label="הושבו" value={num(w.seated)} />
        <Stat label="עזבו" value={num(w.left)} />
        <Stat label="המתנה בפועל" value={w.avgWaitMinutes == null ? '—' : `${w.avgWaitMinutes} דק׳`} hint={w.avgQuotedMinutes == null ? undefined : `נאמר לאורחים: ${Math.round(w.avgQuotedMinutes)} דק׳`} />
      </div>
    </Section>
  );
}

