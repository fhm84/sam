import { Component, computed, inject, ChangeDetectionStrategy, input, output, signal, viewChild } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { FloatLabel } from '@openng/optimus-ui/floatlabel';
import { Select } from '@openng/optimus-ui/select';
import { InputText } from '@openng/optimus-ui/inputtext';
import { Textarea } from '@openng/optimus-ui/textarea';
import { Button } from '@openng/optimus-ui/button';
import { Tooltip } from '@openng/optimus-ui/tooltip';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { InstrumentationsApiService } from '../../core/api';
import { convertEmptyStringsToNull } from '../../shared/utils/object.utils';
import { InstrumentSelect } from '../../shared/components/instrument-select/instrument-select';
import { Clef, CreateInstrumentation, Instrument, Instrumentation, NotationType, PhysicalCondition } from '../../model/datamodels';
import { map, Observable } from 'rxjs';
import { BaseForm } from '../../shared/base/base-form';
import { CLEFS, NOTATION_TYPES, PHYSICAL_CONDITIONS } from '../../shared/constants';

@Component({
  selector: 'app-instrumentation-form',
  imports: [ReactiveFormsModule, FloatLabel, Select, InstrumentSelect, InputText, Textarea, Button, Tooltip, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './instrumentation-form.html',
})
export class InstrumentationForm extends BaseForm<Instrumentation, Instrumentation | null> {
  private readonly api = inject(InstrumentationsApiService);
  private readonly instrumentSelect = viewChild.required(InstrumentSelect);

  readonly sheetId = input.required<string>();
  readonly instrumentation = input<Instrumentation | null>(null);

  /** A new part was saved, and the form stays open for the next one. */
  readonly added = output<Instrumentation>();
  /** Closing the form doesn't undo parts that were added, so it isn't called "Cancel" then. */
  protected readonly hasAdded = signal(false);

  protected readonly clefOptions = computed(() =>
    CLEFS.map((c) => ({ label: this.t.t(`instruments.clef.${c}`), value: c })),
  );
  protected readonly notationTypeOptions = computed(() =>
    NOTATION_TYPES.map((n) => ({ label: this.t.t(`instruments.notationType.${n}`), value: n })),
  );
  protected readonly physicalConditionOptions = computed(() =>
    PHYSICAL_CONDITIONS.map((c) => ({ label: this.t.t(`sheets.instrumentations.physicalCondition.${c}`), value: c })),
  );

  readonly form = new FormGroup({
    instrumentId: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    partLabel: new FormControl('', { nonNullable: true }),
    pages: new FormControl('', { nonNullable: true }),
    clef: new FormControl<Clef | null>(null),
    notationType: new FormControl<NotationType | null>(null),
    notes: new FormControl('', { nonNullable: true }),
    physicalLocation: new FormControl('', { nonNullable: true }),
    physicalCondition: new FormControl<PhysicalCondition | null>(null),
  });

  getEntity = () => this.instrumentation();

  patchFormValues(inst: Instrumentation): void {
    this.form.patchValue({
      instrumentId: inst.instrument?.id ?? '',
      partLabel: inst.partLabel ?? '',
      pages: inst.pages ?? '',
      clef: inst.clef ?? null,
      notationType: inst.notationType ?? null,
      notes: inst.notes ?? '',
      physicalLocation: inst.physicalLocation ?? '',
      physicalCondition: inst.physicalCondition ?? null,
    });
  }

  /** The instrument's default clef, but never over the user's choice or the one the part has. */
  protected fillInClef(instrument: Instrument | null): void {
    const { clef } = this.form.controls;
    if (clef.dirty || this.instrumentation()?.clef) return;
    clef.setValue(instrument?.defaultClef ?? null);
  }

  protected saveAndAddAnother(): void {
    this.onSave((part) => {
      this.added.emit(part!);
      this.hasAdded.set(true);
      // The parts of a sheet are usually filed together; everything else differs from part to part
      this.form.reset({ physicalLocation: this.form.controls.physicalLocation.value });
      this.instrumentSelect().focus();
    });
  }

  /** The part created, or `null` after an update. */
  buildSaveRequest(): Observable<Instrumentation | null> {
    const raw = this.form.getRawValue();
    const payload: CreateInstrumentation = convertEmptyStringsToNull({
      instrumentId: raw.instrumentId,
      partLabel: raw.partLabel || undefined,
      pages: raw.pages || undefined,
      clef: raw.clef ?? undefined,
      notationType: raw.notationType ?? undefined,
      notes: raw.notes || undefined,
      physicalLocation: raw.physicalLocation || undefined,
      physicalCondition: raw.physicalCondition ?? undefined,
    });

    return this.isEdit
      ? this.api.update(this.sheetId(), this.instrumentation()!.id!, {
          ...this.instrumentation()!,
          instrument: { id: raw.instrumentId, name: '' },
          partLabel: payload.partLabel,
          pages: payload.pages,
          clef: payload.clef,
          notationType: payload.notationType,
          notes: payload.notes,
          physicalLocation: payload.physicalLocation,
          physicalCondition: payload.physicalCondition,
        }).pipe(map(() => null))
      : this.api.create(this.sheetId(), payload);
  }
}
