import { computed, Directive, inject, signal, DestroyRef } from '@angular/core';
import { ConfirmationService, MessageService } from '@openng/optimus-ui/api';
import { AuthService } from '../../core/auth/auth.service';
import { TranslationService } from '../../core/translation.service';
import { DocumentsApiService } from '../../core/api/documents-api.service';
import { Attachment, AttachmentType, DocumentDownload } from '../../model/datamodels';
import { formatSize } from '../../shared/utils/format.utils';
import { asDocument, canPreview } from '../../shared/utils/document.utils';
import { saveDownload } from '../../shared/utils/download.utils';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DocumentUploadQueue } from '../../core/document-upload-queue';

@Directive()
export abstract class DocumentHandler {
  protected readonly destroyRef = inject(DestroyRef);

  protected readonly t = inject(TranslationService);
  protected readonly auth = inject(AuthService);
  protected readonly documentsApi = inject(DocumentsApiService);
  protected readonly confirmationService = inject(ConfirmationService);
  protected readonly messageService = inject(MessageService);
  protected readonly uploadQueue = inject(DocumentUploadQueue);

  protected readonly documents = signal<Attachment[]>([]);
  protected readonly documentsLoading = signal(false);
  protected readonly dragging = signal(false);
  protected readonly activeUploads = computed(() => this.uploadQueue.uploadsTo(this.getDocumentBasePath()));

  /** The document in the preview dialog. */
  protected readonly previewDoc = signal<DocumentDownload | null>(null);

  protected formatSize = formatSize;
  protected canPreview = canPreview;

  protected abstract getDocumentBasePath(): string;

  /** The document type of a new file, if the place says something about it. */
  protected typeOf(_file: File): AttachmentType | undefined {
    return undefined;
  }

  protected upload(files: FileList | null | undefined): void {
    this.uploadQueue.add(this.getDocumentBasePath(), [...(files ?? [])], (file) => this.typeOf(file));
  }

  protected preview(doc: Attachment): void {
    this.previewDoc.set(asDocument(doc));
  }

  /** Saves the file under its original name (from the response), else the attachment's display name. */
  protected downloadDocument(doc: Attachment): void {
    this.documentsApi.download(this.getDocumentBasePath(), doc.id!)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => saveDownload(response, doc.displayName ?? 'download'),
      });
  }

  /**
   * Asks before the link goes, and says what happens to the file. Looks the document up first: the
   * lists on the page don't notice when the file's other links change.
   */
  protected confirmDeleteDocument(doc: Attachment): void {
    this.documentsApi.list(this.getDocumentBasePath()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ({ data }) => {
        const current = data?.find((d) => d.id === doc.id);
        if (current) this.askToDelete(current);
        else this.loadDocuments();
      },
      error: () => {},
    });
  }

  private askToDelete(doc: Attachment): void {
    const keepsFile = !!doc.linkedElsewhere;
    this.confirmationService.confirm({
      message: this.t.t(`sheets.detail.deleteDocument.${keepsFile ? 'confirmLink' : 'confirm'}`, {
        name: doc.displayName ?? '',
      }),
      header: this.t.t('sheets.detail.deleteDocument.header'),
      icon: 'pi pi-exclamation-triangle',
      acceptButtonStyleClass: 'p-button-danger',
      accept: () => {
        this.documentsApi.delete(this.getDocumentBasePath(), doc.id!)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: () => {
              this.messageService.add({
                severity: 'success',
                summary: this.t.t(`sheets.detail.${keepsFile ? 'documentLinkRemoved' : 'documentDeleted'}`),
              });
              this.loadDocuments();
            },
            error: () => {},
          });
      },
    });
  }

  protected uploadFiles(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.upload(input.files);
    input.value = '';
  }

  protected onDragOver(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.dragging.set(true);
  }

  protected onDragLeave(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.dragging.set(false);
  }

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.dragging.set(false);
    this.upload(event.dataTransfer?.files);
  }

  /** For a subclass that passes the list on. */
  protected onLoaded(_docs: Attachment[]): void {}

  protected loadDocuments(): void {
    const basePath = this.getDocumentBasePath();
    if (!basePath) return;
    this.documentsLoading.set(true);
    this.documentsApi.list(basePath).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (res) => {
        this.documents.set(res.data ?? []);
        this.documentsLoading.set(false);
        this.onLoaded(this.documents());
      },
      error: () => {
        this.documentsLoading.set(false);
      },
    });
  }
}
