import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  DestroyRef,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Button } from '@openng/optimus-ui/button';
import { Checkbox } from '@openng/optimus-ui/checkbox';
import { Dialog } from '@openng/optimus-ui/dialog';
import { Divider } from '@openng/optimus-ui/divider';
import { MessageService } from '@openng/optimus-ui/api';
import { Tag } from '@openng/optimus-ui/tag';
import { EscapeWhenClosable } from '../../../shared/directives/escape-when-closable';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { TranslationService } from '../../../core/translation.service';
import { SheetsApiService } from '../../../core/api';
import { DifficultyLevelKey, DIFFICULTY_LEVELS } from '../../../shared/constants';
import { SheetEnrichment, SheetMusic, Style } from '../../../model/datamodels';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

@Component({
  selector: 'app-enrichment-dialog',
  imports: [Dialog, EscapeWhenClosable, Button, Checkbox, Divider, Tag, FormsModule, TranslatePipe],
  templateUrl: './enrichment-dialog.html',
  styleUrl: './enrichment-dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EnrichmentDialog {
  private readonly destroyRef = inject(DestroyRef);

  protected readonly t = inject(TranslationService);
  private readonly sheetsApi = inject(SheetsApiService);
  private readonly messageService = inject(MessageService);

  readonly sheet = input.required<SheetMusic>();
  readonly visible = input(false);
  readonly visibleChange = output<boolean>();
  readonly enriched = output<void>();

  protected readonly phase = signal<'loading' | 'review' | 'error'>('loading');
  protected readonly enrichment = signal<SheetEnrichment | null>(null);
  protected readonly applying = signal(false);

  // Per-field acceptance state
  protected readonly acceptedTags = signal(new Set<string>());
  protected readonly acceptStyle = signal(false);
  protected readonly acceptDifficulty = signal(false);
  protected readonly acceptYear = signal(false);
  protected readonly acceptNotes = signal(false);

  protected readonly hasSuggestions = computed(() => {
    const e = this.enrichment();
    if (!e) return false;
    return (
      (e.suggestedTags?.length ?? 0) > 0 ||
      e.suggestedStyle != null ||
      e.suggestedDifficultyLevel != null ||
      e.suggestedYearOfComposition != null ||
      e.suggestedAdditionalNotes != null
    );
  });

  protected readonly styleLabel = computed(() => {
    const s = this.enrichment()?.suggestedStyle;
    return s ? this.t.t(`sheets.styles.${s}`) : '';
  });

  protected readonly difficultyLabel = computed(() => {
    const grade = this.enrichment()?.suggestedDifficultyLevel;
    if (grade == null) return '';
    const key: DifficultyLevelKey = DIFFICULTY_LEVELS[grade - 1] ?? 'EASY';
    return this.t.t(`sheets.difficultyLevels.${key}`);
  });

  constructor() {
    effect(() => {
      if (this.visible()) {
        this.start();
      }
    });
  }

  private start(): void {
    this.phase.set('loading');
    this.enrichment.set(null);
    this.applying.set(false);
    this.resetAcceptState();
    const sheetId = this.sheet().id!;
    this.sheetsApi.enrich(sheetId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        this.enrichment.set(result);
        this.prefill(result);
        this.phase.set('review');
      },
      error: () => {
        this.phase.set('error');
      },
    });
  }

  private resetAcceptState(): void {
    this.acceptedTags.set(new Set());
    this.acceptStyle.set(false);
    this.acceptDifficulty.set(false);
    this.acceptYear.set(false);
    this.acceptNotes.set(false);
  }

  private prefill(e: SheetEnrichment): void {
    // Pre-accept all suggested tags
    this.acceptedTags.set(new Set(e.suggestedTags ?? []));
    this.acceptStyle.set(e.suggestedStyle != null);
    this.acceptDifficulty.set(e.suggestedDifficultyLevel != null);
    this.acceptYear.set(e.suggestedYearOfComposition != null);
    this.acceptNotes.set(e.suggestedAdditionalNotes != null);
  }

  protected isTagAccepted(tag: string): boolean {
    return this.acceptedTags().has(tag);
  }

  protected toggleTag(tag: string, checked: boolean): void {
    this.acceptedTags.update((tags) => {
      const next = new Set(tags);
      if (checked) {
        next.add(tag);
      } else {
        next.delete(tag);
      }
      return next;
    });
  }

  protected canApply(): boolean {
    if (this.phase() !== 'review') return false;
    const e = this.enrichment();
    if (!e) return false;
    return (
      this.acceptedTags().size > 0 ||
      (this.acceptStyle() && e.suggestedStyle != null) ||
      (this.acceptDifficulty() && e.suggestedDifficultyLevel != null) ||
      (this.acceptYear() && e.suggestedYearOfComposition != null) ||
      (this.acceptNotes() && e.suggestedAdditionalNotes != null)
    );
  }

  protected apply(): void {
    if (!this.canApply()) return;
    const e = this.enrichment()!;
    const current = this.sheet();
    const updated: SheetMusic = { ...current };

    if (this.acceptedTags().size > 0) {
      const existing = new Set(current.tags ?? []);
      for (const tag of this.acceptedTags()) existing.add(tag);
      updated.tags = [...existing];
    }
    if (this.acceptStyle() && e.suggestedStyle != null) {
      updated.style = e.suggestedStyle as Style;
    }
    if (this.acceptDifficulty() && e.suggestedDifficultyLevel != null) {
      updated.difficultyLevel = e.suggestedDifficultyLevel as SheetMusic['difficultyLevel'];
    }
    if (this.acceptYear() && e.suggestedYearOfComposition != null) {
      updated.yearOfComposition = e.suggestedYearOfComposition;
    }
    if (this.acceptNotes() && e.suggestedAdditionalNotes != null) {
      updated.additionalNotes = e.suggestedAdditionalNotes;
    }

    this.applying.set(true);
    this.sheetsApi.update(current.id!, updated)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.applying.set(false);
          this.messageService.add({
            severity: 'success',
            summary: this.t.t('enrichment.messages.applied'),
          });
          this.enriched.emit();
          this.close();
        },
        error: () => {
          this.applying.set(false);
          this.messageService.add({
            severity: 'error',
            summary: this.t.t('enrichment.messages.error'),
          });
        },
      });
  }

  protected retry(): void {
    this.start();
  }

  protected close(): void {
    this.visibleChange.emit(false);
  }
}
