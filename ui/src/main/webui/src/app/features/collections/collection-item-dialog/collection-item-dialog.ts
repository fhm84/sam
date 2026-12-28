import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MessageService } from '@openng/optimus-ui/api';
import { Button } from '@openng/optimus-ui/button';
import { Dialog } from '@openng/optimus-ui/dialog';
import { FloatLabel } from '@openng/optimus-ui/floatlabel';
import { InputNumber } from '@openng/optimus-ui/inputnumber';
import { InputText } from '@openng/optimus-ui/inputtext';
import { Textarea } from '@openng/optimus-ui/textarea';
import { Tooltip } from '@openng/optimus-ui/tooltip';
import { CollectionsApiService } from '../../../core/api';
import { TranslationService } from '../../../core/translation.service';
import { CollectionItem } from '../../../model/datamodels';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { durationMinutes } from '../../../shared/utils/format.utils';

/** What a new interval starts with; both can be changed before saving. */
const INTERVAL_MINUTES = 20;

/**
 * One item of a collection: a new text block (no `item`), or an item to edit: a sheet's
 * label, or a text block's label, text and minutes. `draftText` fills the text with an AI draft.
 * An interval is a new text block whose text and minutes are filled in.
 */
@Component({
  selector: 'app-collection-item-dialog',
  imports: [ReactiveFormsModule, Dialog, Button, FloatLabel, InputNumber, InputText, Textarea, Tooltip, TranslatePipe],
  templateUrl: './collection-item-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CollectionItemDialog {
  protected readonly t = inject(TranslationService);
  private readonly collectionsApi = inject(CollectionsApiService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);

  readonly collectionId = input.required<string>();
  /** The item to edit; none for a new text block. */
  readonly item = input<CollectionItem | null>(null);
  /** A drafted text that replaces the text block's own when the dialog opens. */
  readonly draftText = input<string | null>(null);
  /** Whether the new text block is an interval. */
  readonly interval = input(false);
  /** Whether the collection has a running order, so a text block may take minutes. */
  readonly timed = input(false);
  readonly visible = model(false);
  /** The item was saved: the page loads its items again. */
  readonly saved = output<void>();

  protected readonly saving = signal(false);
  /** Counts the openings, so a save answered after the dialog was opened again leaves it alone. */
  private opening = 0;
  protected readonly form = new FormGroup({
    identifier: new FormControl('', { nonNullable: true }),
    textContent: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    minutes: new FormControl<number | null>(null),
  });

  constructor() {
    // Opening, or another item or draft while open (a draft that arrives late), fills the form afresh
    effect(() => {
      const open = this.visible();
      this.item();
      this.draftText();
      this.interval();
      if (open) untracked(() => this.reset());
    });
  }

  /** A sheet's label may be empty; a text block needs its text. */
  protected canSave(): boolean {
    return this.item()?.type === 'SHEET' || this.form.valid;
  }

  protected save(): void {
    if (!this.canSave() || this.saving()) return;
    const item = this.item();
    const { identifier, textContent, minutes } = this.form.getRawValue();
    // eslint-disable-next-line no-restricted-syntax -- the model types Duration as long, the wire carries an ISO string
    const duration = (minutes ? `PT${minutes}M` : undefined) as unknown as never;
    const request = !item
      ? this.collectionsApi.addItem(this.collectionId(), { type: 'TEXT', identifier, textContent, duration })
      : this.collectionsApi.updateItem(
          this.collectionId(),
          item.id!,
          item.type === 'SHEET' ? { ...item, identifier } : { ...item, identifier, textContent, duration },
        );
    const opening = this.opening;
    this.saving.set(true);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.saving.set(false);
        this.messageService.add({
          severity: 'success',
          summary: this.t.t(item ? 'collections.items.messages.updated' : 'collections.items.messages.textBlockAdded'),
        });
        this.saved.emit();
        if (opening === this.opening) this.visible.set(false);
      },
      error: () => this.saving.set(false),
    });
  }

  private reset(): void {
    const item = this.item();
    this.opening++;
    // A save still on its way keeps Save disabled until it is answered
    this.form.reset({
      identifier: item?.identifier ?? '',
      textContent: this.draftText() ?? item?.textContent ?? (this.interval() ? this.t.t('collections.items.interval') : ''),
      minutes: item ? durationMinutes(item.duration) : this.interval() ? INTERVAL_MINUTES : null,
    });
  }
}
