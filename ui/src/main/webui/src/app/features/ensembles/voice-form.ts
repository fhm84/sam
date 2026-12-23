import { Component, inject, ChangeDetectionStrategy, input } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { FloatLabel } from '@openng/optimus-ui/floatlabel';
import { InputText } from '@openng/optimus-ui/inputtext';
import { InputNumber } from '@openng/optimus-ui/inputnumber';
import { Checkbox } from '@openng/optimus-ui/checkbox';
import { Button } from '@openng/optimus-ui/button';
import { Tooltip } from '@openng/optimus-ui/tooltip';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { EnsemblesApiService } from '../../core/api';
import { convertEmptyStringsToNull } from '../../shared/utils/object.utils';
import { CreateEnsembleVoice, EnsembleVoice } from '../../model/datamodels';
import { map, Observable } from 'rxjs';
import { BaseForm } from '../../shared/base/base-form';

@Component({
  selector: 'app-voice-form',
  imports: [ReactiveFormsModule, FloatLabel, InputText, InputNumber, Checkbox, Button, Tooltip, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './voice-form.html',
})
export class VoiceForm extends BaseForm<EnsembleVoice> {
  private readonly api = inject(EnsemblesApiService);

  readonly ensembleId = input.required<string>();
  readonly voice = input<EnsembleVoice | null>(null);

  readonly form = new FormGroup({
    label: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    weight: new FormControl<number | null>(null),
    required: new FormControl(false, { nonNullable: true }),
  });

  getEntity = () => this.voice();

  patchFormValues(v: EnsembleVoice): void {
    this.form.patchValue({
      label: v.label,
      weight: v.weight ?? null,
      required: v.required ?? false,
    });
  }

  buildSaveRequest(): Observable<void> {
    const payload = convertEmptyStringsToNull(this.form.getRawValue());
    return this.isEdit
      ? this.api.updateVoice(this.ensembleId(), this.voice()!.id!, payload as EnsembleVoice)
      : this.api.createVoice(this.ensembleId(), payload as CreateEnsembleVoice).pipe(map(() => {}));
  }
}
