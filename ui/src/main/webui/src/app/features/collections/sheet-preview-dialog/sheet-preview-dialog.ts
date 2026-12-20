import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, model, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Dialog } from '@openng/optimus-ui/dialog';
import { SheetsApiService } from '../../../core/api';
import { SheetMusic } from '../../../model/datamodels';
import { DIFFICULTY_LEVELS } from '../../../shared/constants';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';

/** A sheet's details at a glance, while picking a sheet for a collection. Loads the sheet on opening. */
@Component({
  selector: 'app-sheet-preview-dialog',
  imports: [Dialog, TranslatePipe],
  templateUrl: './sheet-preview-dialog.html',
  styleUrl: './sheet-preview-dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SheetPreviewDialog {
  private readonly sheetsApi = inject(SheetsApiService);
  private readonly destroyRef = inject(DestroyRef);

  readonly sheetId = input<string | null>(null);
  readonly visible = model(false);

  protected readonly sheet = signal<SheetMusic | null>(null);
  protected readonly loading = signal(false);

  constructor() {
    effect(() => {
      const id = this.sheetId();
      if (this.visible() && id) untracked(() => this.load(id));
    });
  }

  protected difficultyLevelKey(grade: number): string {
    return DIFFICULTY_LEVELS[grade - 1] ?? '';
  }

  private load(id: string): void {
    this.sheet.set(null);
    this.loading.set(true);
    this.sheetsApi
      .load(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (sheet) => {
          // A late answer for a sheet opened before this one is dropped
          if (this.sheetId() !== id) return;
          this.sheet.set(sheet);
          this.loading.set(false);
        },
        error: () => {
          if (this.sheetId() === id) this.loading.set(false);
        },
      });
  }
}
