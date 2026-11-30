import { SheetCollection } from '../../model/datamodels';

/**
 * Whether the user may change the collection (ADR-0021; the server decides again on every write):
 * the music librarian and the admin every one, a conductor those of ensembles they conduct and
 * their own drafts. A private collection a non-librarian can see at all is their own draft.
 */
export function mayEditCollection(
  collection: SheetCollection | null | undefined,
  canWrite: boolean,
  conductorOf: ReadonlySet<string>,
): boolean {
  if (!collection) return false;
  if (canWrite) return true;
  if (conductorOf.size === 0) return false;
  if (collection.ensembleId) return conductorOf.has(collection.ensembleId as unknown as string);
  return collection.visibility === 'PRIVATE';
}
