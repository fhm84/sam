import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { debounceTime, Subject } from 'rxjs';
import { MessageService } from '@openng/optimus-ui/api';
import { Button } from '@openng/optimus-ui/button';
import { Checkbox } from '@openng/optimus-ui/checkbox';
import { Dialog } from '@openng/optimus-ui/dialog';
import { FloatLabel } from '@openng/optimus-ui/floatlabel';
import { IconField } from '@openng/optimus-ui/iconfield';
import { InputIcon } from '@openng/optimus-ui/inputicon';
import { InputText } from '@openng/optimus-ui/inputtext';
import { TableLazyLoadEvent, TableModule } from '@openng/optimus-ui/table';
import { Tooltip } from '@openng/optimus-ui/tooltip';
import { CollectionsApiService, SheetsApiService } from '../../../core/api';
import { TranslationService } from '../../../core/translation.service';
import { SheetMusicSearchResult } from '../../../model/datamodels';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { SheetPreviewDialog } from '../sheet-preview-dialog/sheet-preview-dialog';

/**
 * Adds a sheet to a collection: search the archive, pick a sheet (a preview on the eye
 * button), give it a label ("identifier", e.g. its number in the folder) and save. With
 * "create another" the dialog stays open for the next sheet.
 */
@Component({
  selector: 'app-add-sheet-dialog',
  imports: [
    FormsModule,
    ReactiveFormsModule,
    Dialog,
    TableModule,
    Button,
    Checkbox,
    FloatLabel,
    IconField,
    InputIcon,
    InputText,
    Tooltip,
    TranslatePipe,
    SheetPreviewDialog,
  ],
  templateUrl: './add-sheet-dialog.html',
  styleUrl: './add-sheet-dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AddSheetDialog {
  protected readonly t = inject(TranslationService);
  private readonly collectionsApi = inject(CollectionsApiService);
  private readonly sheetsApi = inject(SheetsApiService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);

  readonly collectionId = input.required<string>();
  readonly visible = model(false);
  /** A sheet was added: the page loads its items again. */
  readonly added = output<void>();

  protected readonly selected = signal<SheetMusicSearchResult | null>(null);
  protected readonly saving = signal(false);
  /** Counts the openings, so an add answered after the dialog was opened again leaves it alone. */
  private opening = 0;
  protected readonly createAnother = signal(false);
  protected readonly identifierForm = new FormGroup({
    identifier: new FormControl('', { nonNullable: true }),
  });

  protected readonly searchResults = signal<SheetMusicSearchResult[]>([]);
  protected readonly searchTotal = signal(0);
  protected readonly searchLoading = signal(false);
  protected readonly searchRows = signal(10);
  protected readonly searchPage = signal(0);
  private query = '';
  private readonly searchInput = new Subject<string>();

  protected readonly previewSheetId = signal<string | null>(null);
  protected readonly previewVisible = signal(false);

  constructor() {
    // Opening starts afresh; the results table, created with the dialog's content, then loads the first page
    effect(() => {
      if (this.visible()) untracked(() => this.reset());
    });
    this.searchInput.pipe(debounceTime(300), takeUntilDestroyed(this.destroyRef)).subscribe((query) => {
      this.query = query;
      this.selected.set(null);
      this.searchPage.set(0);
      this.search();
    });
  }

  protected onSearchInput(event: Event): void {
    this.searchInput.next((event.target as HTMLInputElement).value);
  }

  protected onSearchLazyLoad(event: TableLazyLoadEvent): void {
    const rows = event.rows ?? this.searchRows();
    this.searchRows.set(rows);
    this.searchPage.set(Math.floor((event.first ?? 0) / rows));
    this.search();
  }

  protected openPreview(sheet: SheetMusicSearchResult, event: MouseEvent): void {
    event.stopPropagation();
    this.previewSheetId.set(sheet.id!);
    this.previewVisible.set(true);
  }

  protected add(): void {
    const sheet = this.selected();
    if (!sheet || this.saving()) return;
    const opening = this.opening;
    this.saving.set(true);
    this.collectionsApi
      .addItem(this.collectionId(), {
        type: 'SHEET',
        identifier: this.identifierForm.controls.identifier.value,
        sheetId: sheet.id!,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.messageService.add({ severity: 'success', summary: this.t.t('collections.items.messages.sheetAdded') });
          this.added.emit();
          if (opening !== this.opening) return;
          if (this.createAnother()) {
            this.selected.set(null);
            this.identifierForm.reset();
          } else {
            this.visible.set(false);
          }
        },
        error: () => this.saving.set(false),
      });
  }

  private reset(): void {
    this.selected.set(null);
    this.query = '';
    this.searchPage.set(0);
    this.createAnother.set(false);
    this.opening++;
    // An add still on its way keeps Save disabled until it is answered
    this.identifierForm.reset();
    this.searchResults.set([]);
  }

  private search(): void {
    this.searchLoading.set(true);
    this.sheetsApi
      .find({ query: this.query || undefined, page: this.searchPage(), size: this.searchRows() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.searchResults.set(res.data ?? []);
          this.searchTotal.set(res.totalCount ?? 0);
          this.searchLoading.set(false);
        },
        error: () => this.searchLoading.set(false),
      });
  }
}
