import { NgTemplateOutlet } from '@angular/common';
import { saveDownload } from '../../shared/utils/download.utils';
import { Ensemble } from '../../model/datamodels';
import { MyAccessService } from '../../core/auth/my-access.service';
import { EnsemblesApiService, CollectionsApiService } from '../../core/api';
import { Component, computed, EventEmitter, HostBinding, inject, Input, OnChanges, Output, signal, ChangeDetectionStrategy } from '@angular/core';
import { TableModule } from '@openng/optimus-ui/table';
import { PrimeTemplate } from '@openng/optimus-ui/api';
import { Dialog } from '@openng/optimus-ui/dialog';
import { ConfirmDialog } from '@openng/optimus-ui/confirmdialog';
import { ConfirmationService, MenuItem } from '@openng/optimus-ui/api';
import { Button } from '@openng/optimus-ui/button';
import { Panel } from '@openng/optimus-ui/panel';
import { Select } from '@openng/optimus-ui/select';
import { Checkbox } from '@openng/optimus-ui/checkbox';
import { Divider } from '@openng/optimus-ui/divider';
import { Tabs, TabList, Tab, TabPanels, TabPanel } from '@openng/optimus-ui/tabs';
import { Tooltip } from '@openng/optimus-ui/tooltip';
import { Tag } from '@openng/optimus-ui/tag';
import { Skeleton } from '@openng/optimus-ui/skeleton';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { SheetsApiService, InstrumentationsApiService } from '../../core/api';
import { Attachment, AttachmentType, CoverageSnapshotSummary, DownloadFormat, Instrumentation, RightsStatus, SheetMusic } from '../../model/datamodels';
import { ATTACHMENT_TYPES, DIFFICULTY_LEVELS } from '../../shared/constants';
import { DocumentHandler } from '../../shared/base/document-handler';
import { InstrumentationForm } from './instrumentation-form';
import { InstrumentationDocuments, DocToggleEvent, DocsLoadedEvent } from './instrumentation-documents';
import { EnrichmentDialog } from './enrichment-dialog/enrichment-dialog';
import { SheetCollections } from './sheet-collections';
import { ShareDialogComponent } from '../../shared/share-dialog/share-dialog';
import { formatDuration, instrumentLabel } from '../../shared/utils/format.utils';
import { RowActions } from '../../shared/components/row-actions/row-actions';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

@Component({
  selector: 'app-sheet-detail',
  imports: [
    NgTemplateOutlet,
    TableModule,
    PrimeTemplate,
    Dialog,
    ConfirmDialog,
    RowActions,
    Button,
    Panel,
    Select,
    Checkbox,
    Divider,
    Tabs,
    TabList,
    Tab,
    TabPanels,
    TabPanel,
    Tooltip,
    TranslatePipe,
    FormsModule,
    InstrumentationForm,
    Tag,
    Skeleton,
    InstrumentationDocuments,
    EnrichmentDialog,
    SheetCollections,
    ShareDialogComponent,
  ],
  providers: [ConfirmationService],
  templateUrl: './sheet-detail.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './sheet-detail.scss',
})
export class SheetDetail extends DocumentHandler implements OnChanges {
  @Input() mode: 'compact' | 'full' = 'compact';

  @HostBinding('class.mode-full')
  get isFullMode() {
    return this.mode === 'full';
  }
  private readonly sheetsApi = inject(SheetsApiService);
  private readonly instrumentationsApi = inject(InstrumentationsApiService);
  private readonly ensemblesApi = inject(EnsemblesApiService);
  private readonly collectionsApi = inject(CollectionsApiService);
  private readonly myAccess = inject(MyAccessService);
  private readonly ensembles = signal<Ensemble[]>([]);

  /**
   * The ensembles whose collection for trying out pieces ("Zum Anspielen") the user may add to:
   * every one for the librarian and the admin, the ensembles they conduct for a conductor.
   */
  protected readonly trialTargets = computed(() =>
    this.ensembles().filter(
      (e) =>
        !!e.trialCollectionId
        && (this.auth.canWrite() || this.myAccess.conductorOf().has(e.id!)),
    ),
  );

  /** Whether a part is for the user's own instrument, one that can stand in for it, or neither. */
  protected partKind(instr: Instrumentation): 'own' | 'standIn' | null {
    return this.myAccess.partKind(instr.instrument?.id);
  }

  @Input({ required: true }) sheetId!: string;
  @Input() autoEnrich = false;
  @Input() coverage: CoverageSnapshotSummary | null = null;
  @Input() ensembleName?: string;
  @Output() edit = new EventEmitter<SheetMusic>();
  @Output() deleted = new EventEmitter<void>();
  /** The caller starred or un-starred the sheet (after the server accepted it). */
  @Output() favoriteChange = new EventEmitter<{ id: string; favorite: boolean }>();

  protected readonly sheet = signal<SheetMusic | null>(null);
  protected readonly instrumentations = signal<Instrumentation[]>([]);
  /** Highlight own parts and offer "only mine" only to users who play an instrument somewhere. */
  protected readonly hasOwnParts = this.myAccess.hasOwnParts;
  /**
   * "Only my parts": own and stand-in parts only. On from the start for musicians, who come for
   * their part (on a phone the full list is long); the librarian and the admin start with all.
   */
  protected readonly onlyMine = signal(!this.auth.canWrite());
  protected readonly shownInstrumentations = computed(() =>
    this.onlyMine() && this.hasOwnParts()
      ? this.instrumentations().filter((i) => this.partKind(i) !== null)
      : this.instrumentations(),
  );
  protected readonly loading = signal(true);
  protected readonly instrumentationsLoading = signal(true);

  protected instrumentationDialogVisible = false;
  protected editingInstrumentation: Instrumentation | null = null;

  // Enrichment dialog state
  protected enrichDialogVisible = false;
  protected readonly showEnrichPrompt = signal(false);

  // Relink dialog state
  protected relinkDialogVisible = false;
  protected relinkingDoc: Attachment | null = null;
  protected relinkTargetType: 'sheet' | 'instrumentation' = 'sheet';
  protected relinkInstrumentationId: string | null = null;
  protected relinkAttachmentType: AttachmentType | null = null;

  // Share dialog state (per-instrumentation)
  protected shareDialogVisible = false;
  protected sharingInstrumentation: Instrumentation | null = null;

  // Share sheet dialog state (entire sheet)
  protected shareSheetDialogVisible = false;

  // Also-link dialog state
  protected alsoLinkDialogVisible = false;
  protected alsoLinkDoc: Attachment | null = null;
  protected alsoLinkSourceInstrId: string | null = null;
  protected alsoLinkSelectedIds = new Set<string>();
  protected alsoLinkApplying = false;

  protected readonly attachmentTypeOptions = computed(() =>
    ATTACHMENT_TYPES.map((v) => ({ label: this.t.t(`uploads.attachmentTypes.${v}`), value: v }))
  );

  protected readonly instrumentationOptions = computed(() =>
    this.instrumentations().map((i) => ({
      label: instrumentLabel(i.instrument!) + (i.partLabel ? ` (${i.partLabel})` : ''),
      value: i.id!,
    }))
  );

  // Row expansion state for the instrumentations table
  protected expandedRows: Record<string, boolean> = {};

  // Cache of loaded docs per instrumentation (instrId → Attachment[])
  protected readonly instrDocsCache = signal<Map<string, Attachment[]>>(new Map());

  // The loaded docs of the parts the table shows ("only my parts" hides the others)
  private readonly shownDocsCache = computed(() => {
    const shown = new Set(this.shownInstrumentations().map((i) => i.id!));
    return new Map([...this.instrDocsCache()].filter(([instrId]) => shown.has(instrId)));
  });

  // Selection state (instrId → Set of selected doc ids)
  protected readonly selectedDocMap = signal<Map<string, Set<string>>>(new Map());

  // Flat list of all selected {doc, instrId} entries, of the shown parts only
  protected readonly allSelectedDocs = computed(() => {
    const result: { doc: Attachment; instrId: string }[] = [];
    for (const [instrId, docIds] of this.selectedDocMap()) {
      const docs = this.shownDocsCache().get(instrId) ?? [];
      for (const doc of docs) {
        if (docIds.has(doc.id!)) result.push({ doc, instrId });
      }
    }
    return result;
  });

  // True when every selected doc is a PDF (enables "Merge PDF" button)
  protected readonly allSelectedArePdf = computed(() => {
    const selected = this.allSelectedDocs();
    return selected.length > 0 && selected.every(({ doc }) => doc.mimeType === 'application/pdf');
  });

  // All attachment types present across the shown parts' loaded docs
  protected readonly availableTypes = computed(() => {
    const types = new Set<AttachmentType>();
    for (const docs of this.shownDocsCache().values()) {
      for (const doc of docs) {
        if (doc.type) types.add(doc.type);
      }
    }
    return [...types];
  });

  protected getDocumentBasePath(): string {
    return this.documentsApi.forSheets(this.sheetId);
  }

  ngOnChanges(): void {
    if (this.sheetId) {
      this.loadTrialTargets();
      this.loadSheet();
      this.loadInstrumentations();
      this.loadDocuments();
    }
  }

  private loadTrialTargets(): void {
    if (this.ensembles().length > 0 || !this.myAccess.managesCollections()) return;
    this.ensemblesApi
      .find({ size: 200 })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((res) => this.ensembles.set(res.data ?? []));
  }

  /** Adds this sheet to the ensemble's collection for trying out pieces. */
  protected addToTrial(ensemble: Ensemble): void {
    this.collectionsApi
      .addItem(ensemble.trialCollectionId!, {
        type: 'SHEET',
        sheetId: this.sheetId,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () =>
          this.messageService.add({
            severity: 'success',
            summary: this.t.t('sheets.trial.added').replace('{ensemble}', ensemble.name),
          }),
        error: () => this.messageService.add({ severity: 'error', summary: this.t.t('sheets.trial.error') }),
      });
  }

  protected openEnrichDialog(): void {
    this.showEnrichPrompt.set(false);
    this.enrichDialogVisible = true;
  }

  protected dismissEnrichPrompt(): void {
    this.showEnrichPrompt.set(false);
  }

  protected onEnriched(): void {
    this.enrichDialogVisible = false;
    this.loadSheet();
  }

  protected onEdit(): void {
    const s = this.sheet();
    if (s) {
      this.edit.emit(s);
    }
  }

  /** The collections panel starts collapsed; adding to a collection opens it, or the dialog inside stays hidden. */
  protected readonly collectionsCollapsed = signal(true);

  protected addToCollection(panel: SheetCollections): void {
    this.collectionsCollapsed.set(false);
    panel.openAdd();
  }

  protected openNewInstrumentation(): void {
    this.editingInstrumentation = null;
    this.instrumentationDialogVisible = true;
  }

  protected openEditInstrumentation(instr: Instrumentation): void {
    this.editingInstrumentation = { ...instr };
    this.instrumentationDialogVisible = true;
  }

  protected openShareDialog(instr: Instrumentation): void {
    this.sharingInstrumentation = instr;
    this.shareDialogVisible = true;
  }

  protected openShareSheetDialog(): void {
    this.shareSheetDialogVisible = true;
  }

  protected instrumentationRowMenuItems(instr: Instrumentation): MenuItem[] {
    return [
      { label: this.t.t('sheets.instrumentations.edit'), icon: 'pi pi-pencil', command: () => this.openEditInstrumentation(instr) },
      { label: this.t.t('shares.tooltip'), icon: 'pi pi-share-alt', command: () => this.openShareDialog(instr) },
      { label: this.t.t('common.delete'), icon: 'pi pi-trash', styleClass: 'row-menu-danger', command: () => this.confirmDeleteInstrumentation(instr) },
    ];
  }

  protected confirmDeleteInstrumentation(instr: Instrumentation): void {
    const instrumentName = instr.instrument?.name ?? '';
    this.confirmationService.confirm({
      message: this.t.t('sheets.instrumentations.delete.confirm').replace('{instrument}', instrumentName),
      header: this.t.t('sheets.instrumentations.delete.header'),
      icon: 'pi pi-exclamation-triangle',
      acceptButtonStyleClass: 'p-button-danger',
      accept: () => {
        this.instrumentationsApi.delete(this.sheetId, instr.id!)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: () => {
              this.messageService.add({
                severity: 'success',
                summary: this.t.t('sheets.instrumentations.messages.deleted'),
              });
              this.loadInstrumentations();
            },
            error: () => {},
          });
      },
    });
  }

  protected onInstrumentationSaved(): void {
    this.instrumentationDialogVisible = false;
    const key = this.editingInstrumentation
      ? 'sheets.instrumentations.messages.updated'
      : 'sheets.instrumentations.messages.created';
    this.messageService.add({ severity: 'success', summary: this.t.t(key) });
    this.loadInstrumentations();
  }

  protected pct(val?: number): string {
    return Math.round((val ?? 0) * 100) + '%';
  }

  protected coverageIcon(d: { missingRequired?: boolean; score?: number }): string {
    if (d.missingRequired) return 'pi pi-times-circle';
    if ((d.score ?? 0) >= 0.85) return 'pi pi-check-circle';
    if ((d.score ?? 0) > 0) return 'pi pi-minus-circle';
    return 'pi pi-circle';
  }

  protected difficultyLevelKey(grade: number): string {
    return DIFFICULTY_LEVELS[grade - 1] ?? '';
  }

  protected rightsStatusSeverity(status: RightsStatus): 'success' | 'info' | 'warn' | 'danger' | 'secondary' {
    switch (status) {
      case 'PUBLIC_DOMAIN':
      case 'PERMITTED_ARCHIVE':
        return 'success';
      case 'LICENSED':
        return 'info';
      case 'RESTRICTED':
      case 'NO_DIGITALIZATION':
        return 'danger';
      default:
        return 'secondary';
    }
  }

  protected toggleFavorite(): void {
    const s = this.sheet();
    if (!s?.id) return;
    const wasFavorite = s.favorite;
    this.sheet.update((current) => (current ? { ...current, favorite: !wasFavorite } : current));
    const req = wasFavorite ? this.sheetsApi.unfavorite(s.id) : this.sheetsApi.favorite(s.id);
    req.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => this.favoriteChange.emit({ id: s.id!, favorite: !wasFavorite }),
      error: () => this.sheet.update((current) => (current ? { ...current, favorite: wasFavorite } : current)),
    });
  }

  // --- Relink document ---

  protected openRelinkDialog(doc: Attachment, instrId?: string): void {
    this.relinkingDoc = doc;
    this.relinkAttachmentType = doc.type ?? null;
    if (instrId) {
      this.relinkTargetType = 'instrumentation';
      this.relinkInstrumentationId = instrId;
    } else {
      this.relinkTargetType = 'sheet';
      this.relinkInstrumentationId = null;
    }
    this.relinkDialogVisible = true;
  }

  protected saveRelink(): void {
    if (!this.relinkingDoc?.id) return;
    const instrId =
      this.relinkTargetType === 'instrumentation' ? (this.relinkInstrumentationId ?? undefined) : undefined;
    this.documentsApi
      .linkToSheet(this.relinkingDoc.id, this.sheetId, instrId, this.relinkAttachmentType ?? undefined)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.relinkDialogVisible = false;
          this.messageService.add({ severity: 'success', summary: this.t.t('sheets.detail.relinkDocument.success') });
          this.loadDocuments();
          this.loadInstrumentations();
        },
        error: () => {},
      });
  }

  // --- Also-link document ---

  protected get alsoLinkOptions(): { id: string; label: string }[] {
    const srcId = this.alsoLinkSourceInstrId;
    return this.instrumentations()
      .filter((i) => i.id !== srcId)
      .map((i) => ({
        id: i.id!,
        label: instrumentLabel(i.instrument!) + (i.partLabel ? ` (${i.partLabel})` : ''),
      }));
  }

  /** Opens "Also link to" for a part's document, or with no part for one of the piece's own documents. */
  protected openAlsoLinkDialog(doc: Attachment, sourceInstrId: string | null): void {
    this.alsoLinkDoc = doc;
    this.alsoLinkSourceInstrId = sourceInstrId;
    this.alsoLinkSelectedIds = new Set();
    this.alsoLinkApplying = false;
    this.alsoLinkDialogVisible = true;
  }

  protected alsoLinkIsSelected(id: string): boolean {
    return this.alsoLinkSelectedIds.has(id);
  }

  protected toggleAlsoLink(id: string): void {
    const next = new Set(this.alsoLinkSelectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    this.alsoLinkSelectedIds = next;
  }

  protected saveAlsoLink(): void {
    const doc = this.alsoLinkDoc;
    if (!doc?.id || this.alsoLinkSelectedIds.size === 0) return;
    // One request for all targets: it adds links and keeps the one the document came from
    this.alsoLinkApplying = true;
    this.documentsApi.addLinks(doc.id, this.sheetId, this.alsoLinkSelectedIds).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.alsoLinkDialogVisible = false;
        this.alsoLinkApplying = false;
        this.messageService.add({ severity: 'success', summary: this.t.t('sheets.detail.alsoLinkDocument.success') });
        this.loadDocuments();
        this.loadInstrumentations();
      },
      error: () => {
        this.alsoLinkApplying = false;
      },
    });
  }

  // --- Instrumentation document handlers ---

  protected onDocsLoaded(event: DocsLoadedEvent): void {
    this.instrDocsCache.update((m) => new Map(m).set(event.instrId, event.docs));
  }

  protected onToggleDoc(event: DocToggleEvent): void {
    this.selectedDocMap.update((m) => {
      const next = new Map(m);
      const ids = new Set(next.get(event.instrId) ?? []);
      if (event.selected) ids.add(event.docId);
      else ids.delete(event.docId);
      next.set(event.instrId, ids);
      return next;
    });
  }

  protected getSelectedIdsForInstr(instrId: string): Set<string> {
    return this.selectedDocMap().get(instrId) ?? new Set();
  }

  protected instrDocCount(instrId: string): number {
    return this.instrDocsCache().get(instrId)?.length ?? 0;
  }

  protected instrDocBadges(instrId: string): { icon: string; type: AttachmentType; count: number }[] {
    const docs = this.instrDocsCache().get(instrId) ?? [];
    const map = new Map<AttachmentType, number>();
    for (const doc of docs) {
      const t = (doc.type ?? 'UNSPECIFIED') as AttachmentType;
      map.set(t, (map.get(t) ?? 0) + 1);
    }
    return [...map.entries()].map(([type, count]) => ({
      icon: this.attachmentTypeIcon(type),
      type,
      count,
    }));
  }

  protected attachmentTypeIcon(type: AttachmentType): string {
    switch (type) {
      case 'PART':
        return 'pi pi-file';
      case 'FULL_SCORE':
        return 'pi pi-book';
      case 'AUDIO':
        return 'pi pi-volume-up';
      case 'MIDI':
        return 'pi pi-play';
      case 'ANNOTATIONS':
        return 'pi pi-pencil';
      case 'IMAGE':
      case 'COVER':
        return 'pi pi-image';
      case 'EXTERNAL_LINK':
        return 'pi pi-link';
      case 'MUSIC_XML':
        return 'pi pi-code';
      case 'LYRICS':
        return 'pi pi-align-left';
      case 'ANALYSIS':
        return 'pi pi-chart-bar';
      default:
        return 'pi pi-paperclip';
    }
  }

  // --- Batch download ---

  protected selectAllByType(type: AttachmentType): void {
    this.selectedDocMap.update((m) => {
      const next = new Map(m);
      for (const [instrId, docs] of this.shownDocsCache()) {
        const matching = docs.filter((d) => d.type === type).map((d) => d.id!);
        if (matching.length > 0) {
          const existing = new Set(next.get(instrId) ?? []);
          for (const id of matching) existing.add(id);
          next.set(instrId, existing);
        }
      }
      return next;
    });
  }

  /** Turns "only my parts" on or off; files of parts it hides leave the selection. */
  protected toggleOnlyMine(): void {
    this.onlyMine.update((on) => !on);
    const shown = new Set(this.shownInstrumentations().map((i) => i.id!));
    this.selectedDocMap.update((m) => new Map([...m].filter(([instrId]) => shown.has(instrId))));
  }

  protected clearSelection(): void {
    this.selectedDocMap.set(new Map());
  }

  protected downloadSelected(): void {
    this.triggerBatchDownload('ZIP');
  }

  protected mergePdfSelected(): void {
    this.triggerBatchDownload('MERGED_PDF');
  }

  protected formatDuration(iso: unknown): string {
    return formatDuration(iso);
  }

  private sanitizeFilename(title: string): string {
    return title
      .replace(/[/\\:*?"<>|]/g, '')
      .trim()
      .replace(/\s+/g, '_')
      .replace(/_+/g, '_') || 'documents';
  }

  private triggerBatchDownload(format: DownloadFormat): void {
    const ids = this.allSelectedDocs().map(({ doc }) => doc.id!);
    const baseName = this.sanitizeFilename(this.sheet()?.title ?? 'documents');
    const filename = format === 'MERGED_PDF' ? `${baseName}.pdf` : `${baseName}.zip`;
    this.documentsApi.downloadBatchByIds(ids, format, baseName)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => saveDownload(response, filename),
      });
  }

  reloadSheet(): void {
    this.loadSheet();
  }

  private loadSheet(): void {
    this.loading.set(true);
    this.sheetsApi.load(this.sheetId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (sheet) => {
        this.sheet.set(sheet);
        this.loading.set(false);
        if (this.autoEnrich) {
          this.autoEnrich = false;
          this.showEnrichPrompt.set(true);
        }
      },
      error: () => {
        this.loading.set(false);
      },
    });
  }

  private loadInstrumentations(): void {
    this.instrumentationsLoading.set(true);
    this.expandedRows = {};
    this.instrDocsCache.set(new Map());
    this.selectedDocMap.set(new Map());
    this.instrumentationsApi.list(this.sheetId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (items) => {
          this.instrumentations.set(items);
          const cache = new Map<string, Attachment[]>();
          for (const instr of items) {
            if (instr.id) cache.set(instr.id, instr.attachments ?? []);
          }
          this.instrDocsCache.set(cache);
          this.instrumentationsLoading.set(false);
        },
        error: () => {
          this.instrumentationsLoading.set(false);
        },
      });
  }
}
