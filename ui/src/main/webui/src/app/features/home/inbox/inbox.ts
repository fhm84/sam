import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { FileSelectEvent, FileUpload } from '@openng/optimus-ui/fileupload';
import { catchError, filter, forkJoin, of, startWith, switchMap } from 'rxjs';

import { DocumentsApiService } from '../../../core/api/documents-api.service';
import { HomeApiService } from '../../../core/api/home-api.service';
import { DocumentUploadQueue } from '../../../core/document-upload-queue';
import { TranslationService } from '../../../core/translation.service';
import { ActivityEntry, ActivityType, InboxStats } from '../../../model/datamodels';
import { UploadProgressList } from '../../../shared/components/upload-progress/upload-progress';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { daysUntil } from '../../../shared/utils/date.utils';

const ICONS: Record<ActivityType, string> = {
  SHEETS_ADDED: 'pi-file-plus',
  DOCUMENTS_CLASSIFIED: 'pi-sparkles',
  MEMBERS_JOINED: 'pi-user-plus',
  MEMBERS_LEFT: 'pi-user-minus',
};

/**
 * The librarian's inbox on the start page: what waits, what happened in the archive lately, and
 * a quick way to upload.
 */
@Component({
  selector: 'app-inbox',
  imports: [RouterLink, FileUpload, UploadProgressList, TranslatePipe],
  templateUrl: './inbox.html',
  styleUrl: './inbox.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Inbox {
  protected readonly t = inject(TranslationService);
  private readonly homeApi = inject(HomeApiService);
  private readonly uploadQueue = inject(DocumentUploadQueue);
  private readonly uploadPath = inject(DocumentsApiService).forTopLevel();
  private readonly destroyRef = inject(DestroyRef);

  /** `null` until loaded, or when loading failed (the message for that is there already). */
  protected readonly stats = signal<InboxStats | null>(null);
  private readonly activity = signal<ActivityEntry[] | null>(null);

  protected readonly entries = computed(() =>
    this.activity()?.map((entry) => ({
      icon: ICONS[entry.type!],
      text: this.textOf(entry),
      link: linkOf(entry),
      day: daysUntil(entry.day!, this.t.formatLocale()),
    })),
  );

  protected readonly uploads = computed(() => this.uploadQueue.uploadsTo(this.uploadPath));

  constructor() {
    // Again after an upload: its documents now wait to be assigned
    this.uploadQueue.finished
      .pipe(
        filter((path) => path === this.uploadPath),
        startWith(null),
        switchMap(() =>
          forkJoin({
            stats: this.homeApi.inboxStats().pipe(catchError(() => of(null))),
            activity: this.homeApi.activity().pipe(catchError(() => of(null))),
          }),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ stats, activity }) => {
        this.stats.set(stats);
        this.activity.set(activity);
      });
  }

  protected onSelect(event: FileSelectEvent): void {
    // Really the input's FileList, which is emptied after this event
    this.uploadQueue.add(this.uploadPath, [...event.files]);
  }

  private textOf(entry: ActivityEntry): string {
    const one = entry.count === 1;
    // Several documents can belong to one named piece; several pieces or members have no name
    const form = entry.name ? (one ? 'one' : 'manyNamed') : one ? 'oneUnnamed' : 'many';
    return this.t.t(`home.inbox.${entry.type}.${form}`, {
      count: entry.count ?? 0,
      name: entry.name ?? '',
      ensemble: entry.ensembleName ?? this.t.t('home.inbox.deletedEnsemble'),
    });
  }
}

/** The piece or the ensemble; members have no page of their own. */
function linkOf(entry: ActivityEntry): string[] | null {
  switch (entry.type) {
    case 'SHEETS_ADDED':
      return entry.entityId ? ['/sheets', entry.entityId] : ['/explore'];
    case 'DOCUMENTS_CLASSIFIED':
      return entry.entityId ? ['/sheets', entry.entityId] : null;
    default:
      return entry.ensembleName ? ['/admin/ensembles', entry.ensembleId!] : null;
  }
}
