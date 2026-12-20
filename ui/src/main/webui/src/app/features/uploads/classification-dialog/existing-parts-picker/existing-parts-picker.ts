import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, model, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Checkbox } from '@openng/optimus-ui/checkbox';
import { Divider } from '@openng/optimus-ui/divider';

import { InstrumentationsApiService } from '../../../../core/api/instrumentations-api.service';
import { Instrumentation } from '../../../../model/datamodels';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';

/**
 * The parts of the existing sheet chosen in the classification: the document can be linked to
 * some of them as well. Another sheet starts with nothing selected.
 */
@Component({
  selector: 'app-existing-parts-picker',
  imports: [FormsModule, Checkbox, Divider, TranslatePipe],
  templateUrl: './existing-parts-picker.html',
  styleUrl: './existing-parts-picker.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Its fields sit in the dialog's form column, spaced like the others
  host: { class: 'contents' },
})
export class ExistingPartsPicker {
  private readonly instrumentationsApi = inject(InstrumentationsApiService);
  private readonly destroyRef = inject(DestroyRef);

  readonly sheetId = input.required<string>();
  readonly selected = model<Set<string>>(new Set());

  protected readonly parts = signal<Instrumentation[]>([]);
  protected readonly loading = signal(false);
  private request = 0;

  constructor() {
    effect(() => {
      const sheetId = this.sheetId();
      untracked(() => this.load(sheetId));
    });
  }

  protected toggle(id: string): void {
    this.selected.update((ids) => {
      const next = new Set(ids);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  private load(sheetId: string): void {
    // A list for a sheet chosen earlier arrives too late to count
    const request = ++this.request;
    this.parts.set([]);
    this.selected.set(new Set());
    this.loading.set(true);
    this.instrumentationsApi
      .list(sheetId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (list) => {
          if (request !== this.request) return;
          this.parts.set(list);
          this.loading.set(false);
        },
        error: () => request === this.request && this.loading.set(false),
      });
  }
}
