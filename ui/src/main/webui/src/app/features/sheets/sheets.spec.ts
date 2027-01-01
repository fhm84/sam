import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';

import { ConfirmationService, MessageService } from '@openng/optimus-ui/api';

import { Sheets } from './sheets';
import { PartCountRow } from './part-count-filter';
import { NO_FILTERS, SheetFilters } from './sheet-list/sheet-filters';
import { EnsemblesApiService, InstrumentsApiService, SheetsApiService } from '../../core/api';
import { Locale, TranslationService } from '../../core/translation.service';
import { LayoutPreferenceService } from '../../core/layout-preference.service';
import { provideAuthStub } from '../../core/auth/auth.testing';
import { MyAccessService } from '../../core/auth/my-access.service';

function paginatedOf<T>(data: T[], totalCount = data.length) {
  return of({ data, totalCount, page: 0, size: data.length });
}

describe('Sheets', () => {
  let component: Sheets;
  let sheetsApi: { find: ReturnType<typeof vi.fn>; getPerformances: ReturnType<typeof vi.fn>; getAvailableLetters: ReturnType<typeof vi.fn>; getTags: ReturnType<typeof vi.fn> };
  let ensemblesApi: { find: ReturnType<typeof vi.fn>; getCoverageStatus: ReturnType<typeof vi.fn>; computeCoverage: ReturnType<typeof vi.fn> };
  /** InstrumentsApiService.find, which only the part count filter needs. */
  let findInstruments: ReturnType<typeof vi.fn>;
  const locale = signal<Locale>('de');
  const filters = (): SheetFilters => (component as any).filters();
  /** An edit in the filter panel. */
  const change = (part: Partial<SheetFilters>) => (component as any).onFiltersChange({ ...filters(), ...part });

  beforeEach(async () => {
    locale.set('de');
    sheetsApi = {
      find: vi.fn().mockReturnValue(paginatedOf([])),
      getAvailableLetters: vi.fn().mockReturnValue(of([])),
      getTags: vi.fn().mockReturnValue(of([])),
      getPerformances: vi.fn().mockReturnValue(of([{ collectionId: 'c1', name: 'Gala', date: '2026-06-14', times: 1 }])),
    };
    ensemblesApi = {
      find: vi.fn().mockReturnValue(paginatedOf([])),
      getCoverageStatus: vi.fn().mockReturnValue(of({})),
      computeCoverage: vi.fn().mockReturnValue(of({})),
    };
    findInstruments = vi.fn(() => paginatedOf([]));

    await TestBed.overrideComponent(Sheets, {
      set: {
        imports: [],
        template: '<div></div>',
        providers: [ConfirmationService],
      },
    })
      .configureTestingModule({
        imports: [Sheets],
        providers: [
          provideAuthStub(),
          { provide: MyAccessService, useValue: { showsFullExport: signal(true) } },
          provideNoopAnimations(),
          provideRouter([]),
          MessageService,
          { provide: SheetsApiService, useValue: sheetsApi },
          { provide: EnsemblesApiService, useValue: ensemblesApi },
          { provide: InstrumentsApiService, useValue: { find: findInstruments } },
          {
            provide: TranslationService,
            useValue: { t: (k: string) => k, formatLocale: () => (locale() === 'de' ? 'de-DE' : 'en-GB'), version: { subscribe: () => {} } },
          },
          {
            provide: LayoutPreferenceService,
            useValue: { getViewMode: () => 'cards', setViewMode: vi.fn() },
          },
        ],
      })
      .compileComponents();

    const fixture = TestBed.createComponent(Sheets);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  // ── formatComputedAt ───────────────────────────────────

  it('formatComputedAt returns empty string for null/undefined', () => {
    expect((component as any).formatComputedAt(null)).toBe('');
    expect((component as any).formatComputedAt(undefined)).toBe('');
  });

  it('formatComputedAt gives the time since then in the current language', () => {
    const ago = (seconds: number) =>
      (component as any).formatComputedAt(new Date(Date.now() - seconds * 1000).toISOString());

    expect([30, 120, 3 * 3600, 86_400, 2 * 86_400].map(ago)).toEqual([
      'sheets.coverage.justNow',
      'vor 2 Minuten',
      'vor 3 Stunden',
      'vor 1 Tag',
      'vor 2 Tagen',
    ]);
    locale.set('en');
    expect(ago(2 * 86_400)).toBe('2 days ago');
  });

  // ── activeFilterCount ──────────────────────────────────

  it('activeFilterCount is 0 with no filters active', () => {
    expect((component as any).activeFilterCount()).toBe(0);
  });

  it('activeFilterCount counts every choice', () => {
    change({ genre: 'MARCH' });
    change({ letter: 'B', difficulties: ['EASY', 'MEDIUM'] });
    expect((component as any).activeFilterCount()).toBe(4);
  });

  // ── selection for bulk actions ─────────────────────────

  it('keeps the chosen sheets on other pages and under other filters', () => {
    (component as any).selection.toggle({ id: 's1' });
    (component as any).onPageChange({ first: 20, rows: 20 });
    change({ genre: 'MARCH' });
    expect((component as any).selection.ids()).toEqual(['s1']);
  });

  it('forgets a chosen sheet that is deleted', () => {
    (component as any).selection.toggle({ id: 's1' });
    (component as any).selectedSheetId.set('s1');
    (component as any).onDetailDeleted();
    expect((component as any).selection.count()).toBe(0);
  });

  // ── onPageChange ───────────────────────────────────────

  it('onPageChange correctly computes currentPage from first/rows', () => {
    sheetsApi.find.mockClear();
    (component as any).onPageChange({ first: 40, rows: 20 });
    expect((component as any).currentPage()).toBe(2);
    expect(sheetsApi.find).toHaveBeenCalledOnce();
  });

  it('onPageChange resets to page 0 when first is 0', () => {
    (component as any).currentPage.set(3);
    (component as any).onPageChange({ first: 0, rows: 20 });
    expect((component as any).currentPage()).toBe(0);
  });

  it('onPageChange updates rows when provided', () => {
    (component as any).onPageChange({ first: 0, rows: 50 });
    expect((component as any).rows()).toBe(50);
  });

  // ── filter resets page ─────────────────────────────────

  it('a new genre starts at page 1, without the letter, and with its own letters', () => {
    (component as any).onLetterSelect('C');
    (component as any).currentPage.set(3);
    change({ genre: 'JAZZ' });
    expect((component as any).currentPage()).toBe(0);
    expect(filters().letter).toBeNull();
    expect(sheetsApi.getAvailableLetters).toHaveBeenLastCalledWith('JAZZ');
  });

  it('onLetterSelect sets a letter, and toggles the same one off', () => {
    (component as any).onLetterSelect('D');
    expect(filters().letter).toBe('D');
    (component as any).onLetterSelect('D');
    expect(filters().letter).toBeNull();
  });

  it('clearFilters drops every filter and starts at page 1', () => {
    change({ genre: 'JAZZ' });
    change({ letter: 'A', tags: ['advent'], issuesOnly: true });
    (component as any).currentPage.set(2);

    (component as any).clearFilters();

    expect(filters()).toEqual(NO_FILTERS);
    expect((component as any).currentPage()).toBe(0);
  });

  it('sends each filter as the server takes it', () => {
    change({ difficulties: ['EASY'], tags: ['a', 'b'], everyTag: true, coverage: ['PLAYABLE'], issuesOnly: true });
    expect(sheetsApi.find.mock.lastCall![0]).toMatchObject({
      difficulties: ['EASY'], tags: ['a', 'b'], tagMatch: 'ALL', coverageStatuses: ['PLAYABLE'], hasIssues: true,
    });
  });

  it('drops the coverage filter with the ensemble it is about', () => {
    (component as any).onEnsembleChange({ id: 'e1', name: 'Band' });
    change({ coverage: ['COMPLETE'], genre: 'MARCH' });
    (component as any).onEnsembleChange(null);
    expect(filters().coverage).toEqual([]);
    expect(filters().genre).toBe('MARCH');
    expect(sheetsApi.find.mock.lastCall![0].coverageStatuses).toBeUndefined();
  });

  it('sorts from page 1, and leaves a text search its own order', () => {
    (component as any).currentPage.set(2);
    (component as any).onSortChange('-composer');
    expect(sheetsApi.find.mock.lastCall![0]).toMatchObject({ page: 0, sortBy: ['composer'], sortOrder: 'DESC' });

    (component as any).onSearch('marsch');
    expect(sheetsApi.find.mock.lastCall![0].sortBy).toBeUndefined();
  });

  it('waits for a pause while a duration or a day is typed', () => {
    vi.useFakeTimers();
    sheetsApi.find.mockClear();
    change({ notPlayedSince: '2002-01-31' });
    change({ notPlayedSince: '2025-01-31' });
    change({ minutesFrom: 1 });
    change({ minutesFrom: 12 });
    expect(sheetsApi.find).not.toHaveBeenCalled();
    vi.advanceTimersByTime(300);
    expect(sheetsApi.find).toHaveBeenCalledOnce();
    expect(sheetsApi.find.mock.lastCall![0]).toMatchObject({ durationMin: 720, notPlayedSince: '2025-01-31' });
    vi.useRealTimers();
  });

  // ── part count filter ──────────────────────────────

  describe('part count filter', () => {
    const horns = (parts: number | null): PartCountRow => ({ instrument: 'HORN', comparison: 'EQ', parts });
    const edit = (...rows: PartCountRow[]) => change({ partCountRows: rows });
    const openOrClosePanel = () => (component as any).toggleFilterPanel();
    const requestedPartCounts = () => sheetsApi.find.mock.lastCall?.[0].partCounts;

    beforeEach(() => {
      vi.useFakeTimers();
      sheetsApi.find.mockClear();
    });

    afterEach(() => vi.useRealTimers());

    it('fetches the instruments once, on the first opening of the panel', () => {
      expect(findInstruments).not.toHaveBeenCalled();

      openOrClosePanel();
      openOrClosePanel();
      openOrClosePanel();

      expect(findInstruments).toHaveBeenCalledTimes(1);
    });

    it('fetches the instruments again on the next opening after a failure', () => {
      findInstruments.mockReturnValueOnce(throwError(() => new Error('offline')));

      openOrClosePanel();
      openOrClosePanel();
      openOrClosePanel();

      expect(findInstruments).toHaveBeenCalledTimes(2);
    });

    it('reloads once for a burst of edits, with the last state', () => {
      edit(horns(1));
      edit(horns(2));
      edit(horns(5));
      expect(sheetsApi.find).not.toHaveBeenCalled();

      vi.advanceTimersByTime(300);

      expect(sheetsApi.find).toHaveBeenCalledTimes(1);
      expect(requestedPartCounts()).toEqual(['HORN:EQ:5']);
      expect((component as any).activeFilterCount()).toBe(1);
    });

    it('does not reload for rows that are not filled in', () => {
      edit({ instrument: null, comparison: 'LT', parts: 2 });
      vi.advanceTimersByTime(300);
      edit(horns(null));
      vi.advanceTimersByTime(300);

      expect(sheetsApi.find).not.toHaveBeenCalled();
      expect((component as any).activeFilterCount()).toBe(0);
    });

    it('does not reload when the filled-in rows end up as before', () => {
      edit(horns(2));
      vi.advanceTimersByTime(300);
      edit(horns(2), { instrument: null, comparison: 'EQ', parts: 1 });
      vi.advanceTimersByTime(300);

      expect(sheetsApi.find).toHaveBeenCalledTimes(1);
    });

    it('sends the same filter again after a failed request', () => {
      sheetsApi.find.mockReturnValueOnce(throwError(() => new Error('offline')));
      edit(horns(3));
      vi.advanceTimersByTime(300);

      edit(horns(3));
      vi.advanceTimersByTime(300);

      expect(sheetsApi.find).toHaveBeenCalledTimes(2);
      expect(requestedPartCounts()).toEqual(['HORN:EQ:3']);
    });

    it('clears the rows with the other filters', () => {
      edit(horns(2));
      vi.advanceTimersByTime(300);

      (component as any).clearFilters();

      expect(filters().partCountRows).toEqual([]);
      expect(requestedPartCounts()).toBeUndefined();
    });
  });

  it('marks the past concerts of the sheet whose collections it shows, not those of the one before', () => {
    (component as any).openCollectionsDialog({ id: 's1' });
    expect((component as any).collectionsDialogPerformances().map((p: { name: string }) => p.name)).toEqual(['Gala']);

    const pending = new Subject<never>();
    sheetsApi.getPerformances.mockReturnValue(pending);
    (component as any).openCollectionsDialog({ id: 's2' });
    expect(sheetsApi.getPerformances).toHaveBeenLastCalledWith('s2');
    expect((component as any).collectionsDialogPerformances()).toEqual([]);
  });

  // ── Tag filter from the URL (set by the Explore page) ───

  it('follows the tag in the URL, and drops it from there with the filter', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/?tag=polka');
    expect(sheetsApi.find.mock.lastCall![0].tags).toEqual(['polka']);

    change({ tags: [] });
    await new Promise((resolve) => setTimeout(resolve));
    expect(router.url).toBe('/');
    expect(sheetsApi.find.mock.lastCall![0].tags).toBeUndefined();
  });

  // ── The list in the address ─────────────────────────────

  describe('address', () => {
    const settled = () => new Promise((resolve) => setTimeout(resolve));
    const lastRequest = () => sheetsApi.find.mock.lastCall![0];
    let router: Router;

    beforeEach(() => {
      router = TestBed.inject(Router);
      vi.stubGlobal('matchMedia', () => ({ matches: true }));
    });

    afterEach(() => vi.unstubAllGlobals());

    it('keeps search, filters, page and the open sheet, in one history entry', async () => {
      const navigate = vi.spyOn(router, 'navigate');
      const c = component as any;
      c.onSearch('marsch');
      change({ genre: 'MARCH' });
      c.toggleFavoritesOnly();
      c.onPageChange({ first: 50, rows: 50 });
      c.openDetail({ id: 's1' });
      await settled();

      expect(router.parseUrl(router.url).queryParams).toEqual({
        q: 'marsch', genre: 'MARCH', favorites: 'true', page: '2', size: '50', sheet: 's1',
      });
      expect(navigate.mock.calls.every(([, extras]) => extras?.replaceUrl)).toBe(true);

      c.onDrawerVisible(false);
      await settled();
      expect(router.url).not.toContain('sheet=');
    });

    it('restores the list from the address with one request', async () => {
      ensemblesApi.find.mockReturnValue(paginatedOf([{ id: 'e1', name: 'Band' }]));
      sheetsApi.find.mockReturnValue(paginatedOf([{ id: 's1', coverage: { score: 1 } }]));
      await router.navigateByUrl('/?q=marsch&genre=MARCH&ensemble=e1&partCount=HORN:EQ:4&page=3&sheet=s1');
      sheetsApi.find.mockClear();
      const fixture = TestBed.createComponent(Sheets);
      fixture.detectChanges();
      const c = fixture.componentInstance as any;

      expect(sheetsApi.find).toHaveBeenCalledTimes(1);
      expect(lastRequest()).toMatchObject({ query: 'marsch', genre: 'MARCH', ensemble: 'e1', partCounts: ['HORN:EQ:4'], page: 2 });
      expect(c.selectedEnsemble()).toEqual({ id: 'e1', name: 'Band' });
      expect(ensemblesApi.getCoverageStatus).toHaveBeenCalledWith('e1');
      expect([c.detailDrawerVisible(), c.selectedSheetId()]).toEqual([true, 's1']);
    });

    it('does not reload for its own changes of the address', async () => {
      sheetsApi.find.mockClear();
      (component as any).onSearch('marsch');
      await settled();
      expect(router.url).toBe('/?q=marsch');
      expect(sheetsApi.find).toHaveBeenCalledTimes(1);
    });

    it('starts over when the menu opens the plain list', async () => {
      (component as any).onSearch('marsch');
      (component as any).openDetail({ id: 's1' });
      await settled();
      await router.navigateByUrl('/');

      expect((component as any).searchText()).toBe('');
      expect((component as any).detailDrawerVisible()).toBe(false);
      expect(lastRequest().query).toBeUndefined();
    });

    it('takes only a 404 for "no coverage"', async () => {
      ensemblesApi.find.mockReturnValue(paginatedOf([{ id: 'e1', name: 'Band' }]));
      const statusAfter = async (code: number) => {
        ensemblesApi.getCoverageStatus.mockReturnValue(throwError(() => new HttpErrorResponse({ status: code })));
        await router.navigateByUrl('/?ensemble=e1');
        const fixture = TestBed.createComponent(Sheets);
        fixture.detectChanges();
        return (fixture.componentInstance as any).coverageStatus();
      };
      expect(await statusAfter(404)).toEqual({});
      expect(await statusAfter(500)).toBeNull();
    });

    it('drops an ensemble that no longer exists', async () => {
      await router.navigateByUrl('/?ensemble=gone');
      TestBed.createComponent(Sheets).detectChanges();
      await settled();
      expect(lastRequest().ensemble).toBeUndefined();
      expect(router.url).toBe('/');
    });
  });
});
