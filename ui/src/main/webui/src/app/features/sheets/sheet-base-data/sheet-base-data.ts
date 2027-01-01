import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Panel } from '@openng/optimus-ui/panel';
import { Tag } from '@openng/optimus-ui/tag';
import { Performance, SheetMusic } from '../../../model/datamodels';
import { DIFFICULTY_LEVELS } from '../../../shared/constants';
import { LocalDatePipe } from '../../../shared/pipes/format.pipes';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { formatDuration } from '../../../shared/utils/format.utils';

/** The sheet's base data panel: composer, arranger, genre and the other musical fields that are set. */
@Component({
  selector: 'app-sheet-base-data',
  imports: [LocalDatePipe, Panel, RouterLink, Tag, TranslatePipe],
  templateUrl: './sheet-base-data.html',
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SheetBaseData {
  readonly sheet = input.required<SheetMusic>();
  /** Three columns instead of two, for the sheet's own page. */
  readonly wide = input(false);

  /** When and where it was played, the latest first. */
  readonly performances = input<Performance[]>([]);

  protected readonly timesPlayed = computed(() => this.performances().reduce((sum, p) => sum + p.times, 0));

  protected difficultyLevelKey(grade: number): string {
    return DIFFICULTY_LEVELS[grade - 1] ?? '';
  }

  protected formatDuration(iso: unknown): string {
    return formatDuration(iso);
  }
}
