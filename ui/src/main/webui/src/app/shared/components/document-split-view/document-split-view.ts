import { ChangeDetectionStrategy, Component, computed, input, viewChild } from '@angular/core';

import { DocumentDownload } from '../../../model/datamodels';
import { DocumentViewer } from '../document-viewer/document-viewer';

/**
 * A document's preview beside a form, for the dialogs that file an upload: the preview on the
 * left, the projected content on the right; on a narrow screen the preview above the form.
 */
@Component({
  selector: 'app-document-split-view',
  imports: [DocumentViewer],
  templateUrl: './document-split-view.html',
  styleUrl: './document-split-view.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DocumentSplitView {
  readonly doc = input.required<DocumentDownload>();

  private readonly viewer = viewChild(DocumentViewer);
  /** The preview is shown, or known to be unavailable: nothing is left to wait for. */
  readonly ready = computed(() => this.viewer()?.ready() ?? false);
}
