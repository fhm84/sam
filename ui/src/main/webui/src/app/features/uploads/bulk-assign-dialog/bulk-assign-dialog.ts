import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { MessageService } from '@openng/optimus-ui/api';
import { Button } from '@openng/optimus-ui/button';
import { Dialog } from '@openng/optimus-ui/dialog';
import { FloatLabel } from '@openng/optimus-ui/floatlabel';
import { InputText } from '@openng/optimus-ui/inputtext';
import { MultiSelect } from '@openng/optimus-ui/multiselect';
import { Select } from '@openng/optimus-ui/select';

import { DocumentsApiService } from '../../../core/api/documents-api.service';
import { InstrumentationsApiService } from '../../../core/api/instrumentations-api.service';
import { TranslationService } from '../../../core/translation.service';
import {
  AttachmentType,
  CreateInstrumentation,
  DocumentDownload,
  Instrumentation,
  SheetMusicSearchResult,
} from '../../../model/datamodels';
import { InstrumentSelect } from '../../../shared/components/instrument-select/instrument-select';
import { ATTACHMENT_TYPES, CLEFS } from '../../../shared/constants';
import { BestMatchFirst } from '../../../shared/directives/best-match-first';
import { EscapeWhenClosable } from '../../../shared/directives/escape-when-closable';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { partLabel } from '../../../shared/utils/format.utils';
import { DocumentSplitView } from '../document-split-view/document-split-view';
import { SheetSearch } from '../sheet-search/sheet-search';
import { assignRequest, AssignRow, repeatedPart, rowProblem, rowsFor, SHEET_ITSELF } from './assign-rows';

/**
 * Assigns several uploaded documents to one sheet: the sheet is chosen once, then each document
 * gets its row with the sheet's parts (or a new one) and the document type, beside the preview of
 * the row in use. Sent as one request, so all of them are assigned or none.
 */
@Component({
  selector: 'app-bulk-assign-dialog',
  imports: [
    BestMatchFirst,
    FormsModule,
    Button,
    Dialog,
    DocumentSplitView,
    EscapeWhenClosable,
    FloatLabel,
    InputText,
    InstrumentSelect,
    MultiSelect,
    Select,
    SheetSearch,
    TranslatePipe,
  ],
  templateUrl: './bulk-assign-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BulkAssignDialog {
  protected readonly t = inject(TranslationService);
  private readonly documentsApi = inject(DocumentsApiService);
  private readonly instrumentationsApi = inject(InstrumentationsApiService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);

  readonly docs = input.required<DocumentDownload[]>();
  readonly visible = model(false);
  /** The sheet confirmed last in one of the page's dialogs. */
  readonly lastSheet = model<SheetMusicSearchResult | null>(null);
  /** The IDs of the documents assigned; the page loads its list again. */
  readonly assigned = output<string[]>();

  protected readonly sheet = signal<SheetMusicSearchResult | null>(null);
  protected readonly parts = signal<Instrumentation[]>([]);
  protected readonly partsLoading = signal(false);
  private partsRequest: Subscription | null = null;
  protected readonly rows = signal<AssignRow[]>([]);
  private readonly activeId = signal<string | null>(null);
  /** The document in the preview. */
  protected readonly active = computed(
    () => (this.rows().find((row) => row.doc.id === this.activeId()) ?? this.rows()[0])?.doc ?? null,
  );
  protected readonly saving = signal(false);

  protected readonly targetOptions = computed(() => [
    { label: this.t.t('uploads.picker.sheetLevel'), value: SHEET_ITSELF },
    ...this.parts().map((part) => ({ label: partLabel(part), value: part.id!, aliases: part.instrument.aliases })),
  ]);
  protected readonly typeOptions = computed(() =>
    ATTACHMENT_TYPES.map((type) => ({ label: this.t.t(`uploads.attachmentTypes.${type}`), value: type })),
  );
  protected readonly clefOptions = computed(() =>
    CLEFS.map((clef) => ({ label: this.t.t(`instruments.clef.${clef}`), value: clef })),
  );
  /** The type all rows have, if it is the same. */
  protected readonly commonType = computed(() => {
    const [first, ...others] = this.rows();
    return first && others.every((row) => row.type === first.type) ? first.type : null;
  });
  /** The part each row's new part would repeat, by document ID. */
  protected readonly repeated = computed(() => {
    const found = new Map<string, { id: string; label: string }>();
    for (const row of this.rows()) {
      const part = repeatedPart(row, this.parts());
      if (part) found.set(row.doc.id!, { id: part.id!, label: partLabel(part) });
    }
    return found;
  });
  protected readonly incomplete = computed(
    () => this.rows().filter((row) => rowProblem(row, this.parts()) !== null).length,
  );
  protected readonly canAssign = computed(
    () => !!this.sheet() && this.rows().length > 0 && !this.partsLoading() && this.incomplete() === 0 && !this.saving(),
  );

  constructor() {
    effect(() => {
      if (this.visible()) untracked(() => this.reset());
    });
    this.destroyRef.onDestroy(() => this.partsRequest?.unsubscribe());
  }

  protected chooseSheet(sheet: SheetMusicSearchResult | null): void {
    this.partsRequest?.unsubscribe();
    this.sheet.set(sheet);
    this.parts.set([]);
    // Another sheet has other parts; the document types and new parts still hold
    this.rows.update((rows) => rows.map((row) => ({ ...row, targets: [] })));
    this.partsLoading.set(!!sheet);
    if (!sheet) return;
    this.partsRequest = this.instrumentationsApi.list(sheet.id!).subscribe({
      next: (parts) => {
        this.parts.set(parts);
        this.partsLoading.set(false);
      },
      error: () => this.partsLoading.set(false),
    });
  }

  protected show(row: AssignRow): void {
    this.activeId.set(row.doc.id!);
  }

  protected change(row: AssignRow, values: Partial<Omit<AssignRow, 'doc'>>): void {
    this.rows.update((rows) => rows.map((r) => (r.doc.id === row.doc.id ? { ...r, ...values } : r)));
  }

  protected changeNewPart(row: AssignRow, values: Partial<CreateInstrumentation>): void {
    if (row.newPart) this.change(row, { newPart: { ...row.newPart, ...values } });
  }

  /** Takes the part the sheet has instead of the new one that would repeat it. */
  protected useExisting(row: AssignRow, partId: string): void {
    this.change(row, { newPart: null, targets: [...new Set([...row.targets, partId])] });
  }

  protected typeForAll(type: AttachmentType | null): void {
    this.rows.update((rows) => rows.map((row) => ({ ...row, type })));
  }

  /** The document stays in the uploads. */
  protected leaveOut(row: AssignRow): void {
    this.rows.update((rows) => rows.filter((r) => r.doc.id !== row.doc.id));
  }

  protected assign(): void {
    const sheet = this.sheet();
    if (!sheet || !this.canAssign()) return;
    const rows = this.rows();
    this.saving.set(true);
    this.documentsApi
      .assign(assignRequest(sheet.id!, rows))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.lastSheet.set(sheet);
          this.messageService.add({
            severity: 'success',
            summary:
              rows.length === 1
                ? this.t.t('uploads.messages.assigned')
                : this.t.t('uploads.bulk.assigned', { count: rows.length }),
            detail: sheet.title,
            life: 6000,
          });
          this.visible.set(false);
          this.assigned.emit(rows.map((row) => row.doc.id!));
        },
        // The error interceptor shows the message; the rows stay for another try
        error: () => this.saving.set(false),
      });
  }

  private reset(): void {
    this.rows.set(rowsFor(this.docs()));
    this.activeId.set(null);
    this.chooseSheet(null);
  }
}
