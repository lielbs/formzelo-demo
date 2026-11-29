/** What tables_report returns (supabase/migrations/20261129120000_tables_reports.sql). Aggregates only. */

export interface ReportShiftRow {
  date: string;
  serviceKey: string;
  serviceName: string;
  closed: boolean;
  reservations: number;
  coversBooked: number;
  coversServed: number;
  cancelled: number;
  noShows: number;
  completed: number;
  walkIns: number;
  seatMinutesUsed: number;
  seatMinutesAvailable: number;
  openMinutes: number;
  seatedMinutesTotal: number;
  seatedSample: number;
}

export type PartyBucket = '1-2' | '3-4' | '5-6' | '7+';

export interface ReportTable {
  id: string;
  label: string;
  zone: string;
  seats: number;
  active: boolean;
  turns: number;
  covers: number;
  seatedMinutes: number;
}

export interface ReportResult {
  timezone: string;
  from: string;
  to: string;
  byShift: ReportShiftRow[];
  halfHours: { slot: string; bookings: number; covers: number }[];
  partySizes: { bucket: PartyBucket; reservations: number; noShows: number; completed: number; seatedMinutesTotal: number; seatedSample: number }[];
  leadTime: { sameDay: number; days1to2: number; days3to7: number; over7: number };
  cancellations: { total: number; byGuest: number; byStaff: number; other: number; under2h: number; hours2to24: number; over24h: number };
  arrivals: { sample: number; onTime: number; late15to30: number; lateOver30: number };
  tables: ReportTable[];
  combinedVisits: number;
  guests: { visits: number; distinct: number; returning: number; unknown: number };
  waitlist: { joined: number; seated: number; left: number; waitSample: number; avgWaitMinutes: number | null; avgQuotedMinutes: number | null };
  approvals: { manual: number; answered: number; expired: number; avgResponseMinutes: number | null };
  services: { key: string; name: string; durationMinutes: number }[];
}
