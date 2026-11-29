import { describe, expect, it } from 'vitest';
import { csvName, shiftsCsv, tablesCsv, toCsv } from './csv';
import { emptyReport, shiftRow } from './reportFixture';

describe('report CSV', () => {
  it('starts with a BOM and uses CRLF lines', () => {
    const csv = toCsv([['a', 'b'], [1, 2]]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.slice(1)).toBe('a,b\r\n1,2\r\n');
  });
  it('quotes commas, quotes and new lines, and keeps empty cells empty', () => {
    expect(toCsv([['ערב, מרפסת', 'אמר "כן"', 'שורה\nשנייה', null, undefined, Number.NaN]]).slice(1))
      .toBe('"ערב, מרפסת","אמר ""כן""","שורה\nשנייה",,,\r\n');
  });
  it('never lets a spreadsheet read text as a formula', () => {
    expect(toCsv([['=HYPERLINK("x")', '+1', '-2', '@SUM(A1)']]).slice(1)).toBe(`"'=HYPERLINK(""x"")","'+1","'-2","'@SUM(A1)"\r\n`);
    expect(toCsv([[-2]]).slice(1)).toBe('-2\r\n');
  });
  it('writes one row per date and service with Hebrew headers', () => {
    const csv = shiftsCsv(emptyReport('2026-11-24', '2026-11-24', { byShift: [shiftRow('2026-11-24'), shiftRow('2026-11-24', { serviceName: 'צהריים', closed: true, seatMinutesAvailable: 0, seatedSample: 0 })] }));
    const lines = csv.slice(1).trimEnd().split('\r\n');
    expect(lines[0]).toBe('תאריך,יום,משמרת,סגור,הזמנות,סועדים שהוזמנו,סועדים שהושבו,ביטולים,לא הגיעו,מזדמנים,תפוסה %,זמן ישיבה ממוצע (דקות)');
    expect(lines[1]).toBe('2026-11-24,שלישי,ערב,,10,30,26,1,0,1,60,95');
    expect(lines[2]).toBe('2026-11-24,שלישי,צהריים,כן,10,30,26,1,0,1,,');
  });
  it('writes tables without any guest data', () => {
    const csv = tablesCsv(emptyReport('2026-11-24', '2026-11-24', { tables: [{ id: 'x', label: '12', zone: 'מרפסת', seats: 8, active: true, turns: 3, covers: 20, seatedMinutes: 275 }] }));
    expect(csv.slice(1).split('\r\n')[1]).toBe('12,מרפסת,8,כן,3,20,4.6');
  });
  it('names files in ASCII', () => {
    expect(csvName('week', '2026-11-22', 'shifts')).toBe('formangle-week-2026-11-22.csv');
    expect(csvName('month', '2026-10-01', 'tables')).toBe('formangle-month-2026-10-01-tables.csv');
  });
});
