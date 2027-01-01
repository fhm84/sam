import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import { TranslationService } from '../../../../core/translation.service';
import { Instrument } from '../../../../model/datamodels';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { formatDate } from '../../../../shared/utils/date.utils';
import { instrumentLabel } from '../../../../shared/utils/format.utils';
import { COMPARISON_SIGNS } from '../../part-count-filter';
import { ActiveFilter, activeFilters, SheetFilters } from '../sheet-filters';

/** The filters in effect as chips above the list, so they show with the filter panel closed, too. */
@Component({
  selector: 'app-active-filters',
  imports: [TranslatePipe],
  templateUrl: './active-filters.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActiveFilters {
  private readonly t = inject(TranslationService);

  readonly filters = input.required<SheetFilters>();
  /** To name the instruments of the part counts; until they are loaded, their id stands in. */
  readonly instruments = input<Instrument[]>([]);

  /** What is left after a chip was clicked. */
  readonly filtersChange = output<SheetFilters>();
  readonly clear = output<void>();

  protected readonly active = computed(() => activeFilters(this.filters()));

  protected label(filter: ActiveFilter): string {
    switch (filter.kind) {
      case 'genre':
        return this.t.t(`sheets.genres.${filter.value}`);
      case 'letter':
        return this.t.t('sheets.filters.chips.letter', { letter: filter.value });
      case 'difficulty':
        return this.t.t(`sheets.difficultyLevels.${filter.value}`);
      case 'tag':
        return `#${filter.value}`;
      case 'coverage':
        return this.t.t('sheets.filters.chips.coverage', { status: this.t.t(`sheets.coverage.status.${filter.value}`) });
      case 'issues':
        return this.t.t('sheets.filters.issues');
      case 'notPlayed':
        return this.t.t('sheets.filters.chips.notPlayedSince', { date: formatDate(filter.value, this.t.formatLocale()) });
      case 'duration': {
        const { from, to } = filter;
        if (from === null) return this.t.t('sheets.filters.chips.minutesTo', { to: to! });
        if (to === null) return this.t.t('sheets.filters.chips.minutesFrom', { from });
        return this.t.t('sheets.filters.chips.minutes', { from, to });
      }
      case 'partCount': {
        const { instrument: id, comparison, parts } = filter.row;
        const instrument = this.instruments().find((i) => i.id === id);
        return `${instrument ? instrumentLabel(instrument) : id} ${COMPARISON_SIGNS[comparison]} ${parts}`;
      }
    }
  }
}
