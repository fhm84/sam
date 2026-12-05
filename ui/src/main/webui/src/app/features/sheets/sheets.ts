import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, OnInit, signal, ViewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { Subject, catchError, debounceTime, distinctUntilChanged, map, of, skip, switchMap } from 'rxjs';
import { TableLazyLoadEvent, TableModule } from '@openng/optimus-ui/table';
import { ConfirmDialog } from '@openng/optimus-ui/confirmdialog';
import { ConfirmationService, MenuItem, MessageService } from '@openng/optimus-ui/api';
import { Button } from '@openng/optimus-ui/button';
import { InputText } from '@openng/optimus-ui/inputtext';
import { IconField } from '@openng/optimus-ui/iconfield';
import { InputIcon } from '@openng/optimus-ui/inputicon';
import { SelectButton } from '@openng/optimus-ui/selectbutton';
import { Select } from '@openng/optimus-ui/select';
import { Badge } from '@openng/optimus-ui/badge';
import { Paginator } from '@openng/optimus-ui/paginator';
import { Drawer } from '@openng/optimus-ui/drawer';
import { Toolbar } from '@openng/optimus-ui/toolbar';
import { Tag } from '@openng/optimus-ui/tag';
import { Tooltip } from '@openng/optimus-ui/tooltip';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { TranslationService } from '../../core/translation.service';
import { LayoutPreferenceService } from '../../core/layout-preference.service';
import { EnsemblesApiService, InstrumentsApiService, SheetsApiService } from '../../core/api';
import {
  CoverageSnapshotSummary,
  Ensemble,
  EnsembleCoverageStatus,
  Genre,
  Instrument,
  SearchResultMetrics,
  SheetMusic,
  SheetMusicSearchResult,
} from '../../model/datamodels';
import { GENRES, PAGE_SIZE_LIMIT, STYLES } from '../../shared/constants';
import { Dialog } from '@openng/optimus-ui/dialog';
import { SheetDetail } from './sheet-detail';
import { SheetCollections } from './sheet-collections';
import { RowActions } from '../../shared/components/row-actions/row-actions';
import { AuthService } from '../../core/auth/auth.service';
import { PartCountFilter, PartCountRow, partCountParams } from './part-count-filter';

@Component({
  selector: 'app-sheets',
  imports: [
    TableModule,
    ConfirmDialog,
    RowActions,
    Button,
    InputText,
    IconField,
    InputIcon,
    SelectButton,
    Select,
    Badge,
    Paginator,
    FormsModule,
    TranslatePipe,
    SheetDetail,
    SheetCollections,
    Drawer,
    Dialog,
    Toolbar,
    Tag,
    Tooltip,
    PartCountFilter,
  ],
  providers: [ConfirmationService],
  templateUrl: './sheets.html',
  styleUrl: './sheets.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Sheets implements OnInit {
  private static readonly DRAWER_BREAKPOINT = '(min-width: 960px)';

  @ViewChild(SheetCollections) protected collectionsDialogPanel?: SheetCollections;

  protected readonly t = inject(TranslationService);
  protected readonly auth = inject(AuthService);
  private readonly api = inject(SheetsApiService);
  private readonly ensemblesApi = inject(EnsemblesApiService);
  private readonly instrumentsApi = inject(InstrumentsApiService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly layoutPref = inject(LayoutPreferenceService);

  protected readonly ALL_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

  protected readonly sheets = signal<SheetMusicSearchResult[]>([]);
  protected readonly totalRecords = signal(0);
  protected readonly loading = signal(true);
  protected readonly viewMode = signal<'list' | 'cards'>('cards');
  protected readonly filterPanelOpen = signal(false);
  protected readonly genreOptions = computed(() =>
    GENRES.map((g) => ({ label: this.t.t(`sheets.genres.${g}`), value: g })),
  );

  protected readonly styleOptions = computed(() =>
    STYLES.map((s) => ({ label: this.t.t(`sheets.styles.${s}`), value: s })),
  );

  protected readonly selectedGenre = signal<Genre | null>(null);
  protected readonly selectedLetter = signal<string | null>(null);
  protected readonly availableLetters = signal<string[]>([]);
  protected readonly hasTextSearch = signal(false);
  /** A tag from the URL (`?tag=`), set by the Explore page's tag cloud. */
  protected readonly tagFilter = signal<string | null>(null);
  /** Only the caller's own favourites (personal, ADR-0021). */
  protected readonly favoritesOnly = signal(false);
  /** Search text, as a signal for {@link noFavoritesYet}. */
  private readonly searchText = signal('');
  protected readonly debugMode = signal(false);

  // ── Part count filter ─────────────────────────────────
  protected readonly instruments = signal<Instrument[]>([]);
  protected readonly partCountRows = signal<PartCountRow[]>([]);
  private readonly partCounts = computed(() => partCountParams(this.partCountRows()));
  private instrumentsFetch: 'none' | 'pending' | 'done' = 'none';

  protected readonly activeFilterCount = computed(
    () => [this.selectedGenre(), this.selectedLetter()].filter(Boolean).length + this.partCounts().length,
  );
  /** An empty favourites view with nothing else narrowing it: the caller has no favourites yet. */
  protected readonly noFavoritesYet = computed(
    () => this.favoritesOnly() && !this.searchText() && !this.tagFilter() && this.activeFilterCount() === 0,
  );
  protected rows = 20;

  // ── Ensemble context ──────────────────────────────────
  protected readonly ensembles = signal<Ensemble[]>([]);
  protected readonly selectedEnsemble = signal<Ensemble | null>(null);
  protected readonly coverageStatus = signal<EnsembleCoverageStatus | null>(null);
  protected readonly coverageComputing = signal(false);

  protected detailDrawerVisible = false;
  protected selectedSheetId: string | null = null;
  protected collectionsDialogVisible = false;
  protected collectionsDialogSheetId: string | null = null;
  protected selectedSheetCoverage = signal<CoverageSnapshotSummary | null>(null);

  protected readonly viewOptions = [
    { icon: 'pi pi-th-large', value: 'cards' },
    { icon: 'pi pi-list', value: 'list' },
  ];

  protected currentPage = 0;
  private searchFilter = '';
  private readonly filterSubject = new Subject<string>();
  private readonly partCountsEdited = new Subject<void>();
  private readonly loadRequests = new Subject<void>();
  /**
   * Criteria of the latest data request, to skip reloads for edits that don't change them.
   * null after a failed request, so the next edit always reloads.
   */
  private requestedPartCounts: string | null = '';

  ngOnInit(): void {
    this.filterSubject
      .pipe(debounceTime(300), takeUntilDestroyed(this.destroyRef))
      .subscribe((value) => {
        this.searchFilter = value;
        this.searchText.set(value);
        this.hasTextSearch.set(!!value);
        if (value) {
          this.selectedLetter.set(null);
        }
        this.currentPage = 0;
        this.loadData();
      });

    this.partCountsEdited
      .pipe(debounceTime(300), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        if (this.partCounts().join('|') !== this.requestedPartCounts) {
          this.currentPage = 0;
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
        }
        this.loading.set(false);
      });

    // A stored "explore" (once a view mode here, now a page of its own) falls back to the cards
    this.viewMode.set(this.layoutPref.getViewMode('sheets', ['list', 'cards'] as const, 'cards'));
    this.tagFilter.set(this.route.snapshot.queryParamMap.get('tag'));
    // Later changes of the tag in the URL (back/forward, clearing it); the first one is loaded below
    this.route.queryParamMap
      .pipe(
        map((params) => params.get('tag')),
        distinctUntilChanged(),
        skip(1),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((tag) => {
        this.tagFilter.set(tag);
        this.currentPage = 0;
        this.loadData();
      });
    this.loadAvailableLetters();
    this.loadData();
    this.loadEnsembles();
  }

  /** Only the part count filter needs the instruments, so they are fetched on the panel's first opening. */
  private loadInstruments(): void {
    if (this.instrumentsFetch !== 'none') return;
    this.instrumentsFetch = 'pending';
    this.instrumentsApi
      // Members filter by part count too: no larger than their limit
      .find({ size: PAGE_SIZE_LIMIT })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => {
          this.instruments.set(page.data ?? []);
          this.instrumentsFetch = 'done';
        },
        // The next opening of the panel tries again
        error: () => (this.instrumentsFetch = 'none'),
      });
  }

  protected onLazyLoad(event: TableLazyLoadEvent): void {
    this.currentPage = (event.first ?? 0) / (event.rows ?? this.rows);
    this.rows = event.rows ?? this.rows;
    this.loadData();
  }

  protected onPageChange(event: { first?: number; rows?: number }): void {
    this.currentPage = (event.first ?? 0) / (event.rows ?? this.rows);
    this.rows = event.rows ?? this.rows;
    this.loadData();
  }

  protected onFilter(event: Event): void {
    this.filterSubject.next((event.target as HTMLInputElement).value);
  }

  protected toggleDebugMode(): void {
    this.debugMode.update((v) => !v);
  }

  protected formatScore(rank: number): string {
    return Math.min(Math.round(rank * 100), 100) + '%';
  }

  protected scoreSeverity(rank: number): 'good' | 'fair' | 'low' {
    if (rank >= 0.4) return 'good';
    if (rank >= 0.15) return 'fair';
    return 'low';
  }

  protected pct(val: number | undefined): string {
    return Math.round((val ?? 0) * 100) + '%';
  }

  protected metricsTooltip(m: SearchResultMetrics): string {
    const rows: [string, string][] = [
      ['FTS rank', m.ftsRank?.toFixed(3) ?? '–'],
      ['Title', this.pct(m.titleSimilarity)],
      ['Composer', this.pct(m.composerSimilarity)],
      ['Phonetic', m.phoneticMatch ? '✓' : '–'],
    ];
    const rowsHtml = rows
      .map(
        ([k, v]) =>
          `<div style="display:flex;justify-content:space-between;gap:1.5rem">` +
          `<span style="opacity:.65">${k}</span><strong>${v}</strong></div>`,
      )
      .join('');
    return `<div style="font-family:monospace;font-size:.75rem;line-height:1.7">${rowsHtml}</div>`;
  }

  protected coverageTooltip(c: CoverageSnapshotSummary): string {
    if (!c.details?.length) return '';
    const cells = c.details
      .map((d) => {
        const scoreColor = d.missingRequired
          ? '#e53e3e'
          : (d.score ?? 0) >= 0.85
            ? '#38a169'
            : (d.score ?? 0) > 0
              ? '#d97706'
              : '#718096';
        return (
          `<span style="opacity:.75;padding-right:1.5rem">${d.voiceLabel ?? '?'}</span>` +
          `<strong style="color:${scoreColor}">${d.missingRequired ? '✗' : this.pct(d.score)}</strong>`
        );
      })
      .join('');
    return (
      `<div style="display:grid;grid-template-columns:1fr auto;align-items:center;` +
      `font-family:monospace;font-size:.73rem;line-height:1.9">${cells}</div>`
    );
  }

  protected onViewModeChange(): void {
    this.layoutPref.setViewMode('sheets', this.viewMode());
    this.currentPage = 0;
    this.loadData();
  }

  /** Drops the tag from the URL; the query param subscription reloads the list. */
  protected clearTagFilter(): void {
    this.router.navigate([], { relativeTo: this.route, queryParams: { tag: null }, queryParamsHandling: 'merge' });
  }

  protected toggleFavoritesOnly(): void {
    this.favoritesOnly.update((v) => !v);
    this.currentPage = 0;
    this.loadData();
  }

  protected toggleFilterPanel(): void {
    this.filterPanelOpen.update((v) => !v);
    if (this.filterPanelOpen()) {
      this.loadInstruments();
    }
  }

  protected onGenreChange(genre: Genre | null): void {
    this.selectedGenre.set(genre);
    this.selectedLetter.set(null);
    this.currentPage = 0;
    this.loadAvailableLetters();
    this.loadData();
  }

  protected clearFilters(): void {
    this.selectedGenre.set(null);
    this.selectedLetter.set(null);
    this.partCountRows.set([]);
    this.currentPage = 0;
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
    this.currentPage = 0;
    this.loadData();
  }

  private loadAvailableLetters(): void {
    this.api
      .getAvailableLetters(this.selectedGenre() ?? undefined)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((letters) => this.availableLetters.set(letters));
  }

  protected openNew(): void {
    this.router.navigate(['/sheets/new']);
  }

  protected openEdit(sheet: SheetMusic): void {
    this.router.navigate(['/sheets', sheet.id, 'edit']);
  }

  protected openCollectionsDialog(sheet: SheetMusicSearchResult, event: MouseEvent): void {
    event.stopPropagation();
    this.collectionsDialogSheetId = sheet.id ?? null;
    this.collectionsDialogVisible = true;
  }

  protected confirmDelete(sheet: SheetMusic): void {
    this.confirmationService.confirm({
      message: this.t.t('sheets.delete.confirm').replace('{title}', sheet.title),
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

  protected rowMenuItems(sheet: SheetMusicSearchResult): MenuItem[] {
    return [
      { label: this.t.t('common.addToCollection'), icon: 'pi pi-folder-plus', command: (e) => this.openCollectionsDialog(sheet, e.originalEvent as MouseEvent) },
      { label: this.t.t('sheets.edit'), icon: 'pi pi-pencil', command: () => this.openEdit(sheet) },
      { label: this.t.t('common.delete'), icon: 'pi pi-trash', styleClass: 'row-menu-danger', command: () => this.confirmDelete(sheet) },
    ];
  }

  protected openDetail(sheet: SheetMusicSearchResult): void {
    if (window.matchMedia(Sheets.DRAWER_BREAKPOINT).matches) {
      this.selectedSheetId = sheet.id!;
      this.selectedSheetCoverage.set(sheet.coverage ?? null);
      this.detailDrawerVisible = true;
    } else {
      this.router.navigate(['/sheets', sheet.id]);
    }
  }

  protected onDetailEdit(sheet: SheetMusic): void {
    this.router.navigate(['/sheets', sheet.id, 'edit']);
  }

  protected onDetailDeleted(): void {
    this.detailDrawerVisible = false;
    this.selectedSheetId = null;
    this.loadData();
  }

  protected toggleFavorite(sheet: SheetMusicSearchResult, event: Event): void {
    event.stopPropagation();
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
    this.ensemblesApi.find({ size: 200 }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe((res) => this.ensembles.set(res.data ?? []));
  }

  protected onEnsembleChange(ensemble: Ensemble | null): void {
    this.selectedEnsemble.set(ensemble ?? null);
    this.coverageStatus.set(null);
    this.currentPage = 0;
    if (ensemble?.id) {
      this.loadCoverageStatus(ensemble.id);
    }
    this.loadData();
  }

  private loadCoverageStatus(ensembleId: string): void {
    this.ensemblesApi.getCoverageStatus(ensembleId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (status) => this.coverageStatus.set(status),
      error: () => this.coverageStatus.set({}),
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

  protected totalAttachments(sheet: SheetMusic): number {
    const sheetLevel = sheet.attachments?.length ?? 0;
    const instrLevel = (sheet.instrumentations ?? []).reduce(
      (sum, i) => sum + (i.attachments?.length ?? 0),
      0,
    );
    return sheetLevel + instrLevel;
  }

  protected attachmentTooltip(sheet: SheetMusic): string {
    const sheetLevel = sheet.attachments?.length ?? 0;
    const instrLevel = (sheet.instrumentations ?? []).reduce(
      (sum, i) => sum + (i.attachments?.length ?? 0),
      0,
    );
    if (sheetLevel === 0 && instrLevel === 0) return '';
    const parts: string[] = [];
    if (sheetLevel > 0)
      parts.push(this.t.t('sheets.columns.attachmentsTooltip.sheetLevel').replace('{{count}}', String(sheetLevel)));
    if (instrLevel > 0)
      parts.push(this.t.t('sheets.columns.attachmentsTooltip.instrLevel').replace('{{count}}', String(instrLevel)));
    return parts.join(', ');
  }

  protected formatComputedAt(date: Date | string | null | undefined): string {
    if (!date) return '';
    const d = new Date(date as string);
    const diff = Math.floor((Date.now() - d.getTime()) / 1000);
    if (diff < 60) return 'just now';
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return `${Math.floor(diff / 86400)}d ago`;
  }

  private loadData(): void {
    this.loading.set(true);
    this.loadRequests.next();
  }

  private fetchSheets() {
    const partCounts = this.partCounts();
    this.requestedPartCounts = partCounts.join('|');
    return this.api.find({
      page: this.currentPage,
      size: this.rows,
      query: this.searchFilter || undefined,
      genre: this.selectedGenre() || undefined,
      titleStartsWith: this.selectedLetter() || undefined,
      ensemble: this.selectedEnsemble()?.id || undefined,
      tag: this.tagFilter() || undefined,
      favorite: this.favoritesOnly() || undefined,
      partCounts: partCounts.length ? partCounts : undefined,
    });
  }
}
