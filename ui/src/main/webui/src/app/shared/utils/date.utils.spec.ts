import { daysUntil, formatEventDay, formatLocalTime, fromLocalDateString, fromLocalTimeString, toLocalDateString, toLocalTimeString } from './date.utils';

describe('date.utils', () => {
  it('turns a picked date into a LocalDate string', () => {
    expect(toLocalDateString(new Date(2027, 2, 31))).toBe('2027-03-31');
    expect(toLocalDateString(new Date(2027, 0, 5))).toBe('2027-01-05');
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
    const until = (y: number, m: number, d: number) => daysUntil(toLocalDateString(new Date(y, m, d)), 'de');
    expect([until(2026, 11, 29), until(2026, 11, 30), until(2027, 0, 9), until(2027, 1, 9), until(2027, 2, 29)]).toEqual([
      'heute', 'morgen', 'in 11 Tagen', 'in 6 Wochen', 'in 3 Monaten',
    ]);
    expect(formatEventDay('2026-12-31', 'de')).toBe('Do., 31. Dezember');
    expect(formatEventDay('2027-03-13', 'de')).toBe('Sa., 13. März 2027');
    vi.useRealTimers();
  });

  it('keeps empty values empty', () => {
    expect(fromLocalDateString(undefined)).toBeNull();
    expect(fromLocalDateString(null)).toBeNull();
    expect(fromLocalDateString('')).toBeNull();
  });
});
