import { ChangeDetectionStrategy, Component, computed, inject, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Button } from '@openng/optimus-ui/button';
import { Divider } from '@openng/optimus-ui/divider';
import { FloatLabel } from '@openng/optimus-ui/floatlabel';
import { InputText } from '@openng/optimus-ui/inputtext';
import { Select } from '@openng/optimus-ui/select';
import { SelectButton } from '@openng/optimus-ui/selectbutton';

import { InstrumentOption } from '../../../../core/instrument-options.service';
import { TranslationService } from '../../../../core/translation.service';
import { ClassifiedField, InstrumentMatch, Instrumentation } from '../../../../model/datamodels';
import { ATTACHMENT_TYPES, CLEFS, NOTATION_TYPES } from '../../../../shared/constants';
import { BestMatchFirst } from '../../../../shared/directives/best-match-first';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { partLabel } from '../../../../shared/utils/format.utils';
import { CheckHint } from '../check-hint/check-hint';
import { PartChoice, PartMode, repeatedParts } from '../classification-form';

/**
 * Classification step: the part the document is for (none, one the sheet has, or a new one for an
 * instrument of the catalogue or a new instrument) and the document's type.
 */
@Component({
  selector: 'app-classification-part-step',
  imports: [BestMatchFirst, Button, CheckHint, FormsModule, Divider, FloatLabel, InputText, Select, SelectButton, TranslatePipe],
  templateUrl: './part-step.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Its fields sit in the dialog's form column, spaced like the others
  host: { class: 'contents' },
})
export class PartStep {
  protected readonly t = inject(TranslationService);

  readonly value = model.required<PartChoice>();
  /** The AI's matches first, then the rest of the catalogue; a search puts the best match first. */
  readonly instrumentOptions = input<InstrumentOption[]>([]);
  readonly instrumentsLoading = input(false);
  readonly instrumentCandidates = input<InstrumentMatch[]>([]);
  /** The parts of the existing sheet; empty for a new one. */
  readonly sheetParts = input<Instrumentation[]>([]);
  /** The fields the AI was unsure about. */
  readonly toCheck = input<ReadonlySet<ClassifiedField>>(new Set());

  protected readonly partOptions = computed(() =>
    this.sheetParts().map((part) => ({ label: partLabel(part), value: part.id!, aliases: part.instrument.aliases })),
  );
  /** The part of the sheet a new one would repeat, if it is clear which. */
  protected readonly repeated = computed(() => {
    const parts = repeatedParts(this.value(), this.sheetParts(), this.instrumentCandidates());
    return parts.length === 1 ? { id: parts[0].id!, label: partLabel(parts[0]) } : null;
  });

  protected readonly modeOptions = computed(() => [
    { label: this.t.t('classification.instr.none'), value: 'none' as PartMode },
    ...(this.sheetParts().length > 0
      ? [{ label: this.t.t('classification.instr.part'), value: 'part' as PartMode }]
      : []),
    { label: this.t.t('classification.instr.existing'), value: 'existing' as PartMode },
    { label: this.t.t('classification.instr.new'), value: 'new' as PartMode },
  ]);
  protected readonly clefOptions = computed(() =>
    CLEFS.map((c) => ({ label: this.t.t(`instruments.clef.${c}`), value: c })),
  );
  protected readonly notationOptions = computed(() =>
    NOTATION_TYPES.map((n) => ({ label: this.t.t(`instruments.notationType.${n}`), value: n })),
  );
  protected readonly typeOptions = computed(() =>
    ATTACHMENT_TYPES.map((a) => ({ label: this.t.t(`uploads.attachmentTypes.${a}`), value: a })),
  );

  protected patch(change: Partial<PartChoice>): void {
    this.value.update((v) => ({ ...v, ...change }));
  }
}
