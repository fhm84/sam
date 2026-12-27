import { Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DomSanitizer } from '@angular/platform-browser';
import { Subject } from 'rxjs';

import { DocumentSplitView } from './document-split-view';
import { DocumentPreviewService, PreviewBlob } from '../../../core/document-preview.service';
import { TranslationService } from '../../../core/translation.service';
import { DocumentDownload } from '../../../model/datamodels';

@Component({
  imports: [DocumentSplitView],
  template: `@if (shown()) {
    <app-document-split-view [doc]="doc()"><p class="form">Form</p></app-document-split-view>
  }`,
})
class Host {
  readonly doc = signal({ id: 'd1', mimeType: 'application/pdf', filename: 'a.pdf' } as DocumentDownload);
  readonly shown = signal(true);
  readonly view = viewChild(DocumentSplitView);
}

describe('DocumentSplitView', () => {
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

  it('shows the form beside the preview, and the PDF once loaded', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('.form-panel .form')).not.toBeNull();
    expect(el.textContent).toContain('classification.loadingPreview');
    expect(fixture.componentInstance.view()!.ready()).toBe(false);

    responses[0].next(blob('blob:1'));
    fixture.detectChanges();
    expect(el.querySelector('iframe')).not.toBeNull();
    expect(fixture.componentInstance.view()!.ready()).toBe(true);
  });

  it('says the preview is unavailable when it cannot be loaded, and is ready all the same', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    responses[0].error(new Error('gone'));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('classification.previewUnavailable');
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
