import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { VoiceCoverageDetail } from '../../../model/datamodels';

/** A coverage score (0–1) as a whole percentage. */
export function percent(value?: number): string {
  return Math.round((value ?? 0) * 100) + '%';
}

/** How well the sheet covers each voice of an ensemble: icon, voice, required mark, score, explanation. */
@Component({
  selector: 'app-sheet-coverage-voices',
  templateUrl: './sheet-coverage-voices.html',
  styleUrl: './sheet-coverage-voices.scss',
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SheetCoverageVoices {
  readonly details = input<VoiceCoverageDetail[]>([]);

  protected readonly pct = percent;

  protected coverageIcon(d: VoiceCoverageDetail): string {
    if (d.missingRequired) return 'pi pi-times-circle';
    if ((d.score ?? 0) >= 0.85) return 'pi pi-check-circle';
    if ((d.score ?? 0) > 0) return 'pi pi-minus-circle';
    return 'pi pi-circle';
  }
}
