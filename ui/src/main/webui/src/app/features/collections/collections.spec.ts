import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { ConfirmationService, MessageService } from '@openng/optimus-ui/api';

import { Collections } from './collections';
import { CollectionsApiService } from '../../core/api';
import { TranslationService } from '../../core/translation.service';
import { LayoutPreferenceService } from '../../core/layout-preference.service';
import { provideAuthStub } from '../../core/auth/auth.testing';

function paginatedOf<T>(data: T[], totalCount = data.length) {
  return of({ data, totalCount, page: 0, size: data.length });
}

describe('Collections', () => {
  let component: Collections;
  let collectionsApi: Record<'find' | 'delete' | 'setArchived', ReturnType<typeof vi.fn>>;
  let layoutPref: { getViewMode: ReturnType<typeof vi.fn>; setViewMode: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    collectionsApi = {
      find: vi.fn().mockReturnValue(paginatedOf([])),
      delete: vi.fn().mockReturnValue(of(undefined)),
      setArchived: vi.fn().mockReturnValue(of(undefined)),
    };
    layoutPref = {
      getViewMode: vi.fn().mockReturnValue('cards'),
      setViewMode: vi.fn(),
    };

    await TestBed.overrideComponent(Collections, {
      set: {
        imports: [],
        template: '<div></div>',
        providers: [ConfirmationService],
      },
    })
      .configureTestingModule({
        imports: [Collections],
        providers: [
          provideAuthStub(),
          provideNoopAnimations(),
          provideRouter([]),
          MessageService,
          { provide: CollectionsApiService, useValue: collectionsApi },
          { provide: LayoutPreferenceService, useValue: layoutPref },
          {
            provide: TranslationService,
            useValue: { t: (k: string) => k, formatLocale: () => 'de-DE', version: { subscribe: () => {} } },
          },
        ],
      })
      .compileComponents();

    const fixture = TestBed.createComponent(Collections);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  // ── buildFilter ────────────────────────────────────────

  it('buildFilter includes page, size and name filter', () => {
    (component as any).currentPage.set(2);
    (component as any).rows.set(20);
    (component as any).nameFilter = 'Bach';
    const f = (component as any).buildFilter();
    expect(f.page).toBe(2);
    expect(f.size).toBe(20);
    expect(f.name).toBe('Bach');
  });

  it('buildFilter includes type filter when set', () => {
    (component as any).typeFilter.set('SETLIST');
    const f = (component as any).buildFilter();
    expect(f.type).toBe('SETLIST');
  });

  it('buildFilter omits type when null', () => {
    (component as any).typeFilter.set(null);
    const f = (component as any).buildFilter();
    expect(f.type).toBeUndefined();
  });

  // ── onTypeFilterChange ─────────────────────────────────

  it('onTypeFilterChange sets type and resets page', () => {
    (component as any).currentPage.set(5);
    collectionsApi.find.mockClear();

    (component as any).onTypeFilterChange('FOLDER');

    expect((component as any).typeFilter()).toBe('FOLDER');
    expect((component as any).currentPage()).toBe(0);
    expect(collectionsApi.find).toHaveBeenCalledOnce();
  });

  it('onTypeFilterChange clears type when null passed', () => {
    (component as any).typeFilter.set('SETLIST');
    (component as any).onTypeFilterChange(null);
    expect((component as any).typeFilter()).toBeNull();
  });

  // ── archive ────────────────────────────────────────────

  it('asks for archived collections only with the filter on', () => {
    expect((component as any).buildFilter().archived).toBeUndefined();
    (component as any).currentPage.set(3);
    collectionsApi.find.mockClear();

    (component as any).onArchivedOnlyChange(true);

    expect(collectionsApi.find).toHaveBeenCalledWith(expect.objectContaining({ archived: true, page: 0 }));
    expect((component as any).emptyKey()).toBe('collections.archive.empty');

    (component as any).clearFilters();
    expect((component as any).buildFilter().archived).toBeUndefined();
  });

  it('archives a collection and loads the list again', () => {
    collectionsApi.find.mockClear();
    (component as any).setArchived({ id: 'c1', name: 'Spring' }, true);
    expect(collectionsApi.setArchived).toHaveBeenCalledWith('c1', true);
    expect(collectionsApi.find).toHaveBeenCalledOnce();
  });

  describe('deleting a past setlist', () => {
    const past = { id: 'c1', name: 'Gala', type: 'SETLIST', visibility: 'ADMINS_ONLY', date: '2020-06-14', items: [{ type: 'SHEET' }] };
    let confirm: ReturnType<typeof vi.spyOn>;
    beforeEach(() => {
      confirm = vi.spyOn((component as any).confirmationService, 'confirm');
      (component as any).confirmDelete(past);
    });

    it('asks in its own dialog, and deletes only from there', () => {
      expect((component as any).deletingPerformance()).toBe(past);
      expect(confirm).not.toHaveBeenCalled();
      expect(collectionsApi.delete).not.toHaveBeenCalled();

      (component as any).deletePerformance(past);
      expect(collectionsApi.delete).toHaveBeenCalledWith('c1');
      expect((component as any).deletingPerformance()).toBeNull();
    });

    it('can archive it instead', () => {
      (component as any).archivePerformance(past);
      expect(collectionsApi.setArchived).toHaveBeenCalledWith('c1', true);
      expect(collectionsApi.delete).not.toHaveBeenCalled();
      expect((component as any).deletingPerformance()).toBeNull();
    });

    it('asks as usual for any other collection', () => {
      (component as any).deletingPerformance.set(null);
      (component as any).confirmDelete({ ...past, type: 'FOLDER' });
      expect(confirm).toHaveBeenCalledOnce();
      expect((component as any).deletingPerformance()).toBeNull();
    });
  });

  it('offers to copy a setlist in the row menu, but no folder', () => {
    const labels = (type: string) => (component as any).rowMenuItems({ id: 'c1', name: 'Spring', type }).map((i: { label: string }) => i.label);
    expect(labels('FOLDER')).not.toContain('collections.copy.title');
    expect(labels('SETLIST')).toContain('collections.copy.title');
    (component as any).rowMenuItems({ id: 'c1', name: 'Spring', type: 'SETLIST' })[1].command();
    expect((component as any).copying().id).toBe('c1');
    expect((component as any).copyDialogVisible()).toBe(true);
  });

  it('goes back a page when the last one on it was archived', () => {
    (component as any).items.set([{ id: 'c1', name: 'Spring' }]);
    (component as any).currentPage.set(2);
    (component as any).setArchived({ id: 'c1', name: 'Spring' }, true);
    expect((component as any).currentPage()).toBe(1);
  });

  it('offers to bring back what is archived in the row menu', () => {
    const second = (archived: boolean) => (component as any).rowMenuItems({ id: 'c1', name: 'Spring', archived })[1];
    expect(second(false).label).toBe('collections.archive.action');
    expect(second(true).label).toBe('collections.archive.restore');
    second(true).command();
    expect(collectionsApi.setArchived).toHaveBeenCalledWith('c1', false);
  });

  // ── clearFilters ───────────────────────────────────────

  it('clearFilters resets type and page', () => {
    (component as any).typeFilter.set('FOLDER');
    (component as any).currentPage.set(3);

    (component as any).clearFilters();

    expect((component as any).typeFilter()).toBeNull();
    expect((component as any).currentPage()).toBe(0);
  });

  // ── onPageChange ───────────────────────────────────────

  it('onPageChange computes page from first/rows', () => {
    collectionsApi.find.mockClear();
    (component as any).onPageChange({ first: 40, rows: 20 });
    expect((component as any).currentPage()).toBe(2);
    expect(collectionsApi.find).toHaveBeenCalledOnce();
  });

  it('onPageChange updates rows', () => {
    (component as any).onPageChange({ first: 0, rows: 50 });
    expect((component as any).rows()).toBe(50);
  });

  it('counts only pieces, not text blocks and intervals', () => {
    const label = (...types: string[]) => (component as any).piecesLabel({ items: types.map((type) => ({ type })) });
    const translate = vi.spyOn(TestBed.inject(TranslationService), 't');

    expect(label('SHEET', 'TEXT')).toBe('collections.piecesOne');
    expect(label('SHEET', 'TEXT', 'SHEET')).toBe('collections.pieces');
    expect(translate).toHaveBeenLastCalledWith('collections.pieces', { count: 2 });
  });
});
