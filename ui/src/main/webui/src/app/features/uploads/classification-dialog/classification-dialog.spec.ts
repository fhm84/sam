import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DomSanitizer } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { NEVER, of, Subject, throwError } from 'rxjs';

import { MessageService } from '@openng/optimus-ui/api';

import { ClassificationDialog } from './classification-dialog';
import { DocumentsApiService } from '../../../core/api/documents-api.service';
import { SheetsApiService } from '../../../core/api/sheets-api.service';
import { PersonsApiService } from '../../../core/api/persons-api.service';
import { InstrumentationsApiService } from '../../../core/api/instrumentations-api.service';
import { InstrumentsApiService } from '../../../core/api/instruments-api.service';
import { DocumentPreviewService, PreviewBlob } from '../../../core/document-preview.service';
import { TranslationService } from '../../../core/translation.service';
import { DocumentDownload } from '../../../model/datamodels';

const CATALOGUE = [
  { id: 'flute', name: 'Flute' },
  { id: 'horn', name: 'Tenor Horn', displayName: 'Tenorhorn', transposition: 'Bb' },
  { id: 'tuba', name: 'Tuba' },
];

describe('ClassificationDialog instrument options', () => {
  let findInstruments: ReturnType<typeof vi.fn>;
  let classify: ReturnType<typeof vi.fn>;
  let apply: ReturnType<typeof vi.fn>;

  let fixture: ComponentFixture<ClassificationDialog>;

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

    fixture = TestBed.createComponent(ClassificationDialog);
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

    expect(component.part().instrumentId).toBe('tuba');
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

    expect(component.part().mode).toBe('existing');
    expect(component.part().instrumentId).toBeNull();
    expect(component.canApply()).toBe(false);
    component.part.update((p: any) => ({ ...p, instrumentId: 'horn-f' }));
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
    expect(component.composer().mode).toBe('existing');
    expect(component.canApply()).toBe(true);

    component.composer.update((c: any) => ({ ...c, picked: 'Brahm' }));
    expect(component.canApply()).toBe(false);

    component.composer.update((c: any) => ({ ...c, picked: { id: 'p2', name: 'Johannes Brahms' } }));
    component.apply();
    expect(apply.mock.calls[0][1].composerId).toBe('p2');
  });

  it('fills the form only from the analysis of the latest opening', async () => {
    const first = new Subject<any>();
    const second = new Subject<any>();
    classify.mockReturnValueOnce(first).mockReturnValueOnce(second);
    const component = await open();

    // Closed during the analysis, then opened for another document
    fixture.componentRef.setInput('visible', false);
    fixture.componentRef.setInput('doc', { id: 'doc-2' });
    fixture.componentRef.setInput('visible', true);
    fixture.detectChanges();
    expect(classify).toHaveBeenLastCalledWith('doc-2');

    second.next({ instrumentCandidates: [], suggested: { title: 'Waltz' } });
    first.next({ instrumentCandidates: [], suggested: { title: 'March' } });
    expect(component.sheet().title).toBe('Waltz');
  });

  it('starts empty when the analysis suggests nothing, whatever the last opening held', async () => {
    classify.mockReturnValueOnce(of({ instrumentCandidates: [], suggested: { title: 'March', composerName: 'Brahms' } }));
    classify.mockReturnValueOnce(of({ instrumentCandidates: [] }));
    const component = await open();
    expect(component.sheet().title).toBe('March');

    fixture.componentRef.setInput('visible', false);
    fixture.componentRef.setInput('doc', { id: 'doc-2' });
    fixture.componentRef.setInput('visible', true);
    fixture.detectChanges();
    expect(component.sheet().title).toBe('');
    expect(component.composer().mode).toBe('none');
    expect(component.canApply()).toBe(false);
  });
});

@Component({
  imports: [ClassificationDialog],
  template: `<app-classification-dialog [doc]="doc()" [visible]="open()" (visibleChange)="open.set($event)" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class ClassifyHost {
  readonly doc = signal<DocumentDownload>({ id: 'doc-1', mimeType: 'application/pdf', filename: 'a.pdf' } as DocumentDownload);
  readonly open = signal(false);
}

describe('ClassificationDialog while the analysis runs', () => {
  let previews: Subject<PreviewBlob>[];
  let classifyAnswer: () => any;
  let applyAnswer: Subject<any>;

  beforeEach(() => {
    previews = [];
    classifyAnswer = () => NEVER;
    applyAnswer = new Subject();
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        MessageService,
        { provide: DocumentsApiService, useValue: { classify: () => classifyAnswer(), apply: () => applyAnswer } },
        { provide: SheetsApiService, useValue: {} },
        { provide: PersonsApiService, useValue: {} },
        { provide: InstrumentationsApiService, useValue: { list: () => of([]) } },
        { provide: InstrumentsApiService, useValue: { find: () => of({ data: [], totalCount: 0 }) } },
        {
          provide: DocumentPreviewService,
          useValue: {
            load: () => {
              const preview = new Subject<PreviewBlob>();
              previews.push(preview);
              return preview;
            },
          },
        },
        { provide: TranslationService, useValue: { t: (k: string) => k } },
      ],
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.querySelectorAll('.p-dialog-mask, .p-dialog').forEach((e) => e.remove());
  });

  it('can be closed once the preview of the document it shows has loaded', () => {
    const fixture = TestBed.createComponent(ClassifyHost);
    const host = fixture.componentInstance;
    const closeButton = () => document.querySelector('.p-dialog .p-dialog-close-button');
    const showPreview = (i: number) => {
      previews[i].next({ rawUrl: 'blob:' + i, safeUrl: TestBed.inject(DomSanitizer).bypassSecurityTrustResourceUrl('about:blank') });
      fixture.detectChanges();
    };

    host.open.set(true);
    fixture.detectChanges();
    expect(closeButton()).toBeNull();
    showPreview(0);
    expect(closeButton()).not.toBeNull();

    // The page opens it again for another document
    host.open.set(false);
    fixture.detectChanges();
    host.doc.set({ id: 'doc-2', mimeType: 'application/pdf', filename: 'b.pdf' } as DocumentDownload);
    host.open.set(true);
    fixture.detectChanges();
    expect(previews.length).toBe(2);
    expect(closeButton()).toBeNull();
    showPreview(1);
    expect(closeButton()).not.toBeNull();
  });

  it('cannot be closed while the result is applied', () => {
    classifyAnswer = () => of({ instrumentCandidates: [], suggested: { title: 'March' } });
    const fixture = TestBed.createComponent(ClassifyHost);
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    const closeButton = () => document.querySelector('.p-dialog .p-dialog-close-button');
    const cancel = () => [...document.querySelectorAll<HTMLButtonElement>('.p-dialog-footer button')].find((b) => b.textContent?.includes('uploads.picker.cancel'))!;
    expect(closeButton()).not.toBeNull();

    (document.querySelector('[data-testid="btn-apply-classification"] button') as HTMLElement).click();
    fixture.detectChanges();
    expect(closeButton()).toBeNull();
    expect(cancel().disabled).toBe(true);

    applyAnswer.error(new Error('failed'));
    fixture.detectChanges();
    expect(closeButton()).not.toBeNull();
    expect(cancel().disabled).toBe(false);
  });
});
