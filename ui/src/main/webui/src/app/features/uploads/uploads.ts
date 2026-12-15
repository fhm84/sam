import { saveDownload } from '../../shared/utils/download.utils';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  OnDestroy,
  OnInit,
  signal,
} from '@angular/core';
import { SafeResourceUrl } from '@angular/platform-browser';
import { FormsModule } from '@angular/forms';
import { NgTemplateOutlet } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { Observable, Subject, debounceTime, forkJoin, of, switchMap, tap } from 'rxjs';
import { TableLazyLoadEvent, TableModule } from '@openng/optimus-ui/table';
import { ConfirmDialog } from '@openng/optimus-ui/confirmdialog';
import { Dialog } from '@openng/optimus-ui/dialog';
import { ConfirmationService, MenuItem, MessageService } from '@openng/optimus-ui/api';
import { Button } from '@openng/optimus-ui/button';
import { ProgressBar } from '@openng/optimus-ui/progressbar';
import { FileUpload, FileSelectEvent } from '@openng/optimus-ui/fileupload';
import { Toolbar } from '@openng/optimus-ui/toolbar';
import { Select } from '@openng/optimus-ui/select';
import { FloatLabel } from '@openng/optimus-ui/floatlabel';
import { IconField } from '@openng/optimus-ui/iconfield';
import { InputIcon } from '@openng/optimus-ui/inputicon';
import { InputText } from '@openng/optimus-ui/inputtext';
import { Tag } from '@openng/optimus-ui/tag';
import { Tooltip } from '@openng/optimus-ui/tooltip';
import { Checkbox } from '@openng/optimus-ui/checkbox';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { TranslationService } from '../../core/translation.service';
import { DocumentsApiService, UploadProgress } from '../../core/api/documents-api.service';
import { SheetsApiService } from '../../core/api/sheets-api.service';
import { InstrumentationsApiService } from '../../core/api/instrumentations-api.service';
import { InstrumentsApiService } from '../../core/api/instruments-api.service';
import {
  AttachmentType,
  CreateInstrumentation,
  DocumentDownload,
  Instrument,
  Instrumentation,
  SheetMusicSearchResult,
} from '../../model/datamodels';
import { ClassificationAppliedEvent, ClassificationDialog } from './classification-dialog/classification-dialog';
import { DocumentPreviewService } from '../../core/document-preview.service';
import { formatSize, instrumentLabel } from '../../shared/utils/format.utils';
import { ATTACHMENT_TYPES, CLEFS, FETCH_ALL_SIZE, NOTATION_TYPES } from '../../shared/constants';
import { RowActions } from '../../shared/components/row-actions/row-actions';

interface ActiveUpload {
  filename: string;
  progress: number;
}

/** Single picker dialog serves both "set upload target" and "assign existing doc" */
type PickerContext = 'upload' | 'assign';

@Component({
  selector: 'app-uploads',
  imports: [
    FormsModule,
    NgTemplateOutlet,
    TableModule,
    ConfirmDialog,
    Dialog,
    Button,
    ProgressBar,
    FileUpload,
    Toolbar,
    Select,
    FloatLabel,
    IconField,
    InputIcon,
    InputText,
    Tag,
    Tooltip,
    Checkbox,
    RowActions,
    TranslatePipe,
    ClassificationDialog,
  ],
  providers: [ConfirmationService],
  templateUrl: './uploads.html',
  styleUrl: './uploads.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Uploads implements OnInit, OnDestroy {
  protected readonly t = inject(TranslationService);
  private readonly documentsApi = inject(DocumentsApiService);
  private readonly sheetsApi = inject(SheetsApiService);
  private readonly instrumentationsApi = inject(InstrumentationsApiService);
  private readonly instrumentsApi = inject(InstrumentsApiService);
  private readonly previewService = inject(DocumentPreviewService);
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
  protected docsRows = 20;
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

  // ── Shared picker dialog ──────────────────────────────────────────
  protected readonly pickerVisible = signal(false);
  protected pickerContext: PickerContext = 'upload';
  protected readonly pickerDoc = signal<DocumentDownload | null>(null);

  // Picker search
  protected pickerQuery = '';
  protected pickerPage = 0;
  protected pickerRows = 10;
  private readonly pickerSearch$ = new Subject<string>();
  protected readonly pickerResults = signal<SheetMusicSearchResult[]>([]);
  protected readonly pickerTotal = signal(0);
  protected readonly pickerLoading = signal(false);

  // Picker selection
  protected readonly pickerSelectedSheet = signal<SheetMusicSearchResult | null>(null);
  protected readonly pickerInstrs = signal<Instrumentation[]>([]);
  protected readonly pickerInstrsLoading = signal(false);
  // upload context: single dropdown
  protected pickerInstrModel: Instrumentation | null = null;
  protected readonly pickerSelectedInstr = signal<Instrumentation | null>(null);
  protected readonly pickerInstrOptions = computed(() =>
    this.pickerInstrs().map((i) => ({
      label: this.instrLabel(i),
      value: i,
    })),
  );
  // assign context: multi-checkbox (id = instrumentation UUID or 'sheet' for sheet-level)
  protected readonly pickerSelectedInstrIds = signal<Set<string>>(new Set());
  protected readonly pickerAllSelected = computed(() => {
    const ids = this.pickerSelectedInstrIds();
    if (!ids.has('sheet')) return false;
    return this.pickerInstrs().every((i) => ids.has(i.id!));
  });

  // a part the sheet doesn't have yet, created on confirm (null = form closed)
  protected readonly newPart = signal<CreateInstrumentation | null>(null);
  private readonly instruments = signal<Instrument[]>([]);
  protected readonly instrumentsLoading = signal(false);
  protected readonly instrumentOptions = computed(() =>
    this.instruments().map((i) => ({ label: instrumentLabel(i), value: i.id! })),
  );
  protected readonly clefOptions = computed(() =>
    CLEFS.map((c) => ({ label: this.t.t(`instruments.clef.${c}`), value: c })),
  );
  protected readonly notationOptions = computed(() =>
    NOTATION_TYPES.map((n) => ({ label: this.t.t(`instruments.notationType.${n}`), value: n })),
  );

  protected pickerTypeModel: AttachmentType | null = null;
  protected readonly pickerTypeOptions = computed(() =>
    ATTACHMENT_TYPES.map((t) => ({
      label: this.t.t(`uploads.attachmentTypes.${t}`),
      value: t,
    })),
  );

  protected readonly assigning = signal(false);

  // ── Assign dialog preview ─────────────────────────────────────────
  protected readonly pickerPreviewUrl = signal<SafeResourceUrl | null>(null);
  protected readonly pickerPreviewLoading = signal(false);
  protected readonly pickerPreviewIsPdf = signal(false);
  private pickerBlobUrl: string | null = null;

  // ── Classification dialog ─────────────────────────────────────────
  protected readonly classifyDoc = signal<DocumentDownload | null>(null);
  protected readonly classifyVisible = signal(false);

  private readonly topLevelPath = this.documentsApi.forTopLevel();

  ngOnDestroy(): void {
    this.revokePickerPreview();
  }

  ngOnInit(): void {
    this.pickerSearch$
      .pipe(debounceTime(300), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.doPickerSearch());
  }

  // ── Upload target ─────────────────────────────────────────────────

  protected openUploadPicker(): void {
    this.openPicker('upload', null);
  }

  protected clearUploadTarget(): void {
    this.uploadTargetSheet.set(null);
    this.uploadTargetInstr.set(null);
    this.uploadTargetType.set(null);
  }

  // ── Assign existing doc ───────────────────────────────────────────

  protected openAssignPicker(doc: DocumentDownload): void {
    this.openPicker('assign', doc);
  }

  // ── Picker dialog ─────────────────────────────────────────────────

  private openPicker(context: PickerContext, doc: DocumentDownload | null): void {
    this.pickerContext = context;
    this.pickerDoc.set(doc);
    this.pickerQuery = '';
    this.pickerPage = 0;
    this.pickerSelectedSheet.set(null);
    this.pickerInstrs.set([]);
    this.pickerInstrModel = null;
    this.pickerSelectedInstr.set(null);
    this.pickerSelectedInstrIds.set(new Set());
    this.newPart.set(null);
    this.pickerTypeModel = null;
    this.revokePickerPreview();
    if (context === 'assign' && doc) {
      this.pickerPreviewLoading.set(true);
      this.pickerPreviewIsPdf.set(doc.mimeType === 'application/pdf');
      this.previewService.load(doc.id!).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: ({ safeUrl, rawUrl }) => {
          this.pickerBlobUrl = rawUrl;
          this.pickerPreviewUrl.set(safeUrl);
          this.pickerPreviewLoading.set(false);
        },
        error: () => this.pickerPreviewLoading.set(false),
      });
    }
    this.pickerVisible.set(true);
    this.doPickerSearch();
  }

  protected onPickerVisibleChange(visible: boolean): void {
    if (!visible) this.revokePickerPreview();
    this.pickerVisible.set(visible);
  }

  private revokePickerPreview(): void {
    if (this.pickerBlobUrl) {
      URL.revokeObjectURL(this.pickerBlobUrl);
      this.pickerBlobUrl = null;
      this.pickerPreviewUrl.set(null);
    }
  }

  protected onPickerSearchInput(event: Event): void {
    this.pickerPage = 0;
    this.pickerQuery = (event.target as HTMLInputElement).value;
    this.pickerSearch$.next(this.pickerQuery);
  }

  protected onDocumentsLazyLoad(event: TableLazyLoadEvent): void {
    this.docsPage = Math.floor((event.first ?? 0) / (event.rows ?? this.docsRows));
    this.docsRows = event.rows ?? this.docsRows;
    this.loadDocuments();
  }

  protected onPickerLazyLoad(event: TableLazyLoadEvent): void {
    this.pickerPage = Math.floor((event.first ?? 0) / (event.rows ?? this.pickerRows));
    this.pickerRows = event.rows ?? this.pickerRows;
    this.doPickerSearch();
  }

  protected selectPickerSheet(sheet: SheetMusicSearchResult): void {
    this.pickerSelectedSheet.set(sheet);
    this.pickerInstrModel = null;
    this.pickerSelectedInstr.set(null);
    this.pickerSelectedInstrIds.set(new Set());
    this.newPart.set(null);
    this.pickerInstrs.set([]);
    this.pickerInstrsLoading.set(true);
    this.instrumentationsApi.list(sheet.id!).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (list) => {
        this.pickerInstrs.set(list);
        this.pickerInstrsLoading.set(false);
      },
      error: () => this.pickerInstrsLoading.set(false),
    });
  }

  protected pickerInstrIsSelected(id: string): boolean {
    return this.pickerSelectedInstrIds().has(id);
  }

  protected togglePickerInstr(id: string): void {
    this.pickerSelectedInstrIds.update((set) => {
      const next = new Set(set);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  protected toggleSelectAllInstrs(): void {
    if (this.pickerAllSelected()) {
      this.pickerSelectedInstrIds.set(new Set());
    } else {
      this.pickerSelectedInstrIds.set(new Set(['sheet', ...this.pickerInstrs().map((i) => i.id!)]));
    }
  }

  protected openNewPart(): void {
    // An upload goes to one part only: the new one takes the place of the selected one
    this.onPickerInstrClear();
    this.newPart.set({ instrumentId: '' });
    this.instrumentsLoading.set(true);
    this.instrumentsApi.find({ size: FETCH_ALL_SIZE }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (res) => {
        this.instruments.set(res.data ?? []);
        this.instrumentsLoading.set(false);
      },
      error: () => this.instrumentsLoading.set(false),
    });
  }

  protected updateNewPart(changes: Partial<CreateInstrumentation>): void {
    this.newPart.update((part) => part && { ...part, ...changes });
  }

  protected canConfirmPicker(): boolean {
    if (!this.pickerSelectedSheet()) return false;
    // An open form without an instrument must not be skipped silently
    const part = this.newPart();
    if (part) return !!part.instrumentId;
    return this.pickerContext === 'upload' || this.pickerSelectedInstrIds().size > 0;
  }

  protected isPickerSheetSelected(sheet: SheetMusicSearchResult): boolean {
    return this.pickerSelectedSheet()?.id === sheet.id;
  }

  protected onPickerInstrChange(event: { value: Instrumentation | null }): void {
    this.pickerSelectedInstr.set(event.value);
  }

  protected onPickerInstrClear(): void {
    this.pickerInstrModel = null;
    this.pickerSelectedInstr.set(null);
  }

  protected confirmPicker(): void {
    const sheet = this.pickerSelectedSheet();
    if (!sheet || !this.canConfirmPicker()) return;
    const type = this.pickerTypeModel ?? undefined;

    if (this.pickerContext === 'upload') {
      this.assigning.set(true);
      this.createNewPart(sheet.id!).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (created) => {
          this.assigning.set(false);
          this.uploadTargetSheet.set(sheet);
          this.uploadTargetInstr.set(created ?? this.pickerSelectedInstr());
          this.uploadTargetType.set(type ?? null);
          this.pickerVisible.set(false);
          if (created) {
            this.messageService.add({
              severity: 'success',
              summary: this.t.t('sheets.instrumentations.messages.created'),
              detail: this.assignDetail(sheet, created),
              life: 6000,
            });
          }
        },
        // The error interceptor shows the toast
        error: () => this.assigning.set(false),
      });
      return;
    }

    // assign context — link to every selected target (sheet-level and/or instrumentations)
    const doc = this.pickerDoc();
    if (!doc) return;

    this.assigning.set(true);
    this.createNewPart(sheet.id!).pipe(
      switchMap(() =>
        forkJoin(
          [...this.pickerSelectedInstrIds()].map((id) =>
            this.documentsApi.linkToSheet(doc.id!, sheet.id!, id === 'sheet' ? undefined : id, type),
          ),
        ),
      ),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: () => {
        const selectedIds = [...this.pickerSelectedInstrIds()];
        this.assigning.set(false);
        this.pickerVisible.set(false);
        const detail =
          selectedIds.length === 1
            ? this.assignDetail(sheet, this.resolveInstr(selectedIds[0]))
            : `${sheet.title} · ${selectedIds.length} ${this.t.t('uploads.picker.targets')}`;
        this.messageService.add({
          severity: 'success',
          summary: this.t.t('uploads.messages.assigned'),
          detail,
          life: 6000,
        });
        this.loadDocuments();
      },
      error: () => {
        this.assigning.set(false);
        this.messageService.add({ severity: 'error', summary: this.t.t('uploads.messages.error') });
      },
    });
  }

  /**
   * Creates the part entered in the form, if any, and selects it like an existing one. The form
   * closes with it, so a retry after a failed link doesn't create the part again.
   */
  private createNewPart(sheetId: string): Observable<Instrumentation | null> {
    const part = this.newPart();
    if (!part) return of(null);
    return this.instrumentationsApi
      .create(sheetId, { ...part, partLabel: part.partLabel?.trim() || undefined })
      .pipe(
        tap((created) => {
          this.pickerInstrs.update((list) => [...list, created]);
          this.pickerSelectedInstrIds.update((ids) => new Set(ids).add(created.id!));
          this.newPart.set(null);
        }),
      );
  }

  private resolveInstr(id: string): Instrumentation | null {
    if (id === 'sheet') return null;
    return this.pickerInstrs().find((i) => i.id === id) ?? null;
  }

  private doPickerSearch(): void {
    this.pickerLoading.set(true);
    this.sheetsApi
      .find({ query: this.pickerQuery || undefined, page: this.pickerPage, size: this.pickerRows })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.pickerResults.set(res.data ?? []);
          this.pickerTotal.set(res.totalCount ?? 0);
          this.pickerLoading.set(false);
        },
        error: () => this.pickerLoading.set(false),
      });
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

  private assignDetail(sheet: SheetMusicSearchResult, instr: Instrumentation | null): string {
    const parts: string[] = [sheet.title];
    if (sheet.composer?.name) parts.push(`— ${sheet.composer.name}`);
    if (instr) parts.push(`· ${this.instrLabel(instr)}`);
    return parts.join(' ');
  }

  protected instrLabel(i: Instrumentation): string {
    const name = i.instrument.displayName || i.instrument.name;
    const part = i.partLabel ? `${i.partLabel} ` : '';
    const transposition = i.instrument.transposition ? ` · ${i.instrument.transposition}` : '';
    return `${part}${name}${transposition}`;
  }

  private loadDocuments(): void {
    this.loading.set(true);
    this.documentsApi.listUnlinked({ page: this.docsPage, size: this.docsRows })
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
