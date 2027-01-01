import { Ensemble } from '../../model/datamodels';
import { MyAccessService } from '../../core/auth/my-access.service';
import { EnsemblesApiService, CollectionsApiService } from '../../core/api';
import { Component, computed, DestroyRef, HostBinding, inject, OnChanges, signal, viewChild, ChangeDetectionStrategy, output, input } from '@angular/core';
import { ConfirmationService, MessageService, PrimeTemplate } from '@openng/optimus-ui/api';
import { Dialog } from '@openng/optimus-ui/dialog';
import { Button } from '@openng/optimus-ui/button';
import { Panel } from '@openng/optimus-ui/panel';
import { Checkbox } from '@openng/optimus-ui/checkbox';
import { Divider } from '@openng/optimus-ui/divider';
import { Tabs, TabList, Tab, TabPanels, TabPanel } from '@openng/optimus-ui/tabs';
import { Tooltip } from '@openng/optimus-ui/tooltip';
import { Skeleton } from '@openng/optimus-ui/skeleton';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { SheetsApiService, InstrumentationsApiService } from '../../core/api';
import { DocumentsApiService } from '../../core/api/documents-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { TranslationService } from '../../core/translation.service';
import { Attachment, CoverageResult, Instrumentation, Performance, SheetMusic } from '../../model/datamodels';
import { AddPartsDialog } from './add-parts-dialog/add-parts-dialog';
import { InstrumentationForm } from './instrumentation-form';
import { LinkedDocument, RelinkDialog } from './relink-dialog/relink-dialog';
import { EnrichmentDialog } from './enrichment-dialog/enrichment-dialog';
import { SheetCollections } from './sheet-collections';
import { ShareDialogComponent } from '../../shared/share-dialog/share-dialog';
import { partLabel } from '../../shared/utils/format.utils';
import { SheetBaseData } from './sheet-base-data/sheet-base-data';
import { SheetDocuments } from './sheet-documents/sheet-documents';
import { SheetNotes } from './sheet-notes/sheet-notes';
import { SheetLegal } from './sheet-legal/sheet-legal';
import { SheetParts } from './sheet-parts/sheet-parts';
import { SheetCoverage } from './sheet-coverage/sheet-coverage';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

@Component({
  selector: 'app-sheet-detail',
  imports: [
    PrimeTemplate,
    Dialog,
    Button,
    Panel,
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
    AddPartsDialog,
    InstrumentationForm,
    RelinkDialog,
    Skeleton,
    SheetBaseData,
    SheetDocuments,
    SheetNotes,
    SheetLegal,
    SheetParts,
    SheetCoverage,
    EnrichmentDialog,
    SheetCollections,
    ShareDialogComponent,
  ],
  templateUrl: './sheet-detail.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './sheet-detail.scss',
})
export class SheetDetail implements OnChanges {
  protected readonly destroyRef = inject(DestroyRef);
  protected readonly t = inject(TranslationService);
  protected readonly auth = inject(AuthService);
  private readonly documentsApi = inject(DocumentsApiService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);
  /** The sheet's own documents panel, to reload after a document moved. */
  private readonly documentsPanel = viewChild(SheetDocuments);

  readonly mode = input<'compact' | 'full'>('compact');

  @HostBinding('class.mode-full')
  get isFullMode() {
    return this.mode() === 'full';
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

  readonly sheetId = input.required<string>();
  readonly autoEnrich = input(false);
  /** `autoEnrich` asks once per component, not on every reload. */
  private autoEnrichPrompted = false;
  /** The ensemble chosen where the sheet was opened, to show its coverage first. */
  readonly ensembleId = input<string | null>(null);
  readonly edit = output<SheetMusic>();
  readonly deleted = output<void>();
  /** The sheet joined or left a collection, maybe a past setlist. */
  readonly collectionsChange = output<void>();
  /** The caller starred or un-starred the sheet (after the server accepted it). */
  readonly favoriteChange = output<{
    id: string;
    favorite: boolean;
}>();

  protected readonly sheet = signal<SheetMusic | null>(null);
  protected readonly instrumentations = signal<Instrumentation[]>([]);
  /** For every ensemble with voices. Empty for musicians, unless they chose an ensemble in the list. */
  protected readonly coverage = signal<CoverageResult[]>([]);
  /** When and where it was played, the latest first. */
  protected readonly performances = signal<Performance[]>([]);
  /** The documents of the sheet itself, as its documents panel loaded them. */
  protected readonly sheetDocs = signal<Attachment[]>([]);
  /**
   * "Only my parts": own and stand-in parts only. On from the start for musicians, who come for
   * their part (on a phone the full list is long); the librarian and the admin start with all.
   */
  protected readonly onlyMine = signal(!this.auth.canWrite());
  protected readonly loading = signal(true);
  protected readonly instrumentationsLoading = signal(true);

  protected readonly instrumentationDialogVisible = signal(false);
  protected readonly addPartsVisible = signal(false);
  protected readonly editingInstrumentation = signal<Instrumentation | null>(null);

  // Enrichment dialog state
  protected readonly enrichDialogVisible = signal(false);
  protected readonly showEnrichPrompt = signal(false);

  // Relink dialog state
  protected readonly relinkVisible = signal(false);
  protected readonly relinkLink = signal<LinkedDocument | null>(null);

  // Share dialog state (per-instrumentation)
  protected readonly shareDialogVisible = signal(false);
  protected readonly sharingInstrumentation = signal<Instrumentation | null>(null);

  // Share sheet dialog state (entire sheet)
  protected readonly shareSheetDialogVisible = signal(false);

  // Also-link dialog state
  protected readonly alsoLinkDialogVisible = signal(false);
  protected readonly alsoLinkDoc = signal<Attachment | null>(null);
  protected readonly alsoLinkSourceInstrId = signal<string | null>(null);
  protected readonly alsoLinkSelectedIds = signal(new Set<string>());
  protected readonly alsoLinkApplying = signal(false);

  ngOnChanges(): void {
    if (this.sheetId()) {
      this.loadTrialTargets();
      this.loadSheet();
      this.loadInstrumentations();
      this.loadPerformances();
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
        sheetId: this.sheetId(),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () =>
          this.messageService.add({
            severity: 'success',
            summary: this.t.t('sheets.trial.added', { ensemble: ensemble.name }),
          }),
        error: () => this.messageService.add({ severity: 'error', summary: this.t.t('sheets.trial.error') }),
      });
  }

  protected openEnrichDialog(): void {
    this.showEnrichPrompt.set(false);
    this.enrichDialogVisible.set(true);
  }

  protected dismissEnrichPrompt(): void {
    this.showEnrichPrompt.set(false);
  }

  protected onEnriched(): void {
    this.enrichDialogVisible.set(false);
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
    this.editingInstrumentation.set(null);
    this.instrumentationDialogVisible.set(true);
  }

  protected openEditInstrumentation(instr: Instrumentation): void {
    this.editingInstrumentation.set({ ...instr });
    this.instrumentationDialogVisible.set(true);
  }

  protected openShareDialog(instr: Instrumentation): void {
    this.sharingInstrumentation.set(instr);
    this.shareDialogVisible.set(true);
  }

  protected openShareSheetDialog(): void {
    this.shareSheetDialogVisible.set(true);
  }

  protected confirmDeleteInstrumentation(instr: Instrumentation): void {
    const instrumentName = instr.instrument?.name ?? '';
    this.confirmationService.confirm({
      message: this.t.t('sheets.instrumentations.delete.confirm', { instrument: instrumentName }),
      header: this.t.t('sheets.instrumentations.delete.header'),
      icon: 'pi pi-exclamation-triangle',
      acceptButtonStyleClass: 'p-button-danger',
      accept: () => {
        this.instrumentationsApi.delete(this.sheetId(), instr.id!)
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
    this.instrumentationDialogVisible.set(false);
    const key = this.editingInstrumentation()
      ? 'sheets.instrumentations.messages.updated'
      : 'sheets.instrumentations.messages.created';
    this.messageService.add({ severity: 'success', summary: this.t.t(key) });
    this.loadInstrumentations();
  }

  /** The dialog stays open for the next part, so the message names the one that was saved. */
  protected onInstrumentationAdded(part: Instrumentation): void {
    this.messageService.add({
      severity: 'success',
      summary: this.t.t('sheets.instrumentations.messages.created'),
      detail: partLabel(part),
    });
    this.loadInstrumentations();
  }

  protected readonly partLabel = partLabel;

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

  protected openRelinkDialog(doc: Attachment, instrId: string | null = null): void {
    this.relinkLink.set({ doc, instrId });
    this.relinkVisible.set(true);
  }

  /** Documents moved between the sheet and its parts, or away. */
  protected reloadDocuments(): void {
    this.documentsPanel()?.reload();
    this.loadInstrumentations();
  }

  // --- Also-link document ---

  protected readonly alsoLinkOptions = computed(() =>
    this.instrumentations()
      .filter((i) => i.id !== this.alsoLinkSourceInstrId())
      .map((i) => ({
        id: i.id!,
        label: partLabel(i),
      })),
  );


  /** Opens "Also link to" for a part's document, or with no part for one of the piece's own documents. */
  protected openAlsoLinkDialog(doc: Attachment, sourceInstrId: string | null): void {
    this.alsoLinkDoc.set(doc);
    this.alsoLinkSourceInstrId.set(sourceInstrId);
    this.alsoLinkSelectedIds.set(new Set());
    this.alsoLinkApplying.set(false);
    this.alsoLinkDialogVisible.set(true);
  }

  protected alsoLinkIsSelected(id: string): boolean {
    return this.alsoLinkSelectedIds().has(id);
  }

  protected toggleAlsoLink(id: string): void {
    const next = new Set(this.alsoLinkSelectedIds());
    if (next.has(id)) next.delete(id);
    else next.add(id);
    this.alsoLinkSelectedIds.set(next);
  }

  protected saveAlsoLink(): void {
    const doc = this.alsoLinkDoc();
    if (!doc?.id || this.alsoLinkSelectedIds().size === 0) return;
    // One request for all targets: it adds links and keeps the one the document came from
    this.alsoLinkApplying.set(true);
    this.documentsApi.addLinks(doc.id, this.sheetId(), this.alsoLinkSelectedIds()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.alsoLinkDialogVisible.set(false);
        this.alsoLinkApplying.set(false);
        this.messageService.add({ severity: 'success', summary: this.t.t('sheets.detail.alsoLinkDocument.success') });
        this.documentsPanel()?.reload();
        this.loadInstrumentations();
      },
      error: () => {
        this.alsoLinkApplying.set(false);
      },
    });
  }

  reloadSheet(): void {
    this.loadSheet();
  }

  private loadSheet(): void {
    this.loading.set(true);
    this.sheetsApi.load(this.sheetId()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (sheet) => {
        this.sheet.set(sheet);
        this.loading.set(false);
        if (this.autoEnrich() && !this.autoEnrichPrompted) {
          this.autoEnrichPrompted = true;
          this.showEnrichPrompt.set(true);
        }
      },
      error: () => {
        this.loading.set(false);
      },
    });
  }

  protected loadInstrumentations(): void {
    this.instrumentationsLoading.set(true);
    this.instrumentationsApi.list(this.sheetId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (items) => {
          this.instrumentations.set(items);
          this.instrumentationsLoading.set(false);
        },
        error: () => {
          this.instrumentationsLoading.set(false);
        },
      });
    this.loadCoverage();
  }

  protected onCollectionsChange(): void {
    this.loadPerformances();
    this.collectionsChange.emit();
  }

  private loadPerformances(): void {
    const id = this.sheetId();
    this.sheetsApi.getPerformances(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (performances) => {
          if (id === this.sheetId()) this.performances.set(performances);
        },
        error: () => this.performances.set([]),
      });
  }

  /** With the parts, as it follows from them. */
  private loadCoverage(): void {
    if (!this.myAccess.managesCollections() && !this.ensembleId()) return;
    const id = this.sheetId();
    this.sheetsApi.getCoverage(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (coverage) => {
          if (id === this.sheetId()) this.coverage.set(coverage);
        },
        error: () => this.coverage.set([]),
      });
  }
}
