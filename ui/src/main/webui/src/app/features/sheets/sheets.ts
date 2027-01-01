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
  Ensemble,
  EnsembleCoverageStatus,
  Performance, SheetMusic,
  SheetMusicSearchResult,
  SortOrder,
  TagCount,
} from '../../model/datamodels';
import { Dialog } from '@openng/optimus-ui/dialog';
import { SheetDetail } from './sheet-detail';
import { SheetCollections } from './sheet-collections';
import { AuthService } from '../../core/auth/auth.service';
import { MyAccessService } from '../../core/auth/my-access.service';
import { PageHeader } from '../../shared/components/page-header/page-header';
import { SearchInput } from '../../shared/components/search-input/search-input';
import { timeAgo } from '../../shared/utils/format.utils';
import { SheetTable } from './sheet-list/sheet-table/sheet-table';
import { SheetCards } from './sheet-list/sheet-cards/sheet-cards';
import { SelectionBar } from './sheet-list/selection-bar/selection-bar';
import { SheetPage } from './sheet-list/sheet-list-view';
import { SheetSelection } from './sheet-list/sheet-selection';
import { fromQueryParams, ROWS_PER_PAGE, SHEET_SORTS, SheetListState, SheetSort, toQueryParams } from './sheet-list/sheet-list-params';
import { activeFilters, filterRequest, NO_FILTERS, SheetFilters } from './sheet-list/sheet-filters';
import { OPENED_IN_APP } from './opener';
import { LetterFilter } from './sheet-list/letter-filter/letter-filter';
import { ActiveFilters } from './sheet-list/active-filters/active-filters';
import { SheetFilterPanel } from './sheet-list/sheet-filter-panel/sheet-filter-panel';

@Component({
  selector: 'app-sheets',
  imports: [
    PageHeader,
    SearchInput,
    SheetTable,
    SheetCards,
    SelectionBar,
    LetterFilter,
    ActiveFilters,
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
  protected readonly filters = signal<SheetFilters>(NO_FILTERS);
  protected readonly availableLetters = signal<string[]>([]);
  /** Only the caller's own favourites (personal, ADR-0021). */
  protected readonly favoritesOnly = signal(false);
  protected readonly searchText = signal('');
  protected readonly hasTextSearch = computed(() => !!this.searchText());
  protected readonly debugMode = signal(false);

  protected readonly selection = new SheetSelection();
  /** Every bulk action is for those who export whole pieces; a musician takes their own part. */
  protected readonly canSelect = inject(MyAccessService).showsFullExport;

  protected readonly instruments = this.instrumentCatalogue.instruments;
  protected readonly tags = signal<TagCount[]>([]);
  protected readonly activeFilterCount = computed(() => activeFilters(this.filters()).length);
  /** An empty favourites view with nothing else narrowing it: the caller has no favourites yet. */
  protected readonly noFavoritesYet = computed(
    () => this.favoritesOnly() && !this.searchText() && this.activeFilterCount() === 0,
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
  protected readonly collectionsDialogVisible = signal(false);
  protected readonly collectionsDialogSheetId = signal<string | null>(null);
  /** When that sheet was played, to mark the past setlists. */
  protected readonly collectionsDialogPerformances = signal<Performance[]>([]);

  protected readonly viewOptions = [
    { icon: 'pi pi-th-large', value: 'cards' },
    { icon: 'pi pi-list', value: 'list' },
  ];

  protected readonly sort = signal<SheetSort>(SHEET_SORTS[0]);
  protected readonly sortOptions = computed(() =>
    SHEET_SORTS.map((sort) => ({ label: this.t.t(`sheets.sort.${sort}`), value: sort })),
  );

  private readonly currentPage = signal(0);
  protected readonly rows = signal(ROWS_PER_PAGE[0]);
  protected readonly first = computed(() => this.currentPage() * this.rows());
  private readonly filtersTyped = new Subject<void>();
  private readonly loadRequests = new Subject<void>();
  /**
   * Filters of the latest data request, to skip reloads for edits that don't change them.
   * null after a failed request, so the next edit always reloads.
   */
  private requestedFilters: string | null = null;
  /** The state last read from or written to the address, to tell a change from outside from an own one. */
  private addressState = '';

  ngOnInit(): void {
    this.filtersTyped
      .pipe(debounceTime(300), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.applyFilters());

    // switchMap: a newer request cancels the in-flight one, so a slow stale response can't overwrite it
    this.loadRequests
      .pipe(
        switchMap(() =>
          this.fetchSheets().pipe(
            catchError(() => {
              this.requestedFilters = null;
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
    this.filters.set(state.filters);
    // The chip of a part count names its instrument
    if (state.filters.partCountRows.length) this.instrumentCatalogue.load();
    this.favoritesOnly.set(state.favoritesOnly);
    this.sort.set(state.sort);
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
      filters: this.filters(),
      ensembleId: this.ensembleId(),
      favoritesOnly: this.favoritesOnly(),
      sort: this.sort(),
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
      this.filters.update((filters) => ({ ...filters, letter: null }));
    }
    this.currentPage.set(0);
    this.loadData();
  }

  protected onSortChange(sort: SheetSort): void {
    this.sort.set(sort);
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

  protected toggleFavoritesOnly(): void {
    this.favoritesOnly.update((v) => !v);
    this.currentPage.set(0);
    this.loadData();
  }

  protected toggleFilterPanel(): void {
    this.filterPanelOpen.update((v) => !v);
    // What only the panel offers to choose from: loaded when it opens
    if (this.filterPanelOpen()) {
      this.instrumentCatalogue.load();
      this.api
        .getTags()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({ next: (tags) => this.tags.set(tags), error: () => {} });
    }
  }

  /** From the filter panel and the chips: typed numbers wait for a pause, choices apply at once. */
  protected onFiltersChange(filters: SheetFilters): void {
    const before = this.filters();
    const genreChanged = filters.genre !== before.genre;
    // The letters on offer are those of the genre's titles
    this.filters.set(genreChanged ? { ...filters, letter: null } : filters);
    if (genreChanged) this.loadAvailableLetters();
    if (
      filters.partCountRows !== before.partCountRows ||
      filters.minutesFrom !== before.minutesFrom ||
      filters.minutesTo !== before.minutesTo ||
      filters.notPlayedSince !== before.notPlayedSince
    ) {
      this.filtersTyped.next();
    } else {
      this.applyFilters();
    }
  }

  protected clearFilters(): void {
    this.filters.set(NO_FILTERS);
    this.loadAvailableLetters();
    this.applyFilters();
  }

  protected onLetterSelect(letter: string): void {
    this.filters.update((filters) => ({ ...filters, letter: filters.letter === letter ? null : letter }));
    this.applyFilters();
  }

  /** Loads the first page, unless the edit left the filters in effect as they were (a row not filled in yet). */
  private applyFilters(): void {
    if (JSON.stringify(filterRequest(this.filters())) === this.requestedFilters) return;
    this.currentPage.set(0);
    this.loadData();
  }

  private loadAvailableLetters(): void {
    this.api
      .getAvailableLetters(this.filters().genre ?? undefined)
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
    this.collectionsDialogPerformances.set([]);
    this.collectionsDialogVisible.set(true);
    this.loadDialogPerformances();
  }

  /** Also after the sheet joined or left a setlist, which may be a past one. */
  protected loadDialogPerformances(): void {
    const id = this.collectionsDialogSheetId();
    if (!id) return;
    this.api.getPerformances(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (performances) => {
          if (id === this.collectionsDialogSheetId()) this.collectionsDialogPerformances.set(performances);
        },
        error: () => this.collectionsDialogPerformances.set([]),
      });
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
            this.selection.drop(sheet.id!);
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
    this.selection.drop(this.selectedSheetId()!);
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
    } else {
      this.filters.update((filters) => ({ ...filters, coverage: [] }));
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
    return timeAgo(new Date(date), this.t.formatLocale()) ?? this.t.t('sheets.coverage.justNow');
  }

  protected loadData(): void {
    this.updateAddress();
    this.loading.set(true);
    this.loadRequests.next();
  }

  private fetchSheets() {
    const filters = filterRequest(this.filters());
    this.requestedFilters = JSON.stringify(filters);
    const query = this.searchText() || undefined;
    const sort = this.sort();
    return this.api.find({
      ...filters,
      page: this.currentPage(),
      size: this.rows(),
      query,
      ensemble: this.ensembleId() || undefined,
      favorite: this.favoritesOnly() || undefined,
      // A text search has its own order, best match first
      ...(!query &&
        sort !== SHEET_SORTS[0] && {
          sortBy: [sort.replace('-', '')],
          sortOrder: (sort.startsWith('-') ? 'DESC' : 'ASC') as SortOrder,
        }),
    });
  }
}
