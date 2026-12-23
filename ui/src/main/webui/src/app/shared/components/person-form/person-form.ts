import { ChangeDetectionStrategy, Component, inject, OnChanges, signal, input } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { FloatLabel } from '@openng/optimus-ui/floatlabel';
import { InputText } from '@openng/optimus-ui/inputtext';
import { InputNumber } from '@openng/optimus-ui/inputnumber';
import { Button } from '@openng/optimus-ui/button';
import { Tooltip } from '@openng/optimus-ui/tooltip';
import { map, Observable } from 'rxjs';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { PersonsApiService } from '../../../core/api';
import { convertEmptyStringsToNull } from '../../utils/object.utils';
import { Person, PersonCredit } from '../../../model/datamodels';
import { BaseForm } from '../../base/base-form';

@Component({
  selector: 'app-person-form',
  imports: [ReactiveFormsModule, RouterLink, FloatLabel, InputText, InputNumber, Button, Tooltip, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './person-form.html',
})
export class PersonForm extends BaseForm<Person, Person> implements OnChanges {
  private readonly api = inject(PersonsApiService);

  readonly person = input<Person | null>(null);

  /** Name a new person starts with, e.g. what was typed into a composer field. */
  readonly initialName = input('');

  /** The sheets that credit the person (edit mode). */
  protected readonly credits = signal<PersonCredit[] | null>(null);

  readonly form = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    ipi: new FormControl('', { nonNullable: true }),
    birthYear: new FormControl<number | null>(null),
    deathYear: new FormControl<number | null>(null),
  });

  getEntity = () => this.person();

  protected override resetForm(): void {
    this.form.reset({ name: this.initialName() });
  }

  patchFormValues(p: Person): void {
    this.form.patchValue({
      name: p.name,
      ipi: p.ipi ?? '',
      birthYear: p.birthYear ?? null,
      deathYear: p.deathYear ?? null,
    });
    this.credits.set(null);
    this.api.credits(p.id!)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((credits) => this.credits.set(credits));
  }

  buildSaveRequest(): Observable<Person> {
    const raw = convertEmptyStringsToNull(this.form.getRawValue()) as Record<string, unknown>;
    const payload: Person = {
      name: raw['name'] as string,
      ipi: raw['ipi'] as string | undefined,
      birthYear: raw['birthYear'] as number | undefined,
      deathYear: raw['deathYear'] as number | undefined,
    };
    return this.isEdit
      ? this.api.update(this.person()!.id!, payload).pipe(map(() => ({ ...payload, id: this.person()!.id }) as Person))
      : this.api.create(payload);
  }
}
