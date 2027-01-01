import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { HttpHeaders, HttpResponse } from '@angular/common/http';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';

import { Confirmation, ConfirmationService, MenuItem, MessageService } from '@openng/optimus-ui/api';

import { CollectionDetailPage } from './collection-detail-page';
import { CollectionsApiService, EnsemblesApiService } from '../../core/api';
import { TranslationService } from '../../core/translation.service';
import { SheetCollection } from '../../model/datamodels';
import { provideAuthStub } from '../../core/auth/auth.testing';
import { MyAccessService } from '../../core/auth/my-access.service';

function makeCollection(overrides: Partial<SheetCollection> = {}): SheetCollection {
  return { id: 'col-1' as any, name: 'Test', type: 'SETLIST', ...overrides };
}

describe('CollectionDetailPage', () => {
  let component: CollectionDetailPage;
  let collectionsApi: {
    load: ReturnType<typeof vi.fn>;
    downloadToc: ReturnType<typeof vi.fn>;
    downloadGemaSetlist: ReturnType<typeof vi.fn>;
    export: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    setArchived: ReturnType<typeof vi.fn>;
    partsFormats: ReturnType<typeof vi.fn>;
    downloadMyParts: ReturnType<typeof vi.fn>;
  };
  let confirmationService: ConfirmationService;
  let messageService: MessageService;
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;

  const fakeBlobResponse = { body: new Blob(), headers: { get: () => null } };

  beforeEach(async () => {
    params = new BehaviorSubject(convertToParamMap({ id: 'col-1' }));
    collectionsApi = {
      load: vi.fn().mockReturnValue(of(makeCollection())),
      downloadToc: vi.fn().mockReturnValue(of(fakeBlobResponse)),
      downloadGemaSetlist: vi.fn().mockReturnValue(of(fakeBlobResponse)),
      export: vi.fn().mockReturnValue(of(fakeBlobResponse)),
      update: vi.fn().mockReturnValue(of(undefined)),
      setArchived: vi.fn().mockReturnValue(of(undefined)),
      partsFormats: vi.fn().mockReturnValue(
        of([
          { id: 'ZIP', label: 'ZIP', experimental: false },
          { id: 'MERGED_PDF', label: 'PDF', experimental: false },
          { id: 'APP_A', label: 'App A', experimental: false },
          { id: 'APP_B', label: 'App B', experimental: true },
        ]),
      ),
      downloadMyParts: vi.fn(),
    };

    await create();
  });

  /** The page for a user with `roles` (the music librarian by default). */
  async function create(roles?: readonly string[]): Promise<void> {
    await TestBed.overrideComponent(CollectionDetailPage, {
      set: {
        imports: [],
        template: '<div></div>',
        providers: [],
      },
    })
      .configureTestingModule({
        imports: [CollectionDetailPage],
        providers: [
          provideAuthStub(roles),
          provideNoopAnimations(),
          provideRouter([]),
          { provide: ActivatedRoute, useValue: { paramMap: params } },
          MessageService,
          ConfirmationService,
          { provide: CollectionsApiService, useValue: collectionsApi },
          { provide: EnsemblesApiService, useValue: { load: () => of({ name: 'Concert Band' }) } },
          {
            provide: TranslationService,
            useValue: { t: (k: string, p?: { app?: string }) => (p?.app ? `${k}:${p.app}` : k), formatLocale: () => 'de-DE', version: { subscribe: () => {} } },
          },
        ],
      })
      .compileComponents();

    const fixture = TestBed.createComponent(CollectionDetailPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
    messageService = TestBed.inject(MessageService);
    confirmationService = TestBed.inject(ConfirmationService);
  }

  it('shows the copy when the address changes to it, and not the original meanwhile', () => {
    const copy = new Subject<SheetCollection>();
    collectionsApi.load.mockReturnValue(copy);
    params.next(convertToParamMap({ id: 'col-2' }));
    expect(collectionsApi.load).toHaveBeenLastCalledWith('col-2');
    expect((component as any).collection()).toBeNull();
    copy.next(makeCollection({ id: 'col-2' as any, name: 'Second evening' }));
    expect((component as any).collection().name).toBe('Second evening');
    expect((component as any).collectionId()).toBe('col-2');
  });

  // ── who gets the table of contents and the export of every part ──

  describe('full export', () => {
    const playsTrumpet = () =>
      TestBed.inject(MyAccessService).access.set({ ownInstrumentIds: ['TRUMPET'], standInInstrumentIds: [] });

    it('is there for the librarian, also one who plays', () => {
      playsTrumpet();
      expect((component as any).showsFullExport()).toBe(true);
    });

    it('is left out for a musician, who downloads their own parts', async () => {
      TestBed.resetTestingModule();
      await create([]);
      playsTrumpet();
      expect((component as any).showsFullExport()).toBe(false);
    });

    it('stays for a user without a part of their own', async () => {
      TestBed.resetTestingModule();
      await create([]);
      TestBed.inject(MyAccessService).access.set({ ownInstrumentIds: [], standInInstrumentIds: [] });
      expect((component as any).showsFullExport()).toBe(true);
    });
  });

  // ── download my parts ──────────────────────────────────

  describe('download my parts', () => {
    const plays = (standInInstrumentIds: string[] = []) => {
      TestBed.inject(MyAccessService).access.set({ ownInstrumentIds: ['TRUMPET'], standInInstrumentIds });
      TestBed.tick();
    };
    const menu = (): MenuItem[] => (component as any).myPartsMenuItems();
    const labels = () => menu().map((item) => item.label);

    /** A download the server sends in `format`, always with a ZIP's content type. */
    const sentAs = (format: string) =>
      new HttpResponse({
        body: new Blob(['x']),
        headers: new HttpHeaders({ 'Parts-Format': format, 'Content-Type': 'application/zip' }),
      });

    beforeEach(() => {
      URL.createObjectURL = vi.fn().mockReturnValue('blob:x');
      URL.revokeObjectURL = vi.fn();
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    });

    afterEach(() => vi.restoreAllMocks());

    it('offers the formats of the server, without the ZIP of the button itself', () => {
      plays();
      expect(labels()).toEqual([
        'collections.myParts.asPdf',
        'collections.myParts.forApp:App A',
        'collections.myParts.forAppExperimental:App B',
      ]);
    });

    it('starts with the stand-in parts for those who have some', () => {
      plays(['CORNET']);
      expect(labels()[0]).toBe('collections.myParts.withStandIns');
      expect(labels()).toHaveLength(4);
    });

    it('asks for the formats only when the user plays an instrument', () => {
      TestBed.tick();
      expect(collectionsApi.partsFormats).not.toHaveBeenCalled();
      plays();
      expect(collectionsApi.partsFormats).toHaveBeenCalledOnce();
    });

    it('keeps the one PDF when the list cannot be loaded', () => {
      collectionsApi.partsFormats.mockReturnValue(throwError(() => new Error('offline')));
      plays();
      expect(labels()).toEqual(['collections.myParts.asPdf']);
    });

    it('downloads in the format of the menu item', () => {
      collectionsApi.downloadMyParts.mockReturnValue(of(sentAs('APP_A')));
      const add = vi.spyOn(messageService, 'add');
      plays();
      menu()[1].command!({});
      expect(collectionsApi.downloadMyParts).toHaveBeenCalledWith('col-1', false, 'APP_A');
      // An app's format may be a ZIP itself: no "you get the ZIP instead"
      expect(add).not.toHaveBeenCalled();
    });

    it('says so when the ZIP comes instead', () => {
      collectionsApi.downloadMyParts.mockReturnValue(of(sentAs('ZIP')));
      const add = vi.spyOn(messageService, 'add');
      (component as any).downloadMyParts(false, 'MERGED_PDF');
      expect(add).toHaveBeenCalledWith({ severity: 'info', summary: 'collections.myParts.zipInstead' });
      add.mockClear();
      (component as any).downloadMyParts(false, 'ZIP');
      expect(add).not.toHaveBeenCalled();
    });
  });

  // ── isSetlist ──────────────────────────────────────────

  it('isSetlist is true when collection type is SETLIST', () => {
    (component as any).collection.set(makeCollection({ type: 'SETLIST' }));
    expect((component as any).isSetlist).toBe(true);
  });

  it('isSetlist is false when collection type is FOLDER', () => {
    (component as any).collection.set(makeCollection({ type: 'FOLDER' }));
    expect((component as any).isSetlist).toBe(false);
  });

  it('isSetlist is false when collection is null', () => {
    (component as any).collection.set(null);
    expect((component as any).isSetlist).toBe(false);
  });

  it('isSetlist is false when collection has no type', () => {
    (component as any).collection.set(makeCollection({ type: undefined }));
    expect((component as any).isSetlist).toBe(false);
  });

  // ── generateGemaSetlist ────────────────────────────────

  it('generateGemaSetlist calls downloadGemaSetlist with the current collectionId', () => {
    (component as any).generateGemaSetlist();
    expect(collectionsApi.downloadGemaSetlist).toHaveBeenCalledWith('col-1');
  });

  it('generateGemaSetlist shows error toast when API call fails', () => {
    collectionsApi.downloadGemaSetlist.mockReturnValue(throwError(() => new Error('server error')));
    vi.spyOn(messageService, 'add');

    (component as any).generateGemaSetlist();

    expect(messageService.add).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'error' }),
    );
  });

  // ── release ────────────────────────────────────────────

  /** Opens the confirm dialog through `open`, then accepts it; returns what the dialog said. */
  function confirmAndAccept(open: () => void): Confirmation {
    let shown: Confirmation | undefined;
    vi.spyOn(confirmationService, 'confirm').mockImplementation((confirmation) => {
      shown = confirmation;
      confirmation.accept?.();
      return confirmationService;
    });
    open();
    return shown!;
  }

  it('releasing asks first, naming the ensemble and the number of pieces, then releases', () => {
    (component as any).ensembleName.set('Concert Band');
    const collection = { visibility: 'ADMINS_ONLY', ensembleId: 'ens-1' as any } as const;
    (component as any).collection.set(makeCollection({ ...collection, items: [] }));
    // Added since the page was opened
    const items = [{ type: 'SHEET' }, { type: 'TEXT' }, { type: 'SHEET' }] as any;
    collectionsApi.load.mockReturnValue(of(makeCollection({ ...collection, items })));
    const translate = vi.spyOn(TestBed.inject(TranslationService), 't');

    const shown = confirmAndAccept(() => (component as any).confirmRelease());

    expect(shown.message).toBe('collections.release.confirm');
    expect(translate).toHaveBeenCalledWith('collections.release.confirm', { ensemble: 'Concert Band', count: 2 });
    expect(collectionsApi.update).toHaveBeenCalledWith(
      'col-1',
      expect.objectContaining({ visibility: 'WHOLE_ENSEMBLE', ensembleId: 'ens-1' }),
    );
    expect(collectionsApi.update.mock.calls[0][1].items).toBeUndefined();
  });

  it('releasing a single piece says so', () => {
    const collection = makeCollection({ ensembleId: 'ens-1' as any, items: [{ type: 'SHEET' }] as any });
    (component as any).collection.set(collection);
    collectionsApi.load.mockReturnValue(of(collection));

    expect(confirmAndAccept(() => (component as any).confirmRelease()).message).toBe('collections.release.confirmOne');
  });

  it('releasing without an ensemble does nothing', () => {
    vi.spyOn(confirmationService, 'confirm');
    (component as any).collection.set(makeCollection({ visibility: 'ADMINS_ONLY' }));

    (component as any).confirmRelease();

    expect(confirmationService.confirm).not.toHaveBeenCalled();
    expect(collectionsApi.update).not.toHaveBeenCalled();
  });

  it('withdrawing the release makes the collection not released again', () => {
    (component as any).collection.set(makeCollection({ visibility: 'WHOLE_ENSEMBLE', ensembleId: 'ens-1' as any }));

    confirmAndAccept(() => (component as any).confirmWithdraw());

    expect(collectionsApi.update).toHaveBeenCalledWith('col-1', expect.objectContaining({ visibility: 'ADMINS_ONLY' }));
  });

  it('archiving marks the page, bringing it back removes the mark', () => {
    (component as any).collection.set(makeCollection());
    (component as any).setArchived(true);
    expect(collectionsApi.setArchived).toHaveBeenCalledWith('col-1', true);
    expect((component as any).collection().archived).toBe(true);
    (component as any).setArchived(false);
    expect((component as any).collection().archived).toBe(false);
  });

  it('stays unarchived when the server refuses', () => {
    (component as any).collection.set(makeCollection());
    collectionsApi.setArchived.mockReturnValue(throwError(() => new Error('409')));
    (component as any).setArchived(true);
    expect((component as any).collection().archived).toBeUndefined();
  });
});
