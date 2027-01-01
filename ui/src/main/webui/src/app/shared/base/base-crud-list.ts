import { DestroyRef, Directive, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TableLazyLoadEvent } from '@openng/optimus-ui/table';
import { ConfirmationService, MenuItem, MessageService } from '@openng/optimus-ui/api';
import { TranslationService } from '../../core/translation.service';
import { PaginationRequest } from '../../model/datamodels';
import { CrudApi } from './crud-api.interface';

@Directive()
export abstract class BaseCrudList<T, F extends PaginationRequest> implements OnInit {
  protected readonly t = inject(TranslationService);
  protected readonly confirmationService = inject(ConfirmationService);
  protected readonly messageService = inject(MessageService);
  protected readonly destroyRef = inject(DestroyRef);

  protected readonly items = signal<T[]>([]);
  protected readonly totalRecords = signal(0);
  protected readonly loading = signal(true);
  protected readonly rows = signal(10);

  /** Menu items for the mobile row-actions kebab (`<app-row-actions>`); override to add more than edit/delete. */
  protected rowMenuItems(item: T): MenuItem[] {
    return [
      { label: this.t.t(`${this.translationPrefix}.edit`), icon: 'pi pi-pencil', command: () => this.openEdit(item) },
      { label: this.t.t('common.delete'), icon: 'pi pi-trash', styleClass: 'row-menu-danger', command: () => this.confirmDelete(item) },
    ];
  }

  protected readonly dialogVisible = signal(false);
  protected readonly editingItem = signal<T | null>(null);

  protected readonly currentPage = signal(0);
  protected nameFilter = '';

  abstract api: CrudApi<T, F>;
  abstract translationPrefix: string;
  abstract getItemId(item: T): string;
  abstract getItemName(item: T): string;
  abstract buildFilter(): F;

  ngOnInit(): void {
    this.init();
  }

  protected init(): void {}

  protected onLazyLoad(event: TableLazyLoadEvent): void {
    this.currentPage.set((event.first ?? 0) / (event.rows ?? this.rows()));
    this.rows.set(event.rows ?? this.rows());
    this.loadData();
  }

  /** From `<app-search-input (queryChange)>`, which already waits for typing to pause. */
  protected onSearch(value: string): void {
    this.nameFilter = value;
    this.currentPage.set(0);
    this.loadData();
  }

  protected openNew(): void {
    this.editingItem.set(null);
    this.dialogVisible.set(true);
  }

  protected openEdit(item: T): void {
    this.editingItem.set({ ...item });
    this.dialogVisible.set(true);
  }

  protected confirmDelete(item: T): void {
    this.confirmationService.confirm({
      message: this.t.t(`${this.translationPrefix}.delete.confirm`, { name: this.getItemName(item) }),
      header: this.t.t(`${this.translationPrefix}.delete.header`),
      icon: 'pi pi-exclamation-triangle',
      acceptButtonStyleClass: 'p-button-danger',
      accept: () => this.deleteItem(item),
    });
  }

  /** Deletes without asking: `confirmDelete` does that. */
  protected deleteItem(item: T): void {
    this.api.delete(this.getItemId(item)).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.messageService.add({
          severity: 'success',
          summary: this.t.t(`${this.translationPrefix}.messages.deleted`),
        });
        this.onChanged();
        this.loadData();
      },
      error: () => {},
    });
  }

  protected onSaved(): void {
    this.dialogVisible.set(false);
    const key = this.editingItem()
      ? `${this.translationPrefix}.messages.updated`
      : `${this.translationPrefix}.messages.created`;
    this.messageService.add({ severity: 'success', summary: this.t.t(key) });
    this.onChanged();
    this.loadData();
  }

  /** Called after an item was created, updated or deleted, before the list reloads. */
  protected onChanged(): void {}

  protected loadData(): void {
    this.loading.set(true);
    this.api.find(this.buildFilter()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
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
