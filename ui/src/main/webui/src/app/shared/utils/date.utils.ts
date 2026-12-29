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

/** A time picker's value as the server's `LocalTime` (`19:30`), in the browser's own time zone. */
export function toLocalTimeString(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/** A `LocalTime` from the server (`19:30:00`) as that time today, for a time picker. */
export function fromLocalTimeString(value: string | null | undefined): Date | null {
  if (!value) return null;
  const [hours, minutes] = value.split(':').map(Number);
  const date = new Date();
  date.setHours(hours, minutes, 0, 0);
  return date;
}

/** A `LocalTime` from the server for display, e.g. "19:30"; empty for none. */
export function formatLocalTime(value: string | null | undefined): string {
  return value?.slice(0, 5) ?? '';
}

/** Today, as a `LocalDate` string. */
export function todayLocalDateString(): string {
  return toLocalDateString(new Date());
}

/** A day as in a programme: "Sa., 14. März", with the year when it isn't this one; empty for none. */
export function formatEventDay(value: Date | string | null | undefined, locale: string): string {
  const day = fromLocalDateString(value);
  if (!day) return '';
  const year = day.getFullYear() === new Date().getFullYear() ? undefined : 'numeric';
  return day.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'long', year });
}

/** How far away a coming day is, e.g. "morgen", "in 11 Tagen", "in 6 Wochen", "in 3 Monaten". */
export function daysUntil(value: Date | string, locale: string): string {
  const words = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  const today = fromLocalDateString(todayLocalDateString())!;
  // Rounded: a change of the clocks in between makes a day shorter or longer
  const days = Math.round((fromLocalDateString(value)!.getTime() - today.getTime()) / 86_400_000);
  if (days < 28) return words.format(days, 'day');
  if (days < 60) return words.format(Math.round(days / 7), 'week');
  return words.format(Math.round(days / 30.4), 'month');
}
