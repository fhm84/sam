import { saveDownload } from '../../shared/utils/download.utils';
import { formatLocalDate } from '../../shared/utils/date.utils';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnInit,
  signal,
  DestroyRef,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { HttpErrorResponse, HttpResponse } from '@angular/common/http';
import { ConfirmationService, MessageService } from '@openng/optimus-ui/api';
import { ConfirmDialog } from '@openng/optimus-ui/confirmdialog';
import { Tooltip } from '@openng/optimus-ui/tooltip';
import { Button } from '@openng/optimus-ui/button';
import { Dialog } from '@openng/optimus-ui/dialog';
import { SplitButton } from '@openng/optimus-ui/splitbutton';
import { Tag } from '@openng/optimus-ui/tag';
import { Toolbar } from '@openng/optimus-ui/toolbar';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { TranslationService } from '../../core/translation.service';
import { CollectionsApiService, EnsemblesApiService } from '../../core/api';
import { CollectionVisibility, SheetCollection } from '../../model/datamodels';
import { CollectionForm } from './collection-form';
import { CollectionSheets } from './collection-sheets';
import { ShareDialogComponent } from '../../shared/share-dialog/share-dialog';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService } from '../../core/auth/auth.service';
import { MyAccessService } from '../../core/auth/my-access.service';
import { mayEditCollection } from './collection-access';


@Component({
  selector: 'app-collection-detail-page',
  imports: [TranslatePipe, Button, SplitButton, Dialog, Tag, Tooltip, ConfirmDialog, CollectionForm, CollectionSheets, Toolbar, ShareDialogComponent],
  providers: [ConfirmationService],
  templateUrl: './collection-detail-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CollectionDetailPage implements OnInit {
  private readonly destroyRef = inject(DestroyRef);

  protected readonly t = inject(TranslationService);
  protected readonly auth = inject(AuthService);
  private readonly myAccess = inject(MyAccessService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(CollectionsApiService);
  private readonly ensemblesApi = inject(EnsemblesApiService);
  private readonly messageService = inject(MessageService);
  private readonly confirmationService = inject(ConfirmationService);

  protected readonly collectionId = signal('');
  protected readonly collection = signal<SheetCollection | null>(null);
  /** Unknown, or hidden from this user by its visibility (the server answers 404 for both). */
  protected readonly notFound = signal(false);
  /** Name of the collection's ensemble, shown under the title; the collection only carries the ID. */
  protected readonly ensembleName = signal<string | null>(null);
  /** Librarian, admin, or a conductor of the collection's ensemble (or of their own draft). */
  protected readonly canEdit = computed(() =>
    mayEditCollection(this.collection(), this.auth.canWrite(), this.myAccess.conductorOf()),
  );
  protected editDialogVisible = false;
  protected shareDialogVisible = false;

  protected readonly exportMenuItems = [
    {
      label: this.t.t('collections.export.zipWithNotes'),
      icon: 'pi pi-paperclip',
      command: () => this.exportCollection('ZIP', true),
    },
    { separator: true },
    {
      label: 'JSON',
      icon: 'pi pi-file',
      command: () => this.exportCollection('JSON'),
    },
    {
      label: 'CSV',
      icon: 'pi pi-table',
      command: () => this.exportCollection('CSV'),
    },
  ];

  /** "Download my parts" only for users who play an instrument somewhere. */
  protected readonly hasOwnParts = this.myAccess.hasOwnParts;
  /** The table of contents and the export of every part; a musician gets "download my parts" alone. */
  protected readonly showsFullExport = this.myAccess.showsFullExport;

  // A computed, so the labels follow the language toggle; stand-ins only for those who have some
  protected readonly myPartsMenuItems = computed(() => [
    ...(this.myAccess.standInInstruments().size > 0
      ? [{
          label: this.t.t('collections.myParts.withStandIns'),
          icon: 'pi pi-users',
          command: () => this.downloadMyParts(true, 'ZIP'),
        }]
      : []),
    {
      label: this.t.t('collections.myParts.asPdf'),
      icon: 'pi pi-file-pdf',
      command: () => this.downloadMyParts(false, 'MERGED_PDF'),
    },
  ]);

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id')!;
    this.collectionId.set(id);
    this.loadCollection(id);
  }

  protected goBack(): void {
    this.router.navigate(['/collections']);
  }

  protected openEdit(): void {
    this.editDialogVisible = true;
  }

  protected openShareDialog(): void {
    this.shareDialogVisible = true;
  }

  protected onEditSaved(): void {
    this.editDialogVisible = false;
    this.messageService.add({
      severity: 'success',
      summary: this.t.t('collections.messages.updated'),
    });
    this.loadCollection(this.collectionId());
  }

  /**
   * Releasing to the ensemble is its own, confirmed step (ADR-0021): the dialog says who gets to
   * see it and how many pieces that is.
   */
  protected confirmRelease(): void {
    const col = this.collection();
    if (!col?.ensembleId) return;
    const pieces = (col.items ?? []).filter((item) => item.type === 'SHEET').length;
    this.confirmationService.confirm({
      header: this.t.t('collections.release.confirmHeader'),
      message: this.t
        .t('collections.release.confirm')
        .replace('{ensemble}', this.ensembleName() ?? '')
        .replace('{count}', String(pieces)),
      icon: 'pi pi-users',
      acceptLabel: this.t.t('collections.release.action'),
      rejectLabel: this.t.t('common.cancel'),
      rejectButtonProps: { severity: 'secondary', text: true },
      accept: () => this.setVisibility('WHOLE_ENSEMBLE', 'collections.release.released'),
    });
  }

  protected confirmWithdraw(): void {
    this.confirmationService.confirm({
      header: this.t.t('collections.release.withdrawHeader'),
      message: this.t.t('collections.release.withdrawConfirm').replace('{ensemble}', this.ensembleName() ?? ''),
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: this.t.t('collections.release.withdraw'),
      rejectLabel: this.t.t('common.cancel'),
      rejectButtonProps: { severity: 'secondary', text: true },
      acceptButtonStyleClass: 'p-button-danger',
      accept: () => this.setVisibility('ADMINS_ONLY', 'collections.release.withdrawn'),
    });
  }

  private setVisibility(visibility: CollectionVisibility, successKey: string): void {
    const { items: _items, ...collection } = this.collection()!;
    this.api
      .update(this.collectionId(), { ...collection, visibility })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.messageService.add({ severity: 'success', summary: this.t.t(successKey) });
          this.loadCollection(this.collectionId());
        },
        error: () => this.messageService.add({ severity: 'error', summary: this.t.t('collections.release.error') }),
      });
  }

  /** The visibility window for the badge, e.g. "01.12.2026 – 20.12.2026"; empty without one. */
  protected windowLabel(col: SheetCollection): string {
    const from = col.visibleFrom ? this.formatDate(col.visibleFrom) : null;
    const until = col.visibleUntil ? this.formatDate(col.visibleUntil) : null;
    if (from && until) return this.t.t('collections.release.window').replace('{from}', from).replace('{until}', until);
    if (from) return this.t.t('collections.release.windowFrom').replace('{from}', from);
    if (until) return this.t.t('collections.release.windowUntil').replace('{until}', until);
    return '';
  }

  protected get isSetlist(): boolean {
    return this.collection()?.type === 'SETLIST';
  }

  protected generateGemaSetlist(): void {
    this.api.downloadGemaSetlist(this.collectionId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => triggerDownload(response),
        error: () => {
          this.messageService.add({
            severity: 'error',
            summary: this.t.t('collections.detail.actions.gemaSetlistError'),
          });
        },
      });
  }

  protected generateToc(): void {
    this.api.downloadToc(this.collectionId()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (response) => saveDownload(response, `toc-${this.collectionId()}.pdf`),
      error: () => {
        this.messageService.add({
          severity: 'error',
          summary: this.t.t('collections.detail.actions.tocError'),
        });
      },
    });
  }

  protected readonly formatDate = formatLocalDate;

  protected exportCollection(format: 'ZIP' | 'JSON' | 'CSV', includeTextAttachments = false): void {
    this.api.export(this.collectionId(), format, true, includeTextAttachments)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => triggerDownload(response),
        error: () => {
          this.messageService.add({
            severity: 'error',
            summary: this.t.t('collections.export.error'),
          });
        },
      });
  }

  protected downloadMyParts(standIn: boolean, format: 'ZIP' | 'MERGED_PDF'): void {
    this.api.downloadMyParts(this.collectionId(), standIn, format)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          if (response.status === 204 || !response.body || response.body.size === 0) {
            this.messageService.add({ severity: 'info', summary: this.t.t('collections.myParts.none') });
            return;
          }
          // The server sends the ZIP instead of one PDF when a part isn't a PDF (or there are too many)
          const zipInstead = format === 'MERGED_PDF' && !!response.headers.get('Content-Type')?.includes('zip');
          if (zipInstead) {
            this.messageService.add({ severity: 'info', summary: this.t.t('collections.myParts.zipInstead') });
          }
          saveDownload(response, format === 'MERGED_PDF' && !zipInstead ? 'my-parts.pdf' : 'my-parts.zip');
        },
        error: () => {
          this.messageService.add({ severity: 'error', summary: this.t.t('collections.myParts.error') });
        },
      });
  }

  private loadEnsembleName(ensembleId: string | undefined): void {
    if (!ensembleId) {
      this.ensembleName.set(null);
      return;
    }
    this.ensemblesApi
      .load(ensembleId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (ensemble) => this.ensembleName.set(ensemble.name),
        error: () => this.ensembleName.set(null),
      });
  }

  private loadCollection(id: string): void {
    this.api.load(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (c) => {
        this.collection.set(c);
        this.loadEnsembleName(c.ensembleId);
      },
      error: (err: HttpErrorResponse) => this.notFound.set(err.status === 404),
    });
  }
}

function triggerDownload(response: HttpResponse<Blob>): void {
  saveDownload(response, 'export');
}
