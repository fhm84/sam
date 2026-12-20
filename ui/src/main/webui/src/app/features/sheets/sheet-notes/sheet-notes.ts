import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Panel } from '@openng/optimus-ui/panel';
import { SheetMusic } from '../../../model/datamodels';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';

/** The sheet's notes, in a panel that starts collapsed. */
@Component({
  selector: 'app-sheet-notes',
  imports: [Panel, TranslatePipe],
  templateUrl: './sheet-notes.html',
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SheetNotes {
  readonly sheet = input.required<SheetMusic>();
}
