import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ReactiveFormsModule } from '@angular/forms';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { HttpHeaders, HttpResponse } from '@angular/common/http';
import { of } from 'rxjs';

import { ConfirmationService, MessageService } from '@openng/optimus-ui/api';

import { CollectionSheets } from './collection-sheets';
import { CollectionsApiService, DocumentsApiService, SheetsApiService } from '../../core/api';
import { TranslationService } from '../../core/translation.service';
import { CollectionItem } from '../../model/datamodels';
import { provideAuthStub } from '../../core/auth/auth.testing';

function paginatedOf<T>(data: T[], totalCount = data.length) {
  return of({ data, totalCount, page: 0, size: data.length });
}

function makeCollectionItem(id: string, sheetId: string, identifier = 'A1'): CollectionItem {
  return { id, sheetId, identifier, title: 'Some Sheet', type: 'SHEET' };
}

describe('CollectionSheets', () => {
  let component: CollectionSheets;
  let fixture: ComponentFixture<CollectionSheets>;
  let collectionsApi: {
    listItems: ReturnType<typeof vi.fn>;
    addItem: ReturnType<typeof vi.fn>;
    updateItem: ReturnType<typeof vi.fn>;
    removeItem: ReturnType<typeof vi.fn>;
    draftText?: ReturnType<typeof vi.fn>;
    reorderItems: ReturnType<typeof vi.fn>;
    runningOrder: ReturnType<typeof vi.fn>;
  };
  let sheetsApi: { find: ReturnType<typeof vi.fn>; load: ReturnType<typeof vi.fn> };
  let documentsApi: { download: ReturnType<typeof vi.fn>; forTopLevel: () => string };
  let confirmationService: ConfirmationService;

  beforeEach(async () => {
    collectionsApi = {
      listItems: vi.fn().mockReturnValue(paginatedOf([])),
      addItem: vi.fn().mockReturnValue(of(undefined)),
      updateItem: vi.fn().mockReturnValue(of(undefined)),
      removeItem: vi.fn().mockReturnValue(of(undefined)),
      reorderItems: vi.fn().mockReturnValue(of(undefined)),
      runningOrder: vi.fn().mockReturnValue(
        of({
          startTime: '19:30:00',
          entries: [
            { itemId: 'i1', startsAt: '19:30:00', estimated: false },
            { itemId: 'i2', startsAt: '19:33:00', estimated: true },
          ],
        }),
      ),
    };
    sheetsApi = {
      find: vi.fn().mockReturnValue(paginatedOf([])),
      load: vi.fn().mockReturnValue(of({ id: 's1', title: 'T', instrumentations: [] })),
    };
    documentsApi = {
      download: vi.fn().mockReturnValue(
        of(
          new HttpResponse({
            body: new Blob(['note']),
            headers: new HttpHeaders({ 'Content-Disposition': "inline; filename*=utf-8''Programm.pdf" }),
          }),
        ),
      ),
      forTopLevel: () => '/api/documents',
    };

    await TestBed.overrideComponent(CollectionSheets, {
      set: {
        imports: [ReactiveFormsModule],
        template: '<div></div>',
        providers: [ConfirmationService],
      },
    })
      .configureTestingModule({
        imports: [CollectionSheets],
        providers: [
          provideAuthStub(),
          provideNoopAnimations(),
          provideRouter([]),
          MessageService,
          { provide: CollectionsApiService, useValue: collectionsApi },
          { provide: SheetsApiService, useValue: sheetsApi },
          { provide: DocumentsApiService, useValue: documentsApi },
          {
            provide: TranslationService,
            useValue: { t: (k: string) => k, version: { subscribe: () => {} } },
          },
        ],
      })
      .compileComponents();

    fixture = TestBed.createComponent(CollectionSheets);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('collectionId', 'col-1');
    fixture.detectChanges();
    confirmationService = (component as any).confirmationService as ConfirmationService;
  });

  // ── dialogs ─────────────────────────────────────────────

  it('opens the item dialog for a new text block, an item, or an item with a drafted text', () => {
    const c = component as any;
    c.openItemDialog(null);
    expect(c.itemDialogOpen()).toBe(true);
    expect(c.editingItem()).toBeNull();

    const item = makeCollectionItem('i1', 's1');
    c.openItemDialog(item, 'Draft');
    expect(c.editingItem()).toBe(item);
    expect(c.draftText()).toBe('Draft');
  });

  it('a drafted text opens the item dialog with the draft', () => {
    const c = component as any;
    collectionsApi.draftText = vi.fn().mockReturnValue(of({ draftText: 'Welcome!' }));
    (TestBed.inject(TranslationService) as any).locale = () => 'de';
    const item = { ...makeCollectionItem('i2', ''), type: 'TEXT' } as CollectionItem;
    c.onDraftText(item);
    expect(collectionsApi.draftText).toHaveBeenCalledWith('col-1', 'i2', 'de');
    expect(c.itemDialogOpen()).toBe(true);
    expect(c.draftText()).toBe('Welcome!');
    expect(c.draftingItemId()).toBeNull();
  });

  it('confirmRemove calls confirm and removeItem on accept', () => {
    const item = makeCollectionItem('cs1', 's1');
    vi.spyOn(confirmationService, 'confirm').mockImplementation(({ accept }: any) => accept?.());
    collectionsApi.listItems.mockClear();

    (component as any).confirmRemove(item);

    expect(collectionsApi.removeItem).toHaveBeenCalledWith('col-1', 'cs1');
    expect(collectionsApi.listItems).toHaveBeenCalled();
  });

  // ── loadItems on input change ───────────────────────────

  it('ngOnChanges triggers loadItems with collectionId', () => {
    collectionsApi.listItems.mockClear();
    fixture.componentRef.setInput('collectionId', 'col-2');
    component.ngOnChanges();
    expect(collectionsApi.listItems).toHaveBeenCalledWith(
      'col-2',
      expect.any(Object),
      expect.any(Boolean),
    );
  });

  describe('running order', () => {
    const piece = (id: string, duration?: string) =>
      ({ ...makeCollectionItem(id, 's1'), duration }) as unknown as CollectionItem;

    it('is not loaded for a folder', () => {
      expect(collectionsApi.runningOrder).not.toHaveBeenCalled();
      expect((component as any).timesOf(piece('i1'))).toBe('');
    });

    it('gives the items of a setlist their time and length', () => {
      fixture.componentRef.setInput('setlist', true);
      fixture.detectChanges();
      const c = component as any;
      expect(c.timesOf(piece('i1', 'PT3M20S'))).toBe('19:30 · 3:20');
      expect(c.timesOf(piece('i2'))).toBe('~19:33');
      // A length of zero is none
      expect(c.lengthOf(piece('i2', 'PT0S'))).toBe('');
    });

    it('is loaded again once a new order is saved', () => {
      fixture.componentRef.setInput('setlist', true);
      fixture.detectChanges();
      collectionsApi.runningOrder.mockClear();
      (component as any).onRowReorder({});
      expect(collectionsApi.reorderItems).toHaveBeenCalled();
      expect(collectionsApi.runningOrder).toHaveBeenCalledTimes(1);
    });

    it('offers an interval, and a plain text block after it', () => {
      const c = component as any;
      c.openIntervalDialog();
      expect([c.itemDialogOpen(), c.addingInterval()]).toEqual([true, true]);
      c.openItemDialog(null);
      expect(c.addingInterval()).toBe(false);
    });
  });

  describe('the attachment of a TEXT item', () => {
    let anchor: HTMLAnchorElement;

    beforeEach(() => {
      anchor = document.createElement('a');
      vi.spyOn(anchor, 'click').mockImplementation(() => {});
      vi.spyOn(document, 'createElement').mockReturnValue(anchor);
      URL.createObjectURL = vi.fn().mockReturnValue('blob:x');
      URL.revokeObjectURL = vi.fn();
    });

    afterEach(() => vi.restoreAllMocks());

    it('is downloaded through the API, which sends the login token', () => {
      const item: CollectionItem = {
        id: 'i1',
        identifier: 'T1',
        type: 'TEXT',
        textContent: 'Welcome',
        attachment: { id: 'att-1', displayName: 'Programm' } as any,
      };

      (component as any).downloadAttachment(item);

      expect(documentsApi.download).toHaveBeenCalledWith('/api/documents', 'att-1');
      expect(anchor.download).toBe('Programm.pdf');
      expect(anchor.click).toHaveBeenCalled();
    });
  });

  describe('long TEXT items', () => {
    const c = () => component as unknown as {
      isTextExpanded(id: string): boolean;
      toggleText(id: string): void;
    };

    it('expands and collapses one item at a time', () => {
      c().toggleText('a');
      expect(c().isTextExpanded('a')).toBe(true);
      expect(c().isTextExpanded('b')).toBe(false);

      c().toggleText('a');
      expect(c().isTextExpanded('a')).toBe(false);
    });
  });
});
