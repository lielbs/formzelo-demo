import { Loader2, X, type LucideIcon } from 'lucide-react';
import {
  forwardRef,
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { Link, type LinkProps } from 'react-router-dom';
import { useDialog } from '../lib/useDialog';
import { useSheetDrag, type Detent } from '../lib/useSheetDrag';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'dark' | 'success' | 'tinted' | 'accent';
type Size = 'sm' | 'md' | 'lg';

const variants: Record<Variant, string> = {
  primary: 'bg-orange-700 text-white hover:bg-orange-800 shadow-sm',
  dark: 'bg-midnight text-white hover:bg-midnight-700 shadow-sm',
  secondary: 'fz-btn-gray text-ink',
  tinted: 'fz-btn-tinted',
  ghost: 'text-ink-muted hover:text-ink hover:bg-ink/[0.05]',
  danger: 'bg-white text-red-700 shadow-[0_0_0_1px_rgba(185,28,28,0.25)] hover:bg-red-50',
  // Confirming something (approve, seat, done): green, the colour of "ready" everywhere in the app.
  success: 'fz-btn-success text-white shadow-sm',
  // The brand orange, kept for the one main action of a screen (create, or the decision in a details sheet).
  accent: 'fz-btn-accent',
};
const sizes: Record<Size, string> = {
  sm: 'h-8 px-3 text-[13px] gap-1.5 rounded-lg',
  md: 'h-10 px-4 text-sm gap-2 rounded-xl',
  lg: 'h-12 px-6 text-[15px] gap-2 rounded-xl',
};

export const buttonClass = (variant: Variant = 'primary', size: Size = 'md', extra?: string) =>
  cx(
    'inline-flex items-center justify-center font-semibold transition-[color,background-color,border-color,box-shadow,transform] duration-150 ease-out select-none whitespace-nowrap',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange focus-visible:ring-offset-2',
    'disabled:opacity-50 disabled:pointer-events-none',
    // Finger-sized on touch screens (44 px, Apple/WCAG target size); compact with a mouse.
    'fz-tap fz-ui-btn',
    variants[variant],
    sizes[size],
    extra,
  );

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: LucideIcon;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant, size, loading, icon: Icon, className, children, disabled, type = 'button', ...rest },
  ref,
) {
  return (
    <button ref={ref} type={type} className={buttonClass(variant, size, cx(disabled && !loading && 'fz-btn-off', className))} disabled={disabled || loading} {...rest}>
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : Icon ? <Icon className="h-4 w-4" aria-hidden /> : null}
      {children}
    </button>
  );
});

export function ButtonLink({ variant, size, className, icon: Icon, children, ...rest }: LinkProps & { variant?: Variant; size?: Size; icon?: LucideIcon }) {
  return (
    <Link className={buttonClass(variant, size, className)} {...rest}>
      {Icon && <Icon className="h-4 w-4" aria-hidden />}
      {children}
    </Link>
  );
}

/** The app's colours by meaning (src/index.css): one hue per meaning, the same on every screen. */
export type Hue = 'orange' | 'blue' | 'green' | 'amber' | 'red' | 'purple' | 'indigo' | 'teal' | 'pink' | 'gray';

/** An iOS Settings-style icon: a small rounded square in a hue with a white glyph. Decorative. */
export function IconTile({ icon: Icon, hue, size = 'md', className }: { icon: LucideIcon; hue: Hue; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const glyph = size === 'lg' ? 'h-6 w-6' : size === 'sm' ? 'h-3.5 w-3.5' : 'h-[18px] w-[18px]';
  return (
    <span aria-hidden className={cx('fz-tile', className)} data-hue={hue} data-size={size === 'md' ? undefined : size}>
      <Icon className={glyph} strokeWidth={2.2} />
    </span>
  );
}

/** A soft status chip in a hue (waiting = amber, done = green, problem = red, now = blue). */
export function Chip({ hue, icon: Icon, children, className }: { hue: Hue; icon?: LucideIcon; children: ReactNode; className?: string }) {
  return <span className={cx('fz-chip', className)} data-hue={hue}>{Icon && <Icon className="h-3.5 w-3.5" aria-hidden />}{children}</span>;
}

export function Card({ className, children, as: As = 'div' }: { className?: string; children: ReactNode; as?: 'div' | 'section' | 'article' }) {
  return <As className={cx('fz-ui-card rounded-2xl bg-white shadow-card', className)}>{children}</As>;
}

type Tone = 'neutral' | 'orange' | 'teal' | 'blue' | 'red' | 'amber' | 'dark';
const tones: Record<Tone, string> = {
  neutral: 'bg-ink/[0.06] text-ink-muted',
  orange: 'bg-orange-50 text-orange-800',
  teal: 'bg-teal-50 text-teal-600',
  blue: 'bg-sky-50 text-sky-700',
  red: 'bg-red-50 text-red-700',
  amber: 'bg-amber-50 text-amber-700',
  dark: 'fz-badge-dark bg-midnight text-white',
};

export function Badge({ tone = 'neutral', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={cx('inline-flex max-w-full items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium leading-5', tones[tone], className)}>{children}</span>;
}

export function DemoBadge({ className }: { className?: string }) {
  return (
    <Badge tone="amber" className={className}>
      דמו
    </Badge>
  );
}

export const inputClass = (invalid?: boolean) =>
  cx(
    'fz-input w-full rounded-xl border bg-white px-3.5 py-2.5 text-[15px] text-ink placeholder:text-ink-soft transition',
    invalid ? 'border-red-400' : 'border-ink/[0.14] hover:border-ink/30',
  );

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(function Input(
  { invalid, className, ...rest },
  ref,
) {
  return <input ref={ref} aria-invalid={invalid || undefined} className={cx(inputClass(invalid), className)} {...rest} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }>(function Textarea(
  { invalid, className, ...rest },
  ref,
) {
  return <textarea ref={ref} aria-invalid={invalid || undefined} className={cx(inputClass(invalid), 'min-h-[96px] resize-y', className)} {...rest} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }>(function Select(
  { invalid, className, children, ...rest },
  ref,
) {
  return (
    <select ref={ref} aria-invalid={invalid || undefined} className={cx(inputClass(invalid), 'ui-select', className)} {...rest}>
      {children}
    </select>
  );
});

export function FieldLabel({ htmlFor, children, required }: { htmlFor?: string; children: ReactNode; required?: boolean }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-medium text-ink">
      {children}
      {required && (
        <span className="ms-1 text-orange-700" aria-hidden>
          *
        </span>
      )}
    </label>
  );
}

/**
 * In-page loading. It appears only after a short delay, so fast loads never flash a spinner;
 * the space stays reserved so content does not jump when it arrives.
 */
export function Spinner({ label = 'טוען…' }: { label?: string }) {
  const [shown, setShown] = useState(false);
  useEffect(() => { const t = setTimeout(() => setShown(true), 180); return () => clearTimeout(t); }, []);
  return (
    <div role="status" aria-label={label} className="flex min-h-[8rem] items-center justify-center gap-2 py-16 text-ink-muted">
      {shown && <><Loader2 className="h-5 w-5 animate-spin" aria-hidden /><span className="animate-fade-up text-sm">{label}</span></>}
    </div>
  );
}

/** Whole-screen loading: the same branded mark as the first paint (index.html), so nothing blinks. */
export function PageLoader({ label = 'טוען…' }: { label?: string }) {
  return (
    <div className="fz-splash" role="status" aria-label={label}>
      <svg viewBox="0 0 64 64" width="56" height="56" aria-hidden="true"><rect width="64" height="64" rx="15" fill="#18212D" /><path d="M17 14h31l-6 9H26v7h13l-5.5 8H26v12h-9z" fill="#fff" /><path d="M50 50H34l16-16z" fill="#E96B3D" /></svg>
      <span className="fz-splash-bar"><span /></span>
      <span className="sr-only">{label}</span>
    </div>
  );
}

/**
 * People see a readable sentence, never a stack trace or validation dump: technical messages
 * (long, JSON-like, English library errors) become a calm generic line; details stay in the console.
 */
export function readableError(error: Error | string): string {
  const text = (typeof error === 'string' ? error : error.message || '').trim();
  const technical = !text || text.length > 220 || /[{}[\]]|ZodError|TypeError|undefined|null|fetch|Failed|Error:|at \w+ \(/.test(text)
    || (!/[֐-׿]/.test(text) && text.split(' ').length > 3);
  return technical ? 'לא הצלחנו לטעון את המידע הזה. נסו שוב בעוד רגע.' : text;
}

export function ErrorState({ error, onRetry }: { error: Error | string; onRetry?: () => void }) {
  return (
    <div role="alert" className="min-w-0 max-w-full overflow-hidden rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
      <p className="font-medium text-red-800">משהו השתבש</p>
      <p className="mt-1 break-words text-sm text-red-700">{readableError(error)}</p>
      {onRetry && (
        <Button variant="secondary" className="mt-4" onClick={onRetry}>
          נסו שוב
        </Button>
      )}
    </div>
  );
}

export function EmptyState({ icon, title, children, action, hue = 'gray' }: { icon: LucideIcon; title: string; children?: ReactNode; action?: ReactNode; hue?: Hue }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-ink/[0.12] px-6 py-10 text-center">
      <IconTile icon={icon} hue={hue} size="lg" className="mb-3" />
      <h3 className="text-[17px] font-semibold text-ink [text-wrap:balance]">{title}</h3>
      {children && <p className="mt-1.5 max-w-sm text-[15px] leading-relaxed text-ink-muted [text-wrap:pretty]">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function PageHeader({ title, description, actions, eyebrow }: { title: string; description?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-col gap-3 sm:mb-7 sm:flex-row sm:items-end sm:justify-between sm:gap-4">
      <div className="min-w-0">
        {eyebrow && <div className="mb-1">{eyebrow}</div>}
        <h1 className="text-[34px] font-bold leading-[41px] tracking-[var(--fz-tracking-title)] text-ink [overflow-wrap:break-word] [text-wrap:balance] sm:leading-[1.1]">{title}</h1>
        {description && <p className="mt-0.5 max-w-2xl text-[15px] leading-snug text-ink-muted [text-wrap:pretty] sm:mt-2 sm:leading-relaxed">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Accessible modal/drawer: Esc closes, focus moves in and is restored on close. */
export function Modal({
  open,
  onClose,
  title,
  children,
  side = false,
  wide = false,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  side?: boolean;
  /** Wider centered dialog, e.g. the field library with its live preview. */
  wide?: boolean;
  footer?: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  useDialog(panelRef, open, onClose, (el) => el.querySelector<HTMLElement>('input,select,textarea,button:not([data-close])'));
  // On phones a dialog is an iOS sheet: medium height when its content is long, full height on a
  // drag up, a scroll or typing; a drag down closes it.
  const [detent, setDetent] = useState<Detent>('large');
  const [tall, setTall] = useState(false);
  useEffect(() => {
    if (!open || side) return;
    setDetent('large');
    const el = panelRef.current;
    if (!el || !window.matchMedia?.('(max-width: 639px)').matches) { setTall(false); return; }
    const isTall = el.scrollHeight > window.innerHeight * 0.66;
    setTall(isTall);
    if (isTall) setDetent('medium');
  }, [open, side]);
  const dragHandlers = useSheetDrag(panelRef, { onClose, detent, setDetent: tall ? setDetent : undefined });
  if (!open) return null;
  const sheet = !side;
  return (
    <div className="fixed inset-0 z-50 flex" role="dialog" aria-modal="true" aria-label={title}>
      <button aria-label="סגירה" className="absolute inset-0 bg-midnight/40 backdrop-blur-[1px]" onClick={onClose} data-close />
      <div
        ref={panelRef}
        tabIndex={-1}
        data-detent={sheet ? detent : undefined}
        onFocusCapture={(e) => { if (detent === 'medium' && (e.target as Element).matches('input,textarea,select')) setDetent('large'); }}
        className={cx(
          'relative z-10 flex max-h-full flex-col bg-white shadow-lift focus:outline-none',
          side ? 'animate-fade-up ms-auto h-full w-full max-w-xl'
            : cx('fz-modal-sheet m-auto max-h-[calc(100%-2rem)] w-[calc(100%-2rem)] rounded-2xl', wide ? 'max-w-4xl' : 'max-w-lg'),
        )}
      >
        <div className="touch-none" {...(sheet ? dragHandlers : {})}>
          {sheet && <div className="fz-grabber sm:hidden" aria-hidden />}
          <div className="flex items-center justify-between border-b border-cloud-200 px-5 py-4 max-sm:pt-2">
            <h2 className="text-lg font-semibold text-ink">{title}</h2>
            <Button variant="ghost" size="sm" onClick={onClose} aria-label="סגירה" data-close>
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4" onScroll={(e) => { if (detent === 'medium' && e.currentTarget.scrollTop > 8) setDetent('large'); }}>{children}</div>
        {footer && <div className="fz-modal-foot flex justify-end gap-2 border-t border-cloud-200 px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

/**
 * Underline tabs with counts: the one filter-by-state pattern across Formangle (requests,
 * dashboard, Tables shift). Scrolls sideways on narrow screens instead of wrapping into pills.
 */
export function Tabs<T extends string>({ label, value, onChange, items, className }: {
  label: string; value: T; onChange: (v: T) => void; items: { value: T; label: string; count?: number }[]; className?: string;
}) {
  // When tabs run past the edge (phones), the far end fades so it reads as "scroll for more".
  const ref = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => setMore(el.scrollWidth - el.clientWidth - Math.abs(el.scrollLeft) > 2);
    check();
    el.addEventListener('scroll', check, { passive: true });
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(check);
    ro?.observe(el);
    return () => { el.removeEventListener('scroll', check); ro?.disconnect(); };
  }, [items.length]);
  return (
    <div ref={ref} role="tablist" aria-label={label} data-more-end={more || undefined} className={cx('fz-tabs', className)}>
      {items.map((it) => (
        <button key={it.value} type="button" role="tab" aria-selected={value === it.value} onClick={() => onChange(it.value)} className="fz-tab">
          {it.label}
          {it.count != null && <span className="fz-tab-n">{it.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** Several figures in one surface, separated by hairlines (instead of one card per number). */
export function StatStrip({ items, label }: { label: string; items: { label: string; value: ReactNode; hint?: ReactNode; icon: LucideIcon; tone?: 'neutral' | 'orange' | 'teal' }[] }) {
  const iconTone = { neutral: 'text-ink-soft', orange: 'text-orange-700', teal: 'text-teal-600' };
  return (
    <section aria-label={label} className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl bg-ink/[0.08] shadow-card md:grid-cols-3 xl:grid-cols-5">
      {items.map((it, i) => {
        const Icon = it.icon;
        return (
          <div key={it.label} className={cx('min-w-0 bg-white p-4 sm:p-5', i === items.length - 1 && items.length % 2 === 1 && 'col-span-2 md:col-span-1')}>
            <p className="flex items-center gap-1.5 text-[13px] leading-snug text-ink-muted sm:text-sm">
              <Icon className={cx('h-4 w-4 shrink-0', iconTone[it.tone ?? 'neutral'])} aria-hidden />
              <span className="min-w-0">{it.label}</span>
            </p>
            <p className="mt-1.5 text-2xl font-semibold tabular-nums tracking-tight text-ink">{it.value}</p>
            {it.hint && <p className="mt-1 hidden text-xs text-ink-soft sm:block">{it.hint}</p>}
          </div>
        );
      })}
    </section>
  );
}

export function Stat({ label, value, hint, icon: Icon, tone = 'neutral' }: { label: string; value: ReactNode; hint?: ReactNode; icon: LucideIcon; tone?: 'neutral' | 'orange' | 'teal' }) {
  // A figure, its label and a small muted icon: colour is reserved for meaning, not decoration.
  const iconTone = { neutral: 'text-ink-soft', orange: 'text-orange-700', teal: 'text-teal-600' }[tone];
  return (
    <Card className="p-4 sm:p-5">
      <p className="flex items-center gap-1.5 text-[13px] leading-snug text-ink-muted sm:text-sm">
        <Icon className={cx('h-4 w-4 shrink-0', iconTone)} aria-hidden />
        <span className="min-w-0">{label}</span>
      </p>
      <p className="mt-1.5 text-2xl font-semibold tabular-nums tracking-tight text-ink">{value}</p>
      {/* Phones keep the number; the explanation shows from 640 px. */}
      {hint && <p className="mt-3 hidden text-xs text-ink-soft sm:block">{hint}</p>}
    </Card>
  );
}
