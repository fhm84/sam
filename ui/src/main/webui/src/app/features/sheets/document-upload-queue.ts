import { HttpContext, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable, signal, WritableSignal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MessageService } from '@openng/optimus-ui/api';
import { catchError, concatMap, EMPTY, Observable, Subject, tap } from 'rxjs';
import { DocumentsApiService } from '../../core/api/documents-api.service';
import { serverMessage, SKIP_ERROR_TOAST } from '../../core/error.interceptor';
import { TranslationService } from '../../core/translation.service';
import { ActiveUpload } from '../../shared/components/upload-progress/upload-progress';

interface QueuedUpload extends ActiveUpload {
  basePath: string;
  file: File;
  progress: WritableSignal<number>;
}

/** What became of the files for one sheet or part since its last message. */
interface Batch {
  count: number;
  /** A line for each refused file: its name and, if known, the reason. */
  failed: string[];
}

/**
 * Uploads files to sheets and parts, one after the other: the server changes the same sheet for
 * each. Lives as long as the app, so files still waiting are uploaded even when their part's row,
 * the drawer or the page is closed. Once all files for a sheet or part are through, one message
 * says how it went and names the files that were refused.
 */
@Injectable({ providedIn: 'root' })
export class DocumentUploadQueue {
  private readonly documentsApi = inject(DocumentsApiService);
  private readonly messageService = inject(MessageService);
  private readonly t = inject(TranslationService);

  private readonly queue = new Subject<QueuedUpload>();
  private readonly batches = new Map<string, Batch>();
  private readonly finishedPaths = new Subject<string>();

  /** The file being uploaded and those waiting, for every sheet and part. */
  private readonly uploads = signal<QueuedUpload[]>([]);

  /** The documents path of a sheet or part whose files are all through: its list is out of date. */
  readonly finished: Observable<string> = this.finishedPaths.asObservable();

  constructor() {
    this.queue
      .pipe(
        concatMap((upload) => this.send(upload)),
        takeUntilDestroyed(),
      )
      .subscribe();
  }

  add(basePath: string, files: File[]): void {
    if (files.length === 0) return;
    const added = files.map((file) => ({ basePath, file, filename: file.name, progress: signal(0) }));
    const batch = this.batches.get(basePath) ?? { count: 0, failed: [] };
    batch.count += files.length;
    this.batches.set(basePath, batch);
    this.uploads.update((list) => [...list, ...added]);
    for (const upload of added) this.queue.next(upload);
  }

  /** The files on their way to one sheet or part. */
  uploadsTo(basePath: string): ActiveUpload[] {
    return this.uploads().filter((upload) => upload.basePath === basePath);
  }

  private send(upload: QueuedUpload): Observable<unknown> {
    const context = new HttpContext().set(SKIP_ERROR_TOAST, true);
    return this.documentsApi.upload(upload.basePath, upload.file, undefined, context).pipe(
      tap((event) => {
        if (event.type === 'progress') upload.progress.set(event.progress ?? 0);
      }),
      catchError((error: HttpErrorResponse) => {
        const reason = error.status === 413 ? this.t.t('sheets.detail.fileTooLarge') : serverMessage(error);
        this.batches.get(upload.basePath)!.failed.push(reason ? `${upload.filename}: ${reason}` : upload.filename);
        return EMPTY;
      }),
      tap({ complete: () => this.settle(upload) }),
    );
  }

  private settle(upload: QueuedUpload): void {
    const { basePath } = upload;
    this.uploads.update((list) => list.filter((u) => u !== upload));
    if (this.uploads().some((u) => u.basePath === basePath)) return;
    const batch = this.batches.get(basePath)!;
    this.batches.delete(basePath);
    this.report(batch);
    this.finishedPaths.next(basePath);
  }

  private report({ count, failed }: Batch): void {
    if (failed.length === 0) {
      this.messageService.add({
        severity: 'success',
        summary: count === 1 ? this.t.t('sheets.detail.uploadComplete') : this.t.t('sheets.detail.uploadsComplete', { count }),
      });
      return;
    }
    // Stays until closed: the files named here are missing
    this.messageService.add({
      severity: 'error',
      summary:
        count === 1
          ? this.t.t('sheets.detail.uploadFailed')
          : this.t.t('sheets.detail.uploadsIncomplete', { failed: failed.length, count }),
      detail: failed.join('\n'),
      sticky: true,
    });
  }
}
