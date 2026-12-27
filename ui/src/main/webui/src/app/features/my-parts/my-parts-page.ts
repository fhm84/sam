import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MenuItem } from '@openng/optimus-ui/api';
import { Button } from '@openng/optimus-ui/button';
import { Menu } from '@openng/optimus-ui/menu';
import { TableLazyLoadEvent, TableModule } from '@openng/optimus-ui/table';
import { Tag } from '@openng/optimus-ui/tag';
import { finalize } from 'rxjs';
import { DocumentsApiService } from '../../core/api/documents-api.service';
import { MyPartsApiService } from '../../core/api/my-parts-api.service';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { TranslationService } from '../../core/translation.service';
import { Attachment, Instrumentation, SheetWithMyParts } from '../../model/datamodels';
import { saveDownload } from '../../shared/utils/download.utils';
import { partLabel } from '../../shared/utils/format.utils';

@Component({
  selector: 'app-my-parts-page',
  imports: [TableModule, Tag, Button, Menu, RouterLink, TranslatePipe],
  templateUrl: './my-parts-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MyPartsPage {
  protected readonly t = inject(TranslationService);
  private readonly api = inject(MyPartsApiService);
  private readonly documentsApi = inject(DocumentsApiService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly sheets = signal<SheetWithMyParts[]>([]);
  protected readonly totalRecords = signal(0);
  protected readonly loading = signal(true);

  /** IDs of the parts whose file is on its way. */
  protected readonly downloading = signal<ReadonlySet<string>>(new Set());
  /** The files of the part the menu was opened for. */
  protected readonly fileItems = signal<MenuItem[]>([]);
  private readonly fileMenu = viewChild.required<Menu>('fileMenu');

  protected readonly rows = 20;
  private currentPage = 0;

  protected onLazyLoad(event: TableLazyLoadEvent): void {
    this.currentPage = Math.floor((event.first ?? 0) / this.rows);
    this.load();
  }

  private load(): void {
    this.loading.set(true);
    this.api.find({ page: this.currentPage, size: this.rows })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.sheets.set(res.data ?? []);
          this.totalRecords.set(res.totalCount ?? 0);
          this.loading.set(false);
        },
        error: () => this.loading.set(false),
      });
  }

  /** Downloads the part's file; one with several files lists them to choose from. */
  protected open(sheet: SheetWithMyParts, part: Instrumentation, event: Event): void {
    const files = part.attachments ?? [];
    if (files.length === 1) {
      this.download(sheet, part, files[0]);
      return;
    }
    this.fileItems.set(
      [...files]
        .sort((a, b) => (a.displayName ?? '').localeCompare(b.displayName ?? '', undefined, { numeric: true }))
        .map((file) => ({
          label: file.displayName,
          icon: 'pi pi-download',
          command: () => this.download(sheet, part, file),
        })),
    );
    this.fileMenu().toggle(event);
  }

  private download(sheet: SheetWithMyParts, part: Instrumentation, file: Attachment): void {
    const id = part.id!;
    if (this.downloading().has(id)) return;
    this.downloading.update((ids) => new Set(ids).add(id));
    this.documentsApi
      .download(this.documentsApi.forInstrumentations(sheet.id!, id), file.id!)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.downloading.update((ids) => new Set([...ids].filter((other) => other !== id)))),
      )
      .subscribe({
        next: (response) => saveDownload(response, file.displayName ?? 'download'),
        error: () => {},
      });
  }

  protected readonly partLabel = partLabel;
}
