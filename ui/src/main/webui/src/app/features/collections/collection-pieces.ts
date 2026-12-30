import { SheetCollection } from '../../model/datamodels';

/** How many pieces the collection has: text blocks and intervals are items, but no pieces. */
export function pieceCount(collection: SheetCollection): number {
  return (collection.items ?? []).filter((item) => item.type === 'SHEET').length;
}
