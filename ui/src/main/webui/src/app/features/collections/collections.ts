import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TableModule } from '@openng/optimus-ui/table';
import { Dialog } from '@openng/optimus-ui/dialog';
import { Button } from '@openng/optimus-ui/button';
import { Tooltip } from '@openng/optimus-ui/tooltip';
import { Select } from '@openng/optimus-ui/select';
import { SelectButton } from '@openng/optimus-ui/selectbutton';
import { Paginator } from '@openng/optimus-ui/paginator';
import { Tag } from '@openng/optimus-ui/tag';
import { Checkbox } from '@openng/optimus-ui/checkbox';
import { MenuItem } from '@openng/optimus-ui/api';
import { FormsModule } from '@angular/forms';
import { LocalDatePipe } from '../../shared/pipes/format.pipes';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { LayoutPreferenceService } from '../../core/layout-preference.service';
import { CollectionsApiService } from '../../core/api';
import { CollectionType, SheetCollection, SheetCollectionFilterRequest } from '../../model/datamodels';
import { BaseCrudList } from '../../shared/base/base-crud-list';
import { CrudApi } from '../../shared/base/crud-api.interface';
import { RowActions } from '../../shared/components/row-actions/row-actions';
import { CollectionForm } from './collection-form';
import { AuthService } from '../../core/auth/auth.service';
import { MyAccessService } from '../../core/auth/my-access.service';
import { mayEditCollection } from './collection-access';
import { isPerformance, pieceCount } from './collection-pieces';
import { CopyCollectionDialog } from './copy-collection-dialog/copy-collection-dialog';
import { GemaSetlistsDialog } from './gema-setlists-dialog/gema-setlists-dialog';
import { PageHeader } from '../../shared/components/page-header/page-header';
import { SearchInput } from '../../shared/components/search-input/search-input';


@Component({
  selector: 'app-collections',
  imports: [
    RouterLink,
    PageHeader,
    SearchInput,
    TableModule,
    Dialog,
    RowActions,
    Button,
    Tooltip,
    Select,
    SelectButton,
    Paginator,
    Checkbox,
    FormsModule,
    TranslatePipe,
    LocalDatePipe,
    CollectionForm,
    CopyCollectionDialog,
    GemaSetlistsDialog,
    Tag,
  ],
  templateUrl: './collections.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Collections extends BaseCrudList<SheetCollection, SheetCollectionFilterRequest> {
  private readonly collectionsApi = inject(CollectionsApiService);
  api: CrudApi<SheetCollection, SheetCollectionFilterRequest> = this.collectionsApi;
  protected readonly auth = inject(AuthService);
  private readonly myAccess = inject(MyAccessService);

  /** Librarian and admin, and conductors (for their ensembles' collections). */
  protected readonly canCreate = this.myAccess.managesCollections;

  protected canEdit(collection: SheetCollection): boolean {
    return mayEditCollection(collection, this.auth.canWrite(), this.myAccess.conductorOf());
  }
  private readonly layoutPref = inject(LayoutPreferenceService);
  translationPrefix = 'collections';
  getItemId = (c: SheetCollection) => c.id!;
  getItemName = (c: SheetCollection) => c.name;
  protected readonly typeFilter = signal<CollectionType | null>(null);

  protected readonly typeFilterOptions: { value: CollectionType }[] = [
    { value: 'FOLDER' },
    { value: 'SETLIST' },
  ];

  /** The archived collections instead of the others. */
  protected readonly archivedOnly = signal(false);

  buildFilter = (): SheetCollectionFilterRequest => ({
    page: this.currentPage(),
    size: this.rows(),
    name: this.nameFilter || undefined,
    type: this.typeFilter() ?? undefined,
    archived: this.archivedOnly() || undefined,
  });

  protected readonly viewMode = signal<'list' | 'cards'>('cards');

  protected readonly viewOptions = [
    { icon: 'pi pi-th-large', value: 'cards' },
    { icon: 'pi pi-list', value: 'list' },
  ];

  protected onPageChange(event: { first?: number; rows?: number }): void {
    this.currentPage.set((event.first ?? 0) / (event.rows ?? this.rows()));
    this.rows.set(event.rows ?? this.rows());
    this.loadData();
  }

  protected override init(): void {
    this.viewMode.set(this.layoutPref.getViewMode('collections'));
    this.loadData();
  }

  protected onTypeFilterChange(value: CollectionType | null): void {
    this.typeFilter.set(value ?? null);
    this.currentPage.set(0);
    this.loadData();
  }

  protected onArchivedOnlyChange(value: boolean): void {
    this.archivedOnly.set(value);
    this.currentPage.set(0);
    this.loadData();
  }

  /** The GEMA setlists of a period, for the librarian and the admin. */
  protected readonly gemaDialogVisible = signal(false);

  // ── Copy ───────────────────────────────────────────────
  protected readonly copyDialogVisible = signal(false);
  protected readonly copying = signal<SheetCollection | null>(null);

  protected openCopy(collection: SheetCollection): void {
    this.copying.set(collection);
    this.copyDialogVisible.set(true);
  }

  // ── Delete ─────────────────────────────────────────────
  /** A past setlist about to be deleted: its own dialog says what goes with it and offers archiving. */
  protected readonly deletingPerformance = signal<SheetCollection | null>(null);

  protected override confirmDelete(collection: SheetCollection): void {
    if (isPerformance(collection)) {
      this.deletingPerformance.set(collection);
    } else {
      super.confirmDelete(collection);
    }
  }

  protected deletePerformance(collection: SheetCollection): void {
    this.deletingPerformance.set(null);
    this.deleteItem(collection);
  }

  protected archivePerformance(collection: SheetCollection): void {
    this.deletingPerformance.set(null);
    this.setArchived(collection, true);
  }

  protected setArchived(collection: SheetCollection, archived: boolean): void {
    this.collectionsApi
      .setArchived(collection.id!, archived)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.messageService.add({
            severity: 'success',
            summary: this.t.t(archived ? 'collections.archive.archived' : 'collections.archive.restored', {
              name: collection.name,
            }),
          });
          // It was the last one on its page
          if (this.items().length === 1 && this.currentPage() > 0) this.currentPage.update((page) => page - 1);
          this.loadData();
        },
        error: () => {},
      });
  }

  protected override rowMenuItems(collection: SheetCollection): MenuItem[] {
    const [edit, remove] = super.rowMenuItems(collection);
    const archived = !!collection.archived;
    return [
      edit,
      ...(collection.type === 'SETLIST'
        ? [{ label: this.t.t('collections.copy.title'), icon: 'pi pi-copy', command: () => this.openCopy(collection) }]
        : []),
      {
        label: this.t.t(archived ? 'collections.archive.restore' : 'collections.archive.action'),
        icon: archived ? 'pi pi-undo' : 'pi pi-box',
        command: () => this.setArchived(collection, !archived),
      },
      remove,
    ];
  }

  protected clearFilters(): void {
    this.typeFilter.set(null);
    this.archivedOnly.set(false);
    this.currentPage.set(0);
    this.loadData();
  }

  protected onViewModeChange(): void {
    this.layoutPref.setViewMode('collections', this.viewMode());
    this.currentPage.set(0);
    this.loadData();
  }

  protected readonly pieceCount = pieceCount;
  protected readonly emptyKey = computed(() => (this.archivedOnly() ? 'collections.archive.empty' : 'collections.empty'));

  protected piecesLabel(collection: SheetCollection): string {
    const count = pieceCount(collection);
    return this.t.t(count === 1 ? 'collections.piecesOne' : 'collections.pieces', { count });
  }
}
