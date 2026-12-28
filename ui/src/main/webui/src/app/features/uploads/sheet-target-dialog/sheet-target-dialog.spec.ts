import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of, Subject, throwError } from 'rxjs';

import { MessageService } from '@openng/optimus-ui/api';

import { SheetTargetDialog, UploadTarget } from './sheet-target-dialog';
import { DocumentsApiService } from '../../../core/api/documents-api.service';
import { SheetsApiService } from '../../../core/api/sheets-api.service';
import { InstrumentationsApiService } from '../../../core/api/instrumentations-api.service';
import { InstrumentsApiService } from '../../../core/api/instruments-api.service';
import { DocumentPreviewService } from '../../../core/document-preview.service';
import { TranslationService } from '../../../core/translation.service';
import { DocumentDownload, Instrumentation } from '../../../model/datamodels';

const FLUTE_PART = { id: 'part-1', instrument: { id: 'flute', name: 'Flute' } } as Instrumentation;
const TUBA_PART = { id: 'part-2', instrument: { id: 'tuba', name: 'Tuba' }, partLabel: '1.' } as Instrumentation;
const MARCH = { id: 'sheet-1', title: 'March' };

/** An OnPush page around the dialog, as the uploads page is. */
@Component({
  imports: [SheetTargetDialog],
  template: `<app-sheet-target-dialog
    [mode]="mode()"
    [doc]="doc()"
    [(visible)]="open"
    (targetChosen)="chosen.push($event)"
    (assigned)="assigned = assigned + 1"
  />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Host {
  readonly mode = signal<'upload' | 'assign'>('assign');
  readonly doc = signal<DocumentDownload | null>({ id: 'doc-1', mimeType: 'application/pdf' } as DocumentDownload);
  readonly open = signal(false);
  readonly chosen: UploadTarget[] = [];
  assigned = 0;
}

describe('SheetTargetDialog', () => {
  let instrumentationsApi: { list: ReturnType<typeof vi.fn>; create: ReturnType<typeof vi.fn> };
  let sheetsApi: { find: ReturnType<typeof vi.fn> };
  let addLinks: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    instrumentationsApi = {
      list: vi.fn().mockReturnValue(of([FLUTE_PART])),
      create: vi.fn().mockReturnValue(of(TUBA_PART)),
    };
    sheetsApi = { find: vi.fn().mockReturnValue(of({ data: [MARCH], totalCount: 1 })) };
    addLinks = vi.fn().mockReturnValue(of(undefined));
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        MessageService,
        { provide: DocumentsApiService, useValue: { addLinks } },
        { provide: SheetsApiService, useValue: sheetsApi },
        { provide: InstrumentationsApiService, useValue: instrumentationsApi },
        {
          provide: InstrumentsApiService,
          useValue: { find: () => of({ data: [{ id: 'tuba', name: 'Tuba' }], totalCount: 1 }) },
        },
        { provide: DocumentPreviewService, useValue: { load: () => throwError(() => new Error('none')) } },
        { provide: TranslationService, useValue: { t: (k: string) => k } },
      ],
    });
  });

  afterEach(() => document.body.querySelectorAll('.p-dialog-mask, .p-dialog').forEach((e) => e.remove()));

  /** Opens the dialog and picks the march; `dialog` reaches the component's logic. */
  function open(mode: 'upload' | 'assign' = 'assign') {
    const fixture = TestBed.createComponent(Host);
    const host = fixture.componentInstance;
    host.mode.set(mode);
    host.open.set(true);
    fixture.detectChanges();
    const dialog = fixture.debugElement.query(By.directive(SheetTargetDialog)).componentInstance as any;
    dialog.selectSheet(MARCH);
    fixture.detectChanges();
    return { fixture, host, dialog };
  }

  it('searches once on opening and lists the parts of the picked sheet', () => {
    open();
    expect(sheetsApi.find).toHaveBeenCalledOnce();
    expect(sheetsApi.find).toHaveBeenCalledWith({ query: undefined, page: 0, size: 10 });
    expect(instrumentationsApi.list).toHaveBeenCalledWith('sheet-1');
    expect(document.querySelector('.p-dialog')!.textContent).toContain('Flute');
  });

  it('shows the parts of the last sheet picked, not of one whose list came later', () => {
    const late = new Subject<Instrumentation[]>();
    instrumentationsApi.list.mockReturnValueOnce(of([FLUTE_PART]));
    const { fixture, dialog } = open();
    instrumentationsApi.list.mockReturnValueOnce(late).mockReturnValueOnce(of([TUBA_PART]));
    dialog.selectSheet({ id: 'sheet-2', title: 'Waltz' });
    dialog.selectSheet({ id: 'sheet-3', title: 'Polka' });
    late.next([FLUTE_PART]);
    fixture.detectChanges();
    expect(dialog.instrs()).toEqual([TUBA_PART]);
  });

  for (const mode of ['assign', 'upload'] as const) {
    it(`points out that the sheet has the new part already and offers it (${mode})`, () => {
      instrumentationsApi.list.mockReturnValue(of([FLUTE_PART, TUBA_PART]));
      const { fixture, host, dialog } = open(mode);
      const notice = () => document.querySelector('[data-testid="new-part-repeated"]');
      const enter = (part: object) => {
        dialog.updateNewPart(part);
        fixture.detectChanges();
      };
      dialog.openNewPart();
      enter({ instrumentId: 'tuba', partLabel: '2.' });
      expect(notice()).toBeNull();
      enter({ partLabel: '1' });
      expect(notice()).not.toBeNull();

      notice()!.querySelector('button')!.click();
      fixture.detectChanges();
      expect(notice()).toBeNull();
      dialog.confirm();
      expect(instrumentationsApi.create).not.toHaveBeenCalled();
      if (mode === 'upload') expect(host.chosen[0].instr).toBe(TUBA_PART);
      else expect([...addLinks.mock.calls[0][2]]).toEqual(['part-2']);
    });
  }

  describe('linking a document', () => {
    it('links to the selected existing part without creating one', () => {
      const { host, dialog } = open();
      expect(dialog.canConfirm()).toBe(false);
      dialog.toggleInstr('part-1');
      dialog.confirm();

      expect(instrumentationsApi.create).not.toHaveBeenCalled();
      expect(addLinks.mock.calls).toEqual([['doc-1', 'sheet-1', new Set(['part-1']), 'PART']]);
      expect(host.assigned).toBe(1);
      expect(host.open()).toBe(false);
    });

    it('suggests the type "part" for parts only, and none once the user chose', () => {
      const { dialog } = open();
      expect(dialog.type()).toBeNull();
      dialog.toggleInstr('part-1');
      expect(dialog.type()).toBe('PART');
      dialog.toggleInstr('sheet');
      expect(dialog.type()).toBeNull();
      dialog.toggleInstr('sheet');
      dialog.chooseType(null);
      expect(dialog.type()).toBe('UNSPECIFIED');
    });

    it('creates the new part and links the document to it', () => {
      const { host, dialog } = open();
      dialog.openNewPart();
      dialog.updateNewPart({ instrumentId: 'tuba', partLabel: ' 1. ', clef: 'BASS' });
      dialog.confirm();

      expect(instrumentationsApi.create).toHaveBeenCalledExactlyOnceWith('sheet-1', {
        instrumentId: 'tuba',
        partLabel: '1.',
        clef: 'BASS',
      });
      expect(addLinks.mock.calls).toEqual([['doc-1', 'sheet-1', new Set(['part-2']), 'PART']]);
      expect(host.open()).toBe(false);
    });

    it('links to existing targets and the new part together', () => {
      const { dialog } = open();
      dialog.toggleInstr('sheet');
      dialog.openNewPart();
      dialog.updateNewPart({ instrumentId: 'tuba' });
      dialog.confirm();

      expect(addLinks.mock.calls).toEqual([['doc-1', 'sheet-1', new Set(['sheet', 'part-2']), undefined]]);
    });

    it('selects all targets at once', () => {
      const { dialog } = open();
      dialog.toggleAll();
      expect(dialog.selectedInstrIds()).toEqual(new Set(['sheet', 'part-1']));
      dialog.toggleAll();
      expect(dialog.selectedInstrIds().size).toBe(0);
    });

    it('cannot be confirmed while the new part has no instrument', () => {
      const { dialog } = open();
      dialog.toggleInstr('part-1');
      dialog.openNewPart();
      expect(dialog.canConfirm()).toBe(false);

      dialog.newPart.set(null);
      expect(dialog.canConfirm()).toBe(true);
    });

    it('keeps the dialog open and links nothing when the part cannot be created', () => {
      instrumentationsApi.create.mockReturnValue(throwError(() => new Error('refused')));
      const { host, dialog } = open();
      dialog.openNewPart();
      dialog.updateNewPart({ instrumentId: 'tuba' });
      dialog.confirm();

      expect(addLinks).not.toHaveBeenCalled();
      expect(dialog.confirming()).toBe(false);
      expect(host.open()).toBe(true);
      expect(dialog.newPart()).toEqual({ instrumentId: 'tuba' });
    });

    it('does not create the part twice when linking failed and is retried', () => {
      addLinks.mockReturnValueOnce(throwError(() => new Error('offline')));
      const { host, dialog } = open();
      dialog.openNewPart();
      dialog.updateNewPart({ instrumentId: 'tuba' });
      dialog.confirm();
      expect(host.open()).toBe(true);
      expect(dialog.instrIsSelected('part-2')).toBe(true);

      dialog.confirm();
      expect(instrumentationsApi.create).toHaveBeenCalledOnce();
      expect(addLinks).toHaveBeenCalledTimes(2);
      expect(host.open()).toBe(false);
    });

    it('drops the new part when another sheet is selected', () => {
      const { dialog } = open();
      dialog.openNewPart();
      dialog.updateNewPart({ instrumentId: 'tuba' });
      dialog.selectSheet({ id: 'sheet-2', title: 'Waltz' });

      expect(dialog.newPart()).toBeNull();
    });

    it('links to the targets confirmed, whatever is clicked while the new part is created', () => {
      const created = new Subject<Instrumentation>();
      instrumentationsApi.create.mockReturnValue(created);
      const { dialog } = open();
      dialog.toggleInstr('part-1');
      dialog.openNewPart();
      dialog.updateNewPart({ instrumentId: 'tuba' });
      dialog.confirm();

      instrumentationsApi.list.mockReturnValue(of([{ id: 'part-9', instrument: { id: 'horn', name: 'Horn' } }]));
      dialog.selectSheet({ id: 'sheet-2', title: 'Waltz' });
      dialog.toggleInstr('part-9');
      created.next(TUBA_PART);
      created.complete();

      expect(addLinks.mock.calls).toEqual([['doc-1', 'sheet-1', new Set(['part-1', 'part-2']), 'PART']]);
      // The other sheet now shown keeps its own parts and selection
      expect(dialog.instrs().map((i: Instrumentation) => i.id)).toEqual(['part-9']);
      expect(dialog.selectedInstrIds()).toEqual(new Set(['part-9']));
    });

    it('a link answered after closing and opening again keeps the button disabled until then, and leaves the dialog open', () => {
      const response = new Subject<void>();
      addLinks.mockReturnValue(response);
      const { fixture, host, dialog } = open();
      dialog.toggleInstr('part-1');
      dialog.confirm();
      host.open.set(false);
      fixture.detectChanges();
      host.open.set(true);
      fixture.detectChanges();
      dialog.selectSheet(MARCH);
      dialog.toggleInstr('sheet');
      fixture.detectChanges();
      const button = () => document.querySelector<HTMLButtonElement>('[data-testid="btn-confirm-sheet-target"] button')!;
      expect(button().disabled).toBe(true);

      response.next();
      response.complete();
      fixture.detectChanges();
      expect(host.assigned).toBe(1);
      expect(host.open()).toBe(true);
      expect(button().disabled).toBe(false);
    });
  });

  describe('as upload target', () => {
    it('takes the sheet or an existing part without creating one', () => {
      const { fixture, host, dialog } = open('upload');
      dialog.confirm();
      expect(host.chosen).toEqual([{ sheet: MARCH, instr: null, type: null }]);
      expect(host.open()).toBe(false);

      host.open.set(true);
      fixture.detectChanges();
      dialog.selectSheet(MARCH);
      dialog.selectedInstr.set(FLUTE_PART);
      dialog.chooseType('SCORE');
      dialog.confirm();
      expect(host.chosen[1]).toEqual({ sheet: MARCH, instr: FLUTE_PART, type: 'SCORE' });
      expect(instrumentationsApi.create).not.toHaveBeenCalled();
    });

    it('creates the new part and makes it the target', () => {
      const { host, dialog } = open('upload');
      dialog.selectedInstr.set(FLUTE_PART);
      dialog.openNewPart();
      expect(dialog.selectedInstr()).toBeNull();
      expect(dialog.canConfirm()).toBe(false);
      dialog.updateNewPart({ instrumentId: 'tuba', partLabel: '1.' });
      dialog.confirm();

      expect(instrumentationsApi.create).toHaveBeenCalledExactlyOnceWith('sheet-1', {
        instrumentId: 'tuba',
        partLabel: '1.',
      });
      expect(host.chosen).toEqual([{ sheet: MARCH, instr: TUBA_PART, type: 'PART' }]);
      expect(host.open()).toBe(false);
      expect(addLinks).not.toHaveBeenCalled();
    });

    it('keeps the dialog open and chooses nothing when the part cannot be created', () => {
      instrumentationsApi.create.mockReturnValue(throwError(() => new Error('refused')));
      const { host, dialog } = open('upload');
      dialog.openNewPart();
      dialog.updateNewPart({ instrumentId: 'tuba' });
      dialog.confirm();

      expect(host.chosen).toEqual([]);
      expect(dialog.confirming()).toBe(false);
      expect(host.open()).toBe(true);
    });
  });

  it('offers the sheet confirmed last on the next opening', () => {
    const { fixture, host, dialog } = open();
    const button = () => document.querySelector<HTMLElement>('[data-testid="btn-last-sheet"] button');
    dialog.toggleInstr('part-1');
    dialog.confirm();
    fixture.detectChanges();
    expect(host.open()).toBe(false);

    host.doc.set({ id: 'doc-2', mimeType: 'application/pdf' } as DocumentDownload);
    host.open.set(true);
    fixture.detectChanges();
    expect(dialog.selectedSheet()).toBeNull();
    button()!.click();
    fixture.detectChanges();
    expect(dialog.selectedSheet()).toEqual(MARCH);
    expect(button()).toBeNull();
  });

  it('offers no sheet that was only looked at', () => {
    const { fixture, host } = open();
    host.open.set(false);
    fixture.detectChanges();
    host.open.set(true);
    fixture.detectChanges();
    expect(document.querySelector('[data-testid="btn-last-sheet"]')).toBeNull();
  });
});
