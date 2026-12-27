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
import { MessageService } from '@openng/optimus-ui/api';
import { Button } from '@openng/optimus-ui/button';
import { Dialog } from '@openng/optimus-ui/dialog';
import { FloatLabel } from '@openng/optimus-ui/floatlabel';
import { Select } from '@openng/optimus-ui/select';
import { Observable, Subscription } from 'rxjs';

import { DocumentsApiService } from '../../../core/api/documents-api.service';
import { InstrumentationsApiService } from '../../../core/api/instrumentations-api.service';
import { TranslationService } from '../../../core/translation.service';
import { Attachment, AttachmentType, Instrumentation, SheetMusicSearchResult } from '../../../model/datamodels';
import { SheetSearch } from '../../../shared/components/sheet-search/sheet-search';
import { ATTACHMENT_TYPES } from '../../../shared/constants';
import { BestMatchFirst } from '../../../shared/directives/best-match-first';
import { EscapeWhenClosable } from '../../../shared/directives/escape-when-closable';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { partLabel } from '../../../shared/utils/format.utils';
import { PartName, repeatsPart } from '../../../shared/utils/part.utils';

/** A document and where it is linked: one of the sheet's parts, or the sheet itself (`null`). */
export interface LinkedDocument {
  doc: Attachment;
  instrId: string | null;
}

/** Target value that stands for the sheet itself, beside the IDs of its parts. */
const SHEET_ITSELF = 'sheet';

const nameOf = (part: Instrumentation): PartName => ({
  instrumentId: part.instrument.id,
  label: part.partLabel,
  clef: part.clef,
});

/**
 * Corrects where a document is linked: another part, another sheet or back to the uploads, and its
 * document type.
 */
@Component({
  selector: 'app-relink-dialog',
  imports: [
    FormsModule,
    Dialog,
    Button,
    Select,
    FloatLabel,
    SheetSearch,
    BestMatchFirst,
    EscapeWhenClosable,
    TranslatePipe,
  ],
  templateUrl: './relink-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RelinkDialog {
  protected readonly t = inject(TranslationService);
  private readonly documentsApi = inject(DocumentsApiService);
  private readonly instrumentationsApi = inject(InstrumentationsApiService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);

  /** The sheet the document is on, and its parts. */
  readonly sheet = input.required<{ id?: string; title: string }>();
  readonly parts = input.required<Instrumentation[]>();
  readonly link = input<LinkedDocument | null>(null);
  readonly visible = model(false);
  /** The document was moved, removed or changed its type; the page loads its lists again. */
  readonly moved = output<void>();

  /** Another sheet to move the document to, with its parts. */
  protected readonly otherSheet = signal<SheetMusicSearchResult | null>(null);
  private readonly otherParts = signal<Instrumentation[]>([]);
  protected readonly searching = signal(false);
  protected readonly partsLoading = signal(false);
  private partsRequest: Subscription | null = null;

  protected readonly targetSheet = computed(() => this.otherSheet() ?? this.sheet());
  private readonly targetParts = computed(() => (this.otherSheet() ? this.otherParts() : this.parts()));
  protected readonly targetOptions = computed(() => [
    { label: this.t.t('uploads.picker.sheetLevel'), value: SHEET_ITSELF },
    ...this.targetParts().map((part) => ({ label: partLabel(part), value: part.id!, aliases: part.instrument.aliases })),
  ]);
  protected readonly target = signal<string | null>(null);
  protected readonly type = signal<AttachmentType | null>(null);
  protected readonly typeOptions = computed(() =>
    ATTACHMENT_TYPES.map((type) => ({ label: this.t.t(`uploads.attachmentTypes.${type}`), value: type })),
  );

  /** Whether other places have the file, too; unknown until the server has answered. */
  protected readonly linkedElsewhere = signal<boolean | null>(null);
  protected readonly saving = signal(false);

  constructor() {
    effect(() => {
      if (this.visible()) untracked(() => this.reset());
    });
    this.destroyRef.onDestroy(() => this.partsRequest?.unsubscribe());
  }

  private reset(): void {
    const link = this.link();
    this.keepSheet();
    this.type.set(link?.doc.type ?? null);
    this.saving.set(false);
    this.linkedElsewhere.set(null);
    if (!link) return;
    // Asked now: the page's lists don't notice when the file's other links change
    const path = link.instrId
      ? this.documentsApi.forInstrumentations(this.sheet().id!, link.instrId)
      : this.documentsApi.forSheets(this.sheet().id!);
    this.documentsApi
      .list(path)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ data }) => {
          const current = data?.find((doc) => doc.id === link.doc.id);
          // An external link has no file that could go back
          if (current?.checksum && this.link() === link) this.linkedElsewhere.set(!!current.linkedElsewhere);
        },
        error: () => {},
      });
  }

  /** The sheet the document is on already, with the place it has there. */
  protected keepSheet(): void {
    this.partsRequest?.unsubscribe();
    this.partsLoading.set(false);
    this.searching.set(false);
    this.otherSheet.set(null);
    this.target.set(this.link()?.instrId ?? SHEET_ITSELF);
  }

  protected chooseSheet(sheet: SheetMusicSearchResult): void {
    if (sheet.id === this.sheet().id) {
      this.keepSheet();
      return;
    }
    this.partsRequest?.unsubscribe();
    this.searching.set(false);
    this.otherSheet.set(sheet);
    this.otherParts.set([]);
    const from = this.parts().find((part) => part.id === this.link()?.instrId);
    this.target.set(from ? null : SHEET_ITSELF);
    this.partsLoading.set(true);
    this.partsRequest = this.instrumentationsApi.list(sheet.id!).subscribe({
      next: (parts) => {
        this.otherParts.set(parts);
        this.partsLoading.set(false);
        // A horn part filed under the wrong sheet belongs to the same part of the right one
        const same = from ? parts.filter((part) => repeatsPart(nameOf(from), nameOf(part))) : [];
        if (same.length === 1 && this.target() === null) this.target.set(same[0].id!);
      },
      error: () => this.partsLoading.set(false),
    });
  }

  protected save(): void {
    const doc = this.link()?.doc;
    const target = this.target();
    if (!doc || !target || this.saving()) return;
    const sheet = this.targetSheet();
    const part = this.targetParts().find((p) => p.id === target);
    const elsewhere = !!this.otherSheet();
    this.send(this.documentsApi.linkToSheet(doc.id!, sheet.id!, part?.id, this.type() ?? undefined), {
      summary: this.t.t(`sheets.detail.relinkDocument.${elsewhere ? 'moved' : 'success'}`),
      detail: elsewhere ? [sheet.title, part && partLabel(part)].filter(Boolean).join(' · ') : undefined,
    });
  }

  protected toUploads(): void {
    const doc = this.link()?.doc;
    if (!doc || this.saving()) return;
    this.send(this.documentsApi.returnToUploads(doc.id!), {
      summary: this.t.t('sheets.detail.relinkDocument.toUploadsDone'),
      detail: doc.displayName,
    });
  }

  private send(request: Observable<void>, done: { summary: string; detail?: string }): void {
    this.saving.set(true);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.saving.set(false);
        this.messageService.add({ severity: 'success', ...done });
        this.visible.set(false);
        this.moved.emit();
      },
      // The error interceptor shows the message; the dialog stays for another choice
      error: () => this.saving.set(false),
    });
  }
}
