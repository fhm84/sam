import { Component, inject, ChangeDetectionStrategy, input } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { FloatLabel } from '@openng/optimus-ui/floatlabel';
import { Select } from '@openng/optimus-ui/select';
import { InputNumber } from '@openng/optimus-ui/inputnumber';
import { Button } from '@openng/optimus-ui/button';
import { Tooltip } from '@openng/optimus-ui/tooltip';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { EnsemblesApiService } from '../../core/api';
import { convertEmptyStringsToNull } from '../../shared/utils/object.utils';
import { InstrumentSelect } from '../../shared/components/instrument-select/instrument-select';
import { CreateVoiceOption, VoiceOption, VoiceOptionType } from '../../model/datamodels';
import { map, Observable } from 'rxjs';
import { BaseForm } from '../../shared/base/base-form';

@Component({
  selector: 'app-voice-option-form',
  imports: [ReactiveFormsModule, FloatLabel, Select, InstrumentSelect, InputNumber, Button, Tooltip, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './voice-option-form.html',
})
export class VoiceOptionForm extends BaseForm<VoiceOption> {
  private readonly api = inject(EnsemblesApiService);

  readonly ensembleId = input.required<string>();
  readonly voiceId = input.required<string>();
  readonly option = input<VoiceOption | null>(null);

  protected readonly typeOptions: VoiceOptionType[] = ['PRIMARY', 'ALTERNATE', 'FALLBACK'];

  readonly form = new FormGroup({
    instrumentId: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    type: new FormControl<VoiceOptionType | null>(null),
    factor: new FormControl<number | null>(null),
  });

  getEntity = () => this.option();

  patchFormValues(o: VoiceOption): void {
    this.form.patchValue({
      instrumentId: o.instrumentId,
      type: o.type ?? null,
      factor: o.factor ?? null,
    });
  }

  buildSaveRequest(): Observable<void> {
    const payload = convertEmptyStringsToNull(this.form.getRawValue());
    return this.isEdit
      ? this.api.updateVoiceOption(this.ensembleId(), this.voiceId(), this.option()!.id!, payload as VoiceOption)
      : this.api.createVoiceOption(this.ensembleId(), this.voiceId(), payload as CreateVoiceOption).pipe(map(() => {}));
  }
}
