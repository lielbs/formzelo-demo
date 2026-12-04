import { describe, expect, it } from 'vitest';
import type { Shift, ShiftReservation } from '../domain/types';
import { OPTIMISTIC_NEXT, settled, withOptimistic, type Optimistic } from './optimistic';

const row = (id: string, lockVersion: number, status: ShiftReservation['status'] = 'confirmed') =>
  ({ id, lockVersion, status, arrivedAt: null, seatedAt: null, completedAt: null }) as unknown as ShiftReservation;
const shiftOf = (...reservations: ShiftReservation[]) => ({ reservations }) as unknown as Shift;
const AT = '2026-12-04T19:02:00.000Z';

describe('instant host actions', () => {
  it('shows arrive, seat and finish at once; the rest waits for the server', () => {
    expect(OPTIMISTIC_NEXT).toEqual({ arrive: 'arrived', seat: 'seated', complete: 'completed' });
    expect(OPTIMISTIC_NEXT.cancel).toBeUndefined();
    expect(OPTIMISTIC_NEXT.no_show).toBeUndefined();
    expect(OPTIMISTIC_NEXT.undo).toBeUndefined();
  });

  it('lays a pending tap over the row it was made on', () => {
    const shift = shiftOf(row('a', 3), row('b', 1));
    const pending = new Map<string, Optimistic>([['a', { status: 'seated', lockVersion: 3, at: AT }]]);
    const shown = withOptimistic(shift, pending);
    expect(shown.reservations[0]).toMatchObject({ id: 'a', status: 'seated', seatedAt: AT });
    expect(shown.reservations[1]).toBe(shift.reservations[1]);
  });

  it('gives way to the server once the booking has a newer version', () => {
    const shift = shiftOf(row('a', 4, 'seated'));
    const pending = new Map<string, Optimistic>([['a', { status: 'completed', lockVersion: 3, at: AT }]]);
    expect(withOptimistic(shift, pending)).toBe(shift);
    expect(settled(shift, pending)).toEqual(['a']);
  });

  it('keeps an entry while the server has not answered, drops one for a booking that is gone', () => {
    const pending = new Map<string, Optimistic>([
      ['a', { status: 'arrived', lockVersion: 2, at: AT }],
      ['gone', { status: 'seated', lockVersion: 1, at: AT }],
    ]);
    expect(settled(shiftOf(row('a', 2)), pending)).toEqual(['gone']);
  });

  it('returns the same shift when nothing is pending', () => {
    const shift = shiftOf(row('a', 1));
    expect(withOptimistic(shift, new Map())).toBe(shift);
  });
});
