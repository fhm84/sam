import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { of, Subject } from 'rxjs';

import { ConfirmationService, MessageService } from '@openng/optimus-ui/api';

import { Uploads } from './uploads';
import { DocumentsApiService } from '../../core/api/documents-api.service';
import { DocumentUploadQueue } from '../../core/document-upload-queue';
import { TranslationService } from '../../core/translation.service';

const MARCH = { id: 'sheet-1', title: 'March' };
const FLUTE_PART = { id: 'part-1', instrument: { id: 'flute', name: 'Flute' } };

describe('Uploads', () => {
  let component: any;
  let documentsApi: Record<string, ReturnType<typeof vi.fn>>;
  let queue: { active: () => []; finished: Subject<string>; add: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    documentsApi = {
      forTopLevel: vi.fn(() => '/api/documents'),
      forSheets: vi.fn((id: string) => `/api/sheets/${id}/documents`),
      forInstrumentations: vi.fn((id: string, part: string) => `/api/sheets/${id}/instrumentations/${part}/documents`),
      listUnlinked: vi.fn(() => of({ data: [], totalCount: 0 })),
    };
    queue = { active: () => [], finished: new Subject(), add: vi.fn() };
    await TestBed.overrideComponent(Uploads, {
      set: { imports: [], template: '<div></div>', providers: [ConfirmationService] },
    })
      .configureTestingModule({
        imports: [Uploads],
        providers: [
          MessageService,
          { provide: DocumentsApiService, useValue: documentsApi },
          { provide: DocumentUploadQueue, useValue: queue },
          { provide: Router, useValue: { navigate: vi.fn() } },
          { provide: TranslationService, useValue: { t: (k: string) => k, formatLocale: () => 'de-DE' } },
        ],
      })
      .compileComponents();

    const fixture = TestBed.createComponent(Uploads);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('opens the sheet dialog for the upload target or to link a document', () => {
    component.openUploadPicker();
    expect(component.targetDialogMode()).toBe('upload');
    expect(component.targetDialogOpen()).toBe(true);

    const doc = { id: 'doc-1' };
    component.openAssignPicker(doc);
    expect(component.targetDialogMode()).toBe('assign');
    expect(component.assignDoc()).toBe(doc);
  });

  it('offers the preview in the row menu for a file the browser can show', () => {
    const icons = (mimeType: string) => component.rowMenuItems({ id: 'd', mimeType }).map((item: any) => item.icon);
    expect(icons('application/pdf')[0]).toBe('pi pi-eye');
    expect(icons('audio/midi')).not.toContain('pi pi-eye');
  });

  it('uploads to the chosen part with the chosen type, and to the sheet itself without a part', () => {
    const file = new File(['%PDF'], 'part.pdf', { type: 'application/pdf' });
    component.onTargetChosen({ sheet: MARCH, instr: FLUTE_PART, type: 'SCORE' });
    expect(component.uploadTargetLabel()).toBe('March › Flute');
    component.onSelect({ files: [file] });
    expect(queue.add).toHaveBeenLastCalledWith('/api/sheets/sheet-1/instrumentations/part-1/documents', [file], 'SCORE');

    component.onTargetChosen({ sheet: MARCH, instr: null, type: null });
    component.onSelect({ files: [file] });
    expect(queue.add).toHaveBeenLastCalledWith('/api/sheets/sheet-1/documents', [file], 'UNSPECIFIED');

    component.clearUploadTarget();
    // The library hands over a FileList: iterable, but no array
    component.onSelect({ files: new Set([file]) });
    expect(queue.add).toHaveBeenLastCalledWith('/api/documents', [file]);
  });

  const lastRequest = () => documentsApi['listUnlinked'].mock.lastCall![0];

  it('lists the newest first, or as the user sorts', () => {
    component.onDocumentsLazyLoad({ first: 0, rows: 20, sortField: 'created', sortOrder: -1 });
    expect(lastRequest()).toEqual({ page: 0, size: 20, query: '', sortBy: ['created'], sortOrder: 'DESC' });
    component.onDocumentsLazyLoad({ first: 20, rows: 20, sortField: 'filename', sortOrder: 1 });
    expect(lastRequest()).toEqual({ page: 1, size: 20, query: '', sortBy: ['filename'], sortOrder: 'ASC' });
  });

  it('searches from the first page and ignores a late answer to the search before', () => {
    const slow = new Subject<any>();
    component.onDocumentsLazyLoad({ first: 40, rows: 20 });
    documentsApi['listUnlinked'].mockReturnValueOnce(slow);
    component.onSearch('ho');
    expect(lastRequest()).toMatchObject({ page: 0, query: 'ho' });
    documentsApi['listUnlinked'].mockReturnValueOnce(of({ data: [{ id: 'horn' }], totalCount: 1 }));
    component.onSearch('horn');
    slow.next({ data: [{ id: 'hose' }], totalCount: 1 });
    expect(component.documents()).toEqual([{ id: 'horn' }]);
  });

  it('shows the first page once all files are through, but only for uploads without a target', () => {
    component.onDocumentsLazyLoad({ first: 20, rows: 20 });
    const before = documentsApi['listUnlinked'].mock.calls.length;
    queue.finished.next('/api/sheets/sheet-1/documents');
    expect(documentsApi['listUnlinked']).toHaveBeenCalledTimes(before);
    queue.finished.next('/api/documents');
    expect(documentsApi['listUnlinked']).toHaveBeenCalledTimes(before + 1);
    expect(lastRequest().page).toBe(0);
  });

  it('assigns one ticked document in its own dialog, several together', () => {
    component.selection.set([{ id: 'a' }]);
    component.assignSelection();
    expect(component.bulkOpen()).toBe(false);
    expect(component.assignDoc()).toEqual({ id: 'a' });

    component.selection.set([{ id: 'a' }, { id: 'b' }]);
    component.assignSelection();
    expect(component.bulkOpen()).toBe(true);
  });

  it('forgets ticked documents that have left the list', () => {
    component.selection.set([{ id: 'a' }, { id: 'b' }, { id: 'c' }]);
    component.onRemoved('a', 'c');
    expect(component.selection()).toEqual([{ id: 'b' }]);
    expect(documentsApi['listUnlinked']).toHaveBeenCalledOnce();
  });
});
