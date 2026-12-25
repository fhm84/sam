import { Clef, Instrumentation } from '../../../model/datamodels';
import { repeatsPart } from '../../../shared/utils/part.utils';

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

/**
 * The parts each row stands for, by row ID; a row without an instrument has none.
 */
export function newParts(rows: readonly PartsRow[], existing: readonly Instrumentation[]): Map<number, NewPart[]> {
  const result = new Map<number, NewPart[]>();
  const planned: NewPart[] = [];
  for (const row of rows) {
    if (!row.instrumentId) continue;
    const parts: NewPart[] = [];
    for (const label of splitLabels(row.labels)) {
      const part: NewPart = { instrumentId: row.instrumentId, label, clef: row.clef };
      if (existing.some((e) => repeatsPart(part, { instrumentId: e.instrument?.id, label: e.partLabel, clef: e.clef }))) part.problem = 'exists';
      else if (planned.some((p) => repeatsPart(part, p))) part.problem = 'repeated';
      else planned.push(part);
      parts.push(part);
    }
    result.set(row.id, parts);
  }
  return result;
}
