import { ChangeDetectionStrategy, Component, computed, inject, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Divider } from '@openng/optimus-ui/divider';
import { FloatLabel } from '@openng/optimus-ui/floatlabel';
import { InputText } from '@openng/optimus-ui/inputtext';
import { SelectButton } from '@openng/optimus-ui/selectbutton';

import { TranslationService } from '../../../../core/translation.service';
import { PersonPicker } from '../../../../shared/components/person-picker/person-picker';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { CheckHint } from '../check-hint/check-hint';
import { PersonChoice, PersonMode } from '../classification-form';

/** Classification step for a person of a new sheet, the composer or the arranger: none, an existing one, or a new name. */
@Component({
  selector: 'app-classification-person-field',
  imports: [CheckHint, FormsModule, Divider, FloatLabel, InputText, SelectButton, PersonPicker, TranslatePipe],
  templateUrl: './person-field.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Its fields sit in the dialog's form column, spaced like the others
  host: { class: 'contents' },
})
export class PersonField {
  protected readonly t = inject(TranslationService);

  /** Which person: its texts are `classification.<role>.title` and `classification.<role>.name`. */
  readonly role = input.required<'composer' | 'arranger'>();
  readonly value = model.required<PersonChoice>();
  /** The AI was unsure about this person. */
  readonly toCheck = input(false);

  protected readonly modeOptions = computed(() => [
    { label: this.t.t('classification.person.none'), value: 'none' as PersonMode },
    { label: this.t.t('classification.person.existing'), value: 'existing' as PersonMode },
    { label: this.t.t('classification.person.new'), value: 'new' as PersonMode },
  ]);

  protected patch(change: Partial<PersonChoice>): void {
    this.value.update((v) => ({ ...v, ...change }));
  }
}
