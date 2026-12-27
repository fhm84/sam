import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TableLazyLoadEvent, TableModule } from '@openng/optimus-ui/table';
import { Tag } from '@openng/optimus-ui/tag';
import { MyPartsApiService } from '../../core/api/my-parts-api.service';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { TranslationService } from '../../core/translation.service';
import { DocumentDownload, SheetWithMyParts } from '../../model/datamodels';
import { DocumentPreviewDialog } from '../../shared/components/document-preview-dialog/document-preview-dialog';
import { PartDownload } from '../../shared/components/part-download/part-download';

@Component({
  selector: 'app-my-parts-page',
  imports: [DocumentPreviewDialog, TableModule, Tag, PartDownload, RouterLink, TranslatePipe],
  templateUrl: './my-parts-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MyPartsPage {
  protected readonly t = inject(TranslationService);
  private readonly api = inject(MyPartsApiService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly sheets = signal<SheetWithMyParts[]>([]);
  protected readonly totalRecords = signal(0);
  protected readonly loading = signal(true);

  /** The document in the preview dialog. */
  protected readonly previewDoc = signal<DocumentDownload | null>(null);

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
}
