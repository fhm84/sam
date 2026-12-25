import { Clef, Instrumentation } from '../../../model/datamodels';

/** One row of the table: an instrument and the labels of its parts as typed ("1., 2., 3."). */
export interface PartsRow {
  /** Tells the rows apart while they are edited. */
  id: number;
  instrumentId: string | null;
  labels: string;
  clef: Clef | null;
}

/** A part a row stands for; one with a `problem` is shown, but not saved. */
export interface NewPart {
  instrumentId: string;
  label: string;
  clef: Clef | null;
  /** The sheet has this part already, or the table names it twice. */
  problem?: 'exists' | 'repeated';
}

export const isEmptyRow = (row: PartsRow): boolean => !row.instrumentId && !row.labels.trim() && !row.clef;

/** "1., 2., 3." as three labels. No label at all stands for one part without a label. */
export function splitLabels(labels: string): string[] {
  const found = labels.split(/[,;]/).map((label) => label.trim()).filter(Boolean);
  return found.length > 0 ? found : [''];
}

/** "1" and "1." or "Solo" and "solo" name the same part. */
const labelKey = (label: string | undefined) => (label ?? '').trim().toLowerCase().replace(/\.$/, '');

/**
 * The parts each row stands for, by row ID; a row without an instrument has none. The same part in
 * another clef is a part of its own, but one without a clef repeats any part of its name.
 */
export function newParts(rows: readonly PartsRow[], existing: readonly Instrumentation[]): Map<number, NewPart[]> {
  const matches = (part: NewPart, instrumentId?: string, label?: string, clef?: Clef | null) =>
    part.instrumentId === instrumentId &&
    labelKey(part.label) === labelKey(label) &&
    (!part.clef || part.clef === clef);

  const result = new Map<number, NewPart[]>();
  const planned: NewPart[] = [];
  for (const row of rows) {
    if (!row.instrumentId) continue;
    const parts: NewPart[] = [];
    for (const label of splitLabels(row.labels)) {
      const part: NewPart = { instrumentId: row.instrumentId, label, clef: row.clef };
      if (existing.some((e) => matches(part, e.instrument?.id, e.partLabel, e.clef))) part.problem = 'exists';
      else if (planned.some((p) => matches(part, p.instrumentId, p.label, p.clef))) part.problem = 'repeated';
      else planned.push(part);
      parts.push(part);
    }
    result.set(row.id, parts);
  }
  return result;
}
