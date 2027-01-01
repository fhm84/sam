import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, model, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormControl, FormGroup, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { MessageService } from '@openng/optimus-ui/api';
import { Button } from '@openng/optimus-ui/button';
import { DatePicker } from '@openng/optimus-ui/datepicker';
import { Dialog } from '@openng/optimus-ui/dialog';
import { FloatLabel } from '@openng/optimus-ui/floatlabel';
import { Select } from '@openng/optimus-ui/select';
import { CollectionsApiService, EnsemblesApiService } from '../../../core/api';
import { TranslationService } from '../../../core/translation.service';
import { Ensemble } from '../../../model/datamodels';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { toLocalDateString } from '../../../shared/utils/date.utils';
import { saveDownload } from '../../../shared/utils/download.utils';

/** Downloads the GEMA setlists of all concerts within a period, as one ZIP. */
@Component({
  selector: 'app-gema-setlists-dialog',
  imports: [ReactiveFormsModule, Dialog, Button, DatePicker, FloatLabel, Select, TranslatePipe],
  templateUrl: './gema-setlists-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GemaSetlistsDialog {
  private readonly t = inject(TranslationService);
  private readonly api = inject(CollectionsApiService);
  private readonly ensemblesApi = inject(EnsemblesApiService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);

  readonly visible = model(false);

  protected readonly loading = signal(false);
  protected readonly ensembles = signal<Ensemble[]>([]);
  protected readonly form = new FormGroup(
    {
      from: new FormControl<Date | null>(null, Validators.required),
      to: new FormControl<Date | null>(null, Validators.required),
      ensembleId: new FormControl<string | null>(null),
    },
    endsAfterItStarts,
  );

  constructor() {
    effect(() => {
      if (this.visible()) untracked(() => this.open());
    });
  }

  private open(): void {
    this.form.reset({ ...defaultPeriod(new Date()), ensembleId: null });
    this.ensemblesApi
      .find({ size: 200 })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((res) => this.ensembles.set(res.data ?? []));
  }

  protected download(): void {
    if (this.form.invalid || this.loading()) return;
    const { from, to, ensembleId } = this.form.getRawValue();
    this.loading.set(true);
    this.api
      .downloadGemaSetlists(toLocalDateString(from!), toLocalDateString(to!), ensembleId ?? undefined)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          this.loading.set(false);
          if (response.status === 204) {
            this.messageService.add({ severity: 'info', summary: this.t.t('collections.gema.none') });
            return;
          }
          saveDownload(response, 'gema-setlists.zip');
          this.visible.set(false);
        },
        error: () => {
          this.loading.set(false);
          this.messageService.add({ severity: 'error', summary: this.t.t('collections.gema.error') });
        },
      });
  }
}

/** This year so far; in January last year, which is then what there is to report. */
function defaultPeriod(today: Date): { from: Date; to: Date } {
  const year = today.getFullYear();
  return today.getMonth() === 0
    ? { from: new Date(year - 1, 0, 1), to: new Date(year - 1, 11, 31) }
    : { from: new Date(year, 0, 1), to: today };
}

function endsAfterItStarts(form: AbstractControl): ValidationErrors | null {
  const { from, to } = form.value as { from: Date | null; to: Date | null };
  return from && to && toLocalDateString(to) < toLocalDateString(from) ? { period: true } : null;
}
