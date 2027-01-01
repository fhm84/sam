import { CoverageStatus, Genre, SheetFilterRequest } from '../../../model/datamodels';
import { DifficultyLevelKey } from '../../../shared/constants';
import { PartCountRow, partCountParams } from '../part-count-filter';

/** What narrows the sheet list besides the text search, the ensemble and the favourites. */
export interface SheetFilters {
  genre: Genre | null;
  /** First letter of the title. */
  letter: string | null;
  difficulties: readonly DifficultyLevelKey[];
  /** Whole minutes, both included. */
  minutesFrom: number | null;
  minutesTo: number | null;
  tags: readonly string[];
  /** A sheet needs all the tags, not just one of them. */
  everyTag: boolean;
  /** How well the chosen ensemble covers the sheet; empty without an ensemble. */
  coverage: readonly CoverageStatus[];
  issuesOnly: boolean;
  /** A day (`2025-01-31`): only sheets not played on it or later, never played ones included. */
  notPlayedSince: string | null;
  /** Rows as edited; those not filled in yet narrow nothing. */
  partCountRows: readonly PartCountRow[];
}

export const NO_FILTERS: SheetFilters = {
  genre: null,
  letter: null,
  difficulties: [],
  minutesFrom: null,
  minutesTo: null,
  tags: [],
  everyTag: false,
  coverage: [],
  issuesOnly: false,
  notPlayedSince: null,
  partCountRows: [],
};

/** The filters in effect, as the server takes them. */
export function filterRequest(filters: SheetFilters): SheetFilterRequest {
  const partCounts = partCountParams(filters.partCountRows);
  return {
    ...(filters.genre && { genre: filters.genre }),
    ...(filters.letter && { titleStartsWith: filters.letter }),
    ...(filters.difficulties.length && { difficulties: [...filters.difficulties] }),
    ...(filters.minutesFrom !== null && { durationMin: filters.minutesFrom * 60 }),
    ...(filters.minutesTo !== null && { durationMax: filters.minutesTo * 60 }),
    ...(filters.tags.length && { tags: [...filters.tags] }),
    ...(filters.tags.length > 1 && filters.everyTag && { tagMatch: 'ALL' as const }),
    ...(filters.coverage.length && { coverageStatuses: [...filters.coverage] }),
    ...(filters.issuesOnly && { hasIssues: true }),
    ...(filters.notPlayedSince && { notPlayedSince: filters.notPlayedSince }),
    ...(partCounts.length && { partCounts }),
  };
}

/** One filter in effect, and the filters that are left without it. */
export type ActiveFilter = { id: string; rest: SheetFilters } & (
  | { kind: 'genre' | 'letter' | 'difficulty' | 'tag' | 'coverage' | 'notPlayed'; value: string }
  | { kind: 'duration'; from: number | null; to: number | null }
  | { kind: 'issues' }
  | { kind: 'partCount'; row: PartCountRow }
);

/** Every filter in effect on its own, in the order of the filter panel. */
export function activeFilters(filters: SheetFilters): ActiveFilter[] {
  const { genre, letter, minutesFrom: from, minutesTo: to } = filters;
  const active: ActiveFilter[] = [];
  if (letter) active.push({ id: 'letter', kind: 'letter', value: letter, rest: { ...filters, letter: null } });
  if (genre) active.push({ id: 'genre', kind: 'genre', value: genre, rest: { ...filters, genre: null } });
  for (const value of filters.difficulties) {
    const difficulties = filters.difficulties.filter((d) => d !== value);
    active.push({ id: `difficulty-${value}`, kind: 'difficulty', value, rest: { ...filters, difficulties } });
  }
  if (from !== null || to !== null) {
    active.push({ id: 'duration', kind: 'duration', from, to, rest: { ...filters, minutesFrom: null, minutesTo: null } });
  }
  for (const value of filters.tags) {
    active.push({ id: `tag-${value}`, kind: 'tag', value, rest: { ...filters, tags: filters.tags.filter((t) => t !== value) } });
  }
  for (const value of filters.coverage) {
    const coverage = filters.coverage.filter((c) => c !== value);
    active.push({ id: `coverage-${value}`, kind: 'coverage', value, rest: { ...filters, coverage } });
  }
  if (filters.issuesOnly) active.push({ id: 'issues', kind: 'issues', rest: { ...filters, issuesOnly: false } });
  if (filters.notPlayedSince) {
    active.push({ id: 'not-played', kind: 'notPlayed', value: filters.notPlayedSince, rest: { ...filters, notPlayedSince: null } });
  }
  filters.partCountRows.forEach((row, index) => {
    if (partCountParams([row]).length) {
      const partCountRows = filters.partCountRows.filter((_, i) => i !== index);
      active.push({ id: `part-count-${index}`, kind: 'partCount', row, rest: { ...filters, partCountRows } });
    }
  });
  return active;
}
