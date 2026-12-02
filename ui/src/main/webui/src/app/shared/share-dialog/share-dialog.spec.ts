import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of } from 'rxjs';

import { ShareDialogComponent } from './share-dialog';
import { SharesApiService } from '../../core/api/shares-api.service';
import { InstrumentsApiService } from '../../core/api/instruments-api.service';
import { ShareType } from '../../model/datamodels';

interface DialogInternals {
  createLink(): void;
  selectedInstrumentIds: string[];
}

async function setUp(resourceType: ShareType, visible = false) {
  const create = vi.fn().mockReturnValue(of({ id: 'token' }));
  const find = vi.fn().mockReturnValue(of({ data: [{ id: 'TROMPETE', name: 'Trompete' }] }));
  await TestBed.configureTestingModule({
    imports: [ShareDialogComponent],
    providers: [
      provideNoopAnimations(),
      { provide: SharesApiService, useValue: { create } },
      { provide: InstrumentsApiService, useValue: { find } },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(ShareDialogComponent);
  fixture.componentRef.setInput('resourceType', resourceType);
  fixture.componentRef.setInput('resourceId', 'resource-1');
  fixture.componentRef.setInput('resourceLabel', 'A resource');
  fixture.componentRef.setInput('visible', visible);
  fixture.detectChanges();
  return { create, find, dialog: fixture.componentInstance as unknown as DialogInternals };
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

  it('limits a collection link to the picked instruments', async () => {
    const { create, find, dialog } = await setUp('COLLECTION', true);
    expect(find).toHaveBeenCalledOnce();

    dialog.selectedInstrumentIds = ['TROMPETE'];
    dialog.createLink();

    expect(create.mock.calls[0][0].instrumentIds).toEqual(['TROMPETE']);
  });

  it('offers no instrument limit for other links', async () => {
    const { create, find, dialog } = await setUp('SHEET', true);
    expect(find).not.toHaveBeenCalled();

    dialog.createLink();

    expect(create.mock.calls[0][0].instrumentIds).toEqual([]);
  });
});
