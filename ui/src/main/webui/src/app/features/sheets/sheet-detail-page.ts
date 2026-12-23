import { saveDownload } from '../../shared/utils/download.utils';
import { splitMenuItems } from '../../shared/utils/menu.utils';
import { Component, DestroyRef, inject, OnInit, signal, ChangeDetectionStrategy } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Location } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { MessageService } from '@openng/optimus-ui/api';
import { Button } from '@openng/optimus-ui/button';
import { SplitButton } from '@openng/optimus-ui/splitbutton';
import { Toolbar } from '@openng/optimus-ui/toolbar';
import { TranslationService } from '../../core/translation.service';
import { SheetsApiService } from '../../core/api';
import { SheetMusic } from '../../model/datamodels';
import { SheetDetail } from './sheet-detail';
import { injectLeavePage, OPENED_IN_APP, openerState } from './opener';
import { MyAccessService } from '../../core/auth/my-access.service';

@Component({
  selector: 'app-sheet-detail-page',
  imports: [SheetDetail, Button, SplitButton, Toolbar],
  template: `
    <div class="sheet-detail-page">
      <p-toolbar styleClass="mb-2">
        <ng-template #start>
          <p-button
            icon="pi pi-arrow-left"
            [label]="t.t('sheets.detail.backToList')"
            [text]="true"
            (onClick)="goBack()"
          />
          @if (sheet(); as s) {
            <div class="h-5 w-px bg-[var(--sam-border)] mx-3"></div>
            <div class="flex flex-col gap-0">
              <span class="text-base font-semibold text-[var(--sam-text)] leading-tight">{{ s.title }}</span>
              @if (s.subtitle) {
                <span class="text-xs text-[var(--sam-text-muted)] leading-tight">{{ s.subtitle }}</span>
              }
            </div>
          }
        </ng-template>
        <ng-template #end>
          <!-- Every part of the piece: not for a musician, who takes their own part below -->
          @if (showsFullExport()) {
            <p-splitButton
              data-testid="btn-export-sheet"
              icon="pi pi-download"
              [label]="t.t('sheets.export.zip')"
              [model]="exportMenuItems"
              [expandAriaLabel]="t.t('common.moreOptions')"
              severity="secondary"
              [outlined]="true"
              size="small"
              (onClick)="exportSheet('ZIP')"
            />
          }
        </ng-template>
      </p-toolbar>
      <app-sheet-detail
        [sheetId]="sheetId()"
        [autoEnrich]="autoEnrich()"
        mode="full"
        (edit)="onEdit($event)"
        (deleted)="onDeleted()"
      />
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .sheet-detail-page {
      max-width: 100%;
    }
  `,
})
export class SheetDetailPage implements OnInit {
  protected readonly t = inject(TranslationService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly leavePage = injectLeavePage();
  private readonly api = inject(SheetsApiService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly myAccess = inject(MyAccessService);

  protected readonly showsFullExport = this.myAccess.showsFullExport;

  protected readonly sheetId = signal('');
  protected readonly autoEnrich = signal(false);
  protected readonly sheet = signal<SheetMusic | null>(null);

  protected readonly exportMenuItems = splitMenuItems([
    {
      label: 'JSON',
      icon: 'pi pi-file',
      command: () => this.exportSheet('JSON'),
    },
    {
      label: 'CSV',
      icon: 'pi pi-table',
      command: () => this.exportSheet('CSV'),
    },
  ]);

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id')!;
    this.sheetId.set(id);
    if (this.route.snapshot.queryParamMap.get('enrich') === 'true') {
      this.autoEnrich.set(true);
      // Asked once: not again after a reload, or on the way back from the form
      this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { enrich: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
        state: openerState(this.location),
      });
    }
    this.api.load(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({ next: (s) => this.sheet.set(s) });
  }

  /** To the list as it was, if it opened this page. */
  protected goBack(): void {
    this.leavePage(['/sheets']);
  }

  protected onEdit(s: SheetMusic): void {
    this.sheet.set(s);
    this.router.navigate(['/sheets', s.id, 'edit'], { state: OPENED_IN_APP });
  }

  protected onDeleted(): void {
    this.goBack();
  }

  protected exportSheet(format: 'ZIP' | 'JSON' | 'CSV'): void {
    this.api.export(this.sheetId(), format).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (response) => triggerDownload(response),
      error: () => {
        this.messageService.add({
          severity: 'error',
          summary: this.t.t('sheets.export.error'),
        });
      },
    });
  }
}

function triggerDownload(response: import('@angular/common/http').HttpResponse<Blob>): void {
  saveDownload(response, 'export');
}
