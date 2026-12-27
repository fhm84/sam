import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { Router } from '@angular/router';
import { filter, Subscription } from 'rxjs';
import { TableLazyLoadEvent, TableModule } from '@openng/optimus-ui/table';
import { ConfirmationService, MenuItem, MessageService } from '@openng/optimus-ui/api';
import { Button } from '@openng/optimus-ui/button';
import { FileUpload, FileSelectEvent } from '@openng/optimus-ui/fileupload';
import { Tag } from '@openng/optimus-ui/tag';
import { Tooltip } from '@openng/optimus-ui/tooltip';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { TranslationService } from '../../core/translation.service';
import { DocumentsApiService } from '../../core/api/documents-api.service';
import { DocumentUploadQueue } from '../../core/document-upload-queue';
import { AttachmentType, DocumentDownload, Instrumentation, SheetMusicSearchResult } from '../../model/datamodels';
import { ClassificationAppliedEvent, ClassificationDialog } from './classification-dialog/classification-dialog';
import { BulkAssignDialog } from '../../shared/components/bulk-assign-dialog/bulk-assign-dialog';
import { DocumentPreviewDialog } from '../../shared/components/document-preview-dialog/document-preview-dialog';
import { SheetTargetDialog, UploadTarget } from './sheet-target-dialog/sheet-target-dialog';
import { formatSize } from '../../shared/utils/format.utils';
import { canPreview } from '../../shared/utils/document.utils';
import { saveDownload } from '../../shared/utils/download.utils';
import { RowActions } from '../../shared/components/row-actions/row-actions';
import { UploadProgressList } from '../../shared/components/upload-progress/upload-progress';
import { SearchInput } from '../../shared/components/search-input/search-input';
import { PageHeader } from '../../shared/components/page-header/page-header';

@Component({
  selector: 'app-uploads',
  imports: [
    DatePipe,
    PageHeader,
    SearchInput,
    TableModule,
    Button,
    UploadProgressList,
    FileUpload,
    Tag,
    Tooltip,
    RowActions,
    TranslatePipe,
    BulkAssignDialog,
    ClassificationDialog,
    DocumentPreviewDialog,
    SheetTargetDialog,
  ],
  templateUrl: './uploads.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Uploads {
  protected readonly t = inject(TranslationService);
  private readonly documentsApi = inject(DocumentsApiService);
  private readonly uploadQueue = inject(DocumentUploadQueue);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);

  protected rowMenuItems(doc: DocumentDownload): MenuItem[] {
    return [
      ...(canPreview(doc.mimeType)
        ? [{ label: this.t.t('documentPreview.action'), icon: 'pi pi-eye', command: () => this.previewDoc.set(doc) }]
        : []),
      { label: this.t.t('classification.action'), icon: 'pi pi-sparkles', command: () => this.openClassify(doc) },
      { label: this.t.t('uploads.assign.action'), icon: 'pi pi-link', command: () => this.openAssignPicker(doc) },
      { label: this.t.t('uploads.download'), icon: 'pi pi-download', command: () => this.onDownload(doc) },
      { separator: true },
      { label: this.t.t('common.delete'), icon: 'pi pi-trash', styleClass: 'row-menu-danger', command: () => this.confirmDelete(doc) },
    ];
  }

  // ── Unlinked documents ────────────────────────────────────────────
  protected readonly documents = signal<DocumentDownload[]>([]);
  protected readonly totalRecords = signal(0);
  protected readonly loading = signal(true);
  protected readonly docsPage = signal(0);
  protected readonly docsRows = signal(20);
  /** The table's sort: the newest first, until the user picks another. Not bound back: the table would load again. */
  private sortField = 'created';
  private sortOrder = -1;
  private query = '';
  private listRequest: Subscription | null = null;
  protected readonly activeUploads = this.uploadQueue.active;

  // ── Upload target (persists while page is open) ───────────────────
  protected readonly uploadTargetSheet = signal<SheetMusicSearchResult | null>(null);
  protected readonly uploadTargetInstr = signal<Instrumentation | null>(null);
  protected readonly uploadTargetType = signal<AttachmentType | null>(null);
  protected readonly uploadTargetLabel = computed(() => {
    const sheet = this.uploadTargetSheet();
    if (!sheet) return null;
    const instr = this.uploadTargetInstr();
    if (instr) {
      return `${sheet.title} › ${instr.instrument.displayName || instr.instrument.name}${instr.partLabel ? ` (${instr.partLabel})` : ''}`;
    }
    return sheet.title;
  });

  // ── Sheet target dialog: the upload target, or a document's sheet ──
  protected readonly targetDialogOpen = signal(false);
  protected readonly targetDialogMode = signal<'upload' | 'assign'>('upload');
  protected readonly assignDoc = signal<DocumentDownload | null>(null);

  /** The sheet confirmed last in one of the dialogs. */
  protected readonly lastSheet = signal<SheetMusicSearchResult | null>(null);

  // ── Several documents at once: ticked rows, also on other pages ───
  protected readonly selection = signal<DocumentDownload[]>([]);
  protected readonly bulkOpen = signal(false);

  // ── Preview dialog ────────────────────────────────────────────────
  protected readonly previewDoc = signal<DocumentDownload | null>(null);
  protected readonly canPreview = canPreview;

  // ── Classification dialog ─────────────────────────────────────────
  protected readonly classifyDoc = signal<DocumentDownload | null>(null);
  protected readonly classifyVisible = signal(false);

  private readonly topLevelPath = this.documentsApi.forTopLevel();

  constructor() {
    // Once for all files dropped together, and to the first page, where the new ones are
    this.uploadQueue.finished
      .pipe(
        filter((path) => path === this.topLevelPath),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.loadFirstPage());
    this.destroyRef.onDestroy(() => this.listRequest?.unsubscribe());
  }

  // ── Upload target ─────────────────────────────────────────────────

  protected openUploadPicker(): void {
    this.targetDialogMode.set('upload');
    this.targetDialogOpen.set(true);
  }

  protected onTargetChosen(target: UploadTarget): void {
    this.uploadTargetSheet.set(target.sheet);
    this.uploadTargetInstr.set(target.instr);
    this.uploadTargetType.set(target.type);
  }

  protected clearUploadTarget(): void {
    this.uploadTargetSheet.set(null);
    this.uploadTargetInstr.set(null);
    this.uploadTargetType.set(null);
  }

  protected openAssignPicker(doc: DocumentDownload): void {
    this.assignDoc.set(doc);
    this.targetDialogMode.set('assign');
    this.targetDialogOpen.set(true);
  }

  /** One document alone has more room in its own dialog. */
  protected assignSelection(): void {
    const docs = this.selection();
    if (docs.length === 1) this.openAssignPicker(docs[0]);
    else if (docs.length > 1) this.bulkOpen.set(true);
  }

  /** The documents have left the list, on this page or another. */
  protected onRemoved(...ids: (string | undefined)[]): void {
    this.selection.update((docs) => docs.filter((doc) => !ids.includes(doc.id)));
    this.loadDocuments();
  }

  protected onDocumentsLazyLoad(event: TableLazyLoadEvent): void {
    this.docsPage.set(Math.floor((event.first ?? 0) / (event.rows ?? this.docsRows())));
    this.docsRows.set(event.rows ?? this.docsRows());
    if (typeof event.sortField === 'string') {
      this.sortField = event.sortField;
      this.sortOrder = event.sortOrder ?? 1;
    }
    this.loadDocuments();
  }

  protected onSearch(query: string): void {
    this.query = query;
    this.loadFirstPage();
  }

  private loadFirstPage(): void {
    this.docsPage.set(0);
    this.loadDocuments();
  }

  // ── File upload ───────────────────────────────────────────────────

  protected onSelect(event: FileSelectEvent): void {
    // Really the input's FileList, which is emptied after this event
    const files = [...event.files];
    const sheet = this.uploadTargetSheet();
    if (!sheet) {
      this.uploadQueue.add(this.topLevelPath, files);
      return;
    }
    const instr = this.uploadTargetInstr();
    const basePath = instr
      ? this.documentsApi.forInstrumentations(sheet.id!, instr.id!)
      : this.documentsApi.forSheets(sheet.id!);
    // The server links the file only if it gets a type
    this.uploadQueue.add(basePath, files, this.uploadTargetType() ?? 'UNSPECIFIED');
  }

  // ── Table actions ─────────────────────────────────────────────────

  protected onDownload(doc: DocumentDownload): void {
    this.documentsApi.download(this.topLevelPath, doc.id!)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => saveDownload(response, doc.filename ?? 'download'),
      });
  }

  protected confirmDelete(doc: DocumentDownload): void {
    this.confirmationService.confirm({
      message: this.t.t('uploads.delete.confirm'),
      header: this.t.t('uploads.delete.header'),
      icon: 'pi pi-exclamation-triangle',
      acceptButtonStyleClass: 'p-button-danger',
      accept: () => {
        this.documentsApi.delete(this.topLevelPath, doc.id!)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: () => {
              this.messageService.add({
                severity: 'success',
                summary: this.t.t('uploads.messages.deleted'),
              });
              this.onRemoved(doc.id);
            },
          });
      },
    });
  }

  protected openClassify(doc: DocumentDownload): void {
    this.classifyDoc.set(doc);
    this.classifyVisible.set(true);
  }

  protected onClassificationApplied(event: ClassificationAppliedEvent): void {
    const id = this.classifyDoc()?.id;
    this.classifyVisible.set(false);
    this.classifyDoc.set(null);
    if (event.isNewSheet && event.result.sheetId) {
      this.router.navigate(['/sheets', event.result.sheetId], { queryParams: { enrich: 'true' } });
    } else {
      this.onRemoved(id);
    }
  }

  protected formatSize = formatSize;

  protected loadDocuments(): void {
    this.loading.set(true);
    // A slower answer to an earlier search or page must not replace this one
    this.listRequest?.unsubscribe();
    this.listRequest = this.documentsApi
      .listUnlinked({
        page: this.docsPage(),
        size: this.docsRows(),
        query: this.query,
        sortBy: [this.sortField],
        sortOrder: this.sortOrder < 0 ? 'DESC' : 'ASC',
      })
      .subscribe({
        next: (res) => {
          this.documents.set(res.data ?? []);
          this.totalRecords.set(res.totalCount ?? 0);
          this.loading.set(false);
        },
        error: () => this.loading.set(false),
      });
  }
}
