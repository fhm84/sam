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
  { id: 'd2', filename: 'Horn 2.pdf' },
  { id: 'd1', filename: 'Horn 1.pdf' },
] as DocumentDownload[];
const PARTS = [
  { id: 'p1', instrument: { id: 'horn', name: 'Horn' }, partLabel: '1.' },
  { id: 'p2', instrument: { id: 'horn', name: 'Horn' }, partLabel: '2.' },
];

@Component({
  imports: [BulkAssignDialog],
  template: `<app-bulk-assign-dialog [docs]="docs()" [(visible)]="open" [(lastSheet)]="last" (assigned)="assigned.push($event)" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Host {
  readonly docs = signal(DOCS);
  readonly open = signal(true);
  readonly last = signal<SheetMusicSearchResult | null>(null);
  readonly assigned: string[][] = [];
}

describe('BulkAssignDialog', () => {
  let assign: ReturnType<typeof vi.fn>;
  let list: ReturnType<typeof vi.fn>;
  let preview: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    assign = vi.fn(() => of([]));
    list = vi.fn(() => of(PARTS));
    preview = vi.fn(() => throwError(() => new Error('none')));
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        MessageService,
        { provide: DocumentsApiService, useValue: { assign } },
        { provide: SheetsApiService, useValue: { find: () => of({ data: [MARCH], totalCount: 1 }) } },
        { provide: InstrumentationsApiService, useValue: { list } },
        { provide: InstrumentsApiService, useValue: { find: () => of({ data: [], totalCount: 0 }) } },
        { provide: DocumentPreviewService, useValue: { load: preview } },
        { provide: TranslationService, useValue: { t: (k: string, p?: object) => (p ? `${k} ${JSON.stringify(p)}` : k) } },
      ],
    });
  });

  afterEach(() => document.body.querySelectorAll('.p-dialog-mask, .p-dialog').forEach((e) => e.remove()));

  function open() {
    const fixture = TestBed.createComponent(Host);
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
    expect(rows[0]).toContain('Horn 1.pdf');
    expect(rows[1]).toContain('Horn 2.pdf');
    expect(list).toHaveBeenCalledExactlyOnceWith('sheet-1');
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
