import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { TranslationService } from '../../../core/translation.service';
import { VoiceCoverageDetail, VoiceMatch } from '../../../model/datamodels';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';

/** A coverage score (0–1) as a whole percentage. */
export function percent(value?: number): string {
  return Math.round((value ?? 0) * 100) + '%';
}

/** How well the sheet covers each voice of an ensemble: icon, voice, required mark, score and the parts that cover it. */
@Component({
  selector: 'app-sheet-coverage-voices',
  imports: [TranslatePipe],
  templateUrl: './sheet-coverage-voices.html',
  styleUrl: './sheet-coverage-voices.scss',
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SheetCoverageVoices {
  private readonly t = inject(TranslationService);

  readonly details = input<VoiceCoverageDetail[]>([]);

  protected readonly pct = percent;

  /** The parts that cover the voice, or why none does. */
  protected explanation(d: VoiceCoverageDetail): string {
    if (d.withoutOptions) return this.t.t('sheets.coverage.voices.withoutOptions');
    const parts = (d.matches ?? []).map((match) => this.partName(match)).join(', ');
    if (!parts) return this.t.t('sheets.coverage.voices.none');
    return d.missingRequired ? this.t.t('sheets.coverage.voices.tooFew', { parts, count: d.minCount ?? 1 }) : parts;
  }

  /** "Klarinette (Bb) 1.", a stand-in marked as such. */
  private partName(match: VoiceMatch): string {
    const name = [match.instrument, match.partLabel].filter(Boolean).join(' ');
    return match.optionType === 'PRIMARY' ? name : this.t.t('sheets.coverage.voices.standIn', { part: name });
  }

  protected coverageIcon(d: VoiceCoverageDetail): string {
    if (d.missingRequired) return 'pi pi-times-circle';
    if ((d.score ?? 0) >= 0.85) return 'pi pi-check-circle';
    if ((d.score ?? 0) > 0) return 'pi pi-minus-circle';
    return 'pi pi-circle';
  }
}
