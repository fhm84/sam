import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MessageService } from '@openng/optimus-ui/api';
import { Button } from '@openng/optimus-ui/button';
import { Dialog } from '@openng/optimus-ui/dialog';
import { FloatLabel } from '@openng/optimus-ui/floatlabel';
import { Textarea } from '@openng/optimus-ui/textarea';
import { Tooltip } from '@openng/optimus-ui/tooltip';
import { CollectionsApiService } from '../../../core/api';
import { TranslationService } from '../../../core/translation.service';
import { SuggestedSetlistItem } from '../../../model/datamodels';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';

/** The AI setlist assistant: describe the programme, get sheets suggested, add them one by one. */
@Component({
  selector: 'app-setlist-assistant-dialog',
  imports: [ReactiveFormsModule, Dialog, Button, FloatLabel, Textarea, Tooltip, TranslatePipe],
  templateUrl: './setlist-assistant-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SetlistAssistantDialog {
  protected readonly t = inject(TranslationService);
  private readonly collectionsApi = inject(CollectionsApiService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);

  readonly collectionId = input.required<string>();
  readonly visible = model(false);
  /** A suggested sheet was added: the page loads its items again. */
  readonly added = output<void>();

  protected readonly goal = new FormControl('', { nonNullable: true, validators: [Validators.required] });
  protected readonly suggestions = signal<SuggestedSetlistItem[]>([]);
  protected readonly loading = signal(false);
  protected readonly requested = signal(false);
  protected readonly addingSheetId = signal<string | null>(null);

  /** Counts the openings, so suggestions asked for before the dialog was opened again are dropped. */
  private opening = 0;

  constructor() {
    effect(() => {
      if (this.visible()) untracked(() => this.reset());
    });
  }

  protected requestSuggestions(): void {
    if (this.goal.invalid) return;
    const opening = this.opening;
    this.loading.set(true);
    this.requested.set(true);
    this.collectionsApi
      .suggestItems(this.collectionId(), { goal: this.goal.value })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          if (opening !== this.opening) return;
          this.suggestions.set(result.items ?? []);
          this.loading.set(false);
        },
        error: () => {
          if (opening !== this.opening) return;
          this.loading.set(false);
          this.messageService.add({ severity: 'error', summary: this.t.t('collections.items.assistant.suggestError') });
        },
      });
  }

  protected add(suggestion: SuggestedSetlistItem): void {
    const sheetId = suggestion.sheetId;
    if (!sheetId) return;
    this.addingSheetId.set(sheetId);
    this.collectionsApi
      .addItem(this.collectionId(), { type: 'SHEET', sheetId })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.addingSheetId.set(null);
          this.suggestions.update((list) => list.filter((s) => s.sheetId !== sheetId));
          this.messageService.add({ severity: 'success', summary: this.t.t('collections.items.messages.sheetAdded') });
          this.added.emit();
        },
        error: () => {
          this.addingSheetId.set(null);
          this.messageService.add({ severity: 'error', summary: this.t.t('collections.items.messages.error') });
        },
      });
  }

  private reset(): void {
    this.opening++;
    this.goal.reset('');
    this.suggestions.set([]);
    this.requested.set(false);
    this.loading.set(false);
  }
}
