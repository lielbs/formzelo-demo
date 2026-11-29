/**
 * "Add to calendar" for a booking: a one-event .ics file. iPhone opens it straight in Calendar,
 * other phones and computers in their calendar app. Times are floating (no time zone), so the
 * event lands at the clock time the customer chose, in their own calendar.
 */
const pad = (n: number) => String(n).padStart(2, '0');
const escapeText = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, (c) => `\\${c}`);

export interface CalendarEvent {
  title: string;
  /** YYYY-MM-DD */
  date: string;
  /** HH:MM; without it the event is all-day. */
  time?: string;
  minutes?: number;
  details?: string;
  uid: string;
}

export function icsFor(e: CalendarEvent, now = new Date()): string | null {
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(e.date);
  if (!day) return null;
  const [y, m, d] = [Number(day[1]), Number(day[2]), Number(day[3])];
  const stamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`;
  let start: string;
  let end: string;
  const clock = e.time && /^(\d{2}):(\d{2})$/.exec(e.time);
  if (clock) {
    const from = new Date(Date.UTC(y, m - 1, d, Number(clock[1]), Number(clock[2])));
    const to = new Date(from.getTime() + (e.minutes ?? 60) * 60_000);
    const fmt = (t: Date) => `${t.getUTCFullYear()}${pad(t.getUTCMonth() + 1)}${pad(t.getUTCDate())}T${pad(t.getUTCHours())}${pad(t.getUTCMinutes())}00`;
    start = `DTSTART:${fmt(from)}`;
    end = `DTEND:${fmt(to)}`;
  } else {
    const next = new Date(Date.UTC(y, m - 1, d + 1));
    start = `DTSTART;VALUE=DATE:${y}${pad(m)}${pad(d)}`;
    end = `DTEND;VALUE=DATE:${next.getUTCFullYear()}${pad(next.getUTCMonth() + 1)}${pad(next.getUTCDate())}`;
  }
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Formangle//Booking//HE', 'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT', `UID:${e.uid}@formangle`, `DTSTAMP:${stamp}`, start, end,
    `SUMMARY:${escapeText(e.title)}`, ...(e.details ? [`DESCRIPTION:${escapeText(e.details)}`] : []),
    'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n');
}

export function downloadIcs(ics: string, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
  a.download = `${name}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
