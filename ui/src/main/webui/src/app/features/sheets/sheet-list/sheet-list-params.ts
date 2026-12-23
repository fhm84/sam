import { ParamMap, Params } from '@angular/router';
import { Genre } from '../../../model/datamodels';
import { GENRES } from '../../../shared/constants';
import { PartCountRow, partCountParams, partCountRowsOf } from '../part-count-filter';

/** Page sizes the list offers; the first one is the default. */
export const ROWS_PER_PAGE = [20, 50, 100];

/** What the address of the sheet list keeps, so going back to it and reloading show the same list. */
export interface SheetListState {
  query: string;
  tag: string | null;
  genre: Genre | null;
  letter: string | null;
  ensembleId: string | null;
  favoritesOnly: boolean;
  partCountRows: PartCountRow[];
  /** Zero-based; the address counts from 1. */
  page: number;
  rows: number;
  /** The sheet open in the side panel. */
  openSheetId: string | null;
}

/** The query parameters for a state; whatever is at its default is left out. */
export function toQueryParams(state: SheetListState): Params {
  const partCounts = partCountParams(state.partCountRows);
  return {
    ...(state.query && { q: state.query }),
    ...(state.tag && { tag: state.tag }),
    ...(state.genre && { genre: state.genre }),
    ...(state.letter && { letter: state.letter }),
    ...(state.ensembleId && { ensemble: state.ensembleId }),
    ...(state.favoritesOnly && { favorites: 'true' }),
    ...(partCounts.length && { partCount: partCounts }),
    ...(state.page > 0 && { page: String(state.page + 1) }),
    ...(state.rows !== ROWS_PER_PAGE[0] && { size: String(state.rows) }),
    ...(state.openSheetId && { sheet: state.openSheetId }),
  };
}

/** The state an address stands for; values the list doesn't know count as not set. */
export function fromQueryParams(params: ParamMap): SheetListState {
  const page = Number(params.get('page'));
  const rows = Number(params.get('size'));
  return {
    query: params.get('q')?.trim() ?? '',
    tag: params.get('tag') || null,
    genre: GENRES.find((genre) => genre === params.get('genre')) ?? null,
    letter: params.get('letter') || null,
    ensembleId: params.get('ensemble') || null,
    favoritesOnly: params.get('favorites') === 'true',
    partCountRows: partCountRowsOf(params.getAll('partCount')),
    page: Number.isInteger(page) && page > 0 ? page - 1 : 0,
    rows: ROWS_PER_PAGE.includes(rows) ? rows : ROWS_PER_PAGE[0],
    openSheetId: params.get('sheet') || null,
  };
}
