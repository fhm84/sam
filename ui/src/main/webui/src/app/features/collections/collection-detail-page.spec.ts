import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { Confirmation, ConfirmationService, MessageService } from '@openng/optimus-ui/api';

import { CollectionDetailPage } from './collection-detail-page';
import { CollectionsApiService, EnsemblesApiService } from '../../core/api';
import { TranslationService } from '../../core/translation.service';
import { SheetCollection } from '../../model/datamodels';
import { provideAuthStub } from '../../core/auth/auth.testing';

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
  };
  let confirmationService: ConfirmationService;
  let messageService: MessageService;

  const fakeBlobResponse = { body: new Blob(), headers: { get: () => null } };

  beforeEach(async () => {
    collectionsApi = {
      load: vi.fn().mockReturnValue(of(makeCollection())),
      downloadToc: vi.fn().mockReturnValue(of(fakeBlobResponse)),
      downloadGemaSetlist: vi.fn().mockReturnValue(of(fakeBlobResponse)),
      export: vi.fn().mockReturnValue(of(fakeBlobResponse)),
      update: vi.fn().mockReturnValue(of(undefined)),
    };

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
          provideAuthStub(),
          provideNoopAnimations(),
          provideRouter([]),
          MessageService,
          ConfirmationService,
          { provide: CollectionsApiService, useValue: collectionsApi },
          { provide: EnsemblesApiService, useValue: { load: () => of({ name: 'Concert Band' }) } },
          {
            provide: TranslationService,
            useValue: { t: (k: string) => k, version: { subscribe: () => {} } },
          },
        ],
      })
      .compileComponents();

    const fixture = TestBed.createComponent(CollectionDetailPage);
    component = fixture.componentInstance;
    fixture.detectChanges(); // triggers ngOnInit (route param is null in test env)
    (component as any).collectionId.set('col-1'); // override after init
    messageService = TestBed.inject(MessageService);
    confirmationService = TestBed.inject(ConfirmationService);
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
    (component as any).collection.set(
      makeCollection({
        visibility: 'ADMINS_ONLY',
        ensembleId: 'ens-1' as any,
        items: [{ type: 'SHEET' }, { type: 'TEXT' }, { type: 'SHEET' }] as any,
      }),
    );

    const shown = confirmAndAccept(() => (component as any).confirmRelease());

    expect(shown.message).toBe('collections.release.confirm');
    expect(collectionsApi.update).toHaveBeenCalledWith(
      'col-1',
      expect.objectContaining({ visibility: 'WHOLE_ENSEMBLE', ensembleId: 'ens-1' }),
    );
    expect(collectionsApi.update.mock.calls[0][1].items).toBeUndefined();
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
});
