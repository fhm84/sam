/** A date picker's value as the server's `LocalDate` (`2027-03-31`), in the browser's own time zone. */
export function toLocalDateString(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * A `LocalDate` from the server (typed `Date` in the generated model, but a `2027-03-31` string on
 * the wire) as a local midnight for a date picker; `new Date('2027-03-31')` would be UTC midnight.
 */
export function fromLocalDateString(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  if (value instanceof Date) return value;
  const [y, m, d] = value.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/**
 * A `LocalDate` from the server for display, e.g. "31.3.2027" (in `locale`, else the browser's);
 * empty for none. Not `new Date(value)`, which reads it as UTC midnight: the day before west of UTC.
 */
export function formatLocalDate(value: Date | string | null | undefined, locale?: string): string {
  return fromLocalDateString(value)?.toLocaleDateString(locale) ?? '';
}

/** Today, as a `LocalDate` string. */
export function todayLocalDateString(): string {
  return toLocalDateString(new Date());
}
