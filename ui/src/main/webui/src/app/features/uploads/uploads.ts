import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { TableLazyLoadEvent, TableModule } from '@openng/optimus-ui/table';
import { ConfirmationService, MenuItem, MessageService } from '@openng/optimus-ui/api';
import { Button } from '@openng/optimus-ui/button';
import { ProgressBar } from '@openng/optimus-ui/progressbar';
import { FileUpload, FileSelectEvent } from '@openng/optimus-ui/fileupload';
import { Tag } from '@openng/optimus-ui/tag';
import { Tooltip } from '@openng/optimus-ui/tooltip';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { TranslationService } from '../../core/translation.service';
import { DocumentsApiService, UploadProgress } from '../../core/api/documents-api.service';
import { AttachmentType, DocumentDownload, Instrumentation, SheetMusicSearchResult } from '../../model/datamodels';
import { ClassificationAppliedEvent, ClassificationDialog } from './classification-dialog/classification-dialog';
import { SheetTargetDialog, UploadTarget } from './sheet-target-dialog/sheet-target-dialog';
import { formatSize } from '../../shared/utils/format.utils';
import { saveDownload } from '../../shared/utils/download.utils';
import { RowActions } from '../../shared/components/row-actions/row-actions';
import { PageHeader } from '../../shared/components/page-header/page-header';

interface ActiveUpload {
  filename: string;
  progress: number;
}

@Component({
  selector: 'app-uploads',
  imports: [
    PageHeader,
    TableModule,
    Button,
    ProgressBar,
    FileUpload,
    Tag,
    Tooltip,
    RowActions,
    TranslatePipe,
    ClassificationDialog,
    SheetTargetDialog,
  ],
  templateUrl: './uploads.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Uploads {
  protected readonly t = inject(TranslationService);
  private readonly documentsApi = inject(DocumentsApiService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);

  protected rowMenuItems(doc: DocumentDownload): MenuItem[] {
    return [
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
  private docsPage = 0;
  protected readonly docsRows = signal(20);
  protected readonly activeUploads = signal<ActiveUpload[]>([]);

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

  // ── Classification dialog ─────────────────────────────────────────
  protected readonly classifyDoc = signal<DocumentDownload | null>(null);
  protected readonly classifyVisible = signal(false);

  private readonly topLevelPath = this.documentsApi.forTopLevel();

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

  protected onDocumentsLazyLoad(event: TableLazyLoadEvent): void {
    this.docsPage = Math.floor((event.first ?? 0) / (event.rows ?? this.docsRows()));
    this.docsRows.set(event.rows ?? this.docsRows());
    this.loadDocuments();
  }

  // ── File upload ───────────────────────────────────────────────────

  protected onSelect(event: FileSelectEvent): void {
    for (const file of event.files) {
      this.uploadFile(file);
    }
  }

  private uploadFile(file: File): void {
    const sheet = this.uploadTargetSheet();
    const instr = this.uploadTargetInstr();
    const basePath = sheet
      ? instr
        ? this.documentsApi.forInstrumentations(sheet.id!, instr.id!)
        : this.documentsApi.forSheets(sheet.id!)
      : this.topLevelPath;

    // When linking to a sheet the backend requires a type to create the attachment.
    // Fall back to UNSPECIFIED if the user did not make a selection.
    const type: AttachmentType | undefined = sheet
      ? (this.uploadTargetType() ?? 'UNSPECIFIED')
      : undefined;

    const upload: ActiveUpload = { filename: file.name, progress: 0 };
    this.activeUploads.update((list) => [...list, upload]);

    this.documentsApi.upload(basePath, file, type)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (event: UploadProgress) => {
          if (event.type === 'progress') {
            upload.progress = event.progress ?? 0;
            this.activeUploads.update((list) => [...list]);
          }
          if (event.type === 'complete') {
            this.activeUploads.update((list) => list.filter((u) => u !== upload));
            this.messageService.add({
              severity: 'success',
              summary: this.t.t('uploads.messages.uploaded'),
            });
            this.loadDocuments();
          }
        },
        error: () => {
          this.activeUploads.update((list) => list.filter((u) => u !== upload));
          this.messageService.add({ severity: 'error', summary: this.t.t('uploads.messages.error') });
        },
      });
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
              this.loadDocuments();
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
    this.classifyVisible.set(false);
    this.classifyDoc.set(null);
    if (event.isNewSheet && event.result.sheetId) {
      this.router.navigate(['/sheets', event.result.sheetId], { queryParams: { enrich: 'true' } });
    } else {
      this.loadDocuments();
    }
  }

  protected formatSize = formatSize;

  protected loadDocuments(): void {
    this.loading.set(true);
    this.documentsApi.listUnlinked({ page: this.docsPage, size: this.docsRows() })
      .pipe(takeUntilDestroyed(this.destroyRef))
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
