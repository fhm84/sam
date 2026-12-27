import { Component, input, model, output } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ConfirmationService, MessageService } from '@openng/optimus-ui/api';
import { of, Subject } from 'rxjs';

import { PartFiles } from './part-files';
import { DocumentsApiService } from '../../../core/api/documents-api.service';
import { DocumentUploadQueue } from '../../../core/document-upload-queue';
import { TranslationService } from '../../../core/translation.service';
import { Attachment, DocumentDownload, SheetMusic } from '../../../model/datamodels';
import { BulkAssignDialog } from '../../../shared/components/bulk-assign-dialog/bulk-assign-dialog';
import { provideAuthStub } from '../../../core/auth/auth.testing';

@Component({ selector: 'app-bulk-assign-dialog', template: '' })
class DialogStub {
  readonly docs = input.required<DocumentDownload[]>();
  readonly forSheet = input<SheetMusic | null>(null);
  readonly visible = model(false);
  readonly assigned = output<string[]>();
}

const SCORE: Attachment = { id: 'a-score', displayName: 'Score.pdf', type: 'FULL_SCORE' };
const HORN: Attachment = { id: 'a-horn', displayName: 'Horn 1.pdf', type: 'PART', mimeType: 'application/pdf' };
const SCAN: Attachment = { id: 'a-scan', displayName: 'scan.pdf', type: 'UNSPECIFIED' };

describe('PartFiles', () => {
  function create(sheetDocs: Attachment[] = [], partCount = 3, missing = 1) {
    const finished = new Subject<string>();
    const queue = { finished, add: vi.fn(), uploadsTo: () => [] };
    const list = vi.fn((_path: string) => of({ data: sheetDocs }));
    TestBed.configureTestingModule({
      providers: [
        provideAuthStub(),
        MessageService,
        ConfirmationService,
        { provide: DocumentUploadQueue, useValue: queue },
        { provide: DocumentsApiService, useValue: { forSheets: (id: string) => `/sheets/${id}/documents`, list } },
        { provide: TranslationService, useValue: { t: (k: string, p?: object) => (p ? `${k} ${JSON.stringify(p)}` : k) } },
      ],
    });
    TestBed.overrideComponent(PartFiles, { remove: { imports: [BulkAssignDialog] }, add: { imports: [DialogStub] } });
    const fixture = TestBed.createComponent(PartFiles);
    fixture.componentRef.setInput('sheet', { id: 's1', title: 'March' });
    fixture.componentRef.setInput('sheetDocs', sheetDocs);
    fixture.componentRef.setInput('partCount', partCount);
    fixture.componentRef.setInput('missing', missing);
    fixture.detectChanges();
    const el = (id: string) => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(`[data-testid="${id}"]`);
    const dialog = fixture.debugElement.query(By.directive(DialogStub)).componentInstance as DialogStub;
    const drop = (...names: string[]) => {
      const event = new Event('drop') as Event & { dataTransfer: unknown };
      event.dataTransfer = { files: names.map((name) => new File(['x'], name, { type: 'application/pdf' })) };
      el('scan-zone')!.dispatchEvent(event);
      fixture.detectChanges();
    };
    return { fixture, queue, finished, list, el, dialog, drop };
  }

  it('says how many parts have a file, and offers the filter only where it divides them', () => {
    const { fixture, el } = create();
    expect(el('part-files-status')!.textContent).toContain('files.some {"count":3,"done":2}');
    expect(el('only-missing')).not.toBeNull();

    fixture.componentRef.setInput('missing', 0);
    fixture.detectChanges();
    expect(el('part-files-status')!.textContent).toContain('files.all');
    expect(el('only-missing')).toBeNull();

    fixture.componentRef.setInput('missing', 3);
    fixture.detectChanges();
    expect(el('part-files-status')!.textContent).toContain('files.none');
    expect(el('only-missing')).toBeNull();
  });

  it('uploads dropped scans to the sheet, then asks where the new ones go', () => {
    const { fixture, queue, finished, list, dialog, drop } = create([SCAN]);
    drop('Horn 1.pdf');
    drop('Horn 2.pdf');
    expect(queue.add).toHaveBeenCalledTimes(2);
    expect(queue.add.mock.calls[0][0]).toBe('/sheets/s1/documents');
    expect(queue.add.mock.calls[0][2](new File([], 'a.pdf', { type: 'application/pdf' }))).toBe('PART');
    expect(dialog.visible()).toBe(false);

    list.mockReturnValue(of({ data: [SCAN, HORN] }));
    finished.next('/sheets/s1/documents');
    fixture.detectChanges();
    expect(dialog.visible()).toBe(true);
    expect(dialog.forSheet()).toMatchObject({ id: 's1' });
    // Not the scan that was there before
    expect(dialog.docs()).toEqual([{ id: 'a-horn', filename: 'Horn 1.pdf', mimeType: 'application/pdf', size: undefined }]);
  });

  it('opens nothing for uploads from the documents panel, to other places, or when all were refused', () => {
    const { fixture, finished, list, dialog, drop } = create([HORN]);
    finished.next('/sheets/s1/documents');
    expect(list).not.toHaveBeenCalled();
    drop('broken.pdf');
    finished.next('/sheets/s2/documents');
    expect(list).not.toHaveBeenCalled();
    finished.next('/sheets/s1/documents');
    fixture.detectChanges();
    expect(list).toHaveBeenCalledOnce();
    expect(dialog.visible()).toBe(false);
  });

  it('offers the files of the sheet that may be a part, but no score', () => {
    const { fixture, el, dialog } = create([SCORE, HORN, SCAN]);
    expect(el('unassigned-files')!.textContent).toContain('{"count":2}');
    el('btn-assign-files')!.querySelector('button')!.click();
    fixture.detectChanges();
    expect(dialog.visible()).toBe(true);
    expect(dialog.docs().map((d) => d.id)).toEqual(['a-horn', 'a-scan']);

    fixture.componentRef.setInput('sheetDocs', [SCORE]);
    fixture.detectChanges();
    expect(el('unassigned-files')).toBeNull();
  });

  it('shows only the drop zone for a sheet without parts', () => {
    const { el } = create([], 0, 0);
    expect(el('part-files-status')).toBeNull();
    expect(el('scan-zone')).not.toBeNull();
  });
});
