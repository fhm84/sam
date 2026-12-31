import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ConfirmationService, MessageService } from '@openng/optimus-ui/api';
import { Observable, of } from 'rxjs';

import { DocumentsApiService } from '../../core/api/documents-api.service';
import { TranslationService } from '../../core/translation.service';
import { Attachment, Instrumentation } from '../../model/datamodels';
import { provideAuthStub } from '../../core/auth/auth.testing';
import { SheetDocuments } from './sheet-documents/sheet-documents';
import { SheetParts } from './sheet-parts/sheet-parts';

const files = ['a.pdf', 'b.pdf', 'c.pdf'].map((name) => new File(['x'], name, { type: 'application/pdf' }));

/** Several files dropped or chosen at once, on a sheet and on one of its parts. */
describe('uploading several files', () => {
  /** Stands in for the server: path → file names. */
  let stored: Map<string, string[]>;
  let types: (string | undefined)[];

  beforeEach(() => {
    // The parts table's pinned column needs one, jsdom has none
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
    stored = new Map();
    types = [];
    const documentsApi = {
      forSheets: (id: string) => `/sheets/${id}`,
      forInstrumentations: (id: string, part: string) => `/sheets/${id}/parts/${part}`,
      list: (path: string) => of({ data: (stored.get(path) ?? []).map((n) => ({ id: n, displayName: n }) as Attachment) }),
      upload: (path: string, f: File, type?: string) =>
        new Observable((o) => {
          types.push(type);
          stored.set(path, [...(stored.get(path) ?? []), f.name]);
          o.next({ type: 'complete' });
          o.complete();
        }),
    };
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        provideAuthStub(),
        ConfirmationService,
        MessageService,
        { provide: DocumentsApiService, useValue: documentsApi },
        { provide: TranslationService, useValue: { t: (k: string) => k, formatLocale: () => 'de-DE' } },
      ],
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  function drop(zone: Element, dropped = files): void {
    const event = new Event('drop', { bubbles: true, cancelable: true });
    Object.assign(event, { dataTransfer: { files: dropped } });
    zone.dispatchEvent(event);
  }

  const names = (el: Element) => [...el.querySelectorAll('.doc-row-name')].map((n) => n.textContent!.trim());

  it('takes every file dropped on a sheet or chosen in the file dialog', () => {
    const fixture = TestBed.createComponent(SheetDocuments);
    fixture.componentRef.setInput('sheetId', 's1');
    fixture.componentRef.setInput('dropZone', true);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;

    drop(el.querySelector('.drop-zone')!);
    fixture.detectChanges();
    expect(names(el)).toEqual(['a.pdf', 'b.pdf', 'c.pdf']);

    const input = el.querySelector<HTMLInputElement>('input[type=file]')!;
    expect(input.multiple).toBe(true);
    Object.defineProperty(input, 'files', { value: files.slice(0, 2) });
    input.dispatchEvent(new Event('change'));
    expect(stored.get('/sheets/s1')).toHaveLength(5);
    // Score, cover, programme note: a sheet's file says nothing about its type
    expect(types).toEqual(Array(5).fill(undefined));
  });

  it("keeps a part's new files in view when its row is closed and opened again", () => {
    const fixture = TestBed.createComponent(SheetParts);
    fixture.componentRef.setInput('sheet', { id: 's1', title: 'March' });
    fixture.componentRef.setInput('parts', [{ id: 'p1', instrument: { name: 'Horn' }, attachments: [] } as unknown as Instrumentation]);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    const toggle = () => {
      el.querySelector<HTMLElement>('.expand-col button')!.click();
      fixture.detectChanges();
    };

    toggle();
    expect(el.querySelector<HTMLInputElement>('input[type=file]')!.multiple).toBe(true);
    drop(el.querySelector('.instr-drop-zone')!);
    fixture.detectChanges();
    expect(names(el)).toEqual(['a.pdf', 'b.pdf', 'c.pdf']);

    drop(el.querySelector('.instr-drop-zone')!, [new File(['x'], 'horn.mp3', { type: 'audio/mpeg' })]);
    expect(types).toEqual(['PART', 'PART', 'PART', undefined]);
    fixture.detectChanges();

    toggle();
    expect(names(el)).toEqual([]);
    toggle();
    expect(names(el)).toEqual(['a.pdf', 'b.pdf', 'c.pdf', 'horn.mp3']);
  });
});
