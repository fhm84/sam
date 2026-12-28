import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AutoComplete } from '@openng/optimus-ui/autocomplete';
import { Divider } from '@openng/optimus-ui/divider';
import { FloatLabel } from '@openng/optimus-ui/floatlabel';
import { Textarea } from '@openng/optimus-ui/textarea';

import { EnterAddsEntry } from '../../../../shared/directives/enter-adds-entry';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { NotesChoice } from '../classification-form';

/** Classification step: tags and notes to add to the piece, which keeps those it has. */
@Component({
  selector: 'app-classification-notes-step',
  imports: [AutoComplete, Divider, EnterAddsEntry, FloatLabel, FormsModule, Textarea, TranslatePipe],
  templateUrl: './notes-step.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Its fields sit in the dialog's form column, spaced like the others
  host: { class: 'contents' },
})
export class NotesStep {
  readonly value = model.required<NotesChoice>();
  /** Whether the piece exists already, so it may have tags and notes. */
  readonly existingSheet = input(false);

  protected patch(change: Partial<NotesChoice>): void {
    this.value.update((v) => ({ ...v, ...change }));
  }
}
