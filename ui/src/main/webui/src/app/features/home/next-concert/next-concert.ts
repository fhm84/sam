import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Tag } from '@openng/optimus-ui/tag';
import { catchError, map, of, switchMap } from 'rxjs';

import { CollectionsApiService } from '../../../core/api/collections-api.service';
import { MyAccessService } from '../../../core/auth/my-access.service';
import { TranslationService } from '../../../core/translation.service';
import { CollectionItem, DocumentDownload, NextConcert as Concert } from '../../../model/datamodels';
import { DocumentPreviewDialog } from '../../../shared/components/document-preview-dialog/document-preview-dialog';
import { PartDownload } from '../../../shared/components/part-download/part-download';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { daysUntil, formatEventDay, formatLocalTime } from '../../../shared/utils/date.utils';

/** How many items of the programme are there at first; the rest are a tap away. */
const SHOWN_ITEMS = 5;

/**
 * The next concert on the start page: when, where and how soon. For those with a seat also its
 * programme with their own parts; for those who plan it, how well the pieces are covered.
 */
@Component({
  selector: 'app-next-concert',
  imports: [RouterLink, Tag, TranslatePipe, PartDownload, DocumentPreviewDialog],
  templateUrl: './next-concert.html',
  styleUrl: './next-concert.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NextConcert {
  protected readonly t = inject(TranslationService);
  private readonly collectionsApi = inject(CollectionsApiService);
  protected readonly hasOwnParts = inject(MyAccessService).hasOwnParts;

  readonly concert = input.required<Concert>();
  readonly showProgramme = input(false);

  protected readonly setlist = computed(() => this.concert().collection!);
  protected readonly soon = computed(() => daysUntil(this.setlist().date!, this.t.formatLocale()));
  protected readonly day = computed(() => formatEventDay(this.setlist().date, this.t.formatLocale()));
  /** "19:30", with a known length "19:30 – 21:05"; the end is marked as a guess when a length is missing. */
  protected readonly time = computed(() => {
    const { endsAt, piecesWithoutDuration } = this.concert();
    const start = formatLocalTime(this.setlist().startTime);
    const end = formatLocalTime(endsAt);
    return end && end !== start ? `${start} – ${piecesWithoutDuration ? '~' : ''}${end}` : start;
  });

  private readonly items = toSignal(
    toObservable(computed(() => (this.showProgramme() ? this.setlist().id! : null))).pipe(
      switchMap((id) =>
        id
          ? this.collectionsApi.listItems(id).pipe(
              map((page) => page.data ?? []),
              catchError(() => of([] as CollectionItem[])),
            )
          : of([] as CollectionItem[]),
      ),
    ),
    { initialValue: [] as CollectionItem[] },
  );
  private readonly showsAll = signal(false);
  protected readonly itemCount = computed(() => this.items().length);
  protected readonly shownItems = computed(() => (this.showsAll() ? this.items() : this.items().slice(0, SHOWN_ITEMS)));
  protected readonly hasMore = computed(() => this.itemCount() > this.shownItems().length);
  protected readonly previewDoc = signal<DocumentDownload | null>(null);

  protected showAll(): void {
    this.showsAll.set(true);
  }
}
