import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { formatLocalDate } from '../../shared/utils/date.utils';
import { RouterLink } from '@angular/router';
import { TableModule } from '@openng/optimus-ui/table';
import { Dialog } from '@openng/optimus-ui/dialog';
import { Button } from '@openng/optimus-ui/button';
import { Tooltip } from '@openng/optimus-ui/tooltip';
import { Select } from '@openng/optimus-ui/select';
import { SelectButton } from '@openng/optimus-ui/selectbutton';
import { Paginator } from '@openng/optimus-ui/paginator';
import { Tag } from '@openng/optimus-ui/tag';
import { FormsModule } from '@angular/forms';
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
import { pieceCount } from './collection-pieces';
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
    FormsModule,
    TranslatePipe,
    CollectionForm,
    Tag,
  ],
  templateUrl: './collections.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Collections extends BaseCrudList<SheetCollection, SheetCollectionFilterRequest> {
  api: CrudApi<SheetCollection, SheetCollectionFilterRequest> = inject(CollectionsApiService);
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

  buildFilter = (): SheetCollectionFilterRequest => ({
    page: this.currentPage(),
    size: this.rows(),
    name: this.nameFilter || undefined,
    type: this.typeFilter() ?? undefined,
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

  protected clearFilters(): void {
    this.typeFilter.set(null);
    this.currentPage.set(0);
    this.loadData();
  }

  protected onViewModeChange(): void {
    this.layoutPref.setViewMode('collections', this.viewMode());
    this.currentPage.set(0);
    this.loadData();
  }

  protected readonly formatDate = formatLocalDate;

  protected piecesLabel(collection: SheetCollection): string {
    const count = pieceCount(collection);
    return this.t.t(count === 1 ? 'collections.piecesOne' : 'collections.pieces', { count });
  }
}
