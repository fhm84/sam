import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { MessageService } from '@openng/optimus-ui/api';

import { ClassificationDialog } from './classification-dialog';
import { DocumentsApiService } from '../../../core/api/documents-api.service';
import { SheetsApiService } from '../../../core/api/sheets-api.service';
import { PersonsApiService } from '../../../core/api/persons-api.service';
import { InstrumentationsApiService } from '../../../core/api/instrumentations-api.service';
import { InstrumentsApiService } from '../../../core/api/instruments-api.service';
import { DocumentPreviewService } from '../../../core/document-preview.service';
import { TranslationService } from '../../../core/translation.service';

const CATALOGUE = [
  { id: 'flute', name: 'Flute' },
  { id: 'horn', name: 'Tenor Horn', displayName: 'Tenorhorn', transposition: 'Bb' },
  { id: 'tuba', name: 'Tuba' },
];

describe('ClassificationDialog instrument options', () => {
  let findInstruments: ReturnType<typeof vi.fn>;
  let classify: ReturnType<typeof vi.fn>;

  async function open(): Promise<any> {
    await TestBed.overrideComponent(ClassificationDialog, {
      set: { imports: [], template: '<div></div>' },
    })
      .configureTestingModule({
        imports: [ClassificationDialog],
        providers: [
          MessageService,
          { provide: DocumentsApiService, useValue: { classify } },
          { provide: SheetsApiService, useValue: {} },
          { provide: PersonsApiService, useValue: {} },
          { provide: InstrumentationsApiService, useValue: {} },
          { provide: InstrumentsApiService, useValue: { find: findInstruments } },
          { provide: DocumentPreviewService, useValue: { load: () => throwError(() => new Error('none')) } },
          { provide: TranslationService, useValue: { t: (k: string) => k } },
        ],
      })
      .compileComponents();

    const fixture = TestBed.createComponent(ClassificationDialog);
    fixture.componentRef.setInput('doc', { id: 'doc-1' });
    fixture.componentRef.setInput('visible', true);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  beforeEach(() => {
    findInstruments = vi.fn().mockReturnValue(of({ data: CATALOGUE, totalCount: 3 }));
    classify = vi.fn().mockReturnValue(of({ instrumentCandidates: [], suggested: {} }));
  });

  it('offers the whole catalogue when the AI matched no instrument', async () => {
    const component = await open();

    expect(component.instrumentOptions()).toEqual([
      { label: 'Flute', value: 'flute' },
      { label: 'Tenorhorn (Bb)', value: 'horn' },
      { label: 'Tuba', value: 'tuba' },
    ]);
  });

  it('lists the AI matches first and each instrument only once', async () => {
    classify.mockReturnValue(
      of({ instrumentCandidates: [{ id: 'tuba', name: 'Tuba', score: 0.8 }], suggested: { instrumentId: 'tuba' } }),
    );
    const component = await open();

    expect(component.instrId).toBe('tuba');
    expect(component.instrumentOptions()).toEqual([
      { label: 'Tuba (80%)', value: 'tuba' },
      { label: 'Flute', value: 'flute' },
      { label: 'Tenorhorn (Bb)', value: 'horn' },
    ]);
  });

  it('keeps the AI matches when the catalogue cannot be loaded', async () => {
    findInstruments.mockReturnValue(throwError(() => new Error('offline')));
    classify.mockReturnValue(
      of({ instrumentCandidates: [{ id: 'tuba', name: 'Tuba', score: 0.8 }], suggested: {} }),
    );
    const component = await open();

    expect(component.instrumentOptions()).toEqual([{ label: 'Tuba (80%)', value: 'tuba' }]);
    expect(component.instrumentsLoading()).toBe(false);
  });
});
