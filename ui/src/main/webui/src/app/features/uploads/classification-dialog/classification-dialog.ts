import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { map, of, Subscription, switchMap } from 'rxjs';
import { Button } from '@openng/optimus-ui/button';
import { Dialog } from '@openng/optimus-ui/dialog';
import { MessageService } from '@openng/optimus-ui/api';

import { EscapeWhenClosable } from '../../../shared/directives/escape-when-closable';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { TranslationService } from '../../../core/translation.service';
import { DocumentsApiService } from '../../../core/api/documents-api.service';
import { InstrumentationsApiService } from '../../../core/api/instrumentations-api.service';
import { InstrumentOption, instrumentOption, InstrumentOptionsService } from '../../../core/instrument-options.service';
import { instrumentLabel } from '../../../shared/utils/format.utils';
import { ClassificationApplyResult, ClassifiedField, DocumentDownload, Instrumentation, SheetClassification } from '../../../model/datamodels';
import { DocumentSplitView } from '../../../shared/components/document-split-view/document-split-view';
import {
  applyDetail,
  applyRequest,
  ClassificationChoices,
  choicesComplete,
  choicesFrom,
  chosenSheet,
  emptyChoices,
  fieldsToCheck,
  leaveSheetPart,
  NotesChoice,
  PartChoice,
  PersonChoice,
  preferSheetPart,
  SheetChoice,
} from './classification-form';
import { SheetStep } from './sheet-step/sheet-step';
import { PersonField } from './person-field/person-field';
import { NotesStep } from './notes-step/notes-step';
import { PartStep } from './part-step/part-step';
import { ExistingPartsPicker } from './existing-parts-picker/existing-parts-picker';

export interface ClassificationAppliedEvent {
  result: ClassificationApplyResult;
  isNewSheet: boolean;
}

/**
 * Lets the AI analyse a document, then shows what it found as a form to check: the sheet
 * (existing or new), for a new one its composer and arranger, the part, the document type, and tags
 * and notes for the sheet. Pieces with a similar title are offered, so none is created twice. If the
 * existing sheet has the part already, that one is suggested instead of a new one.
 * Apply creates what's missing and links the document.
 */
@Component({
  selector: 'app-classification-dialog',
  imports: [Dialog, EscapeWhenClosable, Button, TranslatePipe, DocumentSplitView, SheetStep, PersonField, PartStep, NotesStep, ExistingPartsPicker],
  templateUrl: './classification-dialog.html',
  styleUrl: './classification-dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClassificationDialog {
  protected readonly t = inject(TranslationService);
  private readonly documentsApi = inject(DocumentsApiService);
  private readonly instrumentationsApi = inject(InstrumentationsApiService);
  private readonly instrumentCatalogue = inject(InstrumentOptionsService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);

  readonly doc = input.required<DocumentDownload>();
  readonly visible = input(false);
  readonly visibleChange = output<boolean>();
  readonly applied = output<ClassificationAppliedEvent>();

  /** The dialog may close while the analysis runs once the preview is shown or known to be missing. */
  protected readonly previewView = viewChild(DocumentSplitView);

  protected readonly phase = signal<'loading' | 'review' | 'error'>('loading');
  protected readonly classification = signal<SheetClassification | null>(null);
  protected readonly applying = signal(false);
  private analysis: Subscription | null = null;

  private readonly instruments = this.instrumentCatalogue.instruments;
  protected readonly instrumentsLoading = this.instrumentCatalogue.loading;

  // ── The form, one value per step ──────────────────────────────────
  protected readonly sheet = signal<SheetChoice>(emptyChoices().sheet);
  protected readonly composer = signal<PersonChoice>(emptyChoices().composer);
  protected readonly arranger = signal<PersonChoice>(emptyChoices().arranger);
  protected readonly part = signal<PartChoice>(emptyChoices().part);
  protected readonly notes = signal<NotesChoice>(emptyChoices().notes);
  /** The parts of the existing sheet, to link the document to. */
  protected readonly sheetParts = signal<Instrumentation[]>([]);
  protected readonly sheetPartsLoading = signal(false);
  private partsRequest: Subscription | null = null;
  protected readonly otherParts = computed(() => {
    const { mode, partId } = this.part();
    return mode === 'part' ? this.sheetParts().filter((p) => p.id !== partId) : this.sheetParts();
  });
  /** Other parts of the existing sheet the document is linked to as well. */
  protected readonly extraPartIds = signal<Set<string>>(new Set());

  private readonly choices = computed<ClassificationChoices>(() => ({
    sheet: this.sheet(),
    composer: this.composer(),
    arranger: this.arranger(),
    part: this.part(),
    notes: this.notes(),
  }));
  protected readonly existingSheetId = computed(() => chosenSheet(this.sheet())?.id ?? null);
  /** Waits for the sheet's parts: applying before could add a part it has. */
  protected readonly canApply = computed(
    () => this.phase() === 'review' && !this.sheetPartsLoading() && choicesComplete(this.choices()),
  );
  protected readonly sheetCandidates = computed(() => this.classification()?.sheetCandidates ?? []);
  protected readonly instrumentCandidates = computed(() => this.classification()?.instrumentCandidates ?? []);

  /** Marked in the form until the user changes them. */
  protected readonly toCheck = computed<ReadonlySet<ClassifiedField>>(() => {
    const classification = this.classification();
    return classification ? fieldsToCheck(classification, this.choices()) : new Set();
  });

  /** The AI's matches first (with their score), then the rest of the instrument catalogue. */
  protected readonly instrumentOptions = computed<InstrumentOption[]>(() => {
    const candidates = this.instrumentCandidates();
    const candidateIds = new Set(candidates.map((ic) => ic.id));
    const matches = candidates.map((ic) => ({
      label: `${instrumentLabel({ name: ic.name ?? '', displayName: ic.displayName ?? undefined, transposition: ic.transposition ?? undefined })} (${Math.round((ic.score ?? 0) * 100)}%)`,
      value: ic.id ?? '',
      aliases: this.instruments().find((i) => i.id === ic.id)?.aliases,
    }));
    const others = this.instruments()
      .filter((i) => !candidateIds.has(i.id))
      .map(instrumentOption);
    return [...matches, ...others];
  });

  constructor() {
    effect(() => {
      if (this.visible()) untracked(() => this.startAll());
    });
    effect(() => {
      const classification = this.classification();
      const sheetId = this.existingSheetId();
      untracked(() => this.loadSheetParts(classification ? sheetId : null));
    });
    this.destroyRef.onDestroy(() => {
      this.analysis?.unsubscribe();
      this.partsRequest?.unsubscribe();
    });
  }

  /**
   * Starts the analysis; the split view loads the preview beside it. `notes` are the user's own from
   * before a repeated one, the AI has none.
   */
  private startAll(notes = emptyChoices().notes): void {
    this.phase.set('loading');
    this.classification.set(null);
    this.fill({ ...emptyChoices(), notes });
    this.instrumentCatalogue.load();
    // An analysis from an earlier opening, maybe of another document, doesn't fill this form
    this.analysis?.unsubscribe();
    this.analysis = this.documentsApi.classify(this.doc().id!).subscribe({
      next: (result) => {
        this.classification.set(result);
        this.fill({ ...choicesFrom(result), notes });
        this.phase.set('review');
      },
      error: () => {
        this.phase.set('error');
        this.messageService.add({ severity: 'error', summary: this.t.t('classification.messages.classifyError') });
      },
    });
  }

  /** The parts of the sheet the form names now, and the one the scan shows, if it is among them. */
  private loadSheetParts(sheetId: string | null): void {
    // A list for a sheet chosen earlier doesn't count any more
    this.partsRequest?.unsubscribe();
    this.sheetParts.set([]);
    this.extraPartIds.set(new Set());
    this.part.update((part) => leaveSheetPart(part, this.instrumentCandidates()));
    this.sheetPartsLoading.set(!!sheetId);
    if (!sheetId) return;
    this.partsRequest = this.instrumentationsApi.list(sheetId).subscribe({
      next: (parts) => {
        this.sheetParts.set(parts);
        this.part.update((part) => preferSheetPart(part, parts, this.instrumentCandidates()));
        this.sheetPartsLoading.set(false);
      },
      error: () => this.sheetPartsLoading.set(false),
    });
  }

  private fill(choices: ClassificationChoices): void {
    this.sheet.set(choices.sheet);
    this.composer.set(choices.composer);
    this.arranger.set(choices.arranger);
    this.part.set(choices.part);
    this.notes.set(choices.notes);
    this.extraPartIds.set(new Set());
  }

  protected apply(): void {
    if (!this.canApply() || this.applying()) return;
    const choices = this.choices();
    const docId = this.doc().id!;
    const req = applyRequest(choices);
    const detail = applyDetail(choices, (id) => this.instrumentName(id), this.sheetParts());
    const isNewSheet = choices.sheet.mode === 'new';
    const newInstrument = choices.part.mode === 'new';
    const offered = new Set(this.otherParts().map((p) => p.id));
    const extraIds = [...this.extraPartIds()].filter((id) => offered.has(id));
    const attachmentType = choices.part.attachmentType;

    this.applying.set(true);
    this.documentsApi
      .apply(docId, req)
      .pipe(
        switchMap((result) =>
          extraIds.length === 0
            ? of(result)
            : this.documentsApi.addLinks(docId, result.sheetId!, extraIds, attachmentType).pipe(map(() => result)),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (result) => {
          this.applying.set(false);
          // A new instrument from this form belongs in every instrument select from now on
          if (newInstrument) this.instrumentCatalogue.refresh();
          this.messageService.add({ severity: 'success', summary: this.t.t('classification.messages.applied'), detail, life: 6000 });
          this.applied.emit({ result, isNewSheet });
        },
        error: () => {
          this.applying.set(false);
          this.messageService.add({ severity: 'error', summary: this.t.t('classification.messages.applyError') });
        },
      });
  }

  private instrumentName(id: string | null): string {
    return (
      this.classification()?.instrumentCandidates?.find((ic) => ic.id === id)?.name ??
      this.instruments().find((i) => i.id === id)?.name ??
      ''
    );
  }

  protected close(): void {
    this.visibleChange.emit(false);
  }

  /** Asks the AI again, also about a document it has read: the form is filled anew, tags and notes stay. */
  protected analyzeAgain(): void {
    this.startAll(this.notes());
  }
}
