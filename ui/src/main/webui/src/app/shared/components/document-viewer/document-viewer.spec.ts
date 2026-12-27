import { Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DomSanitizer } from '@angular/platform-browser';
import { Subject } from 'rxjs';

import { DocumentViewer } from './document-viewer';
import { DocumentPreviewService, PreviewBlob } from '../../../core/document-preview.service';
import { TranslationService } from '../../../core/translation.service';
import { DocumentDownload } from '../../../model/datamodels';

@Component({
  imports: [DocumentViewer],
  template: `@if (shown()) {
    <app-document-viewer [doc]="doc()" />
  }`,
})
class Host {
  readonly doc = signal({ id: 'd1', mimeType: 'application/pdf', filename: 'a.pdf' } as DocumentDownload);
  readonly shown = signal(true);
  readonly view = viewChild(DocumentViewer);
}

describe('DocumentViewer', () => {
  let responses: Subject<PreviewBlob>[];
  let load: ReturnType<typeof vi.fn>;
  let revoke: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    responses = [];
    load = vi.fn(() => {
      const response = new Subject<PreviewBlob>();
      responses.push(response);
      return response;
    });
    revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    TestBed.configureTestingModule({
      providers: [
        { provide: DocumentPreviewService, useValue: { load } },
        { provide: TranslationService, useValue: { t: (k: string) => k } },
      ],
    });
  });

  afterEach(() => revoke.mockRestore());

  function blob(raw: string): PreviewBlob {
    return { rawUrl: raw, safeUrl: TestBed.inject(DomSanitizer).bypassSecurityTrustResourceUrl('about:blank') };
  }

  it('shows the PDF once loaded', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('documentPreview.loading');
    expect(fixture.componentInstance.view()!.ready()).toBe(false);

    responses[0].next(blob('blob:1'));
    fixture.detectChanges();
    expect(el.querySelector('iframe')).not.toBeNull();
    expect(fixture.componentInstance.view()!.ready()).toBe(true);
    expect(fixture.componentInstance.view()!.fileUrl()).toBe('blob:1');
  });

  it('links to the PDF where the browser shows none within a page', () => {
    vi.stubGlobal('navigator', { ...navigator, pdfViewerEnabled: false });
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    responses[0].next(blob('blob:1'));
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('iframe')).toBeNull();
    expect(el.querySelector('[data-testid="link-preview-tab"]')!.getAttribute('href')).toBe('blob:1');
    vi.unstubAllGlobals();
  });

  it('says the preview is unavailable when it cannot be loaded, and is ready all the same', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    responses[0].error(new Error('gone'));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('documentPreview.unavailable');
    expect(fixture.componentInstance.view()!.ready()).toBe(true);
  });

  it('frees the blob for another document and when it goes away', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    responses[0].next(blob('blob:1'));

    fixture.componentInstance.doc.set({ id: 'd2', mimeType: 'image/png', filename: 'b.png' } as DocumentDownload);
    fixture.detectChanges();
    expect(load).toHaveBeenLastCalledWith('d2');
    expect(fixture.componentInstance.view()!.ready()).toBe(false);
    expect(revoke).toHaveBeenCalledWith('blob:1');

    responses[1].next(blob('blob:2'));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('img')).not.toBeNull();
    fixture.componentInstance.shown.set(false);
    fixture.detectChanges();
    expect(revoke).toHaveBeenCalledWith('blob:2');
  });
});
