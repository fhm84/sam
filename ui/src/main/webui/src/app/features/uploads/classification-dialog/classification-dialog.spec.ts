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
  let apply: ReturnType<typeof vi.fn>;

  async function open(): Promise<any> {
    await TestBed.overrideComponent(ClassificationDialog, {
      set: { imports: [], template: '<div></div>' },
    })
      .configureTestingModule({
        imports: [ClassificationDialog],
        providers: [
          MessageService,
          { provide: DocumentsApiService, useValue: { classify, apply } },
          { provide: SheetsApiService, useValue: {} },
          { provide: PersonsApiService, useValue: {} },
          { provide: InstrumentationsApiService, useValue: { list: () => of([]) } },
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
    apply = vi.fn().mockReturnValue(of({ sheetId: 'sheet-1' }));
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
  it('lets the user pick when several instruments match equally', async () => {
    classify.mockReturnValue(
      of({
        instrumentCandidates: [
          { id: 'horn-bb', name: 'Horn', transposition: 'Bb', score: 0.5 },
          { id: 'horn-f', name: 'Horn', transposition: 'F', score: 0.5 },
        ],
        suggested: { title: 'March' },
      }),
    );
    const component = await open();

    expect(component.instrMode).toBe('existing');
    expect(component.instrId).toBeNull();
    expect(component.canApply()).toBe(false);
    component.instrId = 'horn-f';
    expect(component.canApply()).toBe(true);
  });

  it('sends no composer or arranger for an existing piece', async () => {
    classify.mockReturnValue(
      of({
        instrumentCandidates: [],
        matchedSheetTitle: 'March',
        suggested: { sheetId: 'sheet-1', composerName: 'New Composer', arrangerName: 'New Arranger' },
      }),
    );
    const component = await open();

    expect(component.canApply()).toBe(true);
    component.apply();
    expect(apply).toHaveBeenCalledOnce();
    const req = apply.mock.calls[0][1];
    expect(req.sheetId).toBe('sheet-1');
    expect(req.composerName).toBeUndefined();
    expect(req.arrangerName).toBeUndefined();
  });

  it('still sends a new composer for a new piece', async () => {
    classify.mockReturnValue(
      of({ instrumentCandidates: [], suggested: { title: 'March', composerName: 'New Composer' } }),
    );
    const component = await open();

    component.apply();
    expect(apply.mock.calls[0][1].composerName).toBe('New Composer');
  });

  it('typed text in the composer picker blocks Apply until a person is chosen', async () => {
    classify.mockReturnValue(
      of({ instrumentCandidates: [], composer: 'Brahms', suggested: { title: 'March', composerId: 'p1' } }),
    );
    const component = await open();
    expect(component.composerMode).toBe('existing');
    expect(component.canApply()).toBe(true);

    component.composerModel = 'Brahm';
    expect(component.canApply()).toBe(false);

    component.composerModel = { id: 'p2', name: 'Johannes Brahms' };
    component.apply();
    expect(apply.mock.calls[0][1].composerId).toBe('p2');
  });
});
