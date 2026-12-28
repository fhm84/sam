import { Component, computed, DestroyRef, ElementRef, inject, OnChanges, signal, ViewChild, ChangeDetectionStrategy, input } from '@angular/core';
import { PAGE_SIZE_LIMIT } from '../../shared/constants';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TableLazyLoadEvent, TableModule, TableRowReorderEvent } from '@openng/optimus-ui/table';
import { ConfirmationService, MenuItem, MessageService } from '@openng/optimus-ui/api';
import { Button } from '@openng/optimus-ui/button';
import { Tooltip } from '@openng/optimus-ui/tooltip';
import { Tag } from '@openng/optimus-ui/tag';
import { MyAccessService } from '../../core/auth/my-access.service';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { TranslationService } from '../../core/translation.service';
import { CollectionsApiService, DocumentsApiService } from '../../core/api';
import { asDocument, canPreview } from '../../shared/utils/document.utils';
import { formatLocalTime } from '../../shared/utils/date.utils';
import { saveDownload } from '../../shared/utils/download.utils';
import { formatDuration } from '../../shared/utils/format.utils';
import { CollectionItem, DocumentDownload, RunningOrder } from '../../model/datamodels';
import { DocumentPreviewDialog } from '../../shared/components/document-preview-dialog/document-preview-dialog';
import { PartDownload } from '../../shared/components/part-download/part-download';
import { RowActions } from '../../shared/components/row-actions/row-actions';
import { Overflows } from '../../shared/directives/overflows';
import { AuthService } from '../../core/auth/auth.service';
import { AddSheetDialog } from './add-sheet-dialog/add-sheet-dialog';
import { CollectionItemDialog } from './collection-item-dialog/collection-item-dialog';
import { SetlistAssistantDialog } from './setlist-assistant-dialog/setlist-assistant-dialog';

@Component({
  selector: 'app-collection-sheets',
  imports: [
    RouterLink,
    TableModule,
    DocumentPreviewDialog,
    PartDownload,
    RowActions,
    Overflows,
    Button,
    Tooltip,
    Tag,
    TranslatePipe,
    AddSheetDialog,
    CollectionItemDialog,
    SetlistAssistantDialog,
  ],
  templateUrl: './collection-sheets.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CollectionSheets implements OnChanges {
  protected readonly t = inject(TranslationService);
  protected readonly auth = inject(AuthService);
  private readonly collectionsApi = inject(CollectionsApiService);
  private readonly documentsApi = inject(DocumentsApiService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly myAccess = inject(MyAccessService);
  /** The "my parts" column and filter only for users who play an instrument somewhere. */
  protected readonly hasOwnParts = this.myAccess.hasOwnParts;

  readonly collectionId = input.required<string>();
  readonly ensembleId = input<string>();
  /** Whether the user may change this collection's items (the detail page decides, ADR-0021). */
  readonly editable = input(false);
  /** Whether the items are a programme with a running order, not just a folder of pieces. */
  readonly setlist = input(false);
  /** The setlist's start time: when it changes, the clock times are loaded again. */
  readonly startTime = input<string>();
  /** The setlist's time between two pieces: likewise. */
  readonly changeover = input<unknown>();

  // ── Items table ────────────────────────────────────────
  protected readonly items = signal<CollectionItem[]>([]);
  protected readonly totalRecords = signal(0);
  protected readonly loading = signal(false);
  protected readonly myPartsOnly = signal(false);

  // ── Running order ──────────────────────────────────────
  /** Computed by the server over all items, so the times stay right while the table is filtered. */
  protected readonly runningOrder = signal<RunningOrder | null>(null);
  private readonly entriesByItem = computed(
    () => new Map((this.runningOrder()?.entries ?? []).map((entry) => [entry.itemId, entry])),
  );
  protected readonly formatLocalTime = formatLocalTime;
  protected readonly formatDuration = formatDuration;

  /** When the item comes up, e.g. "19:45", or "~19:45" after a piece without a length; empty without a start time. */
  protected startOf(item: CollectionItem): string {
    const entry = this.entriesByItem().get(item.id);
    if (!entry?.startsAt) return '';
    return (entry.estimated ? '~' : '') + formatLocalTime(entry.startsAt);
  }

  /** How long the item takes, e.g. "3:20"; empty when unknown. */
  protected lengthOf(item: CollectionItem): string {
    const length = formatDuration(item.duration);
    return length === '0:00' ? '' : length;
  }

  /** Start and length in one line, for a phone. */
  protected timesOf(item: CollectionItem): string {
    return [this.startOf(item), this.lengthOf(item)].filter(Boolean).join(' · ');
  }

  private loadRunningOrder(): void {
    if (!this.setlist()) {
      this.runningOrder.set(null);
      return;
    }
    this.collectionsApi
      .runningOrder(this.collectionId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (order) => this.runningOrder.set(order),
        error: () => this.runningOrder.set(null),
      });
  }

  /** TEXT items shown in full instead of clamped to two lines (a signal: the table is OnPush). */
  private readonly expandedTexts = signal<ReadonlySet<string>>(new Set());

  protected isTextExpanded(itemId: string): boolean {
    return this.expandedTexts().has(itemId);
  }

  protected toggleText(itemId: string): void {
    this.expandedTexts.update((ids) => {
      const next = new Set(ids);
      if (!next.delete(itemId)) {
        next.add(itemId);
      }
      return next;
    });
  }

  /** The document in the preview dialog. */
  protected readonly previewDoc = signal<DocumentDownload | null>(null);
  protected readonly canPreview = canPreview;
  protected readonly asDocument = asDocument;

  /** Through the API with the login token: a plain link to the file can't send it and gets a 401. */
  protected downloadAttachment(item: CollectionItem): void {
    const attachment = item.attachment;
    if (!attachment?.id) return;
    this.documentsApi
      .download(this.documentsApi.forTopLevel(), attachment.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => saveDownload(response, attachment.displayName ?? 'download'),
      });
  }
  // Every login reads collections: no larger than the limit for members (400 above it)
  private rows = PAGE_SIZE_LIMIT;
  private currentPage = 0;

  // ── Dialogs ────────────────────────────────────────────
  protected readonly addSheetOpen = signal(false);
  protected readonly assistantOpen = signal(false);
  protected readonly itemDialogOpen = signal(false);
  /** The item the item dialog edits; none for a new text block. */
  protected readonly editingItem = signal<CollectionItem | null>(null);
  /** Whether the item dialog adds an interval. */
  protected readonly addingInterval = signal(false);
  /** An AI draft for the edited text block's text. */
  protected readonly draftText = signal<string | null>(null);

  // ── Attachment upload ──────────────────────────────────
  @ViewChild('fileInput') private fileInputRef!: ElementRef<HTMLInputElement>;
  private uploadingItem: CollectionItem | null = null;
  /** The TEXT item whose attachment is uploading (its button spins). */
  protected readonly uploadingItemId = signal<string | null>(null);

  // ── AI text drafting ────────────────────────────────────
  protected readonly draftingItemId = signal<string | null>(null);

  ngOnChanges(): void {
    if (this.collectionId()) {
      this.loadItems();
    }
  }

  protected isSheet(item: CollectionItem): boolean {
    return item.type === 'SHEET';
  }

  /** Opens the item dialog: a new text block (`null`), or an item to edit, optionally with a drafted text. */
  protected openItemDialog(item: CollectionItem | null, draftText: string | null = null): void {
    this.editingItem.set(item);
    this.draftText.set(draftText);
    this.addingInterval.set(false);
    this.itemDialogOpen.set(true);
  }

  /** Opens the item dialog for an interval: a text block with its text and minutes filled in. */
  protected openIntervalDialog(): void {
    this.openItemDialog(null);
    this.addingInterval.set(true);
  }

  // ── Remove ────────────────────────────────────────────
  protected confirmRemove(item: CollectionItem): void {
    const label = item.type === 'SHEET' ? (item.title ?? '') : (item.textContent?.substring(0, 40) ?? '');
    this.confirmationService.confirm({
      message: this.t.t('collections.items.delete.confirm', { title: label }),
      header: this.t.t('collections.items.delete.header'),
      icon: 'pi pi-exclamation-triangle',
      acceptButtonStyleClass: 'p-button-danger',
      accept: () => {
        this.collectionsApi.removeItem(this.collectionId(), item.id!)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: () => {
              this.messageService.add({
                severity: 'success',
                summary: this.t.t('collections.items.messages.removed'),
              });
              this.loadItems();
            },
            error: () => {},
          });
      },
    });
  }

  protected rowMenuItems(item: CollectionItem): MenuItem[] {
    const items: MenuItem[] = [
      {
        label: this.t.t(item.type === 'SHEET' ? 'collections.items.editSheet' : 'collections.items.editTextBlock'),
        icon: 'pi pi-pencil',
        command: () => this.openItemDialog(item),
      },
    ];
    if (item.type === 'TEXT') {
      items.push({
        label: this.t.t('collections.items.assistant.draftText'),
        icon: 'pi pi-sparkles',
        command: () => this.onDraftText(item),
      });
      items.push(
        item.attachment
          ? { label: this.t.t('collections.items.attachment.remove'), icon: 'pi pi-paperclip', styleClass: 'row-menu-danger', command: () => this.confirmRemoveAttachment(item) }
          : { label: this.t.t('collections.items.attachment.upload'), icon: 'pi pi-upload', command: () => this.triggerAttachmentUpload(item) },
      );
    }
    items.push({ separator: true });
    items.push({ label: this.t.t('common.delete'), icon: 'pi pi-trash', styleClass: 'row-menu-danger', command: () => this.confirmRemove(item) });
    return items;
  }

  // ── Attachment ────────────────────────────────────────
  protected triggerAttachmentUpload(item: CollectionItem): void {
    this.uploadingItem = item;
    this.fileInputRef.nativeElement.value = '';
    this.fileInputRef.nativeElement.click();
  }

  protected onFileSelected(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file || !this.uploadingItem) return;
    const item = this.uploadingItem;
    this.uploadingItemId.set(item.id!);
    this.collectionsApi.uploadAttachment(this.collectionId(), item.id!, file)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (attachment) => {
          this.uploadingItemId.set(null);
          this.items.update((list) =>
            list.map((i) => (i.id === item.id ? { ...i, attachment } : i)),
          );
          this.messageService.add({
            severity: 'success',
            summary: this.t.t('collections.items.messages.attachmentUploaded'),
          });
        },
        error: () => this.uploadingItemId.set(null),
      });
  }

  protected confirmRemoveAttachment(item: CollectionItem): void {
    this.confirmationService.confirm({
      message: this.t.t('collections.items.attachment.removeConfirm'),
      header: this.t.t('collections.items.attachment.removeHeader'),
      icon: 'pi pi-exclamation-triangle',
      acceptButtonStyleClass: 'p-button-danger',
      accept: () => {
        this.collectionsApi.removeAttachment(this.collectionId(), item.id!)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: () => {
              this.items.update((list) =>
                list.map((i) => (i.id === item.id ? { ...i, attachment: undefined } : i)),
              );
              this.messageService.add({
                severity: 'success',
                summary: this.t.t('collections.items.messages.attachmentRemoved'),
              });
            },
            error: () => {},
          });
      },
    });
  }

  // ── AI text drafting ────────────────────────────────────
  protected onDraftText(item: CollectionItem): void {
    this.draftingItemId.set(item.id!);
    this.collectionsApi.draftText(this.collectionId(), item.id!, this.t.locale())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.draftingItemId.set(null);
          this.openItemDialog(item, result.draftText ?? '');
          this.messageService.add({
            severity: 'success',
            summary: this.t.t('collections.items.assistant.draftSuccess'),
          });
        },
        error: () => {
          this.draftingItemId.set(null);
          this.messageService.add({
            severity: 'error',
            summary: this.t.t('collections.items.assistant.draftError'),
          });
        },
      });
  }

  // ── Items table ───────────────────────────────────────
  protected onLazyLoad(event: TableLazyLoadEvent): void {
    this.currentPage = Math.floor((event.first ?? 0) / (event.rows ?? this.rows));
    this.rows = event.rows ?? this.rows;
    this.loadItems();
  }

  protected onRowReorder(_event: TableRowReorderEvent): void {
    // Optimus UI already reordered this.value in-place before emitting this event.
    // The emitted dragIndex/dropIndex are Optimus UI-internal and must not be used
    // to re-apply a splice. Just snapshot the already-correct array to trigger
    // signal reactivity, then sync the new order to the backend.
    const reordered = [...this.items()];
    this.items.set(reordered);
    const orderedIds = reordered.map((i) => i.id!);
    this.collectionsApi.reorderItems(this.collectionId(), orderedIds)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.loadRunningOrder(),
        error: () => {
          this.loadItems();
          this.messageService.add({
            severity: 'error',
            summary: this.t.t('collections.items.messages.reorderFailed'),
          });
        },
      });
  }

  protected toggleMyPartsOnly(): void {
    this.myPartsOnly.update((v) => !v);
    this.currentPage = 0;
    this.loadItems();
  }

  protected loadItems(): void {
    this.loading.set(true);
    this.loadRunningOrder();
    this.collectionsApi
      .listItems(this.collectionId(), { page: this.currentPage, size: this.rows }, this.myPartsOnly())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.items.set(res.data ?? []);
          this.totalRecords.set(res.totalCount ?? 0);
          this.loading.set(false);
        },
        error: () => {
          this.loading.set(false);
        },
      });
  }
}
