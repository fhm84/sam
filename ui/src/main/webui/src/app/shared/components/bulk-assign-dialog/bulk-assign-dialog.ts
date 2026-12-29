import { HttpErrorResponse } from '@angular/common/http';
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
import { catchError, concatMap, defer, EMPTY, finalize, forkJoin, from, map, of, Subscription, tap } from 'rxjs';
import { MessageService } from '@openng/optimus-ui/api';
import { Button } from '@openng/optimus-ui/button';
import { Dialog } from '@openng/optimus-ui/dialog';
import { FloatLabel } from '@openng/optimus-ui/floatlabel';
import { InputText } from '@openng/optimus-ui/inputtext';
import { MultiSelect } from '@openng/optimus-ui/multiselect';
import { Select } from '@openng/optimus-ui/select';

import { DocumentsApiService } from '../../../core/api/documents-api.service';
import { InstrumentationsApiService } from '../../../core/api/instrumentations-api.service';
import { serverMessage } from '../../../core/error.interceptor';
import { InstrumentOptionsService } from '../../../core/instrument-options.service';
import { TranslationService } from '../../../core/translation.service';
import {
  AttachmentType,
  CreateInstrumentation,
  DocumentDownload,
  Instrument,
  Instrumentation,
  SheetClassification,
  SheetMusicSearchResult,
} from '../../../model/datamodels';
import { InstrumentSelect } from '../instrument-select/instrument-select';
import { ATTACHMENT_TYPES, CLEFS } from '../../constants';
import { BestMatchFirst } from '../../directives/best-match-first';
import { EscapeWhenClosable } from '../../directives/escape-when-closable';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { partLabel } from '../../utils/format.utils';
import { DocumentSplitView } from '../document-split-view/document-split-view';
import { SheetSearch } from '../sheet-search/sheet-search';
import {
  assignRequest,
  AssignRow,
  isOpen,
  repeatedPart,
  rowProblem,
  rowsFor,
  SHEET_ITSELF,
  suggestFromAnalysis,
  typeOf,
  withoutTargets,
  withSuggestion,
} from './assign-rows';
import { suggestFromName } from './name-suggestion';

/**
 * Assigns several documents to one sheet: the sheet is chosen once (or given), then each document
 * gets its row with the sheet's parts (or a new one) and the document type, beside the preview of
 * the row in use. The part is suggested from the file name; for names that say nothing, the user
 * can let the AI read the documents. Sent as one request, so all of them are assigned or none.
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
  private readonly instrumentCatalogue = inject(InstrumentOptionsService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);

  /** Uploads, or files of the sheet itself, which then move to their parts. */
  readonly docs = input.required<DocumentDownload[]>();
  /** On a sheet's page: this sheet, without a choice. */
  readonly forSheet = input<SheetMusicSearchResult | null>(null);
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

  // ── Documents read by the AI, one after the other ──
  /** Results by document ID, also for the next sheet; `null` for a document that couldn't be read. */
  private readonly readings = signal<ReadonlyMap<string, SheetClassification | null>>(new Map());
  /** Why the server refused to have a document read (e.g. a scan that is too large), by document ID. */
  private readonly refusals = signal<ReadonlyMap<string, string>>(new Map());
  /** The run under way: the document being read, and how many of how many that is. */
  protected readonly reading = signal<{ id: string; position: number; total: number } | null>(null);
  private readingRun: Subscription | null = null;
  /** Neither the name nor the user has said anything about them, and the AI hasn't read them yet. */
  protected readonly unread = computed(() =>
    this.rows().filter((row) => isOpen(row) && !row.suggestion && !this.readings().get(row.doc.id!)),
  );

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
    const types = new Set(this.rows().map(typeOf));
    return types.size === 1 ? [...types][0] : null;
  });
  protected readonly typeOf = typeOf;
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
    // Also when the dialog is closed: the documents still waiting aren't read any more
    effect(() => {
      if (!this.visible()) untracked(() => this.stopReading());
    });
    this.destroyRef.onDestroy(() => {
      this.partsRequest?.unsubscribe();
      this.stopReading();
    });
  }

  protected chooseSheet(sheet: SheetMusicSearchResult | null): void {
    this.partsRequest?.unsubscribe();
    this.stopReading();
    this.sheet.set(sheet);
    this.parts.set([]);
    this.rows.update((rows) => rows.map(withoutTargets));
    this.partsLoading.set(!!sheet);
    if (!sheet) return;
    this.partsRequest = forkJoin({
      parts: this.instrumentationsApi.list(sheet.id!),
      // Without the catalogue, the instruments of the sheet's parts have to do
      catalogue: this.instrumentCatalogue.load().pipe(catchError(() => of([]))),
    }).subscribe({
      next: ({ parts, catalogue }) => {
        this.parts.set(parts);
        this.partsLoading.set(false);
        this.suggest(sheet, parts, catalogue);
      },
      error: () => this.partsLoading.set(false),
    });
  }

  private suggest(sheet: SheetMusicSearchResult, parts: Instrumentation[], catalogue: Instrument[]): void {
    this.rows.update((rows) =>
      rows.map((row) => {
        const reading = this.readings().get(row.doc.id!);
        return withSuggestion(
          row,
          suggestFromName(row.doc.filename ?? '', sheet.title ?? '', parts, catalogue) ??
            (reading ? suggestFromAnalysis(reading, parts) : null),
        );
      }),
    );
  }

  /** Lets the AI read the documents without a suggestion. A row the user fills in meanwhile is skipped. */
  protected readDocuments(): void {
    const ids = this.unread().map((row) => row.doc.id!);
    if (ids.length === 0 || this.reading()) return;
    let failed = 0;
    this.readingRun = from(ids)
      .pipe(
        concatMap((id, i) =>
          defer(() => {
            if (!this.unread().some((row) => row.doc.id === id)) return EMPTY;
            this.reading.set({ id, position: i + 1, total: ids.length });
            return this.documentsApi.classify(id, true).pipe(
              catchError((error: HttpErrorResponse) => {
                failed++;
                // Any other failure has no reason meant for users, and may be over the next time
                const reason = error.status === 400 ? serverMessage(error) : undefined;
                if (reason) this.refusals.update((refusals) => new Map(refusals).set(id, reason));
                return of(null);
              }),
              map((result) => ({ id, result })),
            );
          }),
        ),
        tap(({ id, result }) => {
          this.readings.update((readings) => new Map(readings).set(id, result));
          if (!result) return;
          const suggestion = suggestFromAnalysis(result, this.parts());
          this.rows.update((rows) => rows.map((row) => (row.doc.id === id ? withSuggestion(row, suggestion) : row)));
        }),
        finalize(() => this.reading.set(null)),
      )
      .subscribe({
        complete: () => {
          if (failed === 0) return;
          this.messageService.add({
            severity: 'error',
            summary: this.t.t('uploads.bulk.readFailed', { count: failed, total: ids.length }),
            life: 6000,
          });
        },
      });
  }

  protected stopReading(): void {
    this.readingRun?.unsubscribe();
    this.readingRun = null;
  }

  /** What the row says about its suggestion, or about the AI's attempt at one. */
  protected note(row: AssignRow): { text: string; check: boolean } | null {
    const { suggestion } = row;
    if (suggestion && suggestion.choices.length === 0) {
      const key = suggestion.source === 'ai' ? 'suggestedByAi' : suggestion.sure ? 'suggested' : 'suggestedCheck';
      return { text: this.t.t(`uploads.bulk.${key}`), check: !suggestion.sure };
    }
    if (suggestion || !isOpen(row) || !this.readings().has(row.doc.id!)) return null;
    if (this.readings().get(row.doc.id!)) return { text: this.t.t('uploads.bulk.nothingFound'), check: false };
    const reason = this.refusals().get(row.doc.id!);
    return { text: this.t.t('uploads.bulk.notRead') + (reason ? `: ${reason}` : ''), check: false };
  }

  protected readonly nameOf = partLabel;

  protected show(row: AssignRow): void {
    this.activeId.set(row.doc.id!);
  }

  protected change(row: AssignRow, values: Partial<Omit<AssignRow, 'doc' | 'suggestion'>>): void {
    // The user's own choice of the target is no suggestion any more
    const own = 'targets' in values || 'newPart' in values ? { suggestion: null } : {};
    this.rows.update((rows) => rows.map((r) => (r.doc.id === row.doc.id ? { ...r, ...values, ...own } : r)));
  }

  protected changeNewPart(row: AssignRow, values: Partial<CreateInstrumentation>): void {
    if (row.newPart) this.change(row, { newPart: { ...row.newPart, ...values } });
  }

  /** Takes the part the sheet has instead of the new one that would repeat it. */
  protected useExisting(row: AssignRow, partId: string): void {
    this.change(row, { newPart: null, targets: [...new Set([...row.targets, partId])] });
  }

  protected typeForAll(type: AttachmentType): void {
    this.rows.update((rows) => rows.map((row) => ({ ...row, type })));
  }

  /** The document stays where it is. */
  protected leaveOut(row: AssignRow): void {
    this.rows.update((rows) => rows.filter((r) => r.doc.id !== row.doc.id));
  }

  protected assign(): void {
    const sheet = this.sheet();
    if (!sheet || !this.canAssign()) return;
    const rows = this.rows();
    this.stopReading();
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
    this.readings.set(new Map());
    this.refusals.set(new Map());
    this.chooseSheet(this.forSheet());
  }
}
