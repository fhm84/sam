import { ChangeDetectionStrategy, Component, DestroyRef, inject, model, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Button, ButtonDirective, ButtonIcon, ButtonLabel } from '@openng/optimus-ui/button';
import { Dialog } from '@openng/optimus-ui/dialog';

import { DocumentsApiService } from '../../../core/api/documents-api.service';
import { DocumentDownload } from '../../../model/datamodels';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { saveDownload } from '../../utils/download.utils';
import { DocumentViewer } from '../document-viewer/document-viewer';

/** Shows a document (`canPreview`) without downloading it: open while `doc` is set. */
@Component({
  selector: 'app-document-preview-dialog',
  imports: [Button, ButtonDirective, ButtonIcon, ButtonLabel, Dialog, DocumentViewer, TranslatePipe],
  templateUrl: './document-preview-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DocumentPreviewDialog {
  private readonly documentsApi = inject(DocumentsApiService);
  private readonly destroyRef = inject(DestroyRef);

  readonly doc = model<DocumentDownload | null>(null);

  protected readonly viewer = viewChild(DocumentViewer);

  /** Asks the server again instead of saving the shown file: that is what the event log counts. */
  protected download(doc: DocumentDownload): void {
    this.documentsApi
      .download(this.documentsApi.forTopLevel(), doc.id!)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => saveDownload(response, doc.filename ?? 'download'),
        error: () => {},
      });
  }
}
