import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ReactiveFormsModule } from '@angular/forms';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { ConfirmationService, MessageService } from '@openng/optimus-ui/api';

import { SheetCollections } from './sheet-collections';
import { CollectionsApiService } from '../../core/api';
import { TranslationService } from '../../core/translation.service';
import { SheetCollection } from '../../model/datamodels';
import { provideAuthStub } from '../../core/auth/auth.testing';

function paginatedOf<T>(data: T[], totalCount = data.length) {
  return of({ data, totalCount, page: 0, size: data.length });
}

function makeCollection(overrides: Partial<SheetCollection> = {}): SheetCollection {
  return { id: crypto.randomUUID() as any, name: 'Test Collection', type: 'FOLDER', ...overrides };
}

describe('SheetCollections', () => {
  let component: SheetCollections;
  let fixture: ComponentFixture<SheetCollections>;
  let collectionsApi: { getCollectionsForSheet: ReturnType<typeof vi.fn>; addItem: ReturnType<typeof vi.fn>; removeItem: ReturnType<typeof vi.fn> };
  let confirmationService: ConfirmationService;

  beforeEach(async () => {
    collectionsApi = {
      getCollectionsForSheet: vi.fn().mockReturnValue(paginatedOf([])),
      addItem: vi.fn().mockReturnValue(of(undefined)),
      removeItem: vi.fn().mockReturnValue(of(undefined)),
    };

    await TestBed.overrideComponent(SheetCollections, {
      set: {
        imports: [ReactiveFormsModule],
        template: '<div></div>',
        providers: [ConfirmationService],
      },
    })
      .configureTestingModule({
        imports: [SheetCollections],
        providers: [
          provideAuthStub(),
          provideNoopAnimations(),
          provideRouter([]),
          MessageService,
          { provide: CollectionsApiService, useValue: collectionsApi },
          {
            provide: TranslationService,
            useValue: { t: (k: string) => k, version: { subscribe: () => {} } },
          },
        ],
      })
      .compileComponents();

    fixture = TestBed.createComponent(SheetCollections);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('sheetId', 'sheet-123');
    fixture.detectChanges();
    confirmationService = (component as any).confirmationService as ConfirmationService;
  });

  // ── canAdd ─────────────────────────────────────────────

  it('canAdd is false when no collection selected and form empty', () => {
    expect((component as any).canAdd).toBe(false);
  });

  it('canAdd is false when collection selected but identifier empty', () => {
    (component as any).selectedCollection.set(makeCollection());
    (component as any).identifierForm.controls.identifier.setValue('');
    expect((component as any).canAdd).toBe(false);
  });

  it('canAdd is true when collection selected and identifier filled', () => {
    (component as any).selectedCollection.set(makeCollection());
    (component as any).identifierForm.controls.identifier.setValue('1a');
    expect((component as any).canAdd).toBe(true);
  });

  // ── openAdd ────────────────────────────────────────────

  it('openAdd opens the dialog with nothing chosen', () => {
    (component as any).selectedCollection.set(makeCollection());
    (component as any).identifierForm.controls.identifier.setValue('X');

    component.openAdd();

    expect((component as any).selectedCollection()).toBeNull();
    expect((component as any).identifierForm.controls.identifier.value).toBe('');
    expect((component as any).addDialogVisible()).toBe(true);
  });

  // ── onAdd ──────────────────────────────────────────────

  it('onAdd does nothing when canAdd is false', () => {
    (component as any).selectedCollection.set(null);
    (component as any).onAdd();
    expect(collectionsApi.addItem).not.toHaveBeenCalled();
  });

  it('onAdd calls addItem with correct payload and reloads on success', () => {
    const col = makeCollection({ id: 'col-999' as any });
    (component as any).selectedCollection.set(col);
    (component as any).identifierForm.controls.identifier.setValue('2b');
    collectionsApi.getCollectionsForSheet.mockReturnValue(paginatedOf([]));

    (component as any).onAdd();

    expect(collectionsApi.addItem).toHaveBeenCalledWith('col-999', {
      type: 'SHEET',
      identifier: '2b',
      sheetId: 'sheet-123',
    });
    expect((component as any).addDialogVisible()).toBe(false);
    expect(collectionsApi.getCollectionsForSheet).toHaveBeenCalled();
  });

  // ── confirmRemove ─────────────────────────────────────

  it('confirmRemove does nothing when collection has no sheets entry', () => {
    const col = makeCollection({ items: [] });
    const confirmSpy = vi.spyOn(confirmationService, 'confirm');
    (component as any).confirmRemove(col);
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it('confirmRemove calls confirm and removeItem on accept', () => {
    const col = makeCollection({
      id: 'col-1' as any,
      items: [{ id: 'cs-1' as any, sheetId: 'sheet-123' as any }] as any,
    });
    vi.spyOn(confirmationService, 'confirm').mockImplementation(({ accept }: any) => accept?.());
    collectionsApi.getCollectionsForSheet.mockReturnValue(paginatedOf([]));

    (component as any).confirmRemove(col);

    expect(collectionsApi.removeItem).toHaveBeenCalledWith('col-1', 'cs-1');
  });

  // ── loadCollections on input change ───────────────────

  it('loadCollections is called with sheetId on ngOnChanges', () => {
    collectionsApi.getCollectionsForSheet.mockClear();
    fixture.componentRef.setInput('sheetId', 'new-sheet');
    fixture.detectChanges();
    expect(collectionsApi.getCollectionsForSheet).toHaveBeenCalledWith('new-sheet', expect.any(Object));
  });

  it('collections signal is populated from API response', () => {
    const col = makeCollection();
    collectionsApi.getCollectionsForSheet.mockReturnValue(paginatedOf([col]));
    fixture.componentRef.setInput('sheetId', 'new-sheet');
    fixture.detectChanges();
    const cols: SheetCollection[] = (component as any).collections();
    expect(cols).toHaveLength(1);
    expect(cols[0].id).toBe(col.id);
  });

  // ── Performances ──────────────────────────────────────

  it('lists the concerts first, the latest on top, then what has no date', () => {
    const named = (name: string, date?: string) => makeCollection({ name, date: date as any });
    collectionsApi.getCollectionsForSheet.mockReturnValue(
      paginatedOf([named('A folder'), named('Old', '2024-05-01'), named('B folder'), named('New', '2026-06-14')]),
    );
    fixture.componentRef.setInput('sheetId', 'new-sheet');
    fixture.detectChanges();
    expect((component as any).sorted().map((c: SheetCollection) => c.name)).toEqual(['New', 'Old', 'A folder', 'B folder']);
  });

  it('new performances mark their setlists without loading the collections again', () => {
    collectionsApi.getCollectionsForSheet.mockClear();
    fixture.componentRef.setInput('performances', [{ collectionId: 'c1', name: 'Gala', date: '2026-06-14', times: 2 }]);
    fixture.detectChanges();
    expect((component as any).played().get('c1')).toBe(2);
    expect(collectionsApi.getCollectionsForSheet).not.toHaveBeenCalled();
  });

  it('says so when the sheet joined or left a collection, as that may be a past concert', () => {
    const changed = vi.fn();
    component.changed.subscribe(changed);
    (component as any).selectedCollection.set(makeCollection());
    (component as any).identifierForm.controls.identifier.setValue('1');
    (component as any).onAdd();
    expect(changed).toHaveBeenCalledTimes(1);

    vi.spyOn(confirmationService, 'confirm').mockImplementation(({ accept }: any) => accept?.());
    (component as any).confirmRemove(makeCollection({ items: [{ id: 'cs-1' }] as any }));
    expect(changed).toHaveBeenCalledTimes(2);
  });
});
