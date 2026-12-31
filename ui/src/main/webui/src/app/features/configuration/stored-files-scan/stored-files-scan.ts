import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Button } from '@openng/optimus-ui/button';
import { ProgressBar } from '@openng/optimus-ui/progressbar';
import { TableModule } from '@openng/optimus-ui/table';
import { Tag } from '@openng/optimus-ui/tag';
import { LocalDateTimePipe } from '../../../shared/pipes/format.pipes';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { AdminAntivirusApiService } from '../../../core/api';
import { StoredFilesScan } from '../../../model/datamodels';

const POLL_MILLIS = 2000;

/**
 * Starts the virus scan of the files that are already stored, and shows how far it is and what it
 * found. It runs on the server: leaving the page doesn't end it, and coming back shows it again.
 */
@Component({
  selector: 'app-stored-files-scan',
  imports: [Button, LocalDateTimePipe, ProgressBar, RouterLink, TableModule, Tag, TranslatePipe],
  templateUrl: './stored-files-scan.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StoredFilesScanPanel {
  private readonly api = inject(AdminAntivirusApiService);
  private readonly destroyRef = inject(DestroyRef);

  /** Whether the scanner answers; without it a scan gets nowhere. */
  readonly scannerReady = input.required<boolean>();

  protected readonly scan = signal<StoredFilesScan | null>(null);
  protected readonly starting = signal(false);
  protected readonly failed = signal(false);

  protected readonly running = computed(() => this.scan()?.state === 'RUNNING');
  protected readonly percent = computed(() => {
    const { files, scanned } = this.scan() ?? {};
    return files ? Math.floor(((scanned ?? 0) * 100) / files) : 0;
  });
  protected readonly counts = computed(() => ({ scanned: this.scan()?.scanned ?? 0, files: this.scan()?.files ?? 0 }));

  /** "Clean" only for a scan that went through and had a result for every file. */
  protected readonly result = computed((): 'infected' | 'stopped' | 'incomplete' | 'clean' | null => {
    const scan = this.scan();
    if (scan?.infected?.length) return 'infected';
    if (scan?.state === 'STOPPED') return 'stopped';
    if (scan?.state !== 'FINISHED') return null;
    return scan.unscanned?.length ? 'incomplete' : 'clean';
  });

  private nextPoll?: ReturnType<typeof setTimeout>;

  constructor() {
    this.destroyRef.onDestroy(() => clearTimeout(this.nextPoll));
    this.load();
  }

  protected start(): void {
    this.starting.set(true);
    this.api
      .scanStoredFiles()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (scan) => {
          this.starting.set(false);
          this.show(scan);
        },
        // The interceptor's toast says why
        error: () => this.starting.set(false),
      });
  }

  private load(): void {
    this.api
      .storedFiles()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (scan) => this.show(scan),
        error: () => {
          this.failed.set(true);
          // The scan goes on without us: a server that is briefly away doesn't end the display
          if (this.running()) this.pollLater();
        },
      });
  }

  private show(scan: StoredFilesScan): void {
    this.failed.set(false);
    this.scan.set(scan);
    if (this.running()) this.pollLater();
  }

  private pollLater(): void {
    clearTimeout(this.nextPoll);
    this.nextPoll = setTimeout(() => this.load(), POLL_MILLIS);
  }
}
