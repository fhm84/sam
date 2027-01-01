import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MessageService } from '@openng/optimus-ui/api';
import { Button } from '@openng/optimus-ui/button';
import { Dialog } from '@openng/optimus-ui/dialog';
import { SplitButton } from '@openng/optimus-ui/splitbutton';

import { CollectionsApiService, SheetsApiService } from '../../../../core/api';
import { MyAccessService } from '../../../../core/auth/my-access.service';
import { TranslationService } from '../../../../core/translation.service';
import { AddSheetsResult, SheetCollection, SheetMusicSearchResult } from '../../../../model/datamodels';
import { TranslatePipe } from '../../../../shared/pipes/translate.pipe';
import { saveDownload } from '../../../../shared/utils/download.utils';
import { splitMenuItems } from '../../../../shared/utils/menu.utils';
import { CollectionPicker } from '../../collection-picker/collection-picker';
import { MAX_SELECTED, SheetSelection } from '../sheet-selection';

/** What can be done with the chosen sheets: add them to a collection or setlist, export them. */
@Component({
  selector: 'app-selection-bar',
  imports: [Button, CollectionPicker, Dialog, SplitButton, TranslatePipe],
  templateUrl: './selection-bar.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SelectionBar {
  protected readonly t = inject(TranslationService);
  private readonly sheetsApi = inject(SheetsApiService);
  private readonly collectionsApi = inject(CollectionsApiService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);

  readonly selection = input.required<SheetSelection>();
  /** The page of sheets shown, to choose all of it. */
  readonly sheets = input.required<SheetMusicSearchResult[]>();

  /** Sheets joined a collection: if it is a past setlist, they now count as played. */
  readonly added = output<void>();

  protected readonly canAdd = inject(MyAccessService).managesCollections;
  protected readonly max = MAX_SELECTED;
  protected readonly wholePage = computed(() => this.sheets().every((sheet) => this.selection().has(sheet)));

  protected readonly dialogVisible = signal(false);
  protected readonly collection = signal<SheetCollection | null>(null);
  protected readonly adding = signal(false);
  protected readonly exporting = signal(false);

  protected readonly exportMenuItems = splitMenuItems([
    { label: 'JSON', icon: 'pi pi-file', command: () => this.export('JSON') },
    { label: 'CSV', icon: 'pi pi-table', command: () => this.export('CSV') },
  ]);

  protected openDialog(): void {
    this.collection.set(null);
    this.dialogVisible.set(true);
  }

  protected add(): void {
    const collection = this.collection();
    if (!collection || this.adding()) return;
    this.adding.set(true);
    this.collectionsApi
      .addSheets(collection.id!, this.selection().ids())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.adding.set(false);
          this.dialogVisible.set(false);
          this.selection().clear();
          this.report(collection, result);
          if (result.added > 0) this.added.emit();
        },
        error: () => this.adding.set(false),
      });
  }

  private report(collection: SheetCollection, { added, alreadyThere }: AddSheetsResult): void {
    this.messageService.add({
      severity: added > 0 ? 'success' : 'info',
      summary: this.t.t('sheets.selection.added', { count: added, name: collection.name ?? '' }),
      detail: alreadyThere > 0 ? this.t.t('sheets.selection.alreadyThere', { count: alreadyThere }) : undefined,
    });
  }

  /** The sheets stay chosen: they may be meant for a setlist, too. */
  protected export(format: 'ZIP' | 'JSON' | 'CSV'): void {
    if (this.exporting()) return;
    this.exporting.set(true);
    this.sheetsApi
      .exportSheets(this.selection().ids(), format)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          this.exporting.set(false);
          // No content: none of them is there any more
          if (response.body?.size) saveDownload(response, 'export');
          else this.exportFailed();
        },
        error: () => {
          this.exporting.set(false);
          this.exportFailed();
        },
      });
  }

  private exportFailed(): void {
    this.messageService.add({ severity: 'error', summary: this.t.t('sheets.export.error') });
  }
}
