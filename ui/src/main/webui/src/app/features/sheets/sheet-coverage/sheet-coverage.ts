import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal } from '@angular/core';
import { MyAccessService } from '../../../core/auth/my-access.service';
import { TranslationService } from '../../../core/translation.service';
import { CoverageResult, Instrumentation } from '../../../model/datamodels';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { percent, SheetCoverageVoices } from '../sheet-coverage-voices/sheet-coverage-voices';
import { coverageIcon } from '../sheet-list/sheet-list-format';

/** How well a sheet covers the ensembles: one of them in detail, the others side by side to choose from. */
@Component({
  selector: 'app-sheet-coverage',
  imports: [NgTemplateOutlet, SheetCoverageVoices, TranslatePipe],
  templateUrl: './sheet-coverage.html',
  styleUrl: './sheet-coverage.scss',
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SheetCoverage {
  protected readonly t = inject(TranslationService);
  private readonly myAccess = inject(MyAccessService);

  /** One per ensemble, the best covered first. */
  readonly results = input.required<CoverageResult[]>();
  /** The sheet's parts, to tell which of them have a file. */
  readonly parts = input<Instrumentation[]>([]);
  /** The ensemble to start with, e.g. the one chosen in the list. */
  readonly ensembleId = input<string | null>(null);

  /** Keeps the user's choice when the coverage is loaded again. */
  private readonly chosenId = linkedSignal<string | null, string | null>({ source: this.ensembleId, computation: (id) => id });

  protected readonly current = computed<CoverageResult | undefined>(() => {
    const results = this.results();
    return (
      results.find((r) => r.ensembleId === this.chosenId())
      ?? results.find((r) => this.myAccess.conductorOf().has(r.ensembleId!))
      ?? results[0]
    );
  });

  /** What keeps the sheet from being playable, or from being complete; none for a complete one. */
  protected readonly reason = computed(() => {
    const result = this.current();
    if (result?.status === 'PLAYABLE') return this.t.t('sheets.coverage.playableHint');
    const missing = (result?.details ?? []).filter((d) => d.missingRequired).map((d) => d.voiceLabel);
    return missing.length ? this.t.t('sheets.coverage.missing', { voices: missing.join(', ') }) : null;
  });

  protected readonly pct = percent;
  protected readonly icon = coverageIcon;

  protected choose(result: CoverageResult): void {
    this.chosenId.set(result.ensembleId!);
  }
}
