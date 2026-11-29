/** A synthetic tables_report result for tests and the mock server (no real venue data). */
import type { ReportResult, ReportShiftRow } from './reportTypes';

export function shiftRow(date: string, extra: Partial<ReportShiftRow> = {}): ReportShiftRow {
  return {
    date, serviceKey: 'dinner', serviceName: 'ערב', closed: false, reservations: 10, coversBooked: 30, coversServed: 26,
    cancelled: 1, noShows: 0, completed: 9, walkIns: 1, seatMinutesUsed: 2400, seatMinutesAvailable: 4000, openMinutes: 330,
    seatedMinutesTotal: 9 * 95, seatedSample: 9, ...extra,
  };
}

export function emptyReport(from: string, to: string, extra: Partial<ReportResult> = {}): ReportResult {
  return {
    timezone: 'Asia/Jerusalem', from, to, byShift: [], halfHours: [], partySizes: [],
    leadTime: { sameDay: 0, days1to2: 0, days3to7: 0, over7: 0 },
    cancellations: { total: 0, byGuest: 0, byStaff: 0, other: 0, under2h: 0, hours2to24: 0, over24h: 0 },
    arrivals: { sample: 0, onTime: 0, late15to30: 0, lateOver30: 0 },
    tables: [], combinedVisits: 0,
    guests: { visits: 0, distinct: 0, returning: 0, unknown: 0 },
    waitlist: { joined: 0, seated: 0, left: 0, waitSample: 0, avgWaitMinutes: null, avgQuotedMinutes: null },
    approvals: { manual: 0, answered: 0, expired: 0, avgResponseMinutes: null },
    services: [{ key: 'dinner', name: 'ערב', durationMinutes: 105 }],
    ...extra,
  };
}
