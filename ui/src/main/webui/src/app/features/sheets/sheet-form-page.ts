import { Component, DestroyRef, inject, OnInit, signal, viewChild, ChangeDetectionStrategy } from '@angular/core';
import { Location } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { Panel } from '@openng/optimus-ui/panel';
import { Toolbar } from '@openng/optimus-ui/toolbar';
import { MessageService } from '@openng/optimus-ui/api';
import { Button } from '@openng/optimus-ui/button';
import { TranslationService } from '../../core/translation.service';
import { UnsavedChanges, warnBeforeUnload } from '../../core/unsaved-changes';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { SheetsApiService } from '../../core/api';
import { SheetMusic } from '../../model/datamodels';
import { SheetDocuments } from './sheet-documents/sheet-documents';
import { SheetForm } from './sheet-form';
import { injectLeavePage, openerState } from './opener';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

@Component({
  selector: 'app-sheet-form-page',
  imports: [SheetForm, Button, Panel, Toolbar, TranslatePipe, SheetDocuments],
  templateUrl: './sheet-form-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SheetFormPage implements OnInit, UnsavedChanges {
  private readonly destroyRef = inject(DestroyRef);
  protected readonly t = inject(TranslationService);
  private readonly messageService = inject(MessageService);
  protected readonly formRef = viewChild(SheetForm);

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly leavePage = injectLeavePage();
  private readonly api = inject(SheetsApiService);

  protected readonly sheet = signal<SheetMusic | null>(null);
  protected readonly loading = signal(false);
  protected readonly sheetId = signal<string | null>(null);

  protected get isEdit(): boolean {
    return this.sheetId() !== null;
  }

  constructor() {
    warnBeforeUnload(this);
  }

  hasUnsavedChanges(): boolean {
    return this.formRef()?.hasUnsavedChanges() ?? false;
  }

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      this.sheetId.set(id);
      this.loading.set(true);
      this.api.load(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (sheet) => {
          this.sheet.set(sheet);
          this.loading.set(false);
        },
        error: () => {
          this.loading.set(false);
          this.router.navigate(['/sheets']);
        },
      });
    }
  }

  protected onSaved(result: SheetMusic): void {
    const key = this.isEdit ? 'sheets.messages.updated' : 'sheets.messages.created';
    this.messageService.add({ severity: 'success', summary: this.t.t(key) });

    if (!this.isEdit && result.id) {
      // In the empty form's place: "back" leads to where it was opened, not to the form
      this.router.navigate(['/sheets', result.id], {
        queryParams: { enrich: 'true' },
        replaceUrl: true,
        state: openerState(this.location),
      });
    } else {
      this.leave();
    }
  }

  protected onCancelled(): void {
    this.leave();
  }

  /** Back to where the form was opened, else to the sheet (or the list, for a new one). */
  private leave(): void {
    const id = this.sheetId();
    this.leavePage(id ? ['/sheets', id] : ['/sheets']);
  }
}
