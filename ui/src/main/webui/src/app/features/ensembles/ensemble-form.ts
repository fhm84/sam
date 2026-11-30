import { Component, inject, Input, ChangeDetectionStrategy, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FETCH_ALL_SIZE } from '../../shared/constants';
import { Tooltip } from '@openng/optimus-ui/tooltip';
import { Select } from '@openng/optimus-ui/select';
import { CollectionsApiService } from '../../core/api';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { FloatLabel } from '@openng/optimus-ui/floatlabel';
import { InputText } from '@openng/optimus-ui/inputtext';
import { Textarea } from '@openng/optimus-ui/textarea';
import { Button } from '@openng/optimus-ui/button';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { EnsemblesApiService } from '../../core/api';
import { convertEmptyStringsToNull } from '../../shared/utils/object.utils';
import { CreateEnsemble, Ensemble, SheetCollection } from '../../model/datamodels';
import { map, Observable } from 'rxjs';
import { BaseForm } from '../../shared/base/base-form';

@Component({
  selector: 'app-ensemble-form',
  imports: [ReactiveFormsModule, FloatLabel, InputText, Textarea, Select, Button, Tooltip, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './ensemble-form.html',
})
export class EnsembleForm extends BaseForm<Ensemble> {
  private readonly api = inject(EnsemblesApiService);
  private readonly collectionsApi = inject(CollectionsApiService);

  /** The ensemble's own collections: one of them is its collection for trying out pieces. */
  protected readonly ownCollections = signal<SheetCollection[]>([]);

  @Input() ensemble: Ensemble | null = null;

  readonly form = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    description: new FormControl('', { nonNullable: true }),
    trialCollectionId: new FormControl<string | null>(null),
  });

  getEntity = () => this.ensemble;

  patchFormValues(e: Ensemble): void {
    this.form.patchValue({
      name: e.name,
      description: e.description ?? '',
      trialCollectionId: (e.trialCollectionId as unknown as string) ?? null,
    });
    this.collectionsApi
      .find({ size: FETCH_ALL_SIZE })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((res) =>
        this.ownCollections.set((res.data ?? []).filter((c) => c.ensembleId === e.id)),
      );
  }

  buildSaveRequest(): Observable<void> {
    const payload = convertEmptyStringsToNull(this.form.getRawValue());
    return this.isEdit
      ? this.api.update(this.ensemble!.id!, payload as Ensemble)
      : this.api.create(payload as CreateEnsemble).pipe(map(() => {}));
  }
}
