import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Checkbox } from '@openng/optimus-ui/checkbox';
import { DatePicker } from '@openng/optimus-ui/datepicker';
import { InputNumber } from '@openng/optimus-ui/inputnumber';
import { MultiSelect } from '@openng/optimus-ui/multiselect';
import { Select } from '@openng/optimus-ui/select';
import { Tooltip } from '@openng/optimus-ui/tooltip';

import { TranslationService } from '../../../../core/translation.service';
import { Instrument, TagCount } from '../../../../model/datamodels';
import { COVERAGE_STATUSES, DIFFICULTY_LEVELS, GENRES } from '../../../../shared/constants';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { fromLocalDateString, toLocalDateString } from '../../../../shared/utils/date.utils';
import { PartCountFilter } from '../../part-count-filter';
import { SheetFilters } from '../sheet-filters';

/** The sheet list's extra filters. The page holds their state and loads. */
@Component({
  selector: 'app-sheet-filter-panel',
  imports: [FormsModule, Checkbox, DatePicker, InputNumber, MultiSelect, Select, Tooltip, PartCountFilter, TranslatePipe],
  templateUrl: './sheet-filter-panel.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SheetFilterPanel {
  protected readonly t = inject(TranslationService);

  readonly filters = input.required<SheetFilters>();
  readonly instruments = input<Instrument[]>([]);
  readonly tags = input<TagCount[]>([]);
  /** An ensemble is chosen: its coverage can be filtered by. */
  readonly hasEnsemble = input(false);

  readonly filtersChange = output<SheetFilters>();

  protected readonly genreOptions = computed(() =>
    GENRES.map((g) => ({ label: this.t.t(`sheets.genres.${g}`), value: g })),
  );
  protected readonly difficultyOptions = computed(() =>
    DIFFICULTY_LEVELS.map((d) => ({ label: this.t.t(`sheets.difficultyLevels.${d}`), value: d })),
  );
  protected readonly coverageOptions = computed(() =>
    COVERAGE_STATUSES.map((c) => ({ label: this.t.t(`sheets.coverage.status.${c}`), value: c })),
  );
  /** The archive's tags, and those of the address that no sheet carries any more. */
  protected readonly tagOptions = computed(() => {
    const options = this.tags().map(({ tag, count }) => ({ label: `${tag} (${count})`, value: tag! }));
    const unknown = this.filters().tags.filter((tag) => !options.some((o) => o.value === tag));
    return [...unknown.map((tag) => ({ label: tag, value: tag })), ...options];
  });

  /** The same `Date` for as long as the day is the same: another one makes the picker rewrite what is being typed. */
  protected readonly notPlayedSince = linkedSignal<string | null, Date | null>({
    source: () => this.filters().notPlayedSince,
    computation: (day, previous) =>
      previous?.value && toLocalDateString(previous.value) === day ? previous.value : fromLocalDateString(day),
  });

  protected changeNotPlayedSince(date: Date | null): void {
    this.notPlayedSince.set(date);
    this.change({ notPlayedSince: date && toLocalDateString(date) });
  }

  protected change(change: Partial<SheetFilters>): void {
    this.filtersChange.emit({ ...this.filters(), ...change });
  }
}
