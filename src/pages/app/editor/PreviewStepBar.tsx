import { ChevronLeft, ChevronRight, MousePointerClick, RotateCcw } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { cx } from '../../../components/ui';

interface Step { id: string; title?: string }

/**
 * The preview's toolbar in the form builder: one row of step pills that scrolls with a finger like
 * any iOS row (the current step glides into view), and the pick-mode and reset controls at its end.
 * Previous/next arrows only where there is a pointer to click them (sm and up).
 */
export function PreviewStepBar({ steps, current, onStep, pickMode, onPickMode, onReset }: {
  steps: Step[];
  current: string | null | undefined;
  onStep: (id: string) => void;
  /** undefined: the pick toggle is not offered (test mode). */
  pickMode?: boolean;
  onPickMode: () => void;
  onReset: () => void;
}) {
  const row = useRef<HTMLDivElement>(null);
  const index = steps.findIndex((s) => s.id === current);

  // Centre the current pill in the row. Measured on screen, so it works the same in RTL.
  useEffect(() => {
    const box = row.current;
    const pill = box?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!box || !pill) return;
    const b = box.getBoundingClientRect();
    const p = pill.getBoundingClientRect();
    const delta = p.left + p.width / 2 - (b.left + b.width / 2);
    if (Math.abs(delta) < 2) return;
    const smooth = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    box.scrollBy({ left: delta, behavior: smooth ? 'smooth' : 'auto' });
  }, [current]);

  const arrow = 'hidden h-8 w-8 shrink-0 place-items-center rounded-full text-ink-muted hover:bg-cloud-200 hover:text-ink disabled:opacity-30 sm:grid';
  const tool = 'inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition-colors';

  return (
    <div className="mb-2 flex items-center gap-1">
      {steps.length > 1 && (
        <>
          <button type="button" aria-label="השלב הקודם" disabled={index <= 0} onClick={() => onStep(steps[index - 1]!.id)} className={arrow}>
            <ChevronRight className="h-4 w-4" aria-hidden />
          </button>
          <div ref={row} role="group" aria-label="מעבר בין שלבים בתצוגה"
            className="fz-step-row flex min-w-0 flex-1 gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {steps.map((st, si) => (
              <button
                key={st.id}
                type="button"
                aria-pressed={st.id === current}
                onClick={() => onStep(st.id)}
                className={cx(
                  'inline-flex h-8 max-w-[11rem] shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition-colors',
                  st.id === current ? 'bg-midnight text-white' : 'text-ink-muted hover:bg-cloud-200 hover:text-ink',
                )}
              >
                <span className="tabular-nums opacity-60">{si + 1}</span>
                <span className="truncate">{st.title || 'שלב ללא שם'}</span>
              </button>
            ))}
          </div>
          <button type="button" aria-label="השלב הבא" disabled={index >= steps.length - 1} onClick={() => onStep(steps[index + 1]!.id)} className={arrow}>
            <ChevronLeft className="h-4 w-4" aria-hidden />
          </button>
        </>
      )}
      <div className={cx('flex shrink-0 items-center gap-0.5', steps.length <= 1 && 'ms-auto')}>
        {pickMode !== undefined && (
          <button
            type="button"
            aria-pressed={pickMode}
            aria-label={pickMode ? 'מצב בחירה: לחיצה על רכיב בתצוגה פותחת אותו' : 'מצב מילוי: התצוגה מתנהגת כמו הטופס'}
            title="במצב בחירה, לחיצה על רכיב בתצוגה פותחת את המאפיינים שלו"
            onClick={onPickMode}
            className={cx(tool, pickMode ? 'fz-tool-on' : 'text-ink-muted hover:bg-cloud-200 hover:text-ink')}
          >
            <MousePointerClick className="h-4 w-4" aria-hidden />
            <span className="hidden sm:inline">{pickMode ? 'מצב בחירה' : 'מצב מילוי'}</span>
          </button>
        )}
        <button type="button" aria-label="איפוס תצוגה" title="איפוס תצוגה" onClick={onReset} className={cx(tool, 'text-ink-muted hover:bg-cloud-200 hover:text-ink')}>
          <RotateCcw className="h-4 w-4" aria-hidden />
          <span className="hidden sm:inline">איפוס</span>
        </button>
      </div>
    </div>
  );
}
