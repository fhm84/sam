import { Component, computed, DestroyRef, inject, OnChanges, output, signal, SimpleChanges, ChangeDetectionStrategy, input } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { TableModule } from '@openng/optimus-ui/table';
import { Dialog } from '@openng/optimus-ui/dialog';
import { ConfirmationService, MessageService } from '@openng/optimus-ui/api';
import { Button } from '@openng/optimus-ui/button';
import { InputText } from '@openng/optimus-ui/inputtext';
import { FloatLabel } from '@openng/optimus-ui/floatlabel';
import { Tooltip } from '@openng/optimus-ui/tooltip';
import { Tag } from '@openng/optimus-ui/tag';
import { LocalDatePipe } from '../../shared/pipes/format.pipes';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { TranslationService } from '../../core/translation.service';
import { CollectionsApiService } from '../../core/api';
import { Performance, SheetCollection } from '../../model/datamodels';
import { AuthService } from '../../core/auth/auth.service';
import { CollectionPicker } from './collection-picker/collection-picker';

@Component({
  selector: 'app-sheet-collections',
  imports: [
    CollectionPicker,
    RouterLink,
    ReactiveFormsModule,
    TableModule,
    Dialog,
    Button,
    InputText,
    FloatLabel,
    Tooltip,
    Tag,
    LocalDatePipe,
    TranslatePipe,
  ],
  templateUrl: './sheet-collections.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './sheet-collections.scss',
})
export class SheetCollections implements OnChanges {
  protected readonly t = inject(TranslationService);
  protected readonly auth = inject(AuthService);
  private readonly collectionsApi = inject(CollectionsApiService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);

  readonly sheetId = input.required<string>();
  /** When the sheet was played: marks these setlists. */
  readonly performances = input<Performance[]>([]);
  /** The sheet joined or left a collection. */
  readonly changed = output<void>();

  // ── Membership table ───────────────────────────────────
  protected readonly collections = signal<SheetCollection[]>([]);
  /** The concerts, the latest first, then what has no date, by name as the server sorts it. */
  protected readonly sorted = computed(() =>
    [...this.collections()].sort((a, b) => String(b.date ?? '').localeCompare(String(a.date ?? ''))),
  );
  /** How often the sheet was played, by setlist. */
  protected readonly played = computed(() => new Map(this.performances().map((p) => [p.collectionId, p.times])));
  protected readonly loading = signal(true);

  // ── Add dialog ─────────────────────────────────────────
  protected readonly addDialogVisible = signal(false);
  protected readonly saving = signal(false);
  protected readonly selectedCollection = signal<SheetCollection | null>(null);

  protected readonly identifierForm = new FormGroup({
    identifier: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
  });

  protected get canAdd(): boolean {
    return !!this.selectedCollection() && this.identifierForm.valid;
  }

  ngOnChanges(changes: SimpleChanges<SheetCollections>): void {
    if (changes.sheetId && this.sheetId()) {
      this.loadCollections();
    }
  }

  private loadCollections(): void {
    this.loading.set(true);
    this.collectionsApi.getCollectionsForSheet(this.sheetId(), { page: 0, size: 100 }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (res) => {
        this.collections.set(res.data ?? []);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
      },
    });
  }

  // ── Add ───────────────────────────────────────────────
  public openAdd(): void {
    this.selectedCollection.set(null);
    this.identifierForm.reset();
    this.addDialogVisible.set(true);
  }

  protected onAdd(): void {
    if (!this.canAdd) return;
    const payload = {
      type: 'SHEET' as const,
      identifier: this.identifierForm.controls.identifier.value,
      sheetId: this.sheetId(),
    };
    this.saving.set(true);
    this.collectionsApi.addItem(this.selectedCollection()!.id!.toString(), payload).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.saving.set(false);
        this.addDialogVisible.set(false);
        this.messageService.add({
          severity: 'success',
          summary: this.t.t('collections.items.messages.sheetAdded'),
        });
        this.loadCollections();
        this.changed.emit();
      },
      error: () => {
        this.saving.set(false);
      },
    });
  }

  // ── Remove ────────────────────────────────────────────
  protected confirmRemove(collection: SheetCollection): void {
    const collectionSheetId = collection.items?.[0]?.id?.toString();
    if (!collectionSheetId) return;
    this.confirmationService.confirm({
      message: this.t.t('sheets.collections.remove.confirm', { name: collection.name ?? '' }),
      header: this.t.t('sheets.collections.remove.header'),
      icon: 'pi pi-exclamation-triangle',
      acceptButtonStyleClass: 'p-button-danger',
      accept: () => {
        this.collectionsApi.removeItem(collection.id!.toString(), collectionSheetId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
          next: () => {
            this.messageService.add({
              severity: 'success',
              summary: this.t.t('collections.items.messages.removed'),
            });
            this.loadCollections();
            this.changed.emit();
          },
          error: () => {},
        });
      },
    });
  }
}
