import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { TableModule } from '@openng/optimus-ui/table';
import { Dialog } from '@openng/optimus-ui/dialog';
import { ConfirmDialog } from '@openng/optimus-ui/confirmdialog';
import { ConfirmationService } from '@openng/optimus-ui/api';
import { Button } from '@openng/optimus-ui/button';
import { Tooltip } from '@openng/optimus-ui/tooltip';
import { InputText } from '@openng/optimus-ui/inputtext';
import { IconField } from '@openng/optimus-ui/iconfield';
import { InputIcon } from '@openng/optimus-ui/inputicon';
import { Select } from '@openng/optimus-ui/select';
import { SelectButton } from '@openng/optimus-ui/selectbutton';
import { Paginator } from '@openng/optimus-ui/paginator';
import { Toolbar } from '@openng/optimus-ui/toolbar';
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


@Component({
  selector: 'app-collections',
  imports: [
    TableModule,
    Dialog,
    ConfirmDialog,
    RowActions,
    Button,
    Tooltip,
    InputText,
    IconField,
    InputIcon,
    Select,
    SelectButton,
    Paginator,
    FormsModule,
    TranslatePipe,
    CollectionForm,
    Toolbar,
    Tag,
  ],
  providers: [ConfirmationService],
  templateUrl: './collections.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Collections extends BaseCrudList<SheetCollection, SheetCollectionFilterRequest> {
  api: CrudApi<SheetCollection, SheetCollectionFilterRequest> = inject(CollectionsApiService);
  protected readonly auth = inject(AuthService);
  private readonly myAccess = inject(MyAccessService);

  /** Librarian and admin, and conductors (for their ensembles' collections). */
  protected readonly canCreate = computed(() => this.auth.canWrite() || this.myAccess.isConductor());

  protected canEdit(collection: SheetCollection): boolean {
    return mayEditCollection(collection, this.auth.canWrite(), this.myAccess.conductorOf());
  }
  private readonly layoutPref = inject(LayoutPreferenceService);
  private readonly router = inject(Router);
  translationPrefix = 'collections';
  getItemId = (c: SheetCollection) => c.id!;
  getItemName = (c: SheetCollection) => c.name;
  protected readonly typeFilter = signal<CollectionType | null>(null);

  protected readonly typeFilterOptions: { value: CollectionType }[] = [
    { value: 'FOLDER' },
    { value: 'SETLIST' },
  ];

  buildFilter = (): SheetCollectionFilterRequest => ({
    page: this.currentPage,
    size: this.rows,
    name: this.nameFilter || undefined,
    type: this.typeFilter() ?? undefined,
  });

  protected readonly viewMode = signal<'list' | 'cards'>('cards');

  protected readonly viewOptions = [
    { icon: 'pi pi-th-large', value: 'cards' },
    { icon: 'pi pi-list', value: 'list' },
  ];

  protected onPageChange(event: { first?: number; rows?: number }): void {
    this.currentPage = (event.first ?? 0) / (event.rows ?? this.rows);
    this.rows = event.rows ?? this.rows;
    this.loadData();
  }

  protected override init(): void {
    this.viewMode.set(this.layoutPref.getViewMode('collections'));
    this.loadData();
  }

  protected onTypeFilterChange(value: CollectionType | null): void {
    this.typeFilter.set(value ?? null);
    this.currentPage = 0;
    this.loadData();
  }

  protected clearFilters(): void {
    this.typeFilter.set(null);
    this.currentPage = 0;
    this.loadData();
  }

  protected onViewModeChange(): void {
    this.layoutPref.setViewMode('collections', this.viewMode());
    this.currentPage = 0;
    this.loadData();
  }

  protected navigateToDetail(collection: SheetCollection): void {
    this.router.navigate(['/collections', collection.id]);
  }

  protected formatDate(date?: Date): string {
    if (!date) return '';
    const d = new Date(date);
    return d.toLocaleDateString();
  }
}
