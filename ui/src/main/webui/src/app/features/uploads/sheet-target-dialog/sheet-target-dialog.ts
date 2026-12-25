import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NgTemplateOutlet } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, Subject, debounceTime, of, switchMap, tap } from 'rxjs';
import { TableLazyLoadEvent, TableModule } from '@openng/optimus-ui/table';
import { Dialog } from '@openng/optimus-ui/dialog';
import { MessageService } from '@openng/optimus-ui/api';
import { Button } from '@openng/optimus-ui/button';
import { Select } from '@openng/optimus-ui/select';
import { FloatLabel } from '@openng/optimus-ui/floatlabel';
import { IconField } from '@openng/optimus-ui/iconfield';
import { InputIcon } from '@openng/optimus-ui/inputicon';
import { InputText } from '@openng/optimus-ui/inputtext';
import { Checkbox } from '@openng/optimus-ui/checkbox';

import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { TranslationService } from '../../../core/translation.service';
import { DocumentsApiService } from '../../../core/api/documents-api.service';
import { SheetsApiService } from '../../../core/api/sheets-api.service';
import { InstrumentationsApiService } from '../../../core/api/instrumentations-api.service';
import { InstrumentSelect } from '../../../shared/components/instrument-select/instrument-select';
import { ATTACHMENT_TYPES, CLEFS, NOTATION_TYPES } from '../../../shared/constants';
import {
  AttachmentType,
  CreateInstrumentation,
  DocumentDownload,
  Instrumentation,
  SheetMusicSearchResult,
} from '../../../model/datamodels';
import { DocumentSplitView } from '../document-split-view/document-split-view';

/** Where new uploads go: a sheet, optionally one of its parts, and the attachment type. */
export interface UploadTarget {
  sheet: SheetMusicSearchResult;
  instr: Instrumentation | null;
  type: AttachmentType | null;
}

/**
 * Picks a sheet and its parts. `upload`: the target for the next uploads (one part at most).
 * `assign`: links an uploaded document to the sheet and any of its parts, beside its preview.
 * Either way a part the sheet doesn't have yet can be created on the spot.
 */
@Component({
  selector: 'app-sheet-target-dialog',
  imports: [
    FormsModule,
    NgTemplateOutlet,
    TableModule,
    Dialog,
    Button,
    Select,
    FloatLabel,
    IconField,
    InputIcon,
    InputText,
    Checkbox,
    InstrumentSelect,
    TranslatePipe,
    DocumentSplitView,
  ],
  templateUrl: './sheet-target-dialog.html',
  styleUrl: './sheet-target-dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SheetTargetDialog {
  protected readonly t = inject(TranslationService);
  private readonly documentsApi = inject(DocumentsApiService);
  private readonly sheetsApi = inject(SheetsApiService);
  private readonly instrumentationsApi = inject(InstrumentationsApiService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);

  readonly mode = input.required<'upload' | 'assign'>();
  /** The document to link (`assign`). */
  readonly doc = input<DocumentDownload | null>(null);
  readonly visible = model(false);
  /** `upload`: the target was chosen. */
  readonly targetChosen = output<UploadTarget>();
  /** `assign`: the document was linked; the page loads its list again. */
  readonly assigned = output<void>();

  // ── Sheet search ───────────────────────────────────────
  protected readonly query = signal('');
  protected readonly page = signal(0);
  protected readonly rows = signal(10);
  protected readonly results = signal<SheetMusicSearchResult[]>([]);
  protected readonly total = signal(0);
  protected readonly searching = signal(false);
  private readonly searchInput = new Subject<string>();
  private searchRequest = 0;

  // ── Sheet and parts ────────────────────────────────────
  protected readonly selectedSheet = signal<SheetMusicSearchResult | null>(null);
  /** The sheet confirmed last, offered on the next opening: scans of one sheet come one after the other. */
  protected readonly lastSheet = signal<SheetMusicSearchResult | null>(null);
  protected readonly instrs = signal<Instrumentation[]>([]);
  protected readonly instrsLoading = signal(false);
  /** `upload`: the one part the uploads go to; none for the sheet itself. */
  protected readonly selectedInstr = signal<Instrumentation | null>(null);
  /** `assign`: the parts to link, `sheet` for the sheet itself. */
  protected readonly selectedInstrIds = signal<Set<string>>(new Set());
  protected readonly allSelected = computed(() => {
    const ids = this.selectedInstrIds();
    return ids.has('sheet') && this.instrs().every((i) => ids.has(i.id!));
  });
  protected readonly instrOptions = computed(() =>
    this.instrs().map((i) => ({ label: this.instrLabel(i), value: i })),
  );

  /** A part the sheet doesn't have yet, created when the dialog is confirmed. */
  protected readonly newPart = signal<CreateInstrumentation | null>(null);
  protected readonly clefOptions = computed(() =>
    CLEFS.map((c) => ({ label: this.t.t(`instruments.clef.${c}`), value: c })),
  );
  protected readonly notationOptions = computed(() =>
    NOTATION_TYPES.map((n) => ({ label: this.t.t(`instruments.notationType.${n}`), value: n })),
  );

  protected readonly type = signal<AttachmentType | null>(null);
  protected readonly typeOptions = computed(() =>
    ATTACHMENT_TYPES.map((t) => ({ label: this.t.t(`uploads.attachmentTypes.${t}`), value: t })),
  );

  protected readonly confirming = signal(false);
  /** Counts the openings, so a confirmation answered after the dialog was opened again leaves it alone. */
  private opening = 0;

  constructor() {
    // Opening starts afresh; the results table, created with the dialog's content, loads the first page
    effect(() => {
      if (this.visible()) untracked(() => this.reset());
    });
    this.searchInput.pipe(debounceTime(300), takeUntilDestroyed(this.destroyRef)).subscribe((query) => {
      this.query.set(query);
      this.page.set(0);
      this.search();
    });
  }

  protected onSearchInput(event: Event): void {
    this.searchInput.next((event.target as HTMLInputElement).value);
  }

  protected onLazyLoad(event: TableLazyLoadEvent): void {
    const rows = event.rows ?? this.rows();
    this.rows.set(rows);
    this.page.set(Math.floor((event.first ?? 0) / rows));
    this.search();
  }

  protected selectSheet(sheet: SheetMusicSearchResult): void {
    this.selectedSheet.set(sheet);
    this.selectedInstr.set(null);
    this.selectedInstrIds.set(new Set());
    this.newPart.set(null);
    this.instrs.set([]);
    this.instrsLoading.set(true);
    this.instrumentationsApi.list(sheet.id!).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (list) => {
        // The parts of a sheet clicked before this one arrive too late
        if (this.selectedSheet() !== sheet) return;
        this.instrs.set(list);
        this.instrsLoading.set(false);
      },
      error: () => {
        if (this.selectedSheet() === sheet) this.instrsLoading.set(false);
      },
    });
  }

  protected isSelected(sheet: SheetMusicSearchResult): boolean {
    return this.selectedSheet()?.id === sheet.id;
  }

  protected instrIsSelected(id: string): boolean {
    return this.selectedInstrIds().has(id);
  }

  protected toggleInstr(id: string): void {
    this.selectedInstrIds.update((set) => {
      const next = new Set(set);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  protected toggleAll(): void {
    this.selectedInstrIds.set(this.allSelected() ? new Set() : new Set(['sheet', ...this.instrs().map((i) => i.id!)]));
  }

  protected openNewPart(): void {
    // An upload goes to one part only: the new one takes the place of the selected one
    this.selectedInstr.set(null);
    this.newPart.set({ instrumentId: '' });
  }

  protected updateNewPart(changes: Partial<CreateInstrumentation>): void {
    this.newPart.update((part) => part && { ...part, ...changes });
  }

  protected canConfirm(): boolean {
    if (!this.selectedSheet()) return false;
    // An open form without an instrument must not be skipped silently
    const part = this.newPart();
    if (part) return !!part.instrumentId;
    return this.mode() === 'upload' || this.selectedInstrIds().size > 0;
  }

  protected confirm(): void {
    const sheet = this.selectedSheet();
    if (!sheet || !this.canConfirm() || this.confirming()) return;
    // What was confirmed, taken now: clicks while the requests run must not change it
    const type = this.type();
    const instr = this.selectedInstr();
    const targetIds = new Set(this.selectedInstrIds());
    const instrs = [...this.instrs()];
    const opening = this.opening;
    this.confirming.set(true);

    if (this.mode() === 'upload') {
      this.createNewPart(sheet, opening).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (created) => {
          this.confirming.set(false);
          this.lastSheet.set(sheet);
          if (created) {
            this.messageService.add({
              severity: 'success',
              summary: this.t.t('sheets.instrumentations.messages.created'),
              detail: this.assignDetail(sheet, created),
              life: 6000,
            });
          }
          if (opening !== this.opening) return;
          this.targetChosen.emit({ sheet, instr: created ?? instr, type });
          this.visible.set(false);
        },
        // The error interceptor shows the toast
        error: () => this.confirming.set(false),
      });
      return;
    }

    const doc = this.doc();
    if (!doc) {
      this.confirming.set(false);
      return;
    }
    this.createNewPart(sheet, opening)
      .pipe(
        switchMap((created) => {
          if (created) {
            targetIds.add(created.id!);
            instrs.push(created);
          }
          return this.documentsApi.addLinks(doc.id!, sheet.id!, targetIds, type ?? undefined);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: () => {
          const selectedIds = [...targetIds];
          this.confirming.set(false);
          this.lastSheet.set(sheet);
          const only = selectedIds.length === 1 ? selectedIds[0] : null;
          const detail = only
            ? this.assignDetail(sheet, instrs.find((i) => i.id === only) ?? null)
            : `${sheet.title} · ${selectedIds.length} ${this.t.t('uploads.picker.targets')}`;
          this.messageService.add({ severity: 'success', summary: this.t.t('uploads.messages.assigned'), detail, life: 6000 });
          this.assigned.emit();
          if (opening === this.opening) this.visible.set(false);
        },
        // The error interceptor shows the toast
        error: () => this.confirming.set(false),
      });
  }

  protected instrLabel(i: Instrumentation): string {
    const name = i.instrument.displayName || i.instrument.name;
    const part = i.partLabel ? `${i.partLabel} ` : '';
    const transposition = i.instrument.transposition ? ` · ${i.instrument.transposition}` : '';
    return `${part}${name}${transposition}`;
  }

  /**
   * Creates the part entered in the form, if any. While the dialog still shows that sheet, the
   * new part is selected like an existing one and the form closes, so a retry after a failed
   * link doesn't create the part again.
   */
  private createNewPart(sheet: SheetMusicSearchResult, opening: number): Observable<Instrumentation | null> {
    const part = this.newPart();
    if (!part) return of(null);
    return this.instrumentationsApi.create(sheet.id!, { ...part, partLabel: part.partLabel?.trim() || undefined }).pipe(
      tap((created) => {
        if (opening !== this.opening || this.selectedSheet() !== sheet) return;
        this.instrs.update((list) => [...list, created]);
        this.selectedInstrIds.update((ids) => new Set(ids).add(created.id!));
        this.newPart.set(null);
      }),
    );
  }

  private assignDetail(sheet: SheetMusicSearchResult, instr: Instrumentation | null): string {
    const parts: string[] = [sheet.title];
    if (sheet.composer?.name) parts.push(`— ${sheet.composer.name}`);
    if (instr) parts.push(`· ${this.instrLabel(instr)}`);
    return parts.join(' ');
  }

  private search(): void {
    const request = ++this.searchRequest;
    this.searching.set(true);
    this.sheetsApi
      .find({ query: this.query() || undefined, page: this.page(), size: this.rows() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          if (request !== this.searchRequest) return;
          this.results.set(res.data ?? []);
          this.total.set(res.totalCount ?? 0);
          this.searching.set(false);
        },
        error: () => {
          if (request === this.searchRequest) this.searching.set(false);
        },
      });
  }

  private reset(): void {
    this.opening++;
    this.query.set('');
    this.page.set(0);
    this.selectedSheet.set(null);
    this.instrs.set([]);
    this.instrsLoading.set(false);
    this.selectedInstr.set(null);
    this.selectedInstrIds.set(new Set());
    this.newPart.set(null);
    this.type.set(null);
    // A confirmation still on its way keeps the button disabled until it is answered
  }
}
