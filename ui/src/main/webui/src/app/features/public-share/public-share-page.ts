import {
  ChangeDetectionStrategy,
  Component,
  inject,
  OnInit,
  signal,
  DestroyRef,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Button } from '@openng/optimus-ui/button';
import { Tag } from '@openng/optimus-ui/tag';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { TranslationService } from '../../core/translation.service';
import { SharesApiService } from '../../core/api/shares-api.service';
import { BrandingService } from '../../core/branding.service';
import { LegalLinks } from '../../shared/components/legal-links/legal-links';
import { withPartLabel } from '../../shared/utils/format.utils';
import { PublicShareCollectionItem, PublicShareInfo } from '../../model/datamodels';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

@Component({
  selector: 'app-public-share-page',
  imports: [Button, Tag, TranslatePipe, LegalLinks],
  templateUrl: './public-share-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PublicSharePage implements OnInit {
  private readonly destroyRef = inject(DestroyRef);

  protected readonly t = inject(TranslationService);
  private readonly route = inject(ActivatedRoute);
  private readonly sharesApi = inject(SharesApiService);
  protected readonly branding = inject(BrandingService);

  protected readonly phase = signal<'loading' | 'ready' | 'error' | 'expired'>('loading');
  protected readonly info = signal<PublicShareInfo | null>(null);

  protected readonly withPartLabel = withPartLabel;
  private token = '';

  ngOnInit(): void {
    this.token = this.route.snapshot.paramMap.get('token') ?? '';
    if (!this.token) {
      this.phase.set('error');
      return;
    }
    this.sharesApi.getPublicInfo(this.token).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (data) => {
        this.info.set(data);
        this.phase.set(data.expired ? 'expired' : 'ready');
      },
      error: () => this.phase.set('error'),
    });
  }

  protected expiredTitle(): string | null {
    const data = this.info();
    return data ? (data.sheetTitle ?? data.collectionName ?? null) : null;
  }

  protected downloadInstrumentation(): void {
    window.open(this.sharesApi.downloadUrl(this.token));
  }

  /** Whether the piece has a part with files to download (only parts with files are listed). */
  protected hasDownloads(sheet: PublicShareCollectionItem): boolean {
    return (sheet.instrumentations ?? []).some((instr) => instr.hasAttachments);
  }

  /** Whether the ZIP of all parts would hold anything (a limited link may cover no files). */
  protected collectionHasDownloads(data: PublicShareInfo): boolean {
    return (data.sheets ?? []).some((sheet) => this.hasDownloads(sheet));
  }

  protected downloadToc(): void {
    window.open(this.sharesApi.collectionTocUrl(this.token));
  }

  protected downloadCollectionAll(): void {
    window.open(this.sharesApi.downloadUrl(this.token));
  }

  protected downloadPart(instrumentationId: string): void {
    window.open(this.sharesApi.collectionPartUrl(this.token, instrumentationId));
  }

  protected downloadSheetAll(): void {
    window.open(this.sharesApi.downloadUrl(this.token));
  }

  protected downloadSheetPart(instrumentationId: string): void {
    window.open(this.sharesApi.sheetPartUrl(this.token, instrumentationId));
  }

  protected downloadSheetAttachment(attachmentId: string): void {
    window.open(this.sharesApi.sheetAttachmentUrl(this.token, attachmentId));
  }
}
