import { TestBed } from '@angular/core/testing';
import { DomSanitizer } from '@angular/platform-browser';
import { EMPTY, of } from 'rxjs';

import { DocumentPreviewDialog } from './document-preview-dialog';
import { DocumentsApiService } from '../../../core/api/documents-api.service';
import { DocumentPreviewService } from '../../../core/document-preview.service';
import { TranslationService } from '../../../core/translation.service';

describe('DocumentPreviewDialog', () => {
  const load = vi.fn();
  const download = vi.fn(() => EMPTY);
  let revoke: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    TestBed.configureTestingModule({
      providers: [
        { provide: DocumentsApiService, useValue: { forTopLevel: () => '/api/documents', download } },
        { provide: DocumentPreviewService, useValue: { load } },
        { provide: TranslationService, useValue: { t: (k: string) => k } },
      ],
    });
    load.mockReturnValue(
      of({ rawUrl: 'blob:1', safeUrl: TestBed.inject(DomSanitizer).bypassSecurityTrustResourceUrl('about:blank') }),
    );
  });

  afterEach(() => {
    revoke.mockRestore();
    vi.clearAllMocks();
    document.querySelectorAll('.p-dialog-mask').forEach((mask) => mask.remove());
  });

  const el = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);

  it('loads nothing until a document is given, then shows it, also for a new tab, and frees it at the end', () => {
    const fixture = TestBed.createComponent(DocumentPreviewDialog);
    fixture.detectChanges();
    expect(load).not.toHaveBeenCalled();

    fixture.componentRef.setInput('doc', { id: 'd1', filename: 'Horn 1.pdf', mimeType: 'application/pdf' });
    fixture.detectChanges();
    fixture.detectChanges();
    expect(load).toHaveBeenCalledExactlyOnceWith('d1');
    expect(document.querySelector('.p-dialog')!.textContent).toContain('Horn 1.pdf');
    expect(document.querySelector('.p-dialog iframe')).not.toBeNull();
    expect(el('link-preview-new-tab')!.getAttribute('href')).toBe('blob:1');

    fixture.componentRef.setInput('doc', null);
    fixture.detectChanges();
    expect(revoke).toHaveBeenCalledWith('blob:1');
  });

  it('has one link only where the browser shows no PDF', () => {
    vi.stubGlobal('navigator', { ...navigator, pdfViewerEnabled: false });
    const fixture = TestBed.createComponent(DocumentPreviewDialog);
    fixture.componentRef.setInput('doc', { id: 'd1', filename: 'Horn 1.pdf', mimeType: 'application/pdf' });
    fixture.detectChanges();
    fixture.detectChanges();
    expect(el('link-preview-tab')).not.toBeNull();
    expect(el('link-preview-new-tab')).toBeNull();
    vi.unstubAllGlobals();
  });

  it('downloads through the normal request, which the event log counts', () => {
    const fixture = TestBed.createComponent(DocumentPreviewDialog);
    fixture.componentRef.setInput('doc', { id: 'd1', filename: 'Horn 1.pdf', mimeType: 'application/pdf' });
    fixture.detectChanges();
    fixture.detectChanges();
    expect(download).not.toHaveBeenCalled();
    el('btn-preview-download')!.querySelector('button')!.click();
    expect(download).toHaveBeenCalledExactlyOnceWith('/api/documents', 'd1');
  });
});
