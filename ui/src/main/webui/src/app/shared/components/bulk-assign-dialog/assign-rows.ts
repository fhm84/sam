import {
  AttachmentType,
  CreateInstrumentation,
  DocumentDownload,
  DocumentsAssignRequest,
  Instrumentation,
  SheetClassification,
} from '../../../model/datamodels';
import { partDocumentType, PartName, repeatsPart } from '../../utils/part.utils';
import { matchingParts } from '../../utils/matching-parts';

/** Target ID that stands for the sheet itself, beside the IDs of its parts. */
export const SHEET_ITSELF = 'sheet';

/** Where a document probably belongs. */
export interface Suggestion {
  /** Read from the file name, or from the document by the AI. */
  source: 'name' | 'ai';
  targets: string[];
  newPart: CreateInstrumentation | null;
  /** Parts that fit equally well: the user picks one. */
  choices: Instrumentation[];
  /** Whether it needs no second look. */
  sure: boolean;
}

/** Where one document goes. */
export interface AssignRow {
  doc: DocumentDownload;
  /** IDs of the sheet's parts, {@link SHEET_ITSELF} for the sheet. */
  targets: string[];
  /** A part the sheet doesn't have yet, in addition to `targets`. */
  newPart: CreateInstrumentation | null;
  /** The type the user chose; {@link typeOf} also knows the one that fits the target. */
  type: AttachmentType | null;
  /** What `targets` and `newPart` were filled with, until the user changes them. */
  suggestion: Suggestion | null;
}

/** Why a row can't be assigned yet. */
export type RowProblem = 'noTarget' | 'noInstrument' | 'exists';

const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/** A row per document, by file name with numbers in order ("Horn 2" before "Horn 10"). */
export function rowsFor(docs: readonly DocumentDownload[]): AssignRow[] {
  return [...docs]
    .sort((a, b) => byName.compare(a.filename ?? '', b.filename ?? ''))
    .map((doc) => ({ doc, targets: [], newPart: null, type: null, suggestion: null }));
}

export const isOpen = (row: AssignRow): boolean => row.targets.length === 0 && !row.newPart;

/** The row's document type: the user's choice, else the one of a document that goes to parts only. */
export function typeOf(row: AssignRow): AttachmentType | null {
  const partsOnly = !isOpen(row) && !row.targets.includes(SHEET_ITSELF);
  return row.type ?? ((partsOnly && partDocumentType(row.doc.mimeType)) || null);
}

/** Fills in a suggestion, but never over a choice of the user. */
export function withSuggestion(row: AssignRow, suggestion: Suggestion | null): AssignRow {
  if (!suggestion || !isOpen(row)) return row;
  return { ...row, targets: suggestion.targets, newPart: suggestion.newPart, suggestion };
}

/** For another sheet, which has other parts: document type and the user's own new part still hold. */
export function withoutTargets(row: AssignRow): AssignRow {
  return { ...row, targets: [], newPart: row.suggestion ? null : row.newPart, suggestion: null };
}

/** What the AI read in the document, as a suggestion for this sheet; `null` if it is no help. */
export function suggestFromAnalysis(result: SheetClassification, parts: readonly Instrumentation[]): Suggestion | null {
  const read = result.suggested;
  if (!read) return null;
  const base: Suggestion = { source: 'ai', targets: [], newPart: null, choices: [], sure: false };
  // Without one instrument of the catalogue, those that fit equally well; none for an unknown name
  const candidates = read.instrumentName ? [] : (result.instrumentCandidates ?? []);
  const instrumentIds = read.instrumentId
    ? [read.instrumentId]
    : candidates.filter((c) => c.score === candidates[0].score).map((c) => c.id!);
  const found = matchingParts(parts, { instrumentIds, label: read.partLabel ?? '', clef: read.clef ?? null });
  if (found.length === 1) return { ...base, targets: [found[0].id!] };
  if (found.length > 1) return { ...base, choices: found };
  if (!read.instrumentId) return null;
  return {
    ...base,
    newPart: { instrumentId: read.instrumentId, partLabel: read.partLabel || undefined, clef: read.clef ?? undefined },
  };
}

const nameOf = (part: CreateInstrumentation): PartName => ({ ...part, label: part.partLabel });

/** The part of the sheet that the row's new part would repeat. */
export function repeatedPart(row: AssignRow, parts: readonly Instrumentation[]): Instrumentation | undefined {
  const { newPart } = row;
  if (!newPart?.instrumentId) return undefined;
  return parts.find((p) =>
    repeatsPart(nameOf(newPart), { instrumentId: p.instrument.id, label: p.partLabel, clef: p.clef }),
  );
}

export function rowProblem(row: AssignRow, parts: readonly Instrumentation[]): RowProblem | null {
  if (!row.newPart) return row.targets.length > 0 ? null : 'noTarget';
  if (!row.newPart.instrumentId) return 'noInstrument';
  return repeatedPart(row, parts) ? 'exists' : null;
}

export function assignRequest(sheetId: string, rows: readonly AssignRow[]): DocumentsAssignRequest {
  const newParts: CreateInstrumentation[] = [];
  // The server creates equal new parts once; "3" and "3." in two rows mean one part, too
  const shared = (part: CreateInstrumentation): CreateInstrumentation => {
    const known = newParts.find((p) => repeatsPart(nameOf(part), nameOf(p)));
    if (known) return known;
    const added = { ...part, partLabel: part.partLabel?.trim() || undefined };
    newParts.push(added);
    return added;
  };
  return {
    sheetId,
    documents: rows.map((row) => ({
      documentId: row.doc.id,
      sheetLevel: row.targets.includes(SHEET_ITSELF),
      instrumentationIds: row.targets.filter((id) => id !== SHEET_ITSELF),
      newInstrumentation: row.newPart ? shared(row.newPart) : undefined,
      attachmentType: typeOf(row) ?? undefined,
    })),
  };
}
