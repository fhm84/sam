import { Component, DestroyRef, ElementRef, inject, Input, OnChanges, OnInit, signal, ViewChild, ChangeDetectionStrategy } from '@angular/core';
import { PAGE_SIZE_LIMIT } from '../../shared/constants';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { FormControl, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { Subject, debounceTime } from 'rxjs';
import { TableLazyLoadEvent, TableModule, TableRowReorderEvent } from '@openng/optimus-ui/table';
import { Dialog } from '@openng/optimus-ui/dialog';
import { ConfirmDialog } from '@openng/optimus-ui/confirmdialog';
import { ConfirmationService, MenuItem, MessageService } from '@openng/optimus-ui/api';
import { Button } from '@openng/optimus-ui/button';
import { InputText } from '@openng/optimus-ui/inputtext';
import { Textarea } from '@openng/optimus-ui/textarea';
import { IconField } from '@openng/optimus-ui/iconfield';
import { InputIcon } from '@openng/optimus-ui/inputicon';
import { FloatLabel } from '@openng/optimus-ui/floatlabel';
import { Tooltip } from '@openng/optimus-ui/tooltip';
import { Checkbox } from '@openng/optimus-ui/checkbox';
import { Tag } from '@openng/optimus-ui/tag';
import { MyAccessService } from '../../core/auth/my-access.service';
import { partLabel } from '../../shared/utils/format.utils';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { TranslationService } from '../../core/translation.service';
import { CollectionsApiService, DocumentsApiService, SheetsApiService } from '../../core/api';
import { saveDownload } from '../../shared/utils/download.utils';
import {
  CollectionItem,
  CollectionItemType,
  SheetMusic,
  SheetMusicSearchResult,
  SuggestedSetlistItem,
} from '../../model/datamodels';
import { DIFFICULTY_LEVELS } from '../../shared/constants';
import { RowActions } from '../../shared/components/row-actions/row-actions';
import { Overflows } from '../../shared/directives/overflows';
import { AuthService } from '../../core/auth/auth.service';

@Component({
  selector: 'app-collection-sheets',
  imports: [
    RouterLink,
    FormsModule,
    ReactiveFormsModule,
    TableModule,
    Dialog,
    ConfirmDialog,
    RowActions,
    Overflows,
    Button,
    InputText,
    Textarea,
    IconField,
    InputIcon,
    FloatLabel,
    Tooltip,
    Checkbox,
    Tag,
    TranslatePipe,
  ],
  providers: [ConfirmationService],
  templateUrl: './collection-sheets.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './collection-sheets.scss',
})
export class CollectionSheets implements OnInit, OnChanges {
  protected readonly t = inject(TranslationService);
  protected readonly auth = inject(AuthService);
  private readonly collectionsApi = inject(CollectionsApiService);
  private readonly sheetsApi = inject(SheetsApiService);
  private readonly documentsApi = inject(DocumentsApiService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly myAccess = inject(MyAccessService);
  /** The "my parts" column and filter only for users who play an instrument somewhere. */
  protected readonly hasOwnParts = this.myAccess.hasOwnParts;
  protected readonly partLabel = partLabel;

  @Input({ required: true }) collectionId!: string;
  @Input() ensembleId?: string;
  /** Whether the user may change this collection's items (the detail page decides, ADR-0021). */
  @Input() editable = false;

  /** Pieces added within the last 14 days are new to the members (ADR-0021). */
  protected isNew(item: CollectionItem): boolean {
    if (!item.addedAt) return false;
    // The server's LocalDateTime is UTC, sent without an offset: read it as UTC, not local time
    const raw = item.addedAt as unknown as string;
    const added = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(raw) ? raw : raw + 'Z').getTime();
    return Date.now() - added < 14 * 24 * 60 * 60 * 1000;
  }

  // ── Items table ────────────────────────────────────────
  protected readonly items = signal<CollectionItem[]>([]);
  protected readonly totalRecords = signal(0);
  protected readonly loading = signal(false);
  protected readonly myPartsOnly = signal(false);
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
  protected rows = PAGE_SIZE_LIMIT;
  protected currentPage = 0;

  // ── Add sheet dialog ───────────────────────────────────
  protected addSheetDialogVisible = false;
  protected selectedSheet: SheetMusicSearchResult | null = null;
  protected saving = false;
  protected createAnother = false;

  protected readonly searchResults = signal<SheetMusicSearchResult[]>([]);
  protected readonly searchTotal = signal(0);
  protected readonly searchLoading = signal(false);
  protected searchRows = 10;
  protected searchPage = 0;
  private currentQuery = '';
  private readonly searchSubject = new Subject<string>();

  // ── Add text block dialog ──────────────────────────────
  protected addTextDialogVisible = false;

  // ── Edit dialog ────────────────────────────────────────
  protected editDialogVisible = false;
  protected editingItem: CollectionItem | null = null;

  // ── Preview dialog ─────────────────────────────────────
  protected previewDialogVisible = false;
  protected readonly previewSheet = signal<SheetMusic | null>(null);
  protected readonly previewLoading = signal(false);

  // ── Attachment upload ──────────────────────────────────
  @ViewChild('fileInput') private fileInputRef!: ElementRef<HTMLInputElement>;
  protected uploadingItem: CollectionItem | null = null;
  protected uploadingAttachment = false;

  // ── AI setlist assistant ────────────────────────────────
  protected assistantDialogVisible = false;
  protected readonly assistantGoal = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required],
  });
  protected readonly assistantSuggestions = signal<SuggestedSetlistItem[]>([]);
  protected readonly assistantLoading = signal(false);
  protected readonly assistantRequested = signal(false);
  protected addingSuggestionSheetId: string | null = null;

  // ── AI text drafting ────────────────────────────────────
  protected readonly draftingItemId = signal<string | null>(null);

  // ── Shared identifier form ─────────────────────────────
  protected readonly identifierForm = new FormGroup({
    identifier: new FormControl('', { nonNullable: true }),
  });

  // ── Text block form ────────────────────────────────────
  protected readonly textForm = new FormGroup({
    identifier: new FormControl('', { nonNullable: true }),
    textContent: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
  });

  ngOnInit(): void {
    this.searchSubject
      .pipe(debounceTime(300), takeUntilDestroyed(this.destroyRef))
      .subscribe((query) => {
        this.currentQuery = query;
        this.selectedSheet = null;
        this.searchPage = 0;
        this.doSearch();
      });
  }

  ngOnChanges(): void {
    if (this.collectionId) {
      this.loadItems();
    }
  }

  protected isSheet(item: CollectionItem): boolean {
    return item.type === 'SHEET';
  }

  // ── Add sheet ──────────────────────────────────────────
  protected openAddSheet(): void {
    this.selectedSheet = null;
    this.currentQuery = '';
    this.searchPage = 0;
    this.createAnother = false;
    this.identifierForm.reset();
    this.searchResults.set([]);
    this.addSheetDialogVisible = true;
    this.doSearch();
  }

  protected onSearchInput(event: Event): void {
    this.searchSubject.next((event.target as HTMLInputElement).value);
  }

  protected onSearchLazyLoad(event: TableLazyLoadEvent): void {
    this.searchPage = Math.floor((event.first ?? 0) / (event.rows ?? this.searchRows));
    this.searchRows = event.rows ?? this.searchRows;
    this.doSearch();
  }

  protected selectSheet(sheet: SheetMusicSearchResult): void {
    this.selectedSheet = sheet;
  }

  protected isSelected(sheet: SheetMusicSearchResult): boolean {
    return this.selectedSheet?.id === sheet.id;
  }

  protected difficultyLevelKey(grade: number): string {
    return DIFFICULTY_LEVELS[grade - 1] ?? '';
  }

  protected get canAddSheet(): boolean {
    return !!this.selectedSheet;
  }

  protected onAddSheet(): void {
    if (!this.canAddSheet) return;
    const payload = {
      type: 'SHEET' as CollectionItemType,
      identifier: this.identifierForm.controls.identifier.value,
      sheetId: this.selectedSheet!.id!,
    };
    this.saving = true;
    this.collectionsApi.addItem(this.collectionId, payload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.saving = false;
          this.messageService.add({
            severity: 'success',
            summary: this.t.t('collections.items.messages.sheetAdded'),
          });
          this.loadItems();
          if (this.createAnother) {
            this.selectedSheet = null;
            this.identifierForm.reset();
          } else {
            this.addSheetDialogVisible = false;
          }
        },
        error: () => {
          this.saving = false;
        },
      });
  }

  private doSearch(): void {
    this.searchLoading.set(true);
    this.sheetsApi
      .find({ query: this.currentQuery || undefined, page: this.searchPage, size: this.searchRows })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.searchResults.set(res.data ?? []);
          this.searchTotal.set(res.totalCount ?? 0);
          this.searchLoading.set(false);
        },
        error: () => {
          this.searchLoading.set(false);
        },
      });
  }

  // ── Add text block ─────────────────────────────────────
  protected openAddTextBlock(): void {
    this.textForm.reset();
    this.addTextDialogVisible = true;
  }

  protected onAddTextBlock(): void {
    if (this.textForm.invalid) return;
    const payload = {
      type: 'TEXT' as CollectionItemType,
      identifier: this.textForm.controls.identifier.value,
      textContent: this.textForm.controls.textContent.value,
    };
    this.saving = true;
    this.collectionsApi.addItem(this.collectionId, payload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.saving = false;
          this.addTextDialogVisible = false;
          this.messageService.add({
            severity: 'success',
            summary: this.t.t('collections.items.messages.textBlockAdded'),
          });
          this.loadItems();
        },
        error: () => {
          this.saving = false;
        },
      });
  }

  // ── Preview ───────────────────────────────────────────
  protected openPreview(sheet: SheetMusicSearchResult, event: MouseEvent): void {
    event.stopPropagation();
    this.previewSheet.set(null);
    this.previewLoading.set(true);
    this.previewDialogVisible = true;
    this.sheetsApi.load(sheet.id!).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (s) => {
        this.previewSheet.set(s);
        this.previewLoading.set(false);
      },
      error: () => {
        this.previewLoading.set(false);
      },
    });
  }

  // ── Edit ──────────────────────────────────────────────
  protected openEdit(item: CollectionItem): void {
    this.editingItem = item;
    if (item.type === 'SHEET') {
      this.identifierForm.reset({ identifier: item.identifier });
    } else {
      this.textForm.reset({ identifier: item.identifier, textContent: item.textContent ?? '' });
    }
    this.editDialogVisible = true;
  }

  protected onUpdate(): void {
    if (!this.editingItem) return;
    const isSheet = this.editingItem.type === 'SHEET';
    if (!isSheet && this.textForm.invalid) return;

    const payload: CollectionItem = isSheet
      ? { ...this.editingItem, identifier: this.identifierForm.controls.identifier.value }
      : {
          ...this.editingItem,
          identifier: this.textForm.controls.identifier.value,
          textContent: this.textForm.controls.textContent.value,
        };

    this.saving = true;
    this.collectionsApi.updateItem(this.collectionId, this.editingItem.id!, payload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.saving = false;
          this.editDialogVisible = false;
          this.messageService.add({
            severity: 'success',
            summary: this.t.t('collections.items.messages.updated'),
          });
          this.loadItems();
        },
        error: () => {
          this.saving = false;
        },
      });
  }

  // ── Remove ────────────────────────────────────────────
  protected confirmRemove(item: CollectionItem): void {
    const label = item.type === 'SHEET' ? (item.title ?? '') : (item.textContent?.substring(0, 40) ?? '');
    this.confirmationService.confirm({
      message: this.t
        .t('collections.items.delete.confirm')
        .replace('{title}', label),
      header: this.t.t('collections.items.delete.header'),
      icon: 'pi pi-exclamation-triangle',
      acceptButtonStyleClass: 'p-button-danger',
      accept: () => {
        this.collectionsApi.removeItem(this.collectionId, item.id!)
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
        command: () => this.openEdit(item),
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
    this.uploadingAttachment = true;
    this.collectionsApi.uploadAttachment(this.collectionId, item.id!, file)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (attachment) => {
          this.uploadingAttachment = false;
          this.items.update((list) =>
            list.map((i) => (i.id === item.id ? { ...i, attachment } : i)),
          );
          this.messageService.add({
            severity: 'success',
            summary: this.t.t('collections.items.messages.attachmentUploaded'),
          });
        },
        error: () => {
          this.uploadingAttachment = false;
        },
      });
  }

  protected confirmRemoveAttachment(item: CollectionItem): void {
    this.confirmationService.confirm({
      message: this.t.t('collections.items.attachment.removeConfirm'),
      header: this.t.t('collections.items.attachment.removeHeader'),
      icon: 'pi pi-exclamation-triangle',
      acceptButtonStyleClass: 'p-button-danger',
      accept: () => {
        this.collectionsApi.removeAttachment(this.collectionId, item.id!)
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

  // ── AI setlist assistant ────────────────────────────────
  protected openAssistant(): void {
    this.assistantGoal.reset('');
    this.assistantSuggestions.set([]);
    this.assistantRequested.set(false);
    this.assistantDialogVisible = true;
  }

  protected requestSuggestions(): void {
    if (this.assistantGoal.invalid) return;
    this.assistantLoading.set(true);
    this.assistantRequested.set(true);
    this.collectionsApi.suggestItems(this.collectionId, { goal: this.assistantGoal.value })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.assistantSuggestions.set(result.items ?? []);
          this.assistantLoading.set(false);
        },
        error: () => {
          this.assistantLoading.set(false);
          this.messageService.add({
            severity: 'error',
            summary: this.t.t('collections.items.assistant.suggestError'),
          });
        },
      });
  }

  protected addSuggestion(suggestion: SuggestedSetlistItem): void {
    if (!suggestion.sheetId) return;
    this.addingSuggestionSheetId = suggestion.sheetId;
    this.collectionsApi
      .addItem(this.collectionId, { type: 'SHEET' as CollectionItemType, sheetId: suggestion.sheetId })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.addingSuggestionSheetId = null;
          this.assistantSuggestions.update((list) =>
            list.filter((s) => s.sheetId !== suggestion.sheetId),
          );
          this.messageService.add({
            severity: 'success',
            summary: this.t.t('collections.items.messages.sheetAdded'),
          });
          this.loadItems();
        },
        error: () => {
          this.addingSuggestionSheetId = null;
          this.messageService.add({
            severity: 'error',
            summary: this.t.t('collections.items.messages.error'),
          });
        },
      });
  }

  // ── AI text drafting ────────────────────────────────────
  protected onDraftText(item: CollectionItem): void {
    this.draftingItemId.set(item.id!);
    this.collectionsApi.draftText(this.collectionId, item.id!, this.t.locale())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.draftingItemId.set(null);
          this.editingItem = item;
          this.textForm.reset({ identifier: item.identifier, textContent: result.draftText ?? '' });
          this.editDialogVisible = true;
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
    this.collectionsApi.reorderItems(this.collectionId, orderedIds)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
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

  private loadItems(): void {
    this.loading.set(true);
    this.collectionsApi
      .listItems(this.collectionId, { page: this.currentPage, size: this.rows }, this.myPartsOnly())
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
