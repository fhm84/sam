import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { TableModule } from '@openng/optimus-ui/table';
import { Dialog } from '@openng/optimus-ui/dialog';
import { Button } from '@openng/optimus-ui/button';
import { Tooltip } from '@openng/optimus-ui/tooltip';
import { Select } from '@openng/optimus-ui/select';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { InstrumentsApiService } from '../../core/api';
import { InstrumentOptionsService } from '../../core/instrument-options.service';
import { Instrument, InstrumentFilterRequest, InstrumentTransposing } from '../../model/datamodels';
import { BaseCrudList } from '../../shared/base/base-crud-list';
import { CrudApi } from '../../shared/base/crud-api.interface';
import { RowActions } from '../../shared/components/row-actions/row-actions';
import { InstrumentForm } from './instrument-form';
import { PageHeader } from '../../shared/components/page-header/page-header';
import { SearchInput } from '../../shared/components/search-input/search-input';

@Component({
  selector: 'app-instruments',
  imports: [
    PageHeader,
    SearchInput,
    TableModule,
    Dialog,
    RowActions,
    Button,
    Tooltip,
    Select,
    FormsModule,
    TranslatePipe,
    InstrumentForm,
  ],
  templateUrl: './instruments.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Instruments extends BaseCrudList<Instrument, InstrumentFilterRequest> {
  api: CrudApi<Instrument, InstrumentFilterRequest> = inject(InstrumentsApiService);
  private readonly instrumentCatalogue = inject(InstrumentOptionsService);
  translationPrefix = 'instruments';
  getItemId = (i: Instrument) => i.id!;
  getItemName = (i: Instrument) => i.name;
  protected readonly transpositionFilter = signal<InstrumentTransposing | null>(null);
  protected readonly transpositionOptions: InstrumentTransposing[] = ['C', 'Db', 'D', 'Eb', 'F', 'G', 'A', 'Ab', 'Bb'];

  buildFilter = (): InstrumentFilterRequest => ({
    page: this.currentPage(),
    size: this.rows(),
    name: this.nameFilter || undefined,
    transposition: this.transpositionFilter() ?? undefined,
  });

  // The selects elsewhere in the app show the change without a reload
  protected override onChanged(): void {
    this.instrumentCatalogue.refresh();
  }

  protected onTranspositionFilterChange(value: InstrumentTransposing | null): void {
    this.transpositionFilter.set(value ?? null);
    this.currentPage.set(0);
    this.loadData();
  }

  protected clearFilters(): void {
    this.transpositionFilter.set(null);
    this.currentPage.set(0);
    this.loadData();
  }
}
