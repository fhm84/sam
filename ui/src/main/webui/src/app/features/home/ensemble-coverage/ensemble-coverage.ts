import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, linkedSignal, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Select } from '@openng/optimus-ui/select';
import { Tag } from '@openng/optimus-ui/tag';
import { catchError, forkJoin, map, of, switchMap } from 'rxjs';

import { EnsemblesApiService } from '../../../core/api/ensembles-api.service';
import { AuthService } from '../../../core/auth/auth.service';
import { MyAccessService } from '../../../core/auth/my-access.service';
import { AREA_ROLES } from '../../../core/auth/roles';
import { TranslationService } from '../../../core/translation.service';
import { CoverageCounts, NearCompleteSheet, PaginatedResponse, VoiceGap, VoiceRecommendation } from '../../../model/datamodels';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';

const SHOWN_GAPS = 6;
const SHOWN_SHEETS = 6;
const MORE_SHEETS = 20;

interface Report {
  counts: CoverageCounts;
  gaps: VoiceGap[];
  recommendations: VoiceRecommendation[];
  near: PaginatedResponse<NearCompleteSheet>;
}

/**
 * How much of the archive an ensemble can play, on the start page of those who manage it: the
 * counts, the voices missing most often and the pieces that lack just one required voice.
 */
@Component({
  selector: 'app-ensemble-coverage',
  imports: [FormsModule, RouterLink, Select, Tag, TranslatePipe],
  templateUrl: './ensemble-coverage.html',
  styleUrl: './ensemble-coverage.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EnsembleCoverage {
  protected readonly t = inject(TranslationService);
  private readonly ensemblesApi = inject(EnsemblesApiService);
  private readonly auth = inject(AuthService);
  private readonly myAccess = inject(MyAccessService);
  private readonly destroyRef = inject(DestroyRef);

  /** The ensemble to start with, if the user manages it: that of the next concert. */
  readonly preferredId = input<string | undefined>();

  /** The librarian and the admin manage every ensemble, conductors their own; `undefined` until loaded. */
  protected readonly ensembles = toSignal(
    this.ensemblesApi.find({ size: 200 }).pipe(
      map((page) => (page.data ?? []).filter((e) => this.auth.canWrite() || this.myAccess.conductorOf().has(e.id!))),
      catchError(() => of(undefined)),
    ),
  );
  protected readonly ensembleId = linkedSignal<string | null>(() => {
    const ensembles = this.ensembles() ?? [];
    return (ensembles.find((e) => e.id === this.preferredId()) ?? ensembles[0])?.id ?? null;
  });
  protected readonly ensembleName = computed(() => this.ensembles()?.find((e) => e.id === this.ensembleId())?.name);
  protected readonly maySetUp = computed(() => this.auth.hasAnyRole(AREA_ROLES.ensembles));

  /** `null` until loaded, or when loading failed (the message for that is there already). */
  protected readonly report = signal<Report | null>(null);

  protected readonly tiles = computed(() => {
    const { complete = 0, playable = 0, incomplete = 0, total = 0 } = this.report()?.counts ?? {};
    const share = (count: number) => (total ? Math.round((count / total) * 100) : 0);
    return [
      { key: 'complete', icon: 'pi-check-circle', count: complete, share: share(complete) },
      { key: 'playable', icon: 'pi-minus-circle', count: playable, share: share(playable) },
      { key: 'incomplete', icon: 'pi-times-circle', count: incomplete, share: share(incomplete) },
    ];
  });
  protected readonly gaps = computed(() => {
    const total = this.report()?.counts.total || 1;
    return (this.report()?.gaps ?? [])
      .filter((gap) => gap.missingCount)
      .slice(0, SHOWN_GAPS)
      .map((gap) => ({ ...gap, share: ((gap.missingCount ?? 0) / total) * 100 }));
  });
  /** The single voices and pairs that help most, whichever helps more first. */
  protected readonly recommendations = computed(() =>
    (this.report()?.recommendations ?? [])
      .map((r) => ({ voices: (r.voices ?? []).map((v) => v.voiceLabel).join(' + '), count: r.playableCount ?? 0 }))
      .sort((a, b) => b.count - a.count),
  );
  /** Only the pieces that lack this voice are listed; all of them without one. */
  protected readonly pickedVoice = linkedSignal<string | null, VoiceGap | null>({ source: this.ensembleId, computation: () => null });
  protected readonly nearSheets = computed(() => this.report()?.near.data ?? []);
  protected readonly nearTotal = computed(() => this.report()?.near.totalCount ?? 0);

  constructor() {
    toObservable(this.ensembleId)
      .pipe(
        switchMap((id) =>
          id
            ? forkJoin({
                counts: this.ensemblesApi.coverageCounts(id),
                gaps: this.ensemblesApi.coverageGaps(id),
                recommendations: this.ensemblesApi.coverageRecommendations(id),
                near: this.ensemblesApi.nearCompleteSheets(id, SHOWN_SHEETS),
              }).pipe(catchError(() => of(null)))
            : of(null),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((report) => this.report.set(report));
  }

  /** Lists the pieces that lack this voice, or all again when it is picked already. */
  protected pickVoice(gap: VoiceGap | null): void {
    this.pickedVoice.update((picked) => (picked?.voiceId === gap?.voiceId ? null : gap));
    this.loadNear(SHOWN_SHEETS);
  }

  protected showMore(): void {
    this.loadNear(this.nearSheets().length + MORE_SHEETS);
  }

  private loadNear(size: number): void {
    const id = this.ensembleId();
    const voice = this.pickedVoice();
    if (!id) return;
    this.ensemblesApi
      .nearCompleteSheets(id, size, voice?.voiceId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((near) => {
        // Another ensemble or voice may have been picked in the meantime
        if (id === this.ensembleId() && voice === this.pickedVoice()) this.report.update((report) => report && { ...report, near });
      });
  }

  protected credits(sheet: NearCompleteSheet): string {
    return [sheet.composer, sheet.arranger && 'arr. ' + sheet.arranger].filter(Boolean).join(' · ');
  }
}
