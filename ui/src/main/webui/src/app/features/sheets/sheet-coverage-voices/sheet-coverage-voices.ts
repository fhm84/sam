import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TranslationService } from '../../../core/translation.service';
import { Instrumentation, VoiceCoverageDetail, VoiceMatch } from '../../../model/datamodels';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { isPdf } from '../../../shared/utils/document.utils';
import { withPartLabel } from '../../../shared/utils/format.utils';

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
  protected readonly t = inject(TranslationService);

  readonly details = input<VoiceCoverageDetail[]>([]);
  /** The sheet's parts with their files. */
  readonly parts = input<Instrumentation[]>([]);

  /** The parts that can't be printed again: no scan or PDF is linked to them. */
  private readonly withoutFile = computed(
    () =>
      new Set(
        this.parts()
          .filter((part) => !part.attachments?.some((doc) => isPdf(doc.mimeType) || doc.mimeType?.startsWith('image/')))
          .map((part) => part.id),
      ),
  );

  protected readonly pct = percent;

  /** The parts that cover the voice, or why none does. */
  protected explanation(d: VoiceCoverageDetail): string {
    if (d.withoutOptions) return this.t.t('sheets.coverage.voices.withoutOptions');
    const parts = (d.matches ?? []).map((match) => this.partText(match)).join(', ');
    if (!parts) return this.t.t('sheets.coverage.voices.none');
    return d.missingRequired ? this.t.t('sheets.coverage.voices.tooFew', { parts, count: d.minCount ?? 1 }) : parts;
  }

  /** The voice's parts whose printed copy is lost and that have no file either. */
  protected lostParts(d: VoiceCoverageDetail): string[] {
    return (d.matches ?? [])
      .filter((match) => this.isGone(match))
      .map((match) => withPartLabel(match.instrument, match.partLabel));
  }

  /** "Posaune (C) · 1. (Ersatzstimme, zählt 85%; Papier abgenutzt)": what there is to know about the part, if anything. */
  private partText(match: VoiceMatch): string {
    const name = withPartLabel(match.instrument, match.partLabel);
    const notes = [this.factorNote(match), this.notationNote(match), this.conditionNote(match)].filter(Boolean);
    return notes.length ? `${name} (${notes.join('; ')})` : name;
  }

  private factorNote(match: VoiceMatch): string | null {
    const standIn = match.optionType !== 'PRIMARY';
    const factor = match.substituteFactor ?? 1;
    if (factor >= 1) return standIn ? this.t.t('sheets.coverage.voices.standIn') : null;
    return this.t.t(standIn ? 'sheets.coverage.voices.standInCounts' : 'sheets.coverage.voices.counts', { percent: percent(factor) });
  }

  private notationNote(match: VoiceMatch): string | null {
    const factor = match.notationFactor ?? 1;
    return factor < 1 ? this.t.t('sheets.coverage.voices.notation', { percent: percent(factor) }) : null;
  }

  private isGone(match: VoiceMatch): boolean {
    return match.condition === 'LOST' && this.withoutFile().has(match.partId);
  }

  /** None for a part that is gone: the warning says so. */
  private conditionNote(match: VoiceMatch): string | null {
    return match.condition && match.condition !== 'GOOD' && !this.isGone(match) ? this.t.t('sheets.coverage.voices.condition.' + match.condition) : null;
  }

  protected coverageIcon(d: VoiceCoverageDetail): string {
    if (d.missingRequired) return 'pi pi-times-circle';
    if ((d.score ?? 0) >= 0.85) return 'pi pi-check-circle';
    if ((d.score ?? 0) > 0) return 'pi pi-minus-circle';
    return 'pi pi-circle';
  }
}
