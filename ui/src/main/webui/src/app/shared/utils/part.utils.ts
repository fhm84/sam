import { AttachmentType, Clef } from '../../model/datamodels';

/** What names a part of a sheet. */
export interface PartName {
  instrumentId?: string | null;
  label?: string | null;
  clef?: Clef | null;
}

/**
 * The type of a document that goes to parts, unless the user chooses one: a PDF or picture is nearly
 * always the part itself, a recording or MusicXML file isn't.
 */
export function partDocumentType(mimeType: string | undefined): AttachmentType | undefined {
  return mimeType === 'application/pdf' || mimeType?.startsWith('image/') ? 'PART' : undefined;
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

/**
 * A seat's preferred parts in words, best first: "2., else 3., else 1." with {@code otherwise} = "else".
 * Empty without a preference.
 */
export function preferredPartsLabel(numbers: number[] | null | undefined, otherwise: string): string {
  return (numbers ?? []).map((number) => `${number}.`).join(`, ${otherwise} `);
}
