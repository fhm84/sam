import { Clef } from '../../model/datamodels';

/** What names a part of a sheet. */
export interface PartName {
  instrumentId?: string | null;
  label?: string | null;
  clef?: Clef | null;
}

/** "1" and "1." or "Solo" and "solo" name the same part. */
const labelKey = (label: string | null | undefined) => (label ?? '').trim().toLowerCase().replace(/\.$/, '');

/**
 * Whether a new part repeats another. The same part in another clef is a part of its own, but one
 * without a clef repeats any part of its name.
 */
export function repeatsPart(part: PartName, other: PartName): boolean {
  return (
    part.instrumentId === other.instrumentId &&
    labelKey(part.label) === labelKey(other.label) &&
    (!part.clef || part.clef === other.clef)
  );
}
