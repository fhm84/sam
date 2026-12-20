import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { AutoComplete, AutoCompleteCompleteEvent } from '@openng/optimus-ui/autocomplete';
import { MenuItem } from '@openng/optimus-ui/api';
import { TableModule } from '@openng/optimus-ui/table';
import { Dialog } from '@openng/optimus-ui/dialog';
import { Button } from '@openng/optimus-ui/button';
import { Tooltip } from '@openng/optimus-ui/tooltip';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { PersonsApiService } from '../../core/api';
import { AuthService } from '../../core/auth/auth.service';
import { Person, PersonFilterRequest } from '../../model/datamodels';
import { BaseCrudList } from '../../shared/base/base-crud-list';
import { CrudApi } from '../../shared/base/crud-api.interface';
import { RowActions } from '../../shared/components/row-actions/row-actions';
import { PersonForm } from './person-form';
import { PageHeader } from '../../shared/components/page-header/page-header';
import { SearchInput } from '../../shared/components/search-input/search-input';

@Component({
  selector: 'app-persons',
  imports: [
    PageHeader,
    SearchInput,
    TableModule,
    Dialog,
    RowActions,
    Button,
    Tooltip,
    TranslatePipe,
    PersonForm,
    FormsModule,
    AutoComplete,
  ],
  templateUrl: './persons.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Persons extends BaseCrudList<Person, PersonFilterRequest> {
  api: CrudApi<Person, PersonFilterRequest> = inject(PersonsApiService);
  protected readonly auth = inject(AuthService);
  translationPrefix = 'persons';
  getItemId = (p: Person) => p.id!;
  getItemName = (p: Person) => p.name;
  buildFilter = (): PersonFilterRequest => ({
    page: this.currentPage,
    size: this.rows,
    name: this.nameFilter || undefined,
  });

  private readonly personsApi = inject(PersonsApiService);

  // ── Merge a duplicate into another person ─────────────
  protected readonly mergeSource = signal<Person | null>(null);
  protected mergeTarget: Person | null = null;
  protected readonly mergeSuggestions = signal<Person[]>([]);
  protected readonly merging = signal(false);
  /**
   * Counts opened and closed merge dialogs. A merge only finishes the dialog it started in: one
   * still running after Cancel must not close the next person's dialog or block its button.
   */
  private mergeDialog = 0;

  protected override rowMenuItems(item: Person): MenuItem[] {
    return [
      ...super.rowMenuItems(item),
      { label: this.t.t('persons.merge.action'), icon: 'pi pi-arrow-right-arrow-left', command: () => this.openMerge(item) },
    ];
  }

  protected openMerge(person: Person): void {
    this.mergeDialog++;
    this.merging.set(false);
    this.mergeTarget = null;
    this.mergeSuggestions.set([]);
    this.mergeSource.set(person);
  }

  protected closeMerge(): void {
    this.mergeDialog++;
    this.merging.set(false);
    this.mergeSource.set(null);
  }

  protected onMergeSearch(event: AutoCompleteCompleteEvent): void {
    const source = this.mergeSource();
    this.personsApi.find({ name: event.query.trim() || undefined, size: 20 })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((res) => this.mergeSuggestions.set((res.data ?? []).filter((p) => p.id !== source?.id)));
  }

  protected merge(): void {
    const source = this.mergeSource();
    const target = this.mergeTarget;
    if (!source || !target) return;
    const dialog = this.mergeDialog;
    const stillOpen = () => dialog === this.mergeDialog;
    this.merging.set(true);
    this.personsApi.mergeInto(source.id!, target.id!)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        // The merge happened even if its dialog was closed meanwhile: report it and reload
        next: () => {
          if (stillOpen()) this.closeMerge();
          this.messageService.add({
            severity: 'success',
            summary: this.t.t('persons.merge.success').replace('{source}', source.name).replace('{target}', target.name),
          });
          this.loadData();
        },
        error: () => {
          if (stillOpen()) this.merging.set(false);
        },
      });
  }
}
