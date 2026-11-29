/** Building blocks of the owner reports: figure tiles, collapsible sections and labelled bars. */
import { ChevronDown, Info } from 'lucide-react';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { Card, cx } from '../../../components/ui';
import { pct, type Rate } from '../../domain/reports';

export const NO_DATA = 'אין מספיק נתונים';
export const pctText = (r: Rate) => (pct(r) == null ? NO_DATA : `${pct(r)}%`);
export const num = (v: number) => v.toLocaleString('he-IL');

/** "▲ 12% מהשבוע הקודם" / "כמו בשבוע הקודם", green when it is good news. Points for rates. */
export function Delta({ diff, previous, same, lowerIsBetter = false, points = false }: { diff: number | null; previous: string; same: string; lowerIsBetter?: boolean; points?: boolean }) {
  if (diff == null) return null;
  if (diff === 0) return <p className="text-xs text-ink-muted">כמו {same}</p>;
  const good = lowerIsBetter ? diff < 0 : diff > 0;
  return (
    <p className={cx('text-xs font-medium', good ? 'text-teal-700 rp-good' : 'text-red-700 rp-bad')}>
      <span aria-hidden>{diff > 0 ? '▲' : '▼'} </span>
      <span className="sr-only">{diff > 0 ? 'עלייה של' : 'ירידה של'} </span>
      {Math.abs(diff)}{points ? ' נק׳' : '%'} {previous}
    </p>
  );
}

export function Tile({ label, value, def, sample, delta }: { label: string; value: string; def: string; sample?: string; delta?: ReactNode }) {
  return (
    <Card className="rp-tile flex flex-col p-4">
      <p className="text-sm text-ink-muted">{label}</p>
      {value === NO_DATA
        ? <p className="mt-2 flex min-h-[2rem] items-center text-sm font-medium text-ink-muted">{value}</p>
        : <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>}
      {sample && <p className="text-xs text-ink-muted">{sample}</p>}
      {delta}
      <details className="mt-auto pt-2 text-xs text-ink-muted print:hidden">
        <summary className="inline-flex cursor-pointer items-center gap-1"><Info className="h-3.5 w-3.5" aria-hidden /> איך מחושב</summary>
        <p className="mt-1">{def}</p>
      </details>
    </Card>
  );
}

const desktop = () => typeof window !== 'undefined' && !!window.matchMedia?.('(min-width: 1024px)').matches;

/**
 * A report section: on phones it folds (the first one open), from 1024 px everything is open.
 * The content is always printed, folded or not.
 */
export function Section({ title, subtitle, children, defaultOpen = false, className, testId }: {
  title: string; subtitle?: string; children: ReactNode; defaultOpen?: boolean; className?: string; testId?: string;
}) {
  const [open, setOpen] = useState(() => defaultOpen || desktop());
  const id = useId();
  useEffect(() => {
    const mq = window.matchMedia?.('(min-width: 1024px)');
    const on = () => { if (mq?.matches) setOpen(true); };
    mq?.addEventListener?.('change', on);
    return () => mq?.removeEventListener?.('change', on);
  }, []);
  return (
    <Card as="section" className={cx('rp-section p-0', className)}>
      <h2 className="m-0">
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)} data-testid={testId}
          className="flex w-full items-center justify-between gap-3 rounded-2xl px-4 py-3.5 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange">
          <span className="min-w-0">
            <span className="block font-semibold">{title}</span>
            {subtitle && <span className="block text-sm font-normal text-ink-muted">{subtitle}</span>}
          </span>
          <ChevronDown className={cx('h-5 w-5 shrink-0 text-ink-muted transition-transform print:hidden', open && 'rotate-180')} aria-hidden />
        </button>
      </h2>
      <div id={id} className={cx('px-4 pb-4', !open && 'hidden print:block')}>{children}</div>
    </Card>
  );
}

/** Labelled horizontal bars with count and share: "באתר ███ 52 · 61%". */
export function BarList({ title, rows, total, note, unit }: {
  title: string; rows: { label: string; value: number; tone?: 'warn' | 'good' }[]; total?: number; note?: string; unit?: string;
}) {
  const sum = total ?? rows.reduce((s, r) => s + r.value, 0);
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="rp-barlist min-w-0">
      <h3 className="text-sm font-semibold">{title}</h3>
      {sum === 0 ? <p className="mt-1 text-sm text-ink-muted">אין עדיין נתונים בתקופה הזו.</p> : (
        <ul className="mt-2 grid gap-1.5 text-sm">
          {rows.map((r) => (
            <li key={r.label} className="grid grid-cols-[minmax(5.5rem,auto)_1fr_auto] items-center gap-2">
              <span className="truncate text-ink-muted">{r.label}</span>
              <span className="h-2.5 overflow-hidden rounded-full bg-cloud-200" aria-hidden>
                <span className={cx('block h-full rounded-full', r.tone === 'warn' ? 'bg-orange-700' : r.tone === 'good' ? 'bg-teal-600' : 'bg-[#64748B]')}
                  style={{ width: `${(r.value / max) * 100}%` }} />
              </span>
              <span className="whitespace-nowrap tabular-nums">{num(r.value)}{unit ?? ''} <span className="text-ink-muted">· {Math.round((r.value / sum) * 100)}%</span></span>
            </li>
          ))}
        </ul>
      )}
      {note && <p className="mt-1.5 text-xs text-ink-muted">{note}</p>}
    </div>
  );
}

/** A plain figure inside a section: "34 דק׳ · זמן המתנה בפועל". */
export function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl bg-cloud-100 px-3 py-2.5">
      <p className="text-xs text-ink-muted">{label}</p>
      <p className="text-lg font-semibold tabular-nums">{value}</p>
      {hint && <p className="text-xs text-ink-muted">{hint}</p>}
    </div>
  );
}
