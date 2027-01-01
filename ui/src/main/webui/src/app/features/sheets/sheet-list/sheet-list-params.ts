import { ParamMap, Params } from '@angular/router';
import { COVERAGE_STATUSES, DIFFICULTY_LEVELS, GENRES } from '../../../shared/constants';
import { fromLocalDateString, toLocalDateString } from '../../../shared/utils/date.utils';
import { partCountParams, partCountRowsOf } from '../part-count-filter';
import { SheetFilters } from './sheet-filters';

/** Page sizes the list offers; the first one is the default. */
export const ROWS_PER_PAGE = [20, 50, 100];

/** The orders the list offers: a sort field of the server, `-` in front for descending. The first one is the default. */
export const SHEET_SORTS = [
  'title',
  '-title',
  'composer',
  '-composer',
  'difficultyLevel',
  '-difficultyLevel',
  'duration',
  '-duration',
  'yearOfComposition',
  '-yearOfComposition',
  '-lastPlayed',
  'lastPlayed',
] as const;
export type SheetSort = (typeof SHEET_SORTS)[number];

/** What the address of the sheet list keeps, so going back to it and reloading show the same list. */
export interface SheetListState {
  query: string;
  filters: SheetFilters;
  ensembleId: string | null;
  favoritesOnly: boolean;
  sort: SheetSort;
  /** Zero-based; the address counts from 1. */
  page: number;
  rows: number;
  /** The sheet open in the side panel. */
  openSheetId: string | null;
}

/** The query parameters for a state; whatever is at its default is left out. */
export function toQueryParams(state: SheetListState): Params {
  const { filters } = state;
  const partCounts = partCountParams(filters.partCountRows);
  return {
    ...(state.query && { q: state.query }),
    ...(filters.tags.length && { tag: [...filters.tags] }),
    ...(filters.tags.length > 1 && filters.everyTag && { tagMatch: 'all' }),
    ...(filters.genre && { genre: filters.genre }),
    ...(filters.letter && { letter: filters.letter }),
    ...(filters.difficulties.length && { difficulty: [...filters.difficulties] }),
    ...(filters.minutesFrom !== null && { minutesFrom: String(filters.minutesFrom) }),
    ...(filters.minutesTo !== null && { minutesTo: String(filters.minutesTo) }),
    ...(state.ensembleId && { ensemble: state.ensembleId }),
    ...(filters.coverage.length && { coverage: [...filters.coverage] }),
    ...(filters.issuesOnly && { issues: 'true' }),
    ...(filters.notPlayedSince && { notPlayedSince: filters.notPlayedSince }),
    ...(state.favoritesOnly && { favorites: 'true' }),
    ...(partCounts.length && { partCount: partCounts }),
    ...(state.sort !== SHEET_SORTS[0] && { sort: state.sort }),
    ...(state.page > 0 && { page: String(state.page + 1) }),
    ...(state.rows !== ROWS_PER_PAGE[0] && { size: String(state.rows) }),
    ...(state.openSheetId && { sheet: state.openSheetId }),
  };
}

/** The state an address stands for; values the list doesn't know count as not set. */
export function fromQueryParams(params: ParamMap): SheetListState {
  const page = Number(params.get('page'));
  const rows = Number(params.get('size'));
  const ensembleId = params.get('ensemble') || null;
  const tags = [...new Set(params.getAll('tag').filter(Boolean))];
  return {
    query: params.get('q')?.trim() ?? '',
    filters: {
      genre: GENRES.find((genre) => genre === params.get('genre')) ?? null,
      letter: params.get('letter') || null,
      difficulties: DIFFICULTY_LEVELS.filter((level) => params.getAll('difficulty').includes(level)),
      minutesFrom: minutes(params.get('minutesFrom')),
      minutesTo: minutes(params.get('minutesTo')),
      tags,
      everyTag: tags.length > 1 && params.get('tagMatch') === 'all',
      // Of an ensemble, or of none
      coverage: ensembleId ? COVERAGE_STATUSES.filter((status) => params.getAll('coverage').includes(status)) : [],
      issuesOnly: params.get('issues') === 'true',
      notPlayedSince: day(params.get('notPlayedSince')),
      partCountRows: partCountRowsOf(params.getAll('partCount')),
    },
    ensembleId,
    favoritesOnly: params.get('favorites') === 'true',
    sort: SHEET_SORTS.find((sort) => sort === params.get('sort')) ?? SHEET_SORTS[0],
    page: Number.isInteger(page) && page > 0 ? page - 1 : 0,
    rows: ROWS_PER_PAGE.includes(rows) ? rows : ROWS_PER_PAGE[0],
    openSheetId: params.get('sheet') || null,
  };
}

/** A day as the address writes it, `2025-01-31`; `null` for anything else. */
function day(value: string | null): string | null {
  const date = fromLocalDateString(value);
  return date && toLocalDateString(date) === value ? value : null;
}

function minutes(value: string | null): number | null {
  return value !== null && /^\d{1,3}$/.test(value) ? Number(value) : null;
}
