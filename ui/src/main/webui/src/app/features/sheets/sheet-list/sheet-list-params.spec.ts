import { convertToParamMap } from '@angular/router';

import { fromQueryParams, SheetListState, toQueryParams } from './sheet-list-params';

const DEFAULTS: SheetListState = {
  query: '',
  tag: null,
  genre: null,
  letter: null,
  ensembleId: null,
  favoritesOnly: false,
  partCountRows: [],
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
      tag: 'polka',
      genre: 'MARCH',
      letter: 'R',
      ensembleId: 'e1',
      favoritesOnly: true,
      partCountRows: [
        { instrument: 'HORN_F', comparison: 'EQ', parts: 4 },
        { instrument: 'OBOE', comparison: 'LTE', parts: 0 },
      ],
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
    expect(toQueryParams({ ...DEFAULTS, partCountRows })).toEqual({});
  });

  it('ignores values the list does not know', () => {
    const params = { genre: 'NOISE', page: '-3', size: '7000', favorites: 'maybe', partCount: ['HORN', 'HORN:ABOUT:4'] };
    expect(fromQueryParams(convertToParamMap(params))).toEqual(DEFAULTS);
    expect(fromQueryParams(convertToParamMap({ page: 'x' })).page).toBe(0);
  });
});
