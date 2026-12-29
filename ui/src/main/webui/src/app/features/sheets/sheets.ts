import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, OnInit, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';
import { Subject, catchError, debounceTime, of, skip, switchMap } from 'rxjs';
import { ConfirmationService, MessageService } from '@openng/optimus-ui/api';
import { Button } from '@openng/optimus-ui/button';
import { SelectButton } from '@openng/optimus-ui/selectbutton';
import { Select } from '@openng/optimus-ui/select';
import { Badge } from '@openng/optimus-ui/badge';
import { Drawer } from '@openng/optimus-ui/drawer';
import { Tooltip } from '@openng/optimus-ui/tooltip';
import { FormsModule } from '@angular/forms';
import { EscapeWhenOnTop } from '../../shared/directives/escape-when-on-top';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { TranslationService } from '../../core/translation.service';
import { LayoutPreferenceService } from '../../core/layout-preference.service';
import { EnsemblesApiService, SheetsApiService } from '../../core/api';
import { InstrumentOptionsService } from '../../core/instrument-options.service';
import {
  CoverageSnapshotSummary,
  Ensemble,
  EnsembleCoverageStatus,
  Genre,
  SheetMusic,
  SheetMusicSearchResult,
} from '../../model/datamodels';
import { Dialog } from '@openng/optimus-ui/dialog';
import { SheetDetail } from './sheet-detail';
import { SheetCollections } from './sheet-collections';
import { AuthService } from '../../core/auth/auth.service';
import { PartCountRow, partCountParams } from './part-count-filter';
import { PageHeader } from '../../shared/components/page-header/page-header';
import { SearchInput } from '../../shared/components/search-input/search-input';
import { timeAgo } from '../../shared/utils/format.utils';
import { SheetTable } from './sheet-list/sheet-table/sheet-table';
import { SheetCards } from './sheet-list/sheet-cards/sheet-cards';
import { SheetPage } from './sheet-list/sheet-list-view';
import { fromQueryParams, ROWS_PER_PAGE, SheetListState, toQueryParams } from './sheet-list/sheet-list-params';
import { OPENED_IN_APP } from './opener';
import { LetterFilter } from './sheet-list/letter-filter/letter-filter';
import { SheetFilterPanel } from './sheet-list/sheet-filter-panel/sheet-filter-panel';

@Component({
  selector: 'app-sheets',
  imports: [
    PageHeader,
    SearchInput,
    SheetTable,
    SheetCards,
    LetterFilter,
    SheetFilterPanel,
    Button,
    SelectButton,
    Select,
    Badge,
    FormsModule,
    TranslatePipe,
    SheetDetail,
    SheetCollections,
    Drawer,
    EscapeWhenOnTop,
    Dialog,
    Tooltip,
  ],
  templateUrl: './sheets.html',
  styleUrl: './sheets.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Sheets implements OnInit {
  private static readonly DRAWER_BREAKPOINT = '(min-width: 960px)';

  protected readonly collectionsPanel = viewChild(SheetCollections);

  protected readonly t = inject(TranslationService);
  protected readonly auth = inject(AuthService);
  private readonly api = inject(SheetsApiService);
  private readonly ensemblesApi = inject(EnsemblesApiService);
  private readonly instrumentCatalogue = inject(InstrumentOptionsService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly layoutPref = inject(LayoutPreferenceService);

  protected readonly sheets = signal<SheetMusicSearchResult[]>([]);
  protected readonly totalRecords = signal(0);
  protected readonly loading = signal(true);
  protected readonly viewMode = signal<'list' | 'cards'>('cards');
  protected readonly filterPanelOpen = signal(false);
  protected readonly selectedGenre = signal<Genre | null>(null);
  protected readonly selectedLetter = signal<string | null>(null);
  protected readonly availableLetters = signal<string[]>([]);
  /** A tag from the URL (`?tag=`), set by the Explore page's tag cloud. */
  protected readonly tagFilter = signal<string | null>(null);
  /** Only the caller's own favourites (personal, ADR-0021). */
  protected readonly favoritesOnly = signal(false);
  protected readonly searchText = signal('');
  protected readonly hasTextSearch = computed(() => !!this.searchText());
  protected readonly debugMode = signal(false);

  // ── Part count filter ─────────────────────────────────
  protected readonly instruments = this.instrumentCatalogue.instruments;
  protected readonly partCountRows = signal<PartCountRow[]>([]);
  private readonly partCounts = computed(() => partCountParams(this.partCountRows()));

  protected readonly activeFilterCount = computed(
    () => [this.selectedGenre(), this.selectedLetter()].filter(Boolean).length + this.partCounts().length,
  );
  /** An empty favourites view with nothing else narrowing it: the caller has no favourites yet. */
  protected readonly noFavoritesYet = computed(
    () => this.favoritesOnly() && !this.searchText() && !this.tagFilter() && this.activeFilterCount() === 0,
  );
  protected readonly emptyKey = computed(() => (this.noFavoritesYet() ? 'sheets.emptyFavorites' : 'sheets.empty'));

  // ── Ensemble context ──────────────────────────────────
  protected readonly ensembles = signal<Ensemble[]>([]);
  /** Known from the address before {@link ensembles} is loaded. */
  private readonly ensembleId = signal<string | null>(null);
  protected readonly selectedEnsemble = computed(() => this.ensembles().find((e) => e.id === this.ensembleId()) ?? null);
  protected readonly coverageStatus = signal<EnsembleCoverageStatus | null>(null);
  protected readonly coverageComputing = signal(false);

  protected readonly detailDrawerVisible = signal(false);
  protected readonly selectedSheetId = signal<string | null>(null);
  protected readonly selectedSheetCoverage = signal<CoverageSnapshotSummary | null>(null);
  protected readonly collectionsDialogVisible = signal(false);
  protected readonly collectionsDialogSheetId = signal<string | null>(null);

  protected readonly viewOptions = [
    { icon: 'pi pi-th-large', value: 'cards' },
    { icon: 'pi pi-list', value: 'list' },
  ];

  private readonly currentPage = signal(0);
  protected readonly rows = signal(ROWS_PER_PAGE[0]);
  protected readonly first = computed(() => this.currentPage() * this.rows());
  private readonly partCountsEdited = new Subject<void>();
  private readonly loadRequests = new Subject<void>();
  /**
   * Criteria of the latest data request, to skip reloads for edits that don't change them.
   * null after a failed request, so the next edit always reloads.
   */
  private requestedPartCounts: string | null = '';
  /** The state last read from or written to the address, to tell a change from outside from an own one. */
  private addressState = '';

  ngOnInit(): void {
    this.partCountsEdited
      .pipe(debounceTime(300), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        if (this.partCounts().join('|') !== this.requestedPartCounts) {
          this.currentPage.set(0);
          this.loadData();
        }
      });

    // switchMap: a newer request cancels the in-flight one, so a slow stale response can't overwrite it
    this.loadRequests
      .pipe(
        switchMap(() =>
          this.fetchSheets().pipe(
            catchError(() => {
              this.requestedPartCounts = null;
              return of(null);
            }),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((res) => {
        if (res) {
          this.sheets.set(res.data ?? []);
          this.totalRecords.set(res.totalCount ?? 0);
          // A side panel restored from the address opened before its sheet's coverage was known
          const open = this.sheets().find((s) => s.id === this.selectedSheetId());
          if (open) this.selectedSheetCoverage.set(open.coverage ?? null);
        }
        this.loading.set(false);
      });

    // A stored "explore" (once a view mode here, now a page of its own) falls back to the cards
    this.viewMode.set(this.layoutPref.getViewMode('sheets', ['list', 'cards'] as const, 'cards'));
    this.restoreFrom(this.route.snapshot.queryParamMap);
    // Later changes of the address that don't come from here: "Sheets" in the menu, back and forward
    this.route.queryParamMap.pipe(skip(1), takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      if (JSON.stringify(toQueryParams(fromQueryParams(params))) !== this.addressState) {
        this.restoreFrom(params);
      }
    });
    this.loadEnsembles();
  }

  /** Shows the list an address stands for. */
  private restoreFrom(params: ParamMap): void {
    const state = fromQueryParams(params);
    this.addressState = JSON.stringify(toQueryParams(state));
    this.searchText.set(state.query);
    this.tagFilter.set(state.tag);
    this.selectedGenre.set(state.genre);
    this.selectedLetter.set(state.letter);
    this.favoritesOnly.set(state.favoritesOnly);
    this.partCountRows.set(state.partCountRows);
    this.currentPage.set(state.page);
    this.rows.set(state.rows);
    this.setEnsemble(state.ensembleId);
    const open = state.openSheetId && this.usesDrawer() ? state.openSheetId : null;
    this.selectedSheetId.set(open);
    this.detailDrawerVisible.set(open !== null);
    this.loadAvailableLetters();
    this.loadData();
  }

  /** Keeps the address in step with the list; replaces the history entry, so "back" leaves the list. */
  private updateAddress(): void {
    const state: SheetListState = {
      query: this.searchText(),
      tag: this.tagFilter(),
      genre: this.selectedGenre(),
      letter: this.selectedLetter(),
      ensembleId: this.ensembleId(),
      favoritesOnly: this.favoritesOnly(),
      partCountRows: this.partCountRows(),
      page: this.currentPage(),
      rows: this.rows(),
      openSheetId: this.detailDrawerVisible() ? this.selectedSheetId() : null,
    };
    const queryParams = toQueryParams(state);
    const addressState = JSON.stringify(queryParams);
    if (addressState === this.addressState) return;
    this.addressState = addressState;
    this.router.navigate([], { relativeTo: this.route, queryParams, replaceUrl: true });
  }

  /** Another page or page size, chosen in the table or below the cards. */
  protected onPageChange({ first, rows }: SheetPage): void {
    this.rows.set(rows);
    this.currentPage.set(first / rows);
    this.loadData();
  }

  /** From `<app-search-input (queryChange)>`, which already waits for typing to pause. */
  protected onSearch(value: string): void {
    this.searchText.set(value);
    if (value) {
      this.selectedLetter.set(null);
    }
    this.currentPage.set(0);
    this.loadData();
  }

  protected toggleDebugMode(): void {
    this.debugMode.update((v) => !v);
  }

  protected onViewModeChange(): void {
    this.layoutPref.setViewMode('sheets', this.viewMode());
    this.currentPage.set(0);
    this.loadData();
  }

  protected clearTagFilter(): void {
    this.tagFilter.set(null);
    this.currentPage.set(0);
    this.loadData();
  }

  protected toggleFavoritesOnly(): void {
    this.favoritesOnly.update((v) => !v);
    this.currentPage.set(0);
    this.loadData();
  }

  protected toggleFilterPanel(): void {
    this.filterPanelOpen.update((v) => !v);
    // Only the part count filter needs the instruments: loaded on the panel's first opening
    if (this.filterPanelOpen()) {
      this.instrumentCatalogue.load();
    }
  }

  protected onGenreChange(genre: Genre | null): void {
    this.selectedGenre.set(genre);
    this.selectedLetter.set(null);
    this.currentPage.set(0);
    this.loadAvailableLetters();
    this.loadData();
  }

  protected clearFilters(): void {
    this.selectedGenre.set(null);
    this.selectedLetter.set(null);
    this.partCountRows.set([]);
    this.currentPage.set(0);
    this.loadAvailableLetters();
    this.loadData();
  }

  /** Edits reload the list debounced; rows that aren't filled in yet don't change the request. */
  protected onPartCountRowsChange(rows: PartCountRow[]): void {
    this.partCountRows.set(rows);
    this.partCountsEdited.next();
  }

  protected onLetterSelect(letter: string): void {
    this.selectedLetter.update((current) => (current === letter ? null : letter));
    this.currentPage.set(0);
    this.loadData();
  }

  private loadAvailableLetters(): void {
    this.api
      .getAvailableLetters(this.selectedGenre() ?? undefined)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((letters) => this.availableLetters.set(letters));
  }

  protected openNew(): void {
    this.router.navigate(['/sheets/new'], { state: OPENED_IN_APP });
  }

  protected openEdit(sheet: SheetMusic): void {
    this.router.navigate(['/sheets', sheet.id, 'edit'], { state: OPENED_IN_APP });
  }

  protected openCollectionsDialog(sheet: SheetMusicSearchResult): void {
    this.collectionsDialogSheetId.set(sheet.id ?? null);
    this.collectionsDialogVisible.set(true);
  }

  protected confirmDelete(sheet: SheetMusic): void {
    this.confirmationService.confirm({
      message: this.t.t('sheets.delete.confirm', { title: sheet.title }),
      header: this.t.t('sheets.delete.header'),
      icon: 'pi pi-exclamation-triangle',
      acceptButtonStyleClass: 'p-button-danger',
      accept: () => {
        this.api.delete(sheet.id!).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
          next: () => {
            this.messageService.add({
              severity: 'success',
              summary: this.t.t('sheets.messages.deleted'),
            });
            this.loadData();
          },
          error: () => {},
        });
      },
    });
  }

  protected openDetail(sheet: SheetMusicSearchResult): void {
    if (this.usesDrawer()) {
      this.selectedSheetId.set(sheet.id!);
      this.selectedSheetCoverage.set(sheet.coverage ?? null);
      this.onDrawerVisible(true);
    } else {
      this.router.navigate(['/sheets', sheet.id], { state: OPENED_IN_APP });
    }
  }

  private usesDrawer(): boolean {
    return window.matchMedia(Sheets.DRAWER_BREAKPOINT).matches;
  }

  protected onDrawerVisible(visible: boolean): void {
    this.detailDrawerVisible.set(visible);
    this.updateAddress();
  }

  protected onDetailDeleted(): void {
    this.detailDrawerVisible.set(false);
    this.selectedSheetId.set(null);
    this.loadData();
  }

  protected toggleFavorite(sheet: SheetMusicSearchResult): void {
    const wasFavorite = sheet.favorite;
    this.sheets.update((list) => list.map((s) => (s.id === sheet.id ? { ...s, favorite: !wasFavorite } : s)));
    const req = wasFavorite ? this.api.unfavorite(sheet.id!) : this.api.favorite(sheet.id!);
    req.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => this.reloadIfFavoritesOnly(),
      error: () =>
        this.sheets.update((list) => list.map((s) => (s.id === sheet.id ? { ...s, favorite: wasFavorite } : s))),
    });
  }

  /** A star changed in the detail drawer: the list behind it shows the same. */
  protected onFavoriteChange(id: string, favorite: boolean): void {
    this.sheets.update((list) => list.map((s) => (s.id === id ? { ...s, favorite } : s)));
    this.reloadIfFavoritesOnly();
  }

  /** Paging runs on the server, so the favourites view reloads instead of keeping a stale page and total. */
  private reloadIfFavoritesOnly(): void {
    if (this.favoritesOnly()) {
      this.loadData();
    }
  }

  // ── Ensemble context ──────────────────────────────────

  private loadEnsembles(): void {
    this.ensemblesApi.find({ size: 200 }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe((res) => {
      this.ensembles.set(res.data ?? []);
      // An ensemble from an old address that no longer exists
      if (this.ensembleId() && !this.selectedEnsemble()) this.onEnsembleChange(null);
    });
  }

  protected onEnsembleChange(ensemble: Ensemble | null): void {
    this.setEnsemble(ensemble?.id ?? null);
    this.currentPage.set(0);
    this.loadData();
  }

  private setEnsemble(id: string | null): void {
    this.ensembleId.set(id);
    this.coverageStatus.set(null);
    if (id) {
      this.loadCoverageStatus(id);
    }
  }

  private loadCoverageStatus(ensembleId: string): void {
    this.ensemblesApi.getCoverageStatus(ensembleId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (status) => this.coverageStatus.set(status),
      error: (error: HttpErrorResponse) => this.coverageStatus.set(error.status === 404 ? {} : null),
    });
  }

  protected computeCoverage(): void {
    const ensemble = this.selectedEnsemble();
    if (!ensemble?.id || this.coverageComputing()) return;
    this.coverageComputing.set(true);
    this.ensemblesApi.computeCoverage(ensemble.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (status) => {
        this.coverageStatus.set(status);
        this.coverageComputing.set(false);
        this.loadData();
      },
      error: () => this.coverageComputing.set(false),
    });
  }

  protected formatComputedAt(date: Date | string | null | undefined): string {
    if (!date) return '';
    return timeAgo(new Date(date), this.t.locale()) ?? this.t.t('sheets.coverage.justNow');
  }

  private loadData(): void {
    this.updateAddress();
    this.loading.set(true);
    this.loadRequests.next();
  }

  private fetchSheets() {
    const partCounts = this.partCounts();
    this.requestedPartCounts = partCounts.join('|');
    return this.api.find({
      page: this.currentPage(),
      size: this.rows(),
      query: this.searchText() || undefined,
      genre: this.selectedGenre() || undefined,
      titleStartsWith: this.selectedLetter() || undefined,
      ensemble: this.ensembleId() || undefined,
      tag: this.tagFilter() || undefined,
      favorite: this.favoritesOnly() || undefined,
      partCounts: partCounts.length ? partCounts : undefined,
    });
  }
}
