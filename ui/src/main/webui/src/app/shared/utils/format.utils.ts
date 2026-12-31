import type { FormatLocale } from '../../core/translation.service';

/** Builds a human-readable instrument label including transposition when present. */
export function instrumentLabel(i: { name: string; displayName?: string; transposition?: string }): string {
  const name = i.displayName || i.name;
  return i.transposition ? `${name} (${i.transposition})` : name;
}

/**
 * A part's name wherever the app shows one: the instrument with its transposition, plus the part
 * label ("Euphonium (Bb) · 1."), so variants of one instrument stay apart.
 */
export function partLabel(part: {
  instrument?: { name: string; displayName?: string; transposition?: string };
  partLabel?: string;
}): string {
  return withPartLabel(part.instrument ? instrumentLabel(part.instrument) : '', part.partLabel);
}

/** {@link partLabel} for an instrument whose name is already put together. */
export function withPartLabel(instrument: string | undefined, label: string | undefined): string {
  return [instrument, label].filter(Boolean).join(' · ');
}

/** The time since `date` in words, e.g. "vor 2 Tagen" / "2 days ago"; `null` within the first minute. */
export function timeAgo(date: Date, locale: FormatLocale): string | null {
  const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (seconds < 60) return null;
  const words = new Intl.RelativeTimeFormat(locale);
  if (seconds < 3600) return words.format(-Math.floor(seconds / 60), 'minute');
  if (seconds < 86400) return words.format(-Math.floor(seconds / 3600), 'hour');
  return words.format(-Math.floor(seconds / 86400), 'day');
}

/** A file's size, e.g. "1,5 MB" or "1.5 MB". Templates use the `fileSize` pipe. */
export function formatSize(bytes: number | null | undefined, locale: FormatLocale): string {
  if (bytes == null || bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  const digits = i > 0 ? 1 : 0;
  const size = (bytes / Math.pow(1024, i)).toLocaleString(locale, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return `${size} ${units[i]}`;
}

/** Formats an ISO 8601 duration string (e.g. "PT3M30S") as "3:30" / "1:03:30". */
export function formatDuration(iso: unknown): string {
  if (!iso || typeof iso !== 'string') return '';
  const match = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?/);
  if (!match) return iso;
  const h = parseInt(match[1] ?? '0', 10);
  const m = parseInt(match[2] ?? '0', 10);
  const s = Math.round(parseFloat(match[3] ?? '0'));
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** The whole minutes of an ISO 8601 duration ("PT1H20M" is 80); `null` for none. */
export function durationMinutes(iso: unknown): number | null {
  if (!iso || typeof iso !== 'string') return null;
  const match = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?/);
  return match ? Number(match[1] ?? 0) * 60 + Number(match[2] ?? 0) : null;
}

/** An ISO 8601 duration ("PT1M30S" is 90) in seconds; `null` for none. */
export function durationSeconds(iso: unknown): number | null {
  if (!iso || typeof iso !== 'string') return null;
  const match = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)(?:\.\d+)?S)?$/);
  return match ? Number(match[1] ?? 0) * 3600 + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0) : null;
}
