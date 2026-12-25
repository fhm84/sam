import {
  AttachmentType,
  CreateInstrumentation,
  DocumentDownload,
  DocumentsAssignRequest,
  Instrumentation,
} from '../../../model/datamodels';
import { PartName, repeatsPart } from '../../../shared/utils/part.utils';

/** Target ID that stands for the sheet itself, beside the IDs of its parts. */
export const SHEET_ITSELF = 'sheet';

/** Where one document goes. */
export interface AssignRow {
  doc: DocumentDownload;
  /** IDs of the sheet's parts, {@link SHEET_ITSELF} for the sheet. */
  targets: string[];
  /** A part the sheet doesn't have yet, in addition to `targets`. */
  newPart: CreateInstrumentation | null;
  type: AttachmentType | null;
}

/** Why a row can't be assigned yet. */
export type RowProblem = 'noTarget' | 'noInstrument' | 'exists';

const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/** A row per document, by file name with numbers in order ("Horn 2" before "Horn 10"). */
export function rowsFor(docs: readonly DocumentDownload[]): AssignRow[] {
  return [...docs]
    .sort((a, b) => byName.compare(a.filename ?? '', b.filename ?? ''))
    .map((doc) => ({ doc, targets: [], newPart: null, type: null }));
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
      attachmentType: row.type ?? undefined,
    })),
  };
}
