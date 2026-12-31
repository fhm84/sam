import { ChangeDetectionStrategy, Component, effect, input, output, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { PrimeTemplate } from '@openng/optimus-ui/api';
import { Button } from '@openng/optimus-ui/button';
import { Panel } from '@openng/optimus-ui/panel';
import { Tooltip } from '@openng/optimus-ui/tooltip';
import { Attachment } from '../../../model/datamodels';
import { UploadProgressList } from '../../../shared/components/upload-progress/upload-progress';
import { DocumentPreviewDialog } from '../../../shared/components/document-preview-dialog/document-preview-dialog';
import { FileSizePipe } from '../../../shared/pipes/format.pipes';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { DocumentHandler } from '../document-handler';

/**
 * The documents of a sheet itself (not of one of its parts): list, upload button and, with
 * `dropZone`, a drop zone. Download and delete are its own; moving a document (`relink`) and
 * linking it to parts too (`alsoLink`) are the page's dialogs.
 */
@Component({
  selector: 'app-sheet-documents',
  imports: [Panel, PrimeTemplate, Button, DocumentPreviewDialog, Tooltip, TranslatePipe, FileSizePipe, UploadProgressList],
  templateUrl: './sheet-documents.html',
  styleUrl: './sheet-documents.scss',
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SheetDocuments extends DocumentHandler {
  readonly sheetId = input.required<string>();
  readonly dropZone = input(false);
  /** Offers "move" and "also link to parts" per document (the sheet detail has those dialogs). */
  readonly linkActions = input(false);

  readonly relink = output<Attachment>();
  readonly alsoLink = output<Attachment>();
  /** The list was loaded, the first time or again. */
  readonly loaded = output<Attachment[]>();

  protected readonly canUpload = this.auth.canWrite;

  constructor() {
    super();
    effect(() => {
      this.sheetId();
      untracked(() => this.loadDocuments());
    });
    this.uploadQueue.finished.pipe(takeUntilDestroyed()).subscribe((basePath) => {
      if (basePath === this.getDocumentBasePath()) this.loadDocuments();
    });
  }

  /** Loads the list again, e.g. after the page moved a document away. */
  reload(): void {
    this.loadDocuments();
  }

  protected override onLoaded(docs: Attachment[]): void {
    this.loaded.emit(docs);
  }

  protected getDocumentBasePath(): string {
    return this.documentsApi.forSheets(this.sheetId());
  }
}
