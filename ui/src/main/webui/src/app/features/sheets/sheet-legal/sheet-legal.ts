import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Panel } from '@openng/optimus-ui/panel';
import { Tag } from '@openng/optimus-ui/tag';
import { RightsStatus, SheetMusic } from '../../../model/datamodels';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';

/** The sheet's rights, GEMA and source fields, in a panel that starts collapsed. */
@Component({
  selector: 'app-sheet-legal',
  imports: [Panel, Tag, TranslatePipe],
  templateUrl: './sheet-legal.html',
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SheetLegal {
  readonly sheet = input.required<SheetMusic>();
  /** Three columns instead of two, for the sheet's own page. */
  readonly wide = input(false);

  protected rightsStatusSeverity(status: RightsStatus): 'success' | 'info' | 'warn' | 'danger' | 'secondary' {
    switch (status) {
      case 'PUBLIC_DOMAIN':
      case 'PERMITTED_ARCHIVE':
        return 'success';
      case 'LICENSED':
        return 'info';
      case 'RESTRICTED':
      case 'NO_DIGITALIZATION':
        return 'danger';
      default:
        return 'secondary';
    }
  }
}
