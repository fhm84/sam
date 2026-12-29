import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of, Subject, throwError } from 'rxjs';

import { MessageService } from '@openng/optimus-ui/api';

import { BulkAssignDialog } from './bulk-assign-dialog';
import { DocumentsApiService } from '../../../core/api/documents-api.service';
import { SheetsApiService } from '../../../core/api/sheets-api.service';
import { InstrumentationsApiService } from '../../../core/api/instrumentations-api.service';
import { InstrumentsApiService } from '../../../core/api/instruments-api.service';
import { DocumentPreviewService } from '../../../core/document-preview.service';
import { TranslationService } from '../../../core/translation.service';
import { DocumentDownload, SheetMusicSearchResult } from '../../../model/datamodels';

const MARCH = { id: 'sheet-1', title: 'March' };
const DOCS = [
  { id: 'd2', filename: 'scan 2.pdf' },
  { id: 'd1', filename: 'scan 1.pdf' },
] as DocumentDownload[];
const PARTS = [
  { id: 'p1', instrument: { id: 'horn', name: 'Horn' }, partLabel: '1.' },
  { id: 'p2', instrument: { id: 'horn', name: 'Horn' }, partLabel: '2.' },
];

@Component({
  imports: [BulkAssignDialog],
  template: `<app-bulk-assign-dialog [docs]="docs()" [forSheet]="forSheet()" [(visible)]="open" [(lastSheet)]="last" (assigned)="assigned.push($event)" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Host {
  readonly docs = signal(DOCS);
  readonly forSheet = signal<SheetMusicSearchResult | null>(null);
  readonly open = signal(true);
  readonly last = signal<SheetMusicSearchResult | null>(null);
  readonly assigned: string[][] = [];
}

describe('BulkAssignDialog', () => {
  let assign: ReturnType<typeof vi.fn>;
  let list: ReturnType<typeof vi.fn>;
  let preview: ReturnType<typeof vi.fn>;
  let classify: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    assign = vi.fn(() => of([]));
    list = vi.fn(() => of(PARTS));
    classify = vi.fn();
    preview = vi.fn(() => throwError(() => new Error('none')));
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        MessageService,
        { provide: DocumentsApiService, useValue: { assign, classify } },
        { provide: SheetsApiService, useValue: { find: () => of({ data: [MARCH], totalCount: 1 }) } },
        { provide: InstrumentationsApiService, useValue: { list } },
        { provide: InstrumentsApiService, useValue: { find: () => of({ data: [], totalCount: 0 }) } },
        { provide: DocumentPreviewService, useValue: { load: preview } },
        { provide: TranslationService, useValue: { t: (k: string, p?: object) => (p ? `${k} ${JSON.stringify(p)}` : k) } },
      ],
    });
  });

  afterEach(() => document.body.querySelectorAll('.p-dialog-mask, .p-dialog').forEach((e) => e.remove()));

  function open(docs = DOCS, forSheet: SheetMusicSearchResult | null = null) {
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.forSheet.set(forSheet);
    fixture.componentInstance.docs.set(docs);
    fixture.detectChanges();
    const dialog = fixture.debugElement.query(By.directive(BulkAssignDialog)).componentInstance as any;
    const el = (testId: string) => document.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
    const chooseMarch = () => {
      el('target-sheet-row-sheet-1')!.click();
      fixture.detectChanges();
    };
    const button = () => el('btn-bulk-assign')!.querySelector('button')!;
    return { fixture, host: fixture.componentInstance, dialog, el, chooseMarch, button };
  }

  it('asks for the sheet once, then shows a row per document by name', () => {
    const { fixture, chooseMarch, button } = open();
    expect(document.querySelectorAll('[data-testid="bulk-row"]').length).toBe(0);
    expect(button().disabled).toBe(true);
    chooseMarch();
    fixture.detectChanges();
    const rows = [...document.querySelectorAll('[data-testid="bulk-row"]')].map((r) => r.textContent);
    expect(rows[0]).toContain('scan 1.pdf');
    expect(rows[1]).toContain('scan 2.pdf');
    expect(list).toHaveBeenCalledExactlyOnceWith('sheet-1');
  });

  it('on a sheet\'s page, starts with that sheet and offers no other', () => {
    const { el } = open(DOCS, MARCH);
    expect(list).toHaveBeenCalledExactlyOnceWith('sheet-1');
    expect(document.querySelectorAll('[data-testid="bulk-row"]').length).toBe(2);
    expect(el('btn-change-sheet')).toBeNull();
  });

  it('assigns only once every row has a target, in one request', () => {
    const { fixture, host, dialog, el, chooseMarch, button } = open();
    chooseMarch();
    dialog.change(dialog.rows()[0], { targets: ['p1'] });
    fixture.detectChanges();
    expect(button().disabled).toBe(true);
    expect(el('bulk-incomplete')!.textContent).toContain('{"count":1}');

    dialog.change(dialog.rows()[1], { targets: ['p2'] });
    dialog.typeForAll('PART');
    fixture.detectChanges();
    expect(el('bulk-incomplete')).toBeNull();
    button().click();
    fixture.detectChanges();
    expect(assign).toHaveBeenCalledOnce();
    expect(assign.mock.calls[0][0].documents).toMatchObject([
      { documentId: 'd1', instrumentationIds: ['p1'], attachmentType: 'PART' },
      { documentId: 'd2', instrumentationIds: ['p2'], attachmentType: 'PART' },
    ]);
    expect(host.assigned).toEqual([['d1', 'd2']]);
    expect(host.open()).toBe(false);
    expect(host.last()).toEqual(MARCH);
  });

  it('keeps the rows when the server refuses, and cannot be closed while it works', () => {
    const answer = new Subject<any>();
    assign.mockReturnValue(answer);
    const { fixture, host, dialog, chooseMarch, button } = open();
    chooseMarch();
    for (const row of dialog.rows()) dialog.change(row, { targets: ['sheet'] });
    fixture.detectChanges();
    button().click();
    fixture.detectChanges();
    expect(button().disabled).toBe(true);
    expect(document.querySelector('.p-dialog-close-button')).toBeNull();

    answer.error(new Error('conflict'));
    fixture.detectChanges();
    expect(host.open()).toBe(true);
    expect(host.assigned).toEqual([]);
    expect(dialog.rows()[0].targets).toEqual(['sheet']);
    expect(button().disabled).toBe(false);
  });

  it('closes on Escape only until a sheet is chosen, as it would lose the rows', () => {
    const { fixture, host, dialog, chooseMarch } = open();
    const escape = () => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
      fixture.detectChanges();
    };
    chooseMarch();
    escape();
    expect(host.open()).toBe(true);

    dialog.chooseSheet(null);
    fixture.detectChanges();
    escape();
    expect(host.open()).toBe(false);
  });

  describe('suggestions', () => {
    const doc = (id: string, filename: string) => ({ id, filename }) as DocumentDownload;
    const notes = () => [...document.querySelectorAll('[data-testid="bulk-note"]')].map((n) => n.textContent!.trim());
    const reads = (partLabel: string) => ({ suggested: { instrumentId: 'horn', partLabel }, instrumentCandidates: [{ id: 'horn', score: 1 }] });

    it('fills in the part from the file name, ready to be confirmed', () => {
      const { fixture, chooseMarch, button } = open([doc('a', 'March - Horn 1.pdf'), doc('b', 'March - Horn 2.pdf')]);
      chooseMarch();
      fixture.detectChanges();
      expect(notes()).toEqual(['uploads.bulk.suggested', 'uploads.bulk.suggested']);
      button().click();
      expect(assign.mock.calls[0][0].documents.map((d: any) => d.instrumentationIds)).toEqual([['p1'], ['p2']]);
      expect(classify).not.toHaveBeenCalled();
    });

    it('offers the parts that fit equally well, and forgets the suggestion once the user chooses', () => {
      const { fixture, dialog, el, chooseMarch } = open([doc('a', 'Horn.pdf'), doc('b', 'Horn 3.pdf')]);
      chooseMarch();
      fixture.detectChanges();
      expect(dialog.rows()[0].newPart).toMatchObject({ instrumentId: 'horn', partLabel: '3.' });
      expect(notes()).toEqual(['uploads.bulk.suggestedCheck']);
      const buttons = el('bulk-choices')!.querySelectorAll('button');
      expect([...buttons].map((b) => b.textContent!.trim())).toEqual(['Horn · 1.', 'Horn · 2.']);
      buttons[1].click();
      dialog.change(dialog.rows()[0], { newPart: null });
      fixture.detectChanges();
      expect(dialog.rows()[1]).toMatchObject({ targets: ['p2'], suggestion: null });
      expect(el('bulk-choices')).toBeNull();
      expect(notes()).toEqual([]);
    });

    it('lets the AI read only the documents whose names say nothing, one after the other', () => {
      const answers = [new Subject<any>(), new Subject<any>()];
      classify.mockReturnValueOnce(answers[0]).mockReturnValueOnce(answers[1]);
      const { fixture, dialog, el, chooseMarch } = open([...DOCS, doc('a', 'Horn 1.pdf')]);
      chooseMarch();
      fixture.detectChanges();
      expect(classify).not.toHaveBeenCalled();
      expect(el('bulk-unread')!.textContent).toContain('{"count":2}');
      el('bulk-unread')!.querySelector('button')!.click();
      fixture.detectChanges();
      expect(classify).toHaveBeenCalledExactlyOnceWith('d1', true);
      expect(el('bulk-reading')!.textContent).toContain('{"position":1,"total":2}');

      answers[0].next(reads('2. Horn'));
      answers[0].complete();
      expect(classify).toHaveBeenLastCalledWith('d2', true);
      answers[1].error(new Error('timeout'));
      fixture.detectChanges();
      const [, first, second] = dialog.rows();
      expect(first).toMatchObject({ doc: { id: 'd1' }, targets: ['p2'], suggestion: { source: 'ai' } });
      expect(second.targets).toEqual([]);
      expect(notes()).toEqual(['uploads.bulk.suggested', 'uploads.bulk.suggestedByAi', 'uploads.bulk.notRead']);
      // The one that failed can be tried again
      expect(el('bulk-unread')!.textContent).toContain('{"count":1}');
    });

    it('says why the server refused to have a document read, but not what went wrong inside', () => {
      const refused = (status: number, message: string) =>
        throwError(() => new HttpErrorResponse({ status, error: { status, message } }));
      classify
        .mockReturnValueOnce(refused(400, 'The scan is too large to analyse'))
        .mockReturnValueOnce(refused(500, 'Physical file missing: ab/cd'));
      const { fixture, dialog, chooseMarch } = open();
      chooseMarch();
      dialog.readDocuments();
      fixture.detectChanges();
      expect(notes()).toEqual(['uploads.bulk.notRead: The scan is too large to analyse', 'uploads.bulk.notRead']);
    });

    it('skips a row filled in meanwhile, and stops when the dialog closes', () => {
      const answer = new Subject<any>();
      classify.mockReturnValue(answer);
      const { fixture, host, dialog, chooseMarch } = open([...DOCS, doc('d3', 'scan 3.pdf')]);
      chooseMarch();
      dialog.readDocuments();
      dialog.change(dialog.rows()[0], { targets: ['p1'] });
      dialog.change(dialog.rows()[1], { targets: ['p1'] });
      answer.next(reads('2.'));
      expect(dialog.rows()[0].targets).toEqual(['p1']);

      host.open.set(false);
      fixture.detectChanges();
      expect(answer.observed).toBe(false);
      expect(dialog.reading()).toBeNull();
    });

    it('uses what the AI has read for another sheet, too', () => {
      classify.mockReturnValue(of(reads('1.')));
      const { dialog, chooseMarch } = open([DOCS[0]]);
      chooseMarch();
      dialog.readDocuments();
      expect(dialog.rows()[0].targets).toEqual(['p1']);
      list.mockReturnValue(of([{ ...PARTS[0], id: 'other' }]));
      dialog.chooseSheet({ id: 'sheet-2', title: 'Waltz' });
      expect(dialog.rows()[0].targets).toEqual(['other']);
      expect(classify).toHaveBeenCalledOnce();
    });
  });

  it('points out a new part the sheet has and takes that one instead', () => {
    const { fixture, dialog, el, chooseMarch } = open();
    chooseMarch();
    dialog.change(dialog.rows()[0], { newPart: { instrumentId: 'horn', partLabel: '1' } });
    fixture.detectChanges();
    expect(dialog.incomplete()).toBe(2);
    el('bulk-repeated')!.querySelector('button')!.click();
    expect(dialog.rows()[0]).toMatchObject({ newPart: null, targets: ['p1'] });
  });

  it('another sheet clears the targets but keeps types and new parts', () => {
    const { dialog, chooseMarch } = open();
    chooseMarch();
    dialog.change(dialog.rows()[0], { targets: ['p1'], type: 'PART', newPart: { instrumentId: 'tuba' } });
    dialog.chooseSheet({ id: 'sheet-2', title: 'Waltz' });
    expect(dialog.rows()[0]).toMatchObject({ targets: [], type: 'PART', newPart: { instrumentId: 'tuba' } });
  });

  it('previews the row in use and leaves documents out', () => {
    const { fixture, host, dialog, chooseMarch, button } = open();
    chooseMarch();
    expect(preview).toHaveBeenLastCalledWith('d1');
    document.querySelectorAll('[data-testid="bulk-row"]')[1].dispatchEvent(new Event('focusin'));
    fixture.detectChanges();
    expect(preview).toHaveBeenLastCalledWith('d2');

    dialog.leaveOut(dialog.rows()[1]);
    dialog.change(dialog.rows()[0], { targets: ['p1'] });
    fixture.detectChanges();
    expect(preview).toHaveBeenLastCalledWith('d1');
    button().click();
    expect(host.assigned).toEqual([['d1']]);
  });
});
