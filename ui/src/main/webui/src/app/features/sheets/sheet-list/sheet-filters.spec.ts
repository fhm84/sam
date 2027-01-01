import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';

import { TranslationParams, TranslationService } from '../../../core/translation.service';
import { ActiveFilters } from './active-filters/active-filters';
import { SheetFilterPanel } from './sheet-filter-panel/sheet-filter-panel';
import { activeFilters, filterRequest, NO_FILTERS, SheetFilters } from './sheet-filters';

const HORNS = { instrument: 'HORN_F', comparison: 'GTE', parts: 4 } as const;
const UNFINISHED = { instrument: null, comparison: 'EQ', parts: 1 } as const;
const EVERYTHING: SheetFilters = {
  genre: 'MARCH',
  letter: 'R',
  difficulties: ['EASY', 'MEDIUM'],
  minutesFrom: 3,
  minutesTo: 5,
  tags: ['advent'],
  everyTag: true,
  coverage: ['PLAYABLE'],
  issuesOnly: true,
  notPlayedSince: '2025-01-31',
  partCountRows: [UNFINISHED, HORNS],
};

function setup() {
  TestBed.configureTestingModule({
    providers: [
      provideNoopAnimations(),
      {
        provide: TranslationService,
        useValue: { formatLocale: () => 'de-DE', t: (k: string, params?: TranslationParams) => (params ? `${k} ${JSON.stringify(params)}` : k) },
      },
    ],
  });
}

describe('sheet filters', () => {
  it('ask the server for nothing when there are none', () => {
    expect(filterRequest(NO_FILTERS)).toEqual({});
    expect(activeFilters(NO_FILTERS)).toEqual([]);
  });

  it('count a duration from 0 minutes, and "every tag" only for several', () => {
    expect(filterRequest({ ...NO_FILTERS, minutesFrom: 0 })).toEqual({ durationMin: 0 });
    expect(filterRequest(EVERYTHING).tagMatch).toBeUndefined();
    expect(filterRequest({ ...EVERYTHING, tags: ['a', 'b'] }).tagMatch).toBe('ALL');
  });

  it('leave nothing in effect once each one is taken away', () => {
    let filters = EVERYTHING;
    for (let left = activeFilters(filters); left.length; left = activeFilters(filters)) {
      filters = left[0].rest;
      expect(activeFilters(filters)).toHaveLength(left.length - 1);
    }
    expect(filterRequest(filters)).toEqual({});
    // A row being filled in stays
    expect(filters.partCountRows).toEqual([UNFINISHED]);
  });

  it('show as chips that take one of them away', () => {
    setup();
    const fixture = TestBed.createComponent(ActiveFilters);
    fixture.componentRef.setInput('filters', EVERYTHING);
    fixture.componentRef.setInput('instruments', [{ id: 'HORN_F', name: 'Horn', transposition: 'F' }]);
    const changes: SheetFilters[] = [];
    fixture.componentInstance.filtersChange.subscribe((f) => changes.push(f));
    fixture.detectChanges();
    const chips = [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('[data-testid^="chip-"]')];

    expect(chips.map((chip) => chip.textContent!.trim())).toEqual([
      'sheets.filters.chips.letter {"letter":"R"}',
      'sheets.genres.MARCH',
      'sheets.difficultyLevels.EASY',
      'sheets.difficultyLevels.MEDIUM',
      'sheets.filters.chips.minutes {"from":3,"to":5}',
      '#advent',
      'sheets.filters.chips.coverage {"status":"sheets.coverage.status.PLAYABLE"}',
      'sheets.filters.issues',
      'sheets.filters.chips.notPlayedSince {"date":"31.01.2025"}',
      'Horn (F) ≥ 4',
    ]);
    chips[2].click();
    expect(changes).toEqual([{ ...EVERYTHING, difficulties: ['MEDIUM'] }]);
  });

  it('leave the day that is being typed alone, and follow a change from outside', () => {
    setup();
    const fixture = TestBed.createComponent(SheetFilterPanel);
    fixture.componentRef.setInput('filters', NO_FILTERS);
    fixture.detectChanges();
    const panel = fixture.componentInstance as any;
    const changes: SheetFilters[] = [];
    fixture.componentInstance.filtersChange.subscribe((f) => changes.push(f));
    const typed = new Date(2025, 0, 31);

    panel.changeNotPlayedSince(typed);
    expect(changes).toEqual([{ ...NO_FILTERS, notPlayedSince: '2025-01-31' }]);
    fixture.componentRef.setInput('filters', changes[0]);
    fixture.detectChanges();
    expect(panel.notPlayedSince()).toBe(typed);

    fixture.componentRef.setInput('filters', { ...NO_FILTERS, notPlayedSince: '2024-06-01' });
    expect(panel.notPlayedSince()).toEqual(new Date(2024, 5, 1));
    fixture.componentRef.setInput('filters', NO_FILTERS);
    expect(panel.notPlayedSince()).toBeNull();
  });

  it('offer the tags of the archive, and one that only the address knows', () => {
    setup();
    const fixture = TestBed.createComponent(SheetFilterPanel);
    fixture.componentRef.setInput('filters', { ...NO_FILTERS, tags: ['gone', 'advent'] });
    fixture.componentRef.setInput('tags', [{ tag: 'advent', count: 7 }]);
    fixture.detectChanges();
    expect((fixture.componentInstance as any).tagOptions()).toEqual([
      { label: 'gone', value: 'gone' },
      { label: 'advent (7)', value: 'advent' },
    ]);
  });
});
