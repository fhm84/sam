import { daysUntil, formatDate, formatDateTime, formatEventDay, formatLocalTime, fromLocalDateString, fromLocalTimeString, toLocalDateString, toLocalTimeString } from './date.utils';

describe('date.utils', () => {
  it('shows a day in the format of the language, German or British', () => {
    expect(formatDate('2027-03-01', 'de-DE')).toBe('01.03.2027');
    expect(formatDate('2027-03-01', 'en-GB')).toBe('01/03/2027');
    expect(formatDate(undefined, 'de-DE')).toBe('');
  });

  it('shows a point in time in the format of the language, in the browser\'s time zone', () => {
    const instant = new Date(2026, 11, 31, 15, 11).toISOString();
    expect(formatDate(instant, 'de-DE')).toBe('31.12.2026');
    expect(formatDateTime(instant, 'de-DE')).toBe('31.12.2026, 15:11');
    expect(formatDateTime(instant, 'en-GB')).toBe('31/12/2026, 15:11');
    expect(formatDateTime(null, 'en-GB')).toBe('');
  });

  it('turns a picked date into a LocalDate string', () => {
    expect(toLocalDateString(new Date(2027, 2, 31))).toBe('2027-03-31');
    expect(toLocalDateString(new Date(2027, 0, 5))).toBe('2027-01-05');
    // While a year is being typed
    expect(toLocalDateString(new Date(202, 0, 5))).toBe('0202-01-05');
  });

  it('reads a LocalDate string as local midnight', () => {
    const date = fromLocalDateString('2027-03-31')!;
    expect([date.getFullYear(), date.getMonth(), date.getDate(), date.getHours()]).toEqual([2027, 2, 31, 0]);
  });

  it('round-trips', () => {
    expect(toLocalDateString(fromLocalDateString('2026-12-31')!)).toBe('2026-12-31');
  });

  it('turns a picked time into a LocalTime string and back', () => {
    expect(toLocalTimeString(new Date(2027, 2, 31, 9, 5))).toBe('09:05');
    const time = fromLocalTimeString('19:30:00')!;
    expect([time.getHours(), time.getMinutes(), time.getSeconds()]).toEqual([19, 30, 0]);
    expect(fromLocalTimeString(undefined)).toBeNull();
  });

  it('shows a LocalTime without its seconds', () => {
    expect(formatLocalTime('19:30:00')).toBe('19:30');
    expect(formatLocalTime(undefined)).toBe('');
  });

  it('says how far away a day is, and names the day', () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 29, 23, 50) });
    const until = (y: number, m: number, d: number) => daysUntil(toLocalDateString(new Date(y, m, d)), 'de-DE');
    expect([until(2026, 11, 29), until(2026, 11, 30), until(2027, 0, 9), until(2027, 1, 9), until(2027, 2, 29)]).toEqual([
      'heute', 'morgen', 'in 11 Tagen', 'in 6 Wochen', 'in 3 Monaten',
    ]);
    expect(formatEventDay('2026-12-31', 'de-DE')).toBe('Do., 31. Dezember');
    expect(formatEventDay('2027-03-13', 'de-DE')).toBe('Sa., 13. März 2027');
    vi.useRealTimers();
  });

  it('keeps empty values empty', () => {
    expect(fromLocalDateString(undefined)).toBeNull();
    expect(fromLocalDateString(null)).toBeNull();
    expect(fromLocalDateString('')).toBeNull();
  });
});
