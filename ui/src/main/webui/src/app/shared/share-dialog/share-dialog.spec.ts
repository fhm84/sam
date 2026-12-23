import { WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Observable, of, throwError } from 'rxjs';

import { ShareDialogComponent } from './share-dialog';
import { SharesApiService } from '../../core/api/shares-api.service';
import { CollectionsApiService } from '../../core/api/collections-api.service';
import { CollectionInstrument, ShareType } from '../../model/datamodels';

interface DialogInternals {
  createLink(): void;
  selectedInstrumentIds: WritableSignal<string[]>;
  phase(): string;
  instruments(): { label: string; value: string }[];
  instrumentsFailed(): boolean;
}

const TRUMPET: CollectionInstrument = { instrument: { id: 'TROMPETE', name: 'Trompete' }, pieceCount: 3 };

async function setUp(
  resourceType: ShareType,
  visible = false,
  instrumentsResponse: Observable<CollectionInstrument[]> = of([TRUMPET]),
) {
  const create = vi.fn().mockReturnValue(of({ id: 'token' }));
  const instruments = vi.fn().mockReturnValue(instrumentsResponse);
  await TestBed.configureTestingModule({
    imports: [ShareDialogComponent],
    providers: [
      provideNoopAnimations(),
      { provide: SharesApiService, useValue: { create } },
      { provide: CollectionsApiService, useValue: { instruments } },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(ShareDialogComponent);
  fixture.componentRef.setInput('resourceType', resourceType);
  fixture.componentRef.setInput('resourceId', 'resource-1');
  fixture.componentRef.setInput('resourceLabel', 'A resource');
  fixture.componentRef.setInput('visible', visible);
  fixture.detectChanges();
  return { fixture, create, instruments, dialog: fixture.componentInstance as unknown as DialogInternals };
}

describe('ShareDialogComponent', () => {
  it('creates a link that expires after 30 days unless someone picks otherwise', async () => {
    const { create, dialog } = await setUp('SHEET');

    dialog.createLink();

    const expiresAt: Date = create.mock.calls[0][0].expiresAt;
    const days = (expiresAt.getTime() - Date.now()) / (24 * 60 * 60 * 1000);
    expect(days).toBeGreaterThan(29.9);
    expect(days).toBeLessThan(30.1);
  });

  it("offers the collection's instruments with their piece counts", async () => {
    const { instruments, dialog } = await setUp('COLLECTION', true);

    expect(instruments).toHaveBeenCalledExactlyOnceWith('resource-1');
    expect(dialog.instruments()).toEqual([{ label: expect.stringContaining('Trompete · '), value: 'TROMPETE' }]);
  });

  it('limits a collection link to the picked instruments', async () => {
    const { create, dialog } = await setUp('COLLECTION', true);

    dialog.selectedInstrumentIds.set(['TROMPETE']);
    dialog.createLink();

    expect(create.mock.calls[0][0].instrumentIds).toEqual(['TROMPETE']);
  });

  it('asks once when the instruments fail to load, and says so', async () => {
    const { fixture, instruments, dialog } = await setUp(
      'COLLECTION',
      true,
      throwError(() => new Error('502')),
    );
    fixture.detectChanges();
    await fixture.whenStable();

    expect(instruments).toHaveBeenCalledOnce();
    expect(dialog.instrumentsFailed()).toBe(true);
  });

  it('starts afresh when opened again', async () => {
    const { fixture, instruments, dialog } = await setUp('COLLECTION', true);
    dialog.selectedInstrumentIds.set(['TROMPETE']);
    dialog.createLink();
    expect(dialog.phase()).toBe('ready');

    fixture.componentRef.setInput('visible', false);
    fixture.detectChanges();
    fixture.componentRef.setInput('visible', true);
    fixture.detectChanges();

    expect(dialog.phase()).toBe('setup');
    expect(dialog.selectedInstrumentIds()).toEqual([]);
    expect(instruments).toHaveBeenCalledTimes(2);
  });

  it('offers no instrument limit for other links', async () => {
    const { create, instruments, dialog } = await setUp('SHEET', true);
    expect(instruments).not.toHaveBeenCalled();

    dialog.createLink();

    expect(create.mock.calls[0][0].instrumentIds).toEqual([]);
  });
});
