import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { ButtonDirective, ButtonIcon, ButtonLabel } from '@openng/optimus-ui/button';
import { Subscription } from 'rxjs';

import { DocumentPreviewService, PreviewBlob } from '../../../core/document-preview.service';
import { DocumentDownload } from '../../../model/datamodels';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { isPdf } from '../../utils/document.utils';

/** Shows a PDF or image, as large as the place it is given. Showing it is no download in the event log. */
@Component({
  selector: 'app-document-viewer',
  imports: [ButtonDirective, ButtonIcon, ButtonLabel, TranslatePipe],
  templateUrl: './document-viewer.html',
  styleUrl: './document-viewer.scss',
  host: { 'data-testid': 'document-preview' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DocumentViewer {
  private readonly previewService = inject(DocumentPreviewService);

  readonly doc = input.required<DocumentDownload>();

  /** Loading from the start: the first preview is requested as soon as the view exists. */
  protected readonly loading = signal(true);
  protected readonly blob = signal<PreviewBlob | null>(null);
  /** The preview is shown, or known to be unavailable: nothing is left to wait for. */
  readonly ready = computed(() => !this.loading());
  /** The loaded file's address, for a link; gone once another document or none is shown. */
  readonly fileUrl = computed(() => this.blob()?.rawUrl ?? null);
  protected readonly isPdf = computed(() => isPdf(this.doc().mimeType));
  /**
   * There is only a link in place of the PDF: phone browsers often can't show one within a page, but
   * open it in a tab or an app.
   */
  readonly onlyLinks = computed(() => this.isPdf() && navigator.pdfViewerEnabled === false);
  private request: Subscription | null = null;

  constructor() {
    effect(() => this.load(this.doc().id!));
    inject(DestroyRef).onDestroy(() => this.release());
  }

  private load(id: string): void {
    this.release();
    this.loading.set(true);
    this.request = this.previewService.load(id).subscribe({
      next: (blob) => {
        this.blob.set(blob);
        this.loading.set(false);
      },
      // Not fatal: what is around it works without the preview
      error: () => this.loading.set(false),
    });
  }

  /** Drops the request of an earlier document and frees its blob. */
  private release(): void {
    this.request?.unsubscribe();
    this.request = null;
    const shown = untracked(this.blob);
    if (shown) URL.revokeObjectURL(shown.rawUrl);
    this.blob.set(null);
  }
}
