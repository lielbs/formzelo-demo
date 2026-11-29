import { describe, expect, it } from 'vitest';
import { icsFor } from './calendar';

const now = new Date(Date.UTC(2026, 10, 29, 9, 30, 0));

describe('icsFor', () => {
  it('writes a timed booking as a floating local event of its length', () => {
    const ics = icsFor({ title: 'תספורת · סלון, רמת גן', date: '2026-12-03', time: '18:30', minutes: 45, uid: 'r1' }, now)!;
    expect(ics).toContain('DTSTART:20261203T183000');
    expect(ics).toContain('DTEND:20261203T191500');
    expect(ics).toContain('SUMMARY:תספורת · סלון\\, רמת גן');
    expect(ics).toContain('DTSTAMP:20261129T093000Z');
    expect(ics.split('\r\n')[0]).toBe('BEGIN:VCALENDAR');
  });

  it('writes a day booking as an all-day event that ends the next day, across a month end', () => {
    const ics = icsFor({ title: 'חדר', date: '2026-12-31', uid: 'r2' }, now)!;
    expect(ics).toContain('DTSTART;VALUE=DATE:20261231');
    expect(ics).toContain('DTEND;VALUE=DATE:20270101');
  });

  it('defaults to one hour and refuses a date it cannot read', () => {
    expect(icsFor({ title: 'x', date: '2026-01-05', time: '23:30', uid: 'r3' }, now)).toContain('DTEND:20260106T003000');
    expect(icsFor({ title: 'x', date: '5.1.2026', uid: 'r4' }, now)).toBeNull();
  });
});
