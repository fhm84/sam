import { TestBed } from '@angular/core/testing';
import { MessageService } from '@openng/optimus-ui/api';
import { EMPTY } from 'rxjs';

import { attachmentTypeIcon, batchFileName, SheetParts } from './sheet-parts';
import { DocumentsApiService } from '../../../core/api/documents-api.service';
import { provideAuthStub } from '../../../core/auth/auth.testing';
import { MyAccessService } from '../../../core/auth/my-access.service';
import { TranslationService } from '../../../core/translation.service';
import { Attachment, AttachmentType, Instrumentation } from '../../../model/datamodels';

function makeDoc(id: string, type: AttachmentType, mimeType = 'application/pdf'): Attachment {
  return { id, type, mimeType } as any;
}

function part(id: string, instrumentId = id, attachments: Attachment[] = []): Instrumentation {
  return { id, instrument: { id: instrumentId, name: instrumentId }, attachments } as any;
}

describe('SheetParts', () => {
  let documentsApi: { downloadBatchByIds: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    // No reply: saving the file needs a real browser
    documentsApi = { downloadBatchByIds: vi.fn().mockReturnValue(EMPTY) };
  });

  function create(parts: Instrumentation[] = [], roles?: readonly string[]) {
    TestBed.overrideComponent(SheetParts, { set: { imports: [], template: '<div></div>' } }).configureTestingModule({
      providers: [
        provideAuthStub(roles),
        MessageService,
        { provide: DocumentsApiService, useValue: documentsApi },
        { provide: TranslationService, useValue: { t: (k: string) => k } },
      ],
    });
    const fixture = TestBed.createComponent(SheetParts);
    fixture.componentRef.setInput('sheet', { id: 's1', title: 'Test Sheet' });
    fixture.componentRef.setInput('parts', parts);
    fixture.detectChanges();
    const c = fixture.componentInstance as any;
    return { fixture, c, setParts: (next: Instrumentation[]) => fixture.componentRef.setInput('parts', next) };
  }

  // ── helpers ────────────────────────────────────────────

  it('attachmentTypeIcon returns an icon per type and a paperclip otherwise', () => {
    expect(attachmentTypeIcon('PART')).toBe('pi pi-file');
    expect(attachmentTypeIcon('FULL_SCORE')).toBe('pi pi-book');
    expect(attachmentTypeIcon('AUDIO')).toBe('pi pi-volume-up');
    expect(attachmentTypeIcon('MIDI')).toBe('pi pi-play');
    expect(attachmentTypeIcon('ANNOTATIONS')).toBe('pi pi-pencil');
    expect(attachmentTypeIcon('IMAGE')).toBe('pi pi-image');
    expect(attachmentTypeIcon('COVER')).toBe('pi pi-image');
    expect(attachmentTypeIcon('EXTERNAL_LINK')).toBe('pi pi-link');
    expect(attachmentTypeIcon('MUSIC_XML')).toBe('pi pi-code');
    expect(attachmentTypeIcon('LYRICS')).toBe('pi pi-align-left');
    expect(attachmentTypeIcon('ANALYSIS')).toBe('pi pi-chart-bar');
    expect(attachmentTypeIcon('OTHER' as AttachmentType)).toBe('pi pi-paperclip');
    expect(attachmentTypeIcon('UNSPECIFIED' as AttachmentType)).toBe('pi pi-paperclip');
  });

  it('batchFileName strips forbidden characters, joins words, and falls back to "documents"', () => {
    expect(batchFileName('Hello/World:Test?')).toBe('HelloWorldTest');
    expect(batchFileName('My  Song')).toBe('My_Song');
    expect(batchFileName('')).toBe('documents');
    expect(batchFileName('   ')).toBe('documents');
  });

  // ── taking over parts ──────────────────────────────────

  it('starts with taking over parts when the sheet has none, and with the table otherwise', () => {
    expect(create([]).c.takingOver()).toBe(true);
    TestBed.resetTestingModule();
    expect(create([part('i1')]).c.takingOver()).toBe(false);
  });

  it('waits for the parts to load, and shows the table once some were taken over', () => {
    const { fixture, c, setParts } = create([]);
    fixture.componentRef.setInput('loading', true);
    expect(c.takingOver()).toBe(false);
    fixture.componentRef.setInput('loading', false);
    expect(c.takingOver()).toBe(true);

    const added = vi.fn();
    fixture.componentInstance.added.subscribe(added);
    c.onTakenOver();
    expect(added).toHaveBeenCalledOnce();
    setParts([part('i1')]);
    expect(c.takingOver()).toBe(false);
  });

  it('is for the page and for who may add parts, not for the drawer or a musician', () => {
    const { fixture, c } = create([]);
    fixture.componentRef.setInput('compact', true);
    expect(c.takingOver()).toBe(false);
    TestBed.resetTestingModule();
    expect(create([], []).c.takingOver()).toBe(false);
  });

  // ── parts without a file ───────────────────────────────

  it('filters for the parts without a file, until the last one has one', () => {
    const { fixture, c } = create([part('i1', 'i1', [makeDoc('d1', 'PART')]), part('i2'), part('i3')]);
    expect(c.missingCount()).toBe(2);
    expect(c.marksMissing()).toBe(true);
    c.onlyMissing.set(true);
    expect(c.shown().map((p: Instrumentation) => p.id)).toEqual(['i2', 'i3']);

    c.onDocsLoaded({ instrId: 'i2', docs: [makeDoc('d2', 'PART')] });
    expect(c.shown().map((p: Instrumentation) => p.id)).toEqual(['i3']);
    c.onDocsLoaded({ instrId: 'i3', docs: [makeDoc('d3', 'PART')] });
    expect(c.shown().length).toBe(3);

    fixture.componentRef.setInput('compact', true);
    c.onDocsLoaded({ instrId: 'i3', docs: [] });
    expect(c.shown().length).toBe(3);
  });

  it('calls nothing missing on a sheet without any file, or for a musician', () => {
    expect(create([part('i1'), part('i2')]).c.marksMissing()).toBe(false);
    TestBed.resetTestingModule();
    expect(create([part('i1', 'i1', [makeDoc('d1', 'PART')]), part('i2')], []).c.marksMissing()).toBe(false);
  });

  // ── documents per part ─────────────────────────────────

  it('counts and groups the documents that came with the parts', () => {
    const { c } = create([part('i1', 'i1', [makeDoc('d1', 'PART'), makeDoc('d2', 'PART'), makeDoc('d3', 'AUDIO')])]);
    expect(c.instrDocCount('i1')).toBe(3);
    expect(c.instrDocCount('unknown')).toBe(0);
    const badges = c.instrDocBadges('i1');
    expect(Object.fromEntries(badges.map((b: any) => [b.type, b.count]))).toEqual({ PART: 2, AUDIO: 1 });
    expect(badges.find((b: any) => b.type === 'AUDIO').icon).toBe('pi pi-volume-up');
    expect(c.instrDocBadges('missing')).toEqual([]);
  });

  it('an expanded row that loaded its documents updates the cache', () => {
    const { c } = create([part('i1')]);
    c.onDocsLoaded({ instrId: 'i1', docs: [makeDoc('d1', 'PART')] });
    expect(c.instrDocCount('i1')).toBe(1);
  });

  it('availableTypes collects the distinct types of all parts', () => {
    const { c } = create([
      part('i1', 'i1', [makeDoc('d1', 'PART')]),
      part('i2', 'i2', [makeDoc('d2', 'PART'), makeDoc('d3', 'FULL_SCORE')]),
    ]);
    expect(c.availableTypes()).toHaveLength(2);
    expect(c.availableTypes()).toEqual(expect.arrayContaining(['PART', 'FULL_SCORE']));
  });

  // ── selection ──────────────────────────────────────────

  it('toggling documents selects and unselects them', () => {
    const { c } = create([part('i1', 'i1', [makeDoc('d1', 'PART')])]);
    expect(c.getSelectedIdsForInstr('i1').size).toBe(0);
    c.onToggleDoc({ instrId: 'i1', docId: 'd1', selected: true });
    expect(c.getSelectedIdsForInstr('i1').has('d1')).toBe(true);
    c.onToggleDoc({ instrId: 'i1', docId: 'd1', selected: false });
    expect(c.getSelectedIdsForInstr('i1').has('d1')).toBe(false);
  });

  it('selectAllByType adds the matching documents of every part to the selection', () => {
    const { c } = create([
      part('i1', 'i1', [makeDoc('d1', 'PART'), makeDoc('d2', 'FULL_SCORE')]),
      part('i2', 'i2', [makeDoc('d3', 'PART')]),
    ]);
    c.onToggleDoc({ instrId: 'i1', docId: 'd2', selected: true });
    c.selectAllByType('PART');
    expect([...c.getSelectedIdsForInstr('i1')]).toEqual(['d2', 'd1']);
    expect([...c.getSelectedIdsForInstr('i2')]).toEqual(['d3']);
  });

  it('merging PDFs is offered only when every selected document is a PDF', () => {
    const { c } = create([part('i1', 'i1', [makeDoc('d1', 'PART'), makeDoc('d2', 'AUDIO', 'audio/mp3')])]);
    expect(c.allSelectedArePdf()).toBe(false);
    c.onToggleDoc({ instrId: 'i1', docId: 'd1', selected: true });
    expect(c.allSelectedArePdf()).toBe(true);
    c.onToggleDoc({ instrId: 'i1', docId: 'd2', selected: true });
    expect(c.allSelectedArePdf()).toBe(false);
  });

  it('clearSelection empties the selection', () => {
    const { c } = create([part('i1', 'i1', [makeDoc('d1', 'PART')])]);
    c.selectAllByType('PART');
    c.clearSelection();
    expect(c.allSelectedDocs()).toEqual([]);
  });

  it('downloads the selection as a ZIP or one merged PDF named after the sheet', () => {
    const { c } = create([part('i1', 'i1', [makeDoc('d1', 'PART')])]);
    c.selectAllByType('PART');
    c.downloadSelected();
    expect(documentsApi.downloadBatchByIds).toHaveBeenLastCalledWith(['d1'], 'ZIP', 'Test_Sheet');
    c.mergePdfSelected();
    expect(documentsApi.downloadBatchByIds).toHaveBeenLastCalledWith(['d1'], 'MERGED_PDF', 'Test_Sheet');
  });

  it('new parts from the page reset the selection, the cache and the expanded rows', () => {
    const { c, setParts } = create([part('i1', 'i1', [makeDoc('d1', 'PART')])]);
    c.selectAllByType('PART');
    c.expandedRows()['i1'] = true;
    setParts([part('i1', 'i1', [makeDoc('d1', 'PART'), makeDoc('d2', 'PART')])]);
    expect(c.allSelectedDocs()).toEqual([]);
    expect(c.expandedRows()).toEqual({});
    expect(c.instrDocCount('i1')).toBe(2);
  });

  // ── row actions ────────────────────────────────────────

  it('the row menu asks the page to edit, share or delete the part', () => {
    const { c } = create([part('i1')]);
    const asked: string[] = [];
    c.edit.subscribe(() => asked.push('edit'));
    c.share.subscribe(() => asked.push('share'));
    c.remove.subscribe(() => asked.push('remove'));
    for (const item of c.rowMenuItems(part('i1'))) item.command();
    expect(asked).toEqual(['edit', 'share', 'remove']);
  });

  // ── own and stand-in parts ─────────────────────────────

  describe('own and stand-in parts', () => {
    const parts = () => [part('t', 'TRUMPET'), part('f', 'FLUGELHORN'), part('b', 'TUBA')];

    function createWithAccess(own: string[], standIn: string[] = []) {
      const created = create();
      TestBed.inject(MyAccessService).access.set({ ownInstrumentIds: own, standInInstrumentIds: standIn });
      created.setParts(parts());
      return created;
    }

    it('tells own, stand-in and other parts apart', () => {
      const { c } = createWithAccess(['TRUMPET'], ['FLUGELHORN']);
      expect(c.partKind(part('t', 'TRUMPET'))).toBe('own');
      expect(c.partKind(part('f', 'FLUGELHORN'))).toBe('standIn');
      expect(c.partKind(part('b', 'TUBA'))).toBeNull();
    });

    it('"only mine" keeps own and stand-in parts', () => {
      const { c } = createWithAccess(['TRUMPET'], ['FLUGELHORN']);
      expect(c.shown().map((i: Instrumentation) => i.id)).toEqual(['t', 'f', 'b']);
      c.onlyMine.set(true);
      expect(c.shown().map((i: Instrumentation) => i.id)).toEqual(['t', 'f']);
    });

    it('"only mine" limits the selection and the quick-select types to the shown parts', () => {
      const { c, setParts } = createWithAccess(['TRUMPET'], ['FLUGELHORN']);
      setParts([
        part('t', 'TRUMPET', [makeDoc('dt', 'PART')]),
        part('b', 'TUBA', [makeDoc('db', 'PART'), makeDoc('ds', 'FULL_SCORE')]),
      ]);
      c.selectAllByType('PART');
      expect(c.allSelectedDocs()).toHaveLength(2);

      c.toggleOnlyMine();
      expect(c.onlyMine()).toBe(true);
      expect(c.allSelectedDocs().map((e: { doc: Attachment }) => e.doc.id)).toEqual(['dt']);
      expect(c.availableTypes()).toEqual(['PART']);
      expect(c.getSelectedIdsForInstr('b').size).toBe(0);
    });

    it('shows every part to users without own instruments, even with "only mine" on', () => {
      const { c } = createWithAccess([]);
      c.onlyMine.set(true);
      expect(c.hasOwnParts()).toBe(false);
      expect(c.shown()).toHaveLength(3);
    });
  });
});
