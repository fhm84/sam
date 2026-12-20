import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, signal } from '@angular/core';
import { SafeResourceUrl } from '@angular/platform-browser';
import { Subscription } from 'rxjs';

import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { DocumentPreviewService } from '../../../core/document-preview.service';
import { DocumentDownload } from '../../../model/datamodels';

/**
 * A document's preview beside a form, for the dialogs that file an upload: the preview on the
 * left, the projected content on the right; on a narrow screen the preview above the form.
 */
@Component({
  selector: 'app-document-split-view',
  imports: [TranslatePipe],
  templateUrl: './document-split-view.html',
  styleUrl: './document-split-view.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DocumentSplitView {
  private readonly previewService = inject(DocumentPreviewService);

  readonly doc = input.required<DocumentDownload>();

  protected readonly url = signal<SafeResourceUrl | null>(null);
  /** Loading from the start: the first preview is requested as soon as the view exists. */
  protected readonly loading = signal(true);
  /** The preview is shown, or known to be unavailable: nothing is left to wait for. */
  readonly ready = computed(() => !this.loading());
  protected readonly isPdf = computed(() => this.doc().mimeType === 'application/pdf');
  private blobUrl: string | null = null;
  private request: Subscription | null = null;

  constructor() {
    effect(() => this.load(this.doc().id!));
    inject(DestroyRef).onDestroy(() => this.release());
  }

  private load(id: string): void {
    this.release();
    this.loading.set(true);
    this.request = this.previewService.load(id).subscribe({
      next: ({ safeUrl, rawUrl }) => {
        this.blobUrl = rawUrl;
        this.url.set(safeUrl);
        this.loading.set(false);
      },
      // Not fatal: the form works without the preview
      error: () => this.loading.set(false),
    });
  }

  /** Drops the request of an earlier document and frees its blob. */
  private release(): void {
    this.request?.unsubscribe();
    this.request = null;
    if (this.blobUrl) URL.revokeObjectURL(this.blobUrl);
    this.blobUrl = null;
    this.url.set(null);
  }
}
