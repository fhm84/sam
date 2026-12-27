import { ChangeDetectionStrategy, Component, computed, input, model, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Button } from '@openng/optimus-ui/button';
import { Checkbox } from '@openng/optimus-ui/checkbox';
import { Attachment, AttachmentType, DocumentDownload, SheetMusic } from '../../../model/datamodels';
import { BulkAssignDialog } from '../../../shared/components/bulk-assign-dialog/bulk-assign-dialog';
import { UploadProgressList } from '../../../shared/components/upload-progress/upload-progress';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { partDocumentType } from '../../../shared/utils/part.utils';
import { DocumentHandler } from '../document-handler';

/** A file of the sheet itself that may be a part's: not a score, a cover or a recording. */
const maybeAPart = (doc: Attachment): boolean => !doc.type || doc.type === 'PART' || doc.type === 'UNSPECIFIED';

const asDocument = (doc: Attachment): DocumentDownload => ({
  id: doc.id,
  filename: doc.displayName,
  mimeType: doc.mimeType,
  size: doc.fileSize,
});

/**
 * Above the parts table, for who may edit: how many parts have a file, "only those without", and a
 * drop zone for all scans at once. The scans go to the sheet itself, then the assign dialog opens
 * with a part suggested for each. What isn't assigned stays on the sheet and is offered again here.
 */
@Component({
  selector: 'app-part-files',
  imports: [Button, BulkAssignDialog, Checkbox, FormsModule, TranslatePipe, UploadProgressList],
  templateUrl: './part-files.html',
  styleUrl: './part-files.scss',
  host: { class: 'flex flex-col gap-3 mb-3' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PartFiles extends DocumentHandler {
  readonly sheet = input.required<SheetMusic>();
  /** The documents of the sheet itself. */
  readonly sheetDocs = input<Attachment[]>([]);
  readonly partCount = input.required<number>();
  readonly missing = input.required<number>();
  readonly onlyMissing = model(false);
  /** Files went to their parts: the page loads both lists again. */
  readonly assigned = output<void>();

  protected readonly unassigned = computed(() => this.sheetDocs().filter(maybeAPart));
  protected readonly status = computed(() => {
    const count = this.partCount();
    const missing = this.missing();
    const key = missing === 0 ? 'all' : missing === count ? 'none' : 'some';
    return this.t.t(`sheets.instrumentations.files.${key}`, { count, done: count - missing });
  });

  protected readonly assignOpen = signal(false);
  protected readonly toAssign = signal<DocumentDownload[]>([]);
  /** The sheet's documents before the scans dropped here, until those are all uploaded. */
  private before: ReadonlySet<string> | null = null;

  constructor() {
    super();
    this.uploadQueue.finished.pipe(takeUntilDestroyed()).subscribe((basePath) => {
      if (this.before && basePath === this.getDocumentBasePath()) this.assignNew(this.before);
    });
  }

  protected override getDocumentBasePath(): string {
    return this.documentsApi.forSheets(this.sheet().id!);
  }

  protected override typeOf(file: File): AttachmentType | undefined {
    return partDocumentType(file.type);
  }

  protected override upload(files: FileList | null | undefined): void {
    if (!files?.length) return;
    this.before ??= new Set(this.sheetDocs().map((doc) => doc.id!));
    super.upload(files);
  }

  /** Asks the server: the page's own list may not be there yet. */
  private assignNew(before: ReadonlySet<string>): void {
    this.before = null;
    this.documentsApi
      .list(this.getDocumentBasePath())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: ({ data }) => this.assign((data ?? []).filter((doc) => !before.has(doc.id!))), error: () => {} });
  }

  protected assign(docs: Attachment[]): void {
    if (docs.length === 0) return;
    this.toAssign.set(docs.map(asDocument));
    this.assignOpen.set(true);
  }
}
