import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';

import { ConfirmationService, MessageService } from '@openng/optimus-ui/api';

import { Sheets } from './sheets';
import { PartCountRow } from './part-count-filter';
import { EnsemblesApiService, InstrumentsApiService, SheetsApiService } from '../../core/api';
import { Locale, TranslationService } from '../../core/translation.service';
import { LayoutPreferenceService } from '../../core/layout-preference.service';
import { provideAuthStub } from '../../core/auth/auth.testing';

function paginatedOf<T>(data: T[], totalCount = data.length) {
  return of({ data, totalCount, page: 0, size: data.length });
}

describe('Sheets', () => {
  let component: Sheets;
  let sheetsApi: { find: ReturnType<typeof vi.fn>; getAvailableLetters: ReturnType<typeof vi.fn> };
  let ensemblesApi: { find: ReturnType<typeof vi.fn>; getCoverageStatus: ReturnType<typeof vi.fn>; computeCoverage: ReturnType<typeof vi.fn> };
  /** InstrumentsApiService.find, which only the part count filter needs. */
  let findInstruments: ReturnType<typeof vi.fn>;
  const locale = signal<Locale>('de');

  beforeEach(async () => {
    locale.set('de');
    sheetsApi = {
      find: vi.fn().mockReturnValue(paginatedOf([])),
      getAvailableLetters: vi.fn().mockReturnValue(of([])),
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
          provideNoopAnimations(),
          provideRouter([]),
          MessageService,
          { provide: SheetsApiService, useValue: sheetsApi },
          { provide: EnsemblesApiService, useValue: ensemblesApi },
          { provide: InstrumentsApiService, useValue: { find: findInstruments } },
          {
            provide: TranslationService,
            useValue: { t: (k: string) => k, locale, version: { subscribe: () => {} } },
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

  it('activeFilterCount is 1 when genre is selected', () => {
    (component as any).selectedGenre.set('CLASSICAL');
    expect((component as any).activeFilterCount()).toBe(1);
  });

  it('activeFilterCount is 1 when letter is selected', () => {
    (component as any).selectedLetter.set('A');
    expect((component as any).activeFilterCount()).toBe(1);
  });

  it('activeFilterCount is 2 when both genre and letter are selected', () => {
    (component as any).selectedGenre.set('CLASSICAL');
    (component as any).selectedLetter.set('B');
    expect((component as any).activeFilterCount()).toBe(2);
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

  it('onGenreChange resets currentPage to 0', () => {
    (component as any).currentPage.set(3);
    (component as any).onGenreChange('JAZZ' as any);
    expect((component as any).currentPage()).toBe(0);
  });

  it('onLetterSelect toggles off the same letter', () => {
    (component as any).selectedLetter.set('C');
    (component as any).onLetterSelect('C');
    expect((component as any).selectedLetter()).toBeNull();
  });

  it('onLetterSelect sets a new letter', () => {
    (component as any).onLetterSelect('D');
    expect((component as any).selectedLetter()).toBe('D');
  });

  it('clearFilters resets genre, letter and page', () => {
    (component as any).selectedGenre.set('JAZZ' as any);
    (component as any).selectedLetter.set('A');
    (component as any).currentPage.set(2);

    (component as any).clearFilters();

    expect((component as any).selectedGenre()).toBeNull();
    expect((component as any).selectedLetter()).toBeNull();
    expect((component as any).currentPage()).toBe(0);
  });

  // ── part count filter ──────────────────────────────

  describe('part count filter', () => {
    const horns = (parts: number | null): PartCountRow => ({ instrument: 'HORN', comparison: 'EQ', parts });
    const edit = (...rows: PartCountRow[]) => (component as any).onPartCountRowsChange(rows);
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

      expect((component as any).partCountRows()).toEqual([]);
      expect(requestedPartCounts()).toBeUndefined();
    });
  });

  // ── Tag filter from the URL (set by the Explore page) ───

  describe('tag filter', () => {
    const lastTag = () => sheetsApi.find.mock.calls.at(-1)![0].tag;

    it('loads the list filtered by the tag in the URL', async () => {
      await TestBed.inject(Router).navigateByUrl('/?tag=polka');
      sheetsApi.find.mockClear();
      const fixture = TestBed.createComponent(Sheets);
      fixture.detectChanges();

      expect(sheetsApi.find).toHaveBeenCalledTimes(1);
      expect(lastTag()).toBe('polka');
      expect((fixture.componentInstance as any).tagFilter()).toBe('polka');
    });

    it('follows a later change of the tag in the URL', async () => {
      await TestBed.inject(Router).navigateByUrl('/?tag=marsch');

      expect(lastTag()).toBe('marsch');
      expect((component as any).tagFilter()).toBe('marsch');
    });

    it('clearing the tag drops it from the URL and reloads without it', async () => {
      const router = TestBed.inject(Router);
      await router.navigateByUrl('/?tag=polka');
      (component as any).clearTagFilter();
      await new Promise((resolve) => setTimeout(resolve));

      expect(router.url).toBe('/');
      expect((component as any).tagFilter()).toBeNull();
      expect(lastTag()).toBeUndefined();
    });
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
      c.onGenreChange('MARCH');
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
      expect([c.detailDrawerVisible(), c.selectedSheetId(), c.selectedSheetCoverage()]).toEqual([true, 's1', { score: 1 }]);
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
