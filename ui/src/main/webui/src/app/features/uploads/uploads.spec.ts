import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';

import { ConfirmationService, MessageService } from '@openng/optimus-ui/api';

import { Uploads } from './uploads';
import { DocumentsApiService } from '../../core/api/documents-api.service';
import { SheetsApiService } from '../../core/api/sheets-api.service';
import { InstrumentationsApiService } from '../../core/api/instrumentations-api.service';
import { InstrumentsApiService } from '../../core/api/instruments-api.service';
import { DocumentPreviewService } from '../../core/document-preview.service';
import { TranslationService } from '../../core/translation.service';

const FLUTE_PART = { id: 'part-1', instrument: { id: 'flute', name: 'Flute' } };
const TUBA_PART = { id: 'part-2', instrument: { id: 'tuba', name: 'Tuba' }, partLabel: '1.' };

describe('Uploads: sheet picker', () => {
  let component: any;
  let instrumentationsApi: { list: ReturnType<typeof vi.fn>; create: ReturnType<typeof vi.fn> };
  let addLinks: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    instrumentationsApi = {
      list: vi.fn().mockReturnValue(of([FLUTE_PART])),
      create: vi.fn().mockReturnValue(of(TUBA_PART)),
    };
    addLinks = vi.fn().mockReturnValue(of(undefined));

    await TestBed.overrideComponent(Uploads, {
      set: { imports: [], template: '<div></div>', providers: [ConfirmationService] },
    })
      .configureTestingModule({
        imports: [Uploads],
        providers: [
          MessageService,
          {
            provide: DocumentsApiService,
            useValue: {
              forTopLevel: () => '/api/documents',
              listUnlinked: () => of({ data: [], totalCount: 0 }),
              addLinks,
            },
          },
          { provide: SheetsApiService, useValue: { find: () => of({ data: [], totalCount: 0 }) } },
          { provide: InstrumentationsApiService, useValue: instrumentationsApi },
          {
            provide: InstrumentsApiService,
            useValue: { find: () => of({ data: [{ id: 'tuba', name: 'Tuba' }], totalCount: 1 }) },
          },
          { provide: DocumentPreviewService, useValue: { load: () => throwError(() => new Error('none')) } },
          { provide: Router, useValue: { navigate: vi.fn() } },
          { provide: TranslationService, useValue: { t: (k: string) => k } },
        ],
      })
      .compileComponents();

    const fixture = TestBed.createComponent(Uploads);
    component = fixture.componentInstance;
    fixture.detectChanges();
    component.openAssignPicker({ id: 'doc-1', mimeType: 'application/pdf' });
    component.selectPickerSheet({ id: 'sheet-1', title: 'March' });
  });

  it('links to the selected existing part without creating one', () => {
    expect(component.canConfirmPicker()).toBe(false);
    component.togglePickerInstr('part-1');
    component.confirmPicker();

    expect(instrumentationsApi.create).not.toHaveBeenCalled();
    expect(addLinks.mock.calls).toEqual([['doc-1', 'sheet-1', new Set(['part-1']), undefined]]);
    expect(component.pickerVisible()).toBe(false);
  });

  it('creates the new part and links the document to it', () => {
    component.openNewPart();
    expect(component.instrumentOptions()).toEqual([{ label: 'Tuba', value: 'tuba' }]);
    component.updateNewPart({ instrumentId: 'tuba', partLabel: ' 1. ', clef: 'BASS' });
    component.confirmPicker();

    expect(instrumentationsApi.create).toHaveBeenCalledExactlyOnceWith('sheet-1', {
      instrumentId: 'tuba',
      partLabel: '1.',
      clef: 'BASS',
    });
    expect(addLinks.mock.calls).toEqual([['doc-1', 'sheet-1', new Set(['part-2']), undefined]]);
    expect(component.pickerVisible()).toBe(false);
  });

  it('links to existing targets and the new part together', () => {
    component.togglePickerInstr('sheet');
    component.openNewPart();
    component.updateNewPart({ instrumentId: 'tuba' });
    component.confirmPicker();

    expect(addLinks.mock.calls).toEqual([['doc-1', 'sheet-1', new Set(['sheet', 'part-2']), undefined]]);
  });

  it('cannot be confirmed while the new part has no instrument', () => {
    component.togglePickerInstr('part-1');
    component.openNewPart();
    expect(component.canConfirmPicker()).toBe(false);

    component.newPart.set(null);
    expect(component.canConfirmPicker()).toBe(true);
  });

  it('keeps the dialog open and links nothing when the part cannot be created', () => {
    instrumentationsApi.create.mockReturnValue(throwError(() => new Error('refused')));
    component.openNewPart();
    component.updateNewPart({ instrumentId: 'tuba' });
    component.confirmPicker();

    expect(addLinks).not.toHaveBeenCalled();
    expect(component.assigning()).toBe(false);
    expect(component.pickerVisible()).toBe(true);
    expect(component.newPart()).toEqual({ instrumentId: 'tuba' });
  });

  it('does not create the part twice when linking failed and is retried', () => {
    addLinks.mockReturnValueOnce(throwError(() => new Error('offline')));
    component.openNewPart();
    component.updateNewPart({ instrumentId: 'tuba' });
    component.confirmPicker();
    expect(component.pickerVisible()).toBe(true);
    expect(component.pickerInstrIsSelected('part-2')).toBe(true);

    component.confirmPicker();
    expect(instrumentationsApi.create).toHaveBeenCalledOnce();
    expect(addLinks).toHaveBeenCalledTimes(2);
    expect(component.pickerVisible()).toBe(false);
  });

  it('drops the new part when another sheet is selected', () => {
    component.openNewPart();
    component.updateNewPart({ instrumentId: 'tuba' });
    component.selectPickerSheet({ id: 'sheet-2', title: 'Waltz' });

    expect(component.newPart()).toBeNull();
  });

  describe('as upload target', () => {
    beforeEach(() => {
      component.openUploadPicker();
      component.selectPickerSheet({ id: 'sheet-1', title: 'March' });
    });

    it('takes the sheet or an existing part without creating one', () => {
      component.confirmPicker();
      expect(component.uploadTargetSheet().id).toBe('sheet-1');
      expect(component.uploadTargetInstr()).toBeNull();

      component.openUploadPicker();
      component.selectPickerSheet({ id: 'sheet-1', title: 'March' });
      component.onPickerInstrChange({ value: FLUTE_PART });
      component.confirmPicker();
      expect(component.uploadTargetInstr()).toEqual(FLUTE_PART);
      expect(instrumentationsApi.create).not.toHaveBeenCalled();
    });

    it('creates the new part and makes it the target', () => {
      component.onPickerInstrChange({ value: FLUTE_PART });
      component.openNewPart();
      expect(component.canConfirmPicker()).toBe(false);
      component.updateNewPart({ instrumentId: 'tuba', partLabel: '1.' });
      component.confirmPicker();

      expect(instrumentationsApi.create).toHaveBeenCalledExactlyOnceWith('sheet-1', {
        instrumentId: 'tuba',
        partLabel: '1.',
      });
      expect(component.uploadTargetInstr()).toEqual(TUBA_PART);
      expect(component.pickerVisible()).toBe(false);
      expect(addLinks).not.toHaveBeenCalled();
    });

    it('keeps the dialog open and the old target when the part cannot be created', () => {
      instrumentationsApi.create.mockReturnValue(throwError(() => new Error('refused')));
      component.openNewPart();
      component.updateNewPart({ instrumentId: 'tuba' });
      component.confirmPicker();

      expect(component.uploadTargetSheet()).toBeNull();
      expect(component.assigning()).toBe(false);
      expect(component.pickerVisible()).toBe(true);
    });
  });
});
