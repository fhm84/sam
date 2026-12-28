import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, model, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { AutoComplete, AutoCompleteCompleteEvent } from '@openng/optimus-ui/autocomplete';
import { Divider } from '@openng/optimus-ui/divider';
import { FloatLabel } from '@openng/optimus-ui/floatlabel';
import { InputNumber } from '@openng/optimus-ui/inputnumber';
import { InputText } from '@openng/optimus-ui/inputtext';
import { Select } from '@openng/optimus-ui/select';
import { SelectButton } from '@openng/optimus-ui/selectbutton';

import { SheetsApiService } from '../../../../core/api/sheets-api.service';
import { TranslationService } from '../../../../core/translation.service';
import { ClassifiedField, SheetMatch, SheetMusicSearchResult } from '../../../../model/datamodels';
import { GENRES } from '../../../../shared/constants';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { CheckHint } from '../check-hint/check-hint';
import { chosenSheet, SheetChoice, SheetMode } from '../classification-form';

/** Classification step 1: an existing sheet, found by search, or the fields of a new one. */
@Component({
  selector: 'app-classification-sheet-step',
  imports: [FormsModule, AutoComplete, CheckHint, Divider, FloatLabel, InputNumber, InputText, Select, SelectButton, TranslatePipe],
  templateUrl: './sheet-step.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Its fields sit in the dialog's form column, spaced like the others
  host: { class: 'contents' },
})
export class SheetStep {
  protected readonly t = inject(TranslationService);
  private readonly sheetsApi = inject(SheetsApiService);
  private readonly destroyRef = inject(DestroyRef);

  readonly value = model.required<SheetChoice>();
  /** Pieces of the archive with the same or a similar title as the scan, best match first. */
  readonly candidates = input<SheetMatch[]>([]);
  /** The fields the AI was unsure about. */
  readonly toCheck = input<ReadonlySet<ClassifiedField>>(new Set());

  protected readonly candidateRows = computed(() => {
    const chosen = chosenSheet(this.value())?.id;
    return this.candidates().map((match) => ({
      match,
      chosen: match.id === chosen,
      percent: Math.round((match.score ?? 0) * 100),
      people: [match.composer, match.arranger && this.t.t('classification.sheet.arrangedBy', { name: match.arranger })]
        .filter(Boolean)
        .join(' · '),
    }));
  });

  protected readonly suggestions = signal<SheetMusicSearchResult[]>([]);
  private searchRequest = 0;

  protected readonly modeOptions = computed(() => [
    { label: this.t.t('classification.sheet.existingMode'), value: 'existing' as SheetMode },
    { label: this.t.t('classification.sheet.newMode'), value: 'new' as SheetMode },
  ]);
  protected readonly genreOptions = computed(() =>
    GENRES.map((g) => ({ label: this.t.t(`sheets.genres.${g}`), value: g })),
  );

  protected patch(change: Partial<SheetChoice>): void {
    this.value.update((v) => ({ ...v, ...change }));
  }

  protected choose(match: SheetMatch): void {
    this.patch({ mode: 'existing', existing: { id: match.id, title: match.title } as SheetMusicSearchResult });
  }

  protected onSearch(event: AutoCompleteCompleteEvent): void {
    // Only the answer to the latest search counts: an earlier, slower one doesn't overwrite it
    const request = ++this.searchRequest;
    this.sheetsApi
      .find({ query: event.query || undefined, size: 10 })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => request === this.searchRequest && this.suggestions.set(res.data ?? []),
        error: () => request === this.searchRequest && this.suggestions.set([]),
      });
  }
}
