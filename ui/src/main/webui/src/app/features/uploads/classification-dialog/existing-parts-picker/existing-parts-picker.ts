import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Checkbox } from '@openng/optimus-ui/checkbox';
import { Divider } from '@openng/optimus-ui/divider';

import { Instrumentation } from '../../../../model/datamodels';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { partLabel } from '../../../../shared/utils/format.utils';

/**
 * The parts of the existing sheet chosen in the classification: the document can be linked to
 * some of them as well. The dialog loads them and clears the selection for another sheet.
 */
@Component({
  selector: 'app-existing-parts-picker',
  imports: [FormsModule, Checkbox, Divider, TranslatePipe],
  templateUrl: './existing-parts-picker.html',
  styleUrl: './existing-parts-picker.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Its fields sit in the dialog's form column, spaced like the others
  host: { class: 'contents' },
})
export class ExistingPartsPicker {
  readonly parts = input.required<Instrumentation[]>();
  readonly loading = input(false);
  readonly selected = model<Set<string>>(new Set());

  protected readonly partLabel = partLabel;

  protected toggle(id: string): void {
    this.selected.update((ids) => {
      const next = new Set(ids);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }
}
