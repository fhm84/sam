import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, model, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { MessageService } from '@openng/optimus-ui/api';
import { Button } from '@openng/optimus-ui/button';
import { DatePicker } from '@openng/optimus-ui/datepicker';
import { Dialog } from '@openng/optimus-ui/dialog';
import { FloatLabel } from '@openng/optimus-ui/floatlabel';
import { InputText } from '@openng/optimus-ui/inputtext';
import { CollectionsApiService } from '../../../core/api';
import { TranslationService } from '../../../core/translation.service';
import { SheetCollection } from '../../../model/datamodels';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { toLocalDateString } from '../../../shared/utils/date.utils';

/**
 * Copies a setlist for another day: asks for the name and the date, and opens the copy. The date
 * starts empty, as the original's is the one day the copy isn't for.
 */
@Component({
  selector: 'app-copy-collection-dialog',
  imports: [ReactiveFormsModule, Dialog, Button, DatePicker, FloatLabel, InputText, TranslatePipe],
  templateUrl: './copy-collection-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CopyCollectionDialog {
  protected readonly t = inject(TranslationService);
  private readonly api = inject(CollectionsApiService);
  private readonly router = inject(Router);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);

  readonly collection = input<SheetCollection | null>(null);
  readonly visible = model(false);

  protected readonly saving = signal(false);
  protected readonly form = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/\S/)] }),
    date: new FormControl<Date | null>(null),
  });

  constructor() {
    effect(() => {
      if (this.visible()) untracked(() => this.form.reset({ name: this.collection()?.name ?? '', date: null }));
    });
  }

  protected copy(): void {
    const original = this.collection();
    if (!original || this.form.invalid || this.saving()) return;
    const { name, date } = this.form.getRawValue();
    this.saving.set(true);
    this.api
      .copy(original.id!, { name: name.trim(), date: date ? toLocalDateString(date) : undefined })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (copy) => {
          this.saving.set(false);
          this.visible.set(false);
          this.messageService.add({ severity: 'success', summary: this.t.t('collections.copy.copied') });
          this.router.navigate(['/collections', copy.id]);
        },
        error: () => this.saving.set(false),
      });
  }
}
