import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of } from 'rxjs';

import { ConfirmationService, MessageService } from '@openng/optimus-ui/api';

import { SheetDocuments } from './sheet-documents';
import { DocumentsApiService } from '../../../core/api/documents-api.service';
import { provideAuthStub } from '../../../core/auth/auth.testing';
import { TranslationService } from '../../../core/translation.service';
import { Attachment } from '../../../model/datamodels';
import { DocumentPreviewDialog } from '../../../shared/components/document-preview-dialog/document-preview-dialog';

describe('SheetDocuments', () => {
  const docs = [{ id: 'd1', displayName: 'score.pdf', type: 'FULL_SCORE' }] as Attachment[];
  let documentsApi: { forSheets: ReturnType<typeof vi.fn>; list: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    documentsApi = {
      forSheets: vi.fn((id: string) => `/api/sheets/${id}/documents`),
      list: vi.fn().mockReturnValue(of({ data: docs, totalCount: 1 })),
    };
  });

  /** The panel for `inputs`, as the librarian by default (a musician with `roles: []`). */
  function render(inputs: Record<string, unknown>, roles?: readonly string[]) {
    TestBed.configureTestingModule({
      providers: [
        provideAuthStub(roles),
        provideNoopAnimations(),
        ConfirmationService,
        MessageService,
        { provide: DocumentsApiService, useValue: documentsApi },
        { provide: TranslationService, useValue: { t: (k: string, p?: { name: string }) => (p ? `${k} ${p.name}` : k), formatLocale: () => 'de-DE' } },
      ],
    });
    const fixture = TestBed.createComponent(SheetDocuments);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const icons = () => [...el.querySelectorAll('p-button')].map((b) => b.getAttribute('icon'));
    return { fixture, el, icons };
  }

  it("lists the sheet's documents with download, delete, upload and the drop zone", () => {
    const { el, icons } = render({ sheetId: 's1', dropZone: true });
    expect(documentsApi.list).toHaveBeenCalledWith('/api/sheets/s1/documents');
    expect(el.textContent).toContain('score.pdf');
    expect(el.textContent).toContain('uploads.attachmentTypes.FULL_SCORE');
    expect(icons()).toEqual(['pi pi-upload', 'pi pi-download', 'pi pi-trash']);
    expect(el.querySelector('.drop-zone')).not.toBeNull();
  });

  it('offers "move" and "also link to parts" only with link actions, and passes the document on', () => {
    const { fixture, icons } = render({ sheetId: 's1', linkActions: true });
    expect(icons()).toEqual(['pi pi-upload', 'pi pi-download', 'pi pi-pencil', 'pi pi-share-alt', 'pi pi-trash']);
    const asked: string[] = [];
    fixture.componentInstance.relink.subscribe((d) => asked.push('relink ' + d.id));
    fixture.componentInstance.alsoLink.subscribe((d) => asked.push('alsoLink ' + d.id));
    const buttons = fixture.nativeElement.querySelectorAll('p-button button');
    (buttons[2] as HTMLButtonElement).click();
    (buttons[3] as HTMLButtonElement).click();
    expect(asked).toEqual(['relink d1', 'alsoLink d1']);
  });

  it('offers the preview for a file the browser can show, to musicians too', () => {
    const scan = { id: 'd2', displayName: 'horn.pdf', type: 'PART', mimeType: 'application/pdf' };
    const midi = { id: 'd3', displayName: 'horn.mid', type: 'MIDI', mimeType: 'audio/midi' };
    documentsApi.list.mockReturnValue(of({ data: [midi, scan] }));
    const { fixture, el, icons } = render({ sheetId: 's1' }, []);
    expect(icons()).toEqual(['pi pi-download', 'pi pi-eye', 'pi pi-download']);
    const dialog = fixture.debugElement.query(By.directive(DocumentPreviewDialog)).componentInstance;
    expect(dialog.doc()).toBeNull();
    // Without a detectChanges: the dialog would load the file
    el.querySelector<HTMLElement>('[data-testid="btn-preview"] button')!.click();
    expect((fixture.componentInstance as any).previewDoc()).toMatchObject({ id: 'd2', filename: 'horn.pdf' });
  });

  it('says before deleting whether the file goes, as things are now', () => {
    const { fixture, el } = render({ sheetId: 's1' });
    const ask = vi.spyOn(TestBed.inject(ConfirmationService), 'confirm');
    const question = () => {
      el.querySelector<HTMLElement>('p-button[icon="pi pi-trash"] button')!.click();
      return ask.mock.lastCall?.[0].message;
    };
    expect(question()).toBe('sheets.detail.deleteDocument.confirm score.pdf');
    documentsApi.list.mockReturnValue(of({ data: [{ ...docs[0], linkedElsewhere: true }] }));
    expect(question()).toBe('sheets.detail.deleteDocument.confirmLink score.pdf');

    // Gone meanwhile: no question, only the current list
    documentsApi.list.mockReturnValue(of({ data: [] }));
    question();
    fixture.detectChanges();
    expect(ask).toHaveBeenCalledTimes(2);
    expect(el.textContent).not.toContain('score.pdf');
  });

  it('lets a musician only download', () => {
    const { el, icons } = render({ sheetId: 's1', dropZone: true, linkActions: true }, []);
    expect(icons()).toEqual(['pi pi-download']);
    expect(el.querySelector('.drop-zone')).toBeNull();
  });

  it('loads again on reload and when the sheet changes', () => {
    const { fixture } = render({ sheetId: 's1' });
    fixture.componentInstance.reload();
    fixture.componentRef.setInput('sheetId', 's2');
    fixture.detectChanges();
    expect(documentsApi.list.mock.calls.map((c) => c[0])).toEqual([
      '/api/sheets/s1/documents',
      '/api/sheets/s1/documents',
      '/api/sheets/s2/documents',
    ]);
  });
});
