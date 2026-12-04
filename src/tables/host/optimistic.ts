/**
 * Instant host actions. Tapping "arrived", "seat" or "finish" changes the booking on screen at once
 * (list, map, counts), while the server confirms in the background: the waiting used to be a round
 * trip for the action and another for the whole shift before anything moved.
 *
 * An entry holds the booking's lockVersion from the moment of the tap. It shows only while the
 * synced shift still has that version: once the server's change arrives (a new version), the real
 * row takes over; if the server refuses, the caller reverts the entry.
 */
import { createContext } from 'react';
import type { TransitionAction } from '../data/client';
import type { ReservationStatus, Shift, ShiftReservation } from '../domain/types';

export interface Optimistic { status: ReservationStatus; lockVersion: number; at: string }

/** The actions that can show before the server answers, and the state each leads to. */
export const OPTIMISTIC_NEXT: Partial<Record<TransitionAction, ReservationStatus>> = {
  arrive: 'arrived',
  seat: 'seated',
  complete: 'completed',
};

/** The shift as the host should see it: synced rows with the pending taps laid over them. */
export function withOptimistic(shift: Shift, pending: ReadonlyMap<string, Optimistic>): Shift {
  if (pending.size === 0) return shift;
  let changed = false;
  const reservations = shift.reservations.map((r) => {
    const p = pending.get(r.id);
    if (!p || p.lockVersion !== r.lockVersion) return r;
    changed = true;
    return {
      ...r,
      status: p.status,
      arrivedAt: p.status === 'arrived' ? r.arrivedAt ?? p.at : r.arrivedAt,
      seatedAt: p.status === 'seated' ? p.at : r.seatedAt,
      completedAt: p.status === 'completed' ? p.at : r.completedAt,
    };
  });
  return changed ? { ...shift, reservations } : shift;
}

/** Entries the synced shift has moved past (a newer version, or the booking is gone). */
export function settled(shift: Shift, pending: ReadonlyMap<string, Optimistic>): string[] {
  const versions = new Map(shift.reservations.map((r) => [r.id, r.lockVersion]));
  return [...pending].filter(([id, p]) => versions.get(id) !== p.lockVersion).map(([id]) => id);
}

/**
 * Shows an action at once and returns how to take it back (when the server refuses), or undefined
 * for an action that waits for the server (no-show, cancel, undo: they ask first anyway).
 */
export type ShowNow = (r: ShiftReservation, action: TransitionAction) => (() => void) | undefined;
export const OptimisticShift = createContext<ShowNow>(() => undefined);
