import { SheetCollection } from '../../model/datamodels';
import { toLocalDateString } from '../../shared/utils/date.utils';

/** How many pieces the collection has: text blocks and intervals are items, but no pieces. */
export function pieceCount(collection: SheetCollection): number {
  return (collection.items ?? []).filter((item) => item.type === 'SHEET').length;
}

/**
 * Whether the collection is in the performance history (ADR-0025, as the server decides it): a past
 * setlist with pieces, unless it is a draft.
 */
export function isPerformance(collection: SheetCollection): boolean {
  return (
    collection.type === 'SETLIST'
    && collection.visibility !== 'PRIVATE'
    && !!collection.date
    && String(collection.date) < toLocalDateString(new Date())
    && pieceCount(collection) > 0
  );
}
