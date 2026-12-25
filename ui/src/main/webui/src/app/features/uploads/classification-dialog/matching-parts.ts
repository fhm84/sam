import { Clef, Instrumentation } from '../../../model/datamodels';

/** What the scan or the form says about a part. */
export interface PartHints {
  /** One instrument, or several that fit equally well (Horn in Bb, Eb and F). */
  instrumentIds: readonly string[];
  /** As printed: "2.", "2. Horn in F", "Solo Trumpet in Bb". */
  label: string;
  clef: Clef | null;
}

/** "2. Horn in F" as `2`, `horn`, `in`, `f`; "2nd" counts as 2. */
const words = (label: string | undefined): string[] =>
  (label ?? '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((word) => word.replace(/^(\d+)(st|nd|rd|th)$/, '$1'));

/**
 * The sheet's parts the hints may mean. One is a match; with several the user has to choose
 * ("3. + 4. Horn", or no number although there are two horns); none means the sheet lacks the part.
 * A clef rules a part out only if both sides name one.
 */
export function matchingParts(parts: readonly Instrumentation[], hints: PartHints): Instrumentation[] {
  const possible = parts.filter(
    (part) =>
      hints.instrumentIds.includes(part.instrument.id!) && (!hints.clef || !part.clef || part.clef === hints.clef),
  );

  // A part whose label is in the printed one, the longest if there are several: "1. Solo" before "1."
  const printed = new Set(words(hints.label));
  const fitting = possible
    .map((part) => ({ part, label: words(part.partLabel) }))
    .filter(({ label }) => label.length > 0 && label.every((word) => printed.has(word)));
  if (fitting.length > 0) {
    const longest = Math.max(...fitting.map(({ label }) => label.length));
    return fitting.filter(({ label }) => label.length === longest).map(({ part }) => part);
  }

  // The scan names a number the sheet doesn't have
  if ([...printed].some((word) => /^\d+$/.test(word))) return [];

  const unlabelled = possible.filter((part) => words(part.partLabel).length === 0);
  return unlabelled.length > 0 ? unlabelled : possible;
}
