import { convertToParamMap } from '@angular/router';

import { NO_FILTERS } from './sheet-filters';
import { fromQueryParams, SheetListState, toQueryParams } from './sheet-list-params';

const DEFAULTS: SheetListState = {
  query: '',
  filters: NO_FILTERS,
  ensembleId: null,
  favoritesOnly: false,
  sort: 'title',
  page: 0,
  rows: 20,
  openSheetId: null,
};

describe('sheet list address', () => {
  it('is empty for the plain list', () => {
    expect(toQueryParams(DEFAULTS)).toEqual({});
    expect(fromQueryParams(convertToParamMap({}))).toEqual(DEFAULTS);
  });

  it('brings back everything it was made from', () => {
    const state: SheetListState = {
      query: 'radetzky',
      filters: {
        genre: 'MARCH',
        letter: 'R',
        difficulties: ['EASY', 'DIFFICULT'],
        minutesFrom: 0,
        minutesTo: 5,
        tags: ['polka', 'advent'],
        everyTag: true,
        coverage: ['PLAYABLE', 'INCOMPLETE'],
        issuesOnly: true,
        notPlayedSince: '2025-01-31',
        partCountRows: [
          { instrument: 'HORN_F', comparison: 'EQ', parts: 4 },
          { instrument: 'OBOE', comparison: 'LTE', parts: 0 },
        ],
      },
      ensembleId: 'e1',
      favoritesOnly: true,
      sort: '-composer',
      page: 2,
      rows: 50,
      openSheetId: 's1',
    };
    const params = toQueryParams(state);
    expect(params['page']).toBe('3');
    expect(fromQueryParams(convertToParamMap(params))).toEqual(state);
  });

  it('leaves out part count rows that are not filled in', () => {
    const partCountRows = [{ instrument: null, comparison: 'EQ' as const, parts: 1 }];
    expect(toQueryParams({ ...DEFAULTS, filters: { ...NO_FILTERS, partCountRows } })).toEqual({});
  });

  it('ignores values the list does not know', () => {
    const params = { genre: 'NOISE', page: '-3', size: '7000', favorites: 'maybe', partCount: ['HORN', 'HORN:ABOUT:4'],
      difficulty: 'TRICKY', minutesFrom: '-1', minutesTo: '1e2', sort: 'publisher', issues: '1', notPlayedSince: '2025-02-30', tag: '', ensemble: '', coverage: 'COMPLETE' };
    expect(fromQueryParams(convertToParamMap(params))).toEqual(DEFAULTS);
    expect(fromQueryParams(convertToParamMap({ page: 'x' })).page).toBe(0);
  });
});
