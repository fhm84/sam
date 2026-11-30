import { mayEditCollection } from './collection-access';

describe('mayEditCollection', () => {
  const conducts = new Set(['ens-1']);
  const col = (ensembleId?: string, visibility: 'WHOLE_ENSEMBLE' | 'ADMINS_ONLY' | 'PRIVATE' = 'ADMINS_ONLY') =>
    ({ name: 'x', ensembleId: ensembleId as any, visibility });

  it('lets librarian and admin change every collection', () => {
    expect(mayEditCollection(col('ens-9'), true, new Set())).toBe(true);
  });

  it('lets a conductor change their ensembles’ collections and their own drafts only', () => {
    expect(mayEditCollection(col('ens-1'), false, conducts)).toBe(true);
    expect(mayEditCollection(col('ens-9', 'WHOLE_ENSEMBLE'), false, conducts)).toBe(false);
    expect(mayEditCollection(col(undefined, 'PRIVATE'), false, conducts)).toBe(true);
    expect(mayEditCollection(col(undefined, 'ADMINS_ONLY'), false, conducts)).toBe(false);
  });

  it('lets a plain member change nothing', () => {
    expect(mayEditCollection(col('ens-1'), false, new Set())).toBe(false);
    expect(mayEditCollection(null, true, conducts)).toBe(false);
  });
});
