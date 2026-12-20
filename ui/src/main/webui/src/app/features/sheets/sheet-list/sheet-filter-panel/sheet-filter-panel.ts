import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Select } from '@openng/optimus-ui/select';

import { TranslationService } from '../../../../core/translation.service';
import { Genre, Instrument } from '../../../../model/datamodels';
import { GENRES } from '../../../../shared/constants';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { PartCountFilter, PartCountRow } from '../../part-count-filter';

/** The sheet list's extra filters: genre and part counts. The page holds their state and loads. */
@Component({
  selector: 'app-sheet-filter-panel',
  imports: [FormsModule, Select, PartCountFilter, TranslatePipe],
  templateUrl: './sheet-filter-panel.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SheetFilterPanel {
  protected readonly t = inject(TranslationService);

  readonly genre = input<Genre | null>(null);
  readonly instruments = input<Instrument[]>([]);
  readonly partCountRows = input<PartCountRow[]>([]);
  /** Filters in effect, the letter included: "clear" shows when there is one. */
  readonly activeFilterCount = input(0);

  readonly genreChange = output<Genre | null>();
  readonly partCountRowsChange = output<PartCountRow[]>();
  readonly clear = output<void>();

  protected readonly genreOptions = computed(() =>
    GENRES.map((g) => ({ label: this.t.t(`sheets.genres.${g}`), value: g })),
  );
}
