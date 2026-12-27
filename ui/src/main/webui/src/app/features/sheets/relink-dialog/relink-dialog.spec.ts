import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MessageService } from '@openng/optimus-ui/api';
import { of, Subject, throwError } from 'rxjs';

import { DocumentsApiService } from '../../../core/api/documents-api.service';
import { InstrumentationsApiService } from '../../../core/api/instrumentations-api.service';
import { SheetsApiService } from '../../../core/api/sheets-api.service';
import { TranslationService } from '../../../core/translation.service';
import { Attachment, Instrumentation } from '../../../model/datamodels';
import { LinkedDocument, RelinkDialog } from './relink-dialog';

const part = (id: string, instrument: string, label: string) =>
  ({ id, instrument: { id: instrument, name: instrument }, partLabel: label }) as Instrumentation;
const DOC = { id: 'd1', displayName: 'horn.pdf', type: 'PART', checksum: 'abc' } as Attachment;
const WALTZ = { id: 's2', title: 'Waltz' };

describe('RelinkDialog', () => {
  let api: Record<'list' | 'linkToSheet' | 'returnToUploads', ReturnType<typeof vi.fn>>;
  let listParts: ReturnType<typeof vi.fn>;
  let fixture: ComponentFixture<RelinkDialog>;
  let dialog: any;
  let moved: number;

  beforeEach(() => {
    api = {
      list: vi.fn(() => of({ data: [DOC], totalCount: 1 })),
      linkToSheet: vi.fn(() => of(undefined)),
      returnToUploads: vi.fn(() => of(undefined)),
    };
    listParts = vi.fn(() => of([part('q1', 'horn', '1'), part('q2', 'horn', '2.'), part('q3', 'tuba', '')]));
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        MessageService,
        {
          provide: DocumentsApiService,
          useValue: { ...api, forSheets: (s: string) => `/${s}`, forInstrumentations: (s: string, p: string) => `/${s}/${p}` },
        },
        { provide: InstrumentationsApiService, useValue: { list: listParts } },
        { provide: SheetsApiService, useValue: { find: () => of({ data: [WALTZ], totalCount: 1 }) } },
        { provide: TranslationService, useValue: { t: (k: string) => k } },
      ],
    });
  });

  afterEach(() => document.body.querySelectorAll('.p-dialog-mask, .p-dialog').forEach((e) => e.remove()));

  function open(link: LinkedDocument): void {
    fixture = TestBed.createComponent(RelinkDialog);
    fixture.componentRef.setInput('sheet', { id: 's1', title: 'March' });
    fixture.componentRef.setInput('parts', [part('p1', 'horn', '1.'), part('p2', 'horn', '2.')]);
    fixture.componentRef.setInput('link', link);
    fixture.componentRef.setInput('visible', true);
    dialog = fixture.componentInstance;
    moved = 0;
    dialog.moved.subscribe(() => moved++);
    fixture.detectChanges();
  }

  const el = (testId: string) => document.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
  const click = (testId: string) => {
    el(testId)!.querySelector('button')!.click();
    fixture.detectChanges();
  };

  it('starts with the place and type the document has, and moves it within the sheet', () => {
    open({ doc: DOC, instrId: 'p1' });
    expect([dialog.target(), dialog.type()]).toEqual(['p1', 'PART']);
    expect(el('relink-sheet')!.textContent).toBe('March');
    dialog.target.set('sheet');
    dialog.type.set('FULL_SCORE');
    click('btn-save-relink');
    expect(api.linkToSheet).toHaveBeenCalledExactlyOnceWith('d1', 's1', undefined, 'FULL_SCORE');
    expect([moved, dialog.visible()]).toEqual([1, false]);
  });

  it('moves the document to the same part of another sheet, found by the search', () => {
    open({ doc: DOC, instrId: 'p1' });
    click('btn-relink-other-sheet');
    expect(el('btn-save-relink')!.querySelector('button')!.disabled).toBe(true);
    el('target-sheet-row-s2')!.click();
    fixture.detectChanges();
    expect(listParts).toHaveBeenCalledExactlyOnceWith('s2');
    expect(el('relink-sheet')!.textContent).toBe('Waltz');
    expect(dialog.target()).toBe('q1');
    click('btn-save-relink');
    expect(api.linkToSheet).toHaveBeenCalledExactlyOnceWith('d1', 's2', 'q1', 'PART');
  });

  it('asks for the part when the other sheet has no such part, and knows the way back', () => {
    listParts.mockReturnValue(of([part('q3', 'tuba', '')]));
    open({ doc: DOC, instrId: 'p1' });
    dialog.chooseSheet(WALTZ);
    fixture.detectChanges();
    expect(dialog.target()).toBeNull();
    expect(el('btn-save-relink')!.querySelector('button')!.disabled).toBe(true);

    dialog.chooseSheet({ id: 's1', title: 'March' });
    expect([dialog.otherSheet(), dialog.target()]).toEqual([null, 'p1']);
  });

  it("keeps a sheet's own document on the sheet level of the other one", () => {
    open({ doc: DOC, instrId: null });
    dialog.chooseSheet(WALTZ);
    expect(dialog.target()).toBe('sheet');
  });

  it('puts the document back into the uploads', () => {
    open({ doc: DOC, instrId: 'p1' });
    expect(api.list).toHaveBeenCalledWith('/s1/p1');
    click('btn-return-to-uploads');
    expect(api.returnToUploads).toHaveBeenCalledExactlyOnceWith('d1');
    expect([moved, dialog.visible()]).toEqual([1, false]);
  });

  it('offers no way back to the uploads for a file linked elsewhere, or while that is unknown', () => {
    const answer = new Subject<object>();
    api.list.mockReturnValue(answer);
    open({ doc: DOC, instrId: null });
    expect(el('btn-return-to-uploads')).toBeNull();
    answer.next({ data: [{ ...DOC, linkedElsewhere: true }] });
    fixture.detectChanges();
    expect(el('btn-return-to-uploads')).toBeNull();
    expect(el('relink-linked-elsewhere')).not.toBeNull();
  });

  it('stays open when the server refuses', () => {
    api.linkToSheet.mockReturnValue(throwError(() => new Error('409')));
    open({ doc: DOC, instrId: 'p1' });
    click('btn-save-relink');
    expect([moved, dialog.visible(), dialog.saving()]).toEqual([0, true, false]);
  });
});
