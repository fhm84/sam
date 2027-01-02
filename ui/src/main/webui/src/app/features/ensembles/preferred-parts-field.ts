import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { switchMap } from 'rxjs';
import { SelectButton } from '@openng/optimus-ui/selectbutton';
import { Tooltip } from '@openng/optimus-ui/tooltip';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { TranslationService } from '../../core/translation.service';
import { preferredPartsLabel } from '../../shared/utils/part.utils';

/** More parts than this for one instrument are rare; a stored higher number is offered as well. */
const PART_NUMBERS = [1, 2, 3, 4, 5, 6];

/**
 * Which parts of their instrument a seat plays: numbers to click, best first. The order of the clicks
 * is the order of the list, so the line below says it in words.
 */
@Component({
  selector: 'app-preferred-parts-field',
  imports: [ReactiveFormsModule, SelectButton, Tooltip, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col gap-1.5">
      <div class="flex items-center gap-2">
        <span [id]="fieldId() + '-label'" class="text-sm text-[var(--sam-text-secondary)]">
          {{ 'ensembles.members.form.preferredParts' | translate }}
        </span>
        <i
          class="pi pi-info-circle text-xs text-[var(--sam-text-muted)] cursor-help shrink-0 transition-colors hover:text-[var(--sam-text-secondary)]"
          [pTooltip]="t.t('ensembles.members.form.preferredPartsTooltip')"
          tooltipPosition="top"
        ></i>
      </div>
      <p-selectbutton
        [formControl]="control()"
        [options]="options()"
        optionLabel="label"
        optionValue="value"
        [multiple]="true"
        [ariaLabelledBy]="fieldId() + '-label'"
        [attr.data-testid]="fieldId()"
      />
      <small class="text-[var(--sam-text-secondary)]" aria-live="polite" [attr.data-testid]="fieldId() + '-order'">
        {{ order() }}
      </small>
    </div>
  `,
})
export class PreferredPartsField {
  protected readonly t = inject(TranslationService);

  readonly control = input.required<FormControl<number[]>>();
  readonly fieldId = input.required<string>();

  private readonly changed = toSignal(
    toObservable(this.control).pipe(switchMap((control) => control.valueChanges)),
  );
  private readonly value = linkedSignal(() => this.changed() ?? this.control().value);

  /** Fixed when the field opens: a number must not disappear when it is clicked off. */
  protected readonly options = computed(() =>
    [...new Set([...PART_NUMBERS, ...this.control().value])]
      .sort((a, b) => a - b)
      .map((value) => ({ label: `${value}.`, value })),
  );
  /** What the choice means, with what happens when a piece has none of the numbers. */
  protected readonly order = computed(() => {
    const order = preferredPartsLabel(this.value(), this.t.t('ensembles.members.preferredPartElse'));
    return order
      ? this.t.t('ensembles.members.form.preferredPartsOrder', { order })
      : this.t.t('ensembles.members.form.preferredPartsNone');
  });
}
