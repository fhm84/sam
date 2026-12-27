import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, output, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MessageService } from '@openng/optimus-ui/api';
import { Button } from '@openng/optimus-ui/button';
import { FloatLabel } from '@openng/optimus-ui/floatlabel';
import { Select } from '@openng/optimus-ui/select';
import { SelectButton } from '@openng/optimus-ui/selectbutton';
import { Subscription } from 'rxjs';
import { EnsemblesApiService, InstrumentationsApiService } from '../../../core/api';
import { TranslationService } from '../../../core/translation.service';
import {
  Ensemble,
  Instrumentation,
  PartSuggestion,
  PartSuggestions,
  ScoreSection,
  SheetMusic,
  SheetMusicSearchResult,
} from '../../../model/datamodels';
import { SheetSearch } from '../../../shared/components/sheet-search/sheet-search';
import { FETCH_ALL_SIZE } from '../../../shared/constants';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { instrumentLabel, withPartLabel } from '../../../shared/utils/format.utils';
import { repeatsPart } from '../../../shared/utils/part.utils';

type Source = 'usual' | 'sheet' | 'ensemble';

/** A suggested part as a button to choose or leave out. */
interface Choice {
  part: PartSuggestion;
  /** "Horn (Eb) · 1." for screen readers; the button itself shows only the part label. */
  name: string;
  exists: boolean;
  chosen: boolean;
}

/** An instrument's parts, in a section of the score. */
interface InstrumentRow {
  instrument: string;
  /** Set on the first instrument of a section: the heading above it. */
  section: ScoreSection | null;
  choices: Choice[];
}

/**
 * Takes over a sheet's parts instead of entering them one by one: the ones usual among the
 * publisher's sheets, another sheet's or an ensemble's. The usual ones are chosen from the start, the
 * rarer ones are on offer; parts the sheet has already are shown and left out. All are saved at once.
 */
@Component({
  selector: 'app-take-over-parts',
  imports: [Button, FloatLabel, FormsModule, Select, SelectButton, SheetSearch, TranslatePipe],
  templateUrl: './take-over-parts.html',
  styleUrl: './take-over-parts.scss',
  host: { class: 'flex flex-col gap-5' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TakeOverParts {
  protected readonly t = inject(TranslationService);
  private readonly api = inject(InstrumentationsApiService);
  private readonly ensemblesApi = inject(EnsemblesApiService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);

  readonly sheet = input.required<SheetMusic>();
  /** The parts the sheet has. */
  readonly existing = input<Instrumentation[]>([]);
  /** Parts were added: the page loads them again. */
  readonly added = output<void>();
  readonly closed = output<void>();

  protected readonly source = signal<Source>('usual');
  protected readonly sourceOptions = computed(() =>
    (['usual', 'sheet', 'ensemble'] as const).map((value) => ({
      value,
      label: this.t.t(`sheets.instrumentations.takeOver.sources.${value}`),
    })),
  );
  protected readonly otherSheet = signal<SheetMusicSearchResult | null>(null);
  protected readonly ensembles = signal<Ensemble[]>([]);
  protected readonly ensembleId = signal<string | null>(null);

  protected readonly suggestions = signal<PartSuggestions | null>(null);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  private request: Subscription | null = null;
  /** The parts the user chose or left out against the suggestion. */
  private readonly changed = signal<ReadonlySet<PartSuggestion>>(new Set());

  protected readonly rows = computed(() => {
    const rows: InstrumentRow[] = [];
    let instrumentId: string | undefined;
    let section: ScoreSection | undefined;
    for (const part of this.suggestions()?.parts ?? []) {
      if (part.instrument.id !== instrumentId) {
        rows.push({
          instrument: instrumentLabel(part.instrument),
          section: part.section === section ? null : part.section,
          choices: [],
        });
        instrumentId = part.instrument.id;
        section = part.section;
      }
      const exists = this.existing().some((other) =>
        repeatsPart(
          { instrumentId, label: part.partLabel, clef: part.clef },
          { instrumentId: other.instrument?.id, label: other.partLabel, clef: other.clef },
        ),
      );
      rows[rows.length - 1].choices.push({
        part,
        name: withPartLabel(instrumentLabel(part.instrument), part.partLabel),
        exists,
        chosen: !exists && part.usual !== this.changed().has(part),
      });
    }
    return rows;
  });
  protected readonly chosen = computed(() =>
    this.rows()
      .flatMap((row) => row.choices)
      .filter((choice) => choice.chosen)
      .map((choice) => choice.part),
  );

  protected readonly hint = computed(() => {
    const suggestions = this.suggestions();
    if (!suggestions) return '';
    const key = (name: string) => `sheets.instrumentations.takeOver.${name}`;
    if (suggestions.parts.length === 0) return this.t.t(key(`none.${this.source()}`));
    return this.t.t(key(`hints.${suggestions.basis}`), {
      count: suggestions.sheetCount ?? 0,
      publisher: this.sheet().publisher ?? '',
      title: this.otherSheet()?.title ?? '',
    });
  });

  constructor() {
    // Not on every change of the sheet: starring it would undo the user's choice
    const suggestedFor = computed(() => JSON.stringify([this.sheet().id, this.sheet().publisher]));
    effect(() => {
      suggestedFor();
      untracked(() => this.choose(this.source()));
    });
    this.destroyRef.onDestroy(() => this.request?.unsubscribe());
  }

  protected choose(source: Source): void {
    this.source.set(source);
    this.otherSheet.set(null);
    if (source === 'usual') this.load({});
    else this.clear();
    if (source === 'ensemble') this.loadEnsembles();
  }

  protected chooseSheet(sheet: SheetMusicSearchResult): void {
    this.otherSheet.set(sheet);
    this.load({ fromSheet: sheet.id! });
  }

  protected chooseEnsemble(id: string): void {
    this.ensembleId.set(id);
    this.load({ fromEnsemble: id });
  }

  private loadEnsembles(): void {
    const chosen = this.ensembleId();
    if (chosen) {
      this.chooseEnsemble(chosen);
      return;
    }
    this.ensemblesApi
      .find({ size: FETCH_ALL_SIZE })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((res) => {
        const ensembles = res.data ?? [];
        this.ensembles.set(ensembles);
        // Most bands have one
        if (ensembles.length === 1 && this.source() === 'ensemble') this.chooseEnsemble(ensembles[0].id!);
      });
  }

  /** No suggestions until the user has chosen the sheet or ensemble they come from. */
  private clear(): void {
    this.request?.unsubscribe();
    this.loading.set(false);
    this.suggestions.set(null);
    this.changed.set(new Set());
  }

  private load(from: { fromSheet?: string; fromEnsemble?: string }): void {
    this.clear();
    this.loading.set(true);
    this.request = this.api.suggest(this.sheet().id!, from).subscribe({
      next: (suggestions) => {
        this.suggestions.set(suggestions);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  protected toggle(part: PartSuggestion): void {
    const changed = new Set(this.changed());
    if (!changed.delete(part)) changed.add(part);
    this.changed.set(changed);
  }

  protected save(): void {
    const parts = this.chosen();
    if (parts.length === 0 || this.saving()) return;
    this.saving.set(true);
    this.api
      .createBulk(
        this.sheet().id!,
        parts.map((part) => ({
          instrumentId: part.instrument.id!,
          partLabel: part.partLabel,
          clef: part.clef,
        })),
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.messageService.add({
            severity: 'success',
            summary: this.t.t('sheets.instrumentations.takeOver.saved', { count: parts.length }),
          });
          this.added.emit();
        },
        // The error interceptor shows the message; the choice stays for another try
        error: () => this.saving.set(false),
      });
  }
}
