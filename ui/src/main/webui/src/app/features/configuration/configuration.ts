import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Button } from '@openng/optimus-ui/button';
import { TableModule } from '@openng/optimus-ui/table';
import { Tag } from '@openng/optimus-ui/tag';
import { LocalDatePipe } from '../../shared/pipes/format.pipes';
import { StoredFilesScanPanel } from './stored-files-scan/stored-files-scan';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { AdminAccessApiService, AdminAntivirusApiService, AdminStorageApiService } from '../../core/api';
import { AccessStatus, AntivirusStatus, StorageIntegrityReport } from '../../model/datamodels';

type AntivirusState = 'off' | 'unreachable' | 'outdated' | 'ok';

const ANTIVIRUS_TAGS: Record<AntivirusState, { severity: 'secondary' | 'danger' | 'warn' | 'success'; icon: string }> = {
  off: { severity: 'secondary', icon: 'pi pi-minus-circle' },
  unreachable: { severity: 'danger', icon: 'pi pi-times-circle' },
  outdated: { severity: 'warn', icon: 'pi pi-exclamation-triangle' },
  ok: { severity: 'success', icon: 'pi pi-shield' },
};

/**
 * Admin page: whether reading is restricted to released music, how the virus scan of uploads is (and
 * a scan of the stored files), and the storage integrity check.
 */
@Component({
  selector: 'app-configuration',
  imports: [Button, LocalDatePipe, StoredFilesScanPanel, TableModule, Tag, TranslatePipe],
  templateUrl: './configuration.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Configuration {
  private readonly accessApi = inject(AdminAccessApiService);
  private readonly antivirusApi = inject(AdminAntivirusApiService);
  private readonly storageApi = inject(AdminStorageApiService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly access = signal<AccessStatus | null>(null);
  protected readonly accessFailed = signal(false);

  protected readonly antivirus = signal<AntivirusStatus | null>(null);
  protected readonly antivirusFailed = signal(false);
  protected readonly antivirusState = computed((): AntivirusState | null => {
    const status = this.antivirus();
    if (!status) return null;
    if (!status.enabled) return 'off';
    if (!status.reachable) return 'unreachable';
    return status.signaturesOutdated ? 'outdated' : 'ok';
  });
  protected readonly antivirusTags = ANTIVIRUS_TAGS;

  protected readonly running = signal(false);
  protected readonly report = signal<StorageIntegrityReport | null>(null);
  protected readonly failed = signal(false);

  /** Damaged and missing files together: both are documents that can't be served as stored. */
  protected readonly brokenDocuments = computed(() => {
    const r = this.report();
    return r ? [...(r.mismatches ?? []), ...(r.missingFiles ?? [])] : [];
  });

  protected readonly clean = computed(() => {
    const r = this.report();
    return (
      !!r &&
      !r.mismatches?.length &&
      !r.missingFiles?.length &&
      !r.orphanedFiles?.length &&
      !r.leftoverTempFiles?.length
    );
  });

  constructor() {
    this.accessApi
      .status()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (status) => this.access.set(status),
        error: () => this.accessFailed.set(true),
      });
    this.antivirusApi
      .status()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (status) => this.antivirus.set(status),
        error: () => this.antivirusFailed.set(true),
      });
  }

  protected runCheck(): void {
    this.running.set(true);
    this.failed.set(false);
    this.storageApi
      .checkIntegrity()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (report) => {
          this.report.set(report);
          this.running.set(false);
        },
        error: () => {
          this.failed.set(true);
          this.running.set(false);
        },
      });
  }
}
