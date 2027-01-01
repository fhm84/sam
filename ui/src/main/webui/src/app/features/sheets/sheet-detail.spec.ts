import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { ConfirmationService, MessageService } from '@openng/optimus-ui/api';

import { SheetDetail } from './sheet-detail';
import { SheetsApiService, InstrumentationsApiService, EnsemblesApiService } from '../../core/api';
import { DocumentsApiService } from '../../core/api/documents-api.service';
import { TranslationService } from '../../core/translation.service';
import { Attachment, AttachmentType, Instrumentation } from '../../model/datamodels';
import { provideAuthStub } from '../../core/auth/auth.testing';

function makeInstr(id: string, name: string, partLabel?: string): Instrumentation {
  return { id, instrument: { id: 'x', name } as any, partLabel } as any;
}

function makeDoc(id: string, type: AttachmentType, mimeType = 'application/pdf'): Attachment {
  return { id, type, mimeType } as any;
}

describe('SheetDetail', () => {
  let component: SheetDetail;
  let fixture: ComponentFixture<SheetDetail>;
  let sheetsApi: { load: ReturnType<typeof vi.fn>; getCoverage: ReturnType<typeof vi.fn>; getPerformances: ReturnType<typeof vi.fn>; favorite: ReturnType<typeof vi.fn>; unfavorite: ReturnType<typeof vi.fn> };
  let instrumentationsApi: { list: ReturnType<typeof vi.fn>; delete: ReturnType<typeof vi.fn> };
  let documentsApi: { forSheets: ReturnType<typeof vi.fn>; list: ReturnType<typeof vi.fn>; linkToSheet: ReturnType<typeof vi.fn>; addLinks: ReturnType<typeof vi.fn>; downloadBatchByIds: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    sheetsApi = {
      load: vi.fn().mockReturnValue(of({ id: 's1', title: 'Test Sheet' })),
      getCoverage: vi.fn().mockReturnValue(of([{ ensembleId: 'e1' }])),
      getPerformances: vi.fn().mockReturnValue(of([{ collectionId: 'c1', name: 'Gala', date: '2026-06-14', times: 1 }])),
      favorite: vi.fn().mockReturnValue(of(undefined)),
      unfavorite: vi.fn().mockReturnValue(of(undefined)),
    };
    instrumentationsApi = {
      list: vi.fn().mockReturnValue(of([])),
      delete: vi.fn().mockReturnValue(of(undefined)),
    };
    documentsApi = {
      forSheets: vi.fn().mockReturnValue(''),
      list: vi.fn().mockReturnValue(of({ data: [], totalCount: 0 })),
      linkToSheet: vi.fn().mockReturnValue(of(undefined)),
      addLinks: vi.fn().mockReturnValue(of([])),
      downloadBatchByIds: vi.fn(),
    };

    component = await create();
  });

  /** The component for a user with `roles` (the music librarian by default). */
  async function create(roles?: readonly string[]): Promise<SheetDetail> {
    await TestBed.overrideComponent(SheetDetail, {
      set: {
        imports: [],
        template: '<div></div>',
        providers: [ConfirmationService],
      },
    })
      .configureTestingModule({
        imports: [SheetDetail],
        providers: [
          provideAuthStub(roles),
          provideNoopAnimations(),
          provideRouter([]),
          MessageService,
          { provide: SheetsApiService, useValue: sheetsApi },
          { provide: InstrumentationsApiService, useValue: instrumentationsApi },
          { provide: DocumentsApiService, useValue: documentsApi },
          { provide: EnsemblesApiService, useValue: { find: vi.fn().mockReturnValue(of({ data: [], totalCount: 0 })) } },
          {
            provide: TranslationService,
            useValue: { t: (k: string) => k, version: { subscribe: () => {} } },
          },
        ],
      })
      .compileComponents();

    fixture = TestBed.createComponent(SheetDetail);
    const created = fixture.componentInstance;
    fixture.componentRef.setInput('sheetId', 's1');
    fixture.detectChanges();
    return created;
  }

  // ── coverage ───────────────────────────────────────────

  it('shows when the sheet was played, also to musicians, and asks again once a collection changed', async () => {
    TestBed.resetTestingModule();
    component = await create([]);
    expect((component as any).performances().map((p: { name: string }) => p.name)).toEqual(['Gala']);

    sheetsApi.getPerformances.mockReturnValue(of([]));
    (component as any).loadPerformances();
    expect((component as any).performances()).toEqual([]);
  });

  it('loads the coverage again when the parts change', () => {
    expect((component as any).coverage()).toEqual([{ ensembleId: 'e1' }]);
    sheetsApi.getCoverage.mockReturnValue(of([{ ensembleId: 'e1', coverageScore: 1 }]));
    (component as any).onInstrumentationSaved();
    expect((component as any).coverage()).toEqual([{ ensembleId: 'e1', coverageScore: 1 }]);
  });

  it('shows a musician no coverage, unless they chose an ensemble in the list', async () => {
    TestBed.resetTestingModule();
    sheetsApi.getCoverage.mockClear();
    const musician = await create([]);
    expect(sheetsApi.getCoverage).not.toHaveBeenCalled();
    expect((musician as any).coverage()).toEqual([]);

    fixture.componentRef.setInput('ensembleId', 'e1');
    fixture.detectChanges();
    expect((musician as any).coverage()).toEqual([{ ensembleId: 'e1' }]);
  });

  // ── add to collection ──────────────────────────────────

  it('adding to a collection opens the collapsed collections panel, then the dialog', () => {
    const panel = { openAdd: vi.fn() };
    expect((component as any).collectionsCollapsed()).toBe(true);
    (component as any).addToCollection(panel);
    expect((component as any).collectionsCollapsed()).toBe(false);
    expect(panel.openAdd).toHaveBeenCalledOnce();
  });

  // ── isFullMode ─────────────────────────────────────────

  it('isFullMode is false by default', () => {
    expect((component as any).isFullMode).toBe(false);
  });

  it('isFullMode is true when mode is full', () => {
    fixture.componentRef.setInput('mode', 'full');
    expect((component as any).isFullMode).toBe(true);
  });

  // ── autoEnrich ─────────────────────────────────────────

  it('autoEnrich asks to enrich once, not again after a reload', () => {
    const prompt = (component as any).showEnrichPrompt;
    expect(prompt()).toBe(false);

    fixture.componentRef.setInput('autoEnrich', true);
    fixture.detectChanges();
    expect(prompt()).toBe(true);

    prompt.set(false);
    component.reloadSheet();
    expect(prompt()).toBe(false);
  });

  // ── alsoLinkOptions ────────────────────────────────────

  it('alsoLinkOptions excludes the source instrumentation', () => {
    (component as any).instrumentations.set([
      makeInstr('i1', 'Flute'),
      makeInstr('i2', 'Oboe'),
      makeInstr('i3', 'Trumpet'),
    ]);
    (component as any).alsoLinkSourceInstrId.set('i2');
    const opts = (component as any).alsoLinkOptions();
    expect(opts.map((o: any) => o.id)).toEqual(['i1', 'i3']);
  });

  // ── alsoLinkIsSelected / toggleAlsoLink ────────────────

  it('alsoLinkIsSelected returns false initially', () => {
    expect((component as any).alsoLinkIsSelected('i1')).toBe(false);
  });

  it('toggleAlsoLink adds an id to the selection', () => {
    (component as any).toggleAlsoLink('i1');
    expect((component as any).alsoLinkIsSelected('i1')).toBe(true);
  });

  it('toggleAlsoLink removes an already-selected id', () => {
    (component as any).toggleAlsoLink('i1');
    (component as any).toggleAlsoLink('i1');
    expect((component as any).alsoLinkIsSelected('i1')).toBe(false);
  });

  it('toggleAlsoLink keeps other ids intact', () => {
    (component as any).toggleAlsoLink('i1');
    (component as any).toggleAlsoLink('i2');
    (component as any).toggleAlsoLink('i1');
    expect((component as any).alsoLinkIsSelected('i2')).toBe(true);
  });

  // ── saveAlsoLink ───────────────────────────────────────

  it('saveAlsoLink adds all targets in one request and never relinks', () => {
    (component as any).openAlsoLinkDialog(makeDoc('a1', 'PART'), 'i1');
    (component as any).toggleAlsoLink('i2');
    (component as any).toggleAlsoLink('i3');
    (component as any).saveAlsoLink();

    expect(documentsApi.addLinks).toHaveBeenCalledExactlyOnceWith('a1', 's1', new Set(['i2', 'i3']));
    expect(documentsApi.linkToSheet).not.toHaveBeenCalled();
    expect((component as any).alsoLinkDialogVisible()).toBe(false);
  });

  it('saveAlsoLink keeps the dialog open when the request fails', () => {
    documentsApi.addLinks.mockReturnValue(throwError(() => new Error('offline')));
    (component as any).openAlsoLinkDialog(makeDoc('a1', 'PART'), null);
    (component as any).toggleAlsoLink('i2');
    (component as any).saveAlsoLink();

    expect((component as any).alsoLinkDialogVisible()).toBe(true);
    expect((component as any).alsoLinkApplying()).toBe(false);
  });

  it('offers "add to try out" for ensembles with a trial collection (librarian: all of them)', () => {
    (component as any).ensembles.set([
      { id: 'e1', name: 'Band', trialCollectionId: 'c1' },
      { id: 'e2', name: 'Youth', trialCollectionId: undefined },
    ]);
    expect((component as any).trialTargets().map((e: { id: string }) => e.id)).toEqual(['e1']);
  });

  it('starts with "only mine" off for the librarian and on for a musician', async () => {
    expect((component as any).onlyMine()).toBe(false);

    TestBed.resetTestingModule();
    const musician = await create([]);
    expect((musician as any).onlyMine()).toBe(true);
  });
});
